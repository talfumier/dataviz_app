import { sql } from '../lib/nf_database.mjs'
import { nf_isAuthenticated } from '../lib/nf_utilities.mjs'
export default async (request) => {
  if (request.method !== 'GET') {
    return new Response('Méthode non autorisée', {
      status: 405,
    })
  }
  try {
    const { authenticated, role } = nf_isAuthenticated(request)

    if (!authenticated || !['admin', 'private'].includes(role)) {
      return new Response('Accès non autorisé', {
        status: 403,
      })
    }
    const url = new URL(request.url)
    const idFichetvx = url.searchParams.get('idFichetvx')
    const mode = url.searchParams.get('mode') ?? (idFichetvx !== null ? 'edit' : 'list')
    if (!['list', 'create', 'edit'].includes(mode)) {
      return new Response('Mode non valide', {
        status: 400,
      })
    }
    if (
      mode === 'edit' &&
      (!/^[1-9]\d*$/.test(idFichetvx ?? '') || Number(idFichetvx) > 2147483647)
    ) {
      return new Response('Identifiant fiche non valide', {
        status: 400,
      })
    }
    const queries = []
    // FICHES DE TRAVAUX
    if (mode !== 'create') {
      queries.push(sql`
        SELECT
          f.*,
          l.adresse,
          l.adresse2,
          l.etage,
          l.codepostal,
          l.commune,
          l.statutloc,
          s."desc" AS statut,
          ty."desc" AS type,
          CASE
            WHEN l.statutloc = 'Loué à une famille'
            THEN COALESCE(c.contacts, '[]'::jsonb)
            ELSE '[]'::jsonb
          END AS contacts,
          COALESCE(t.nb_taches, 0) AS nb_taches,
          COALESCE(t.nb_terminees, 0) AS nb_terminees,
          to_jsonb(f1) AS fichier1,
          to_jsonb(f2) AS fichier2
        FROM public.tfichetvx f
        INNER JOIN public.tlogement l
          ON l."idLogement" = f."idLogement"
        LEFT JOIN public.tstatut s
          ON s."idStatut" = f."idStatut"
        LEFT JOIN public.ttype ty
          ON ty."idType" = f."idType"
          AND ty.objet = 'fiche'
        LEFT JOIN (
          SELECT
            lf."idLogement",
            JSONB_AGG(
              JSONB_BUILD_OBJECT(
                'idFamille', fa."idFamille",
                'nomfamille', fa.nomfamille,
                'telephone', fa.telephone
              )
              ORDER BY fa.nomfamille
            ) AS contacts
          FROM public.tlogement_famille lf
          INNER JOIN public.tfamille fa
            ON fa."idFamille" = lf."idFamille"
          GROUP BY lf."idLogement"
        ) c ON c."idLogement" = f."idLogement"
        LEFT JOIN (
          SELECT
            "idFichetvx",
            COUNT(*)::INTEGER AS nb_taches,
            COUNT(*) FILTER (
              WHERE "idStatut" = 40
            )::INTEGER AS nb_terminees
          FROM public.ttache
          GROUP BY "idFichetvx"
        ) t ON t."idFichetvx" = f."idFichetvx"
        LEFT JOIN public.tfichier f1
          ON f1."idFichier" = f."idFichier1"
          AND ${mode} = 'edit'
        LEFT JOIN public.tfichier f2
          ON f2."idFichier" = f."idFichier2"
          AND ${mode} = 'edit'
        WHERE (
          ${mode} = 'list'
          OR f."idFichetvx" = ${mode === 'edit' ? idFichetvx : null}::integer
        )
        ORDER BY f.date_creation DESC
      `)
    }
    // LOGEMENTS
    queries.push(sql`
      SELECT
        l."idLogement",
        l.adresse,
        l.adresse2,
        l.etage,
        l.codepostal,
        l.commune,
        l.statutloc,
        l.type AS type_logement,
        CASE
          WHEN ${mode} <> 'list'
            AND l.statutloc = 'Loué à une famille'
          THEN (
            SELECT COALESCE(
              JSONB_AGG(
                JSONB_BUILD_OBJECT(
                  'idFamille', fa."idFamille",
                  'nomfamille', fa.nomfamille,
                  'telephone', fa.telephone
                )
                ORDER BY fa.nomfamille
              ),
              '[]'::jsonb
            )
            FROM public.tlogement_famille lf
            INNER JOIN public.tfamille fa
              ON fa."idFamille" = lf."idFamille"
            WHERE lf."idLogement" = l."idLogement"
          )
          ELSE '[]'::jsonb
        END AS contacts
      FROM public.tlogement l
      WHERE (
        ${mode} IN ('list', 'create')
        AND l.statutloc IS DISTINCT FROM 'Sorti du parc'
        )
        OR (
          ${mode} = 'edit'
          AND l."idLogement" = (
            SELECT f."idLogement"
            FROM public.tfichetvx f
            WHERE f."idFichetvx" = ${mode === 'edit' ? idFichetvx : null}::integer
          )
        )
      ORDER BY l."idLogement",l.commune, l.adresse
    `)
    // TACHES
    if (mode === 'edit') {
      queries.push(sql`
        SELECT
          t.*,
          to_jsonb(pb1) AS fichier_pb1,
          to_jsonb(pb2) AS fichier_pb2,
          to_jsonb(res1) AS fichier_res1,
          to_jsonb(res2) AS fichier_res2
        FROM public.ttache t
        LEFT JOIN public.tfichier pb1
            ON pb1."idFichier" = t."idFichier_pb1"
        LEFT JOIN public.tfichier pb2
            ON pb2."idFichier" = t."idFichier_pb2"
        LEFT JOIN public.tfichier res1
            ON res1."idFichier" = t."idFichier_res1"
        LEFT JOIN public.tfichier res2
            ON res2."idFichier" = t."idFichier_res2"
        WHERE t."idFichetvx" = ${idFichetvx}
        ORDER BY t.date_creation, t."idTache"
      `)
    }
    // TRANSACTION SQL
    const results = await sql.transaction(queries, {
      isolationLevel: 'RepeatableRead',
      readOnly: true,
    })
    let data = []
    let logements = []
    let taches = []
    switch (mode) {
      case 'list':
        ;[data, logements] = results //leading ; not necessary > prettier formatter
        break
      case 'create':
        ;[logements] = results
        break
      case 'edit':
        ;[data, logements, taches] = results
        break
    }
    if (mode === 'edit' && data.length === 0) {
      return new Response('Fiche de travaux introuvable', {
        status: 404,
      })
    }
    return Response.json(
      { data, logements, taches, role },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      },
    )
  } catch (error) {
    console.error('Erreur récupération des fiches de travaux', error)
    return new Response('Erreur serveur', {
      status: 500,
    })
  }
}
