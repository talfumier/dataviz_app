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
    const [data, logements] = await sql.transaction([
      sql`
        SELECT
          f.*,
          l.adresse,
          l.adresse2,
          l.etage,
          l.codepostal,
          l.commune,
          l.statutloc,
          s."desc" AS statut,
          CASE
            WHEN l.statutloc = 'Loué à une famille'
            THEN COALESCE(c.contacts, '[]'::jsonb)
            ELSE '[]'::jsonb
          END AS contacts,
          COALESCE(t.nb_taches, 0) AS nb_taches,
          COALESCE(t.nb_terminees, 0) AS nb_terminees,
          ty."desc" AS type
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
          GROUP BY lf."idLogement") c ON c."idLogement" = f."idLogement"
        LEFT JOIN (
          SELECT
            "idFichetvx",
            COUNT(*)::INTEGER AS nb_taches,
            COUNT(*) FILTER (
              WHERE "idStatut" = 40
            )::INTEGER AS nb_terminees
          FROM public.ttache
          GROUP BY "idFichetvx") t ON t."idFichetvx" = f."idFichetvx"
        ORDER BY f.date_creation DESC
      `,
      sql`
        SELECT
          "idLogement",
          adresse,
          adresse2,
          etage,
          codepostal,
          commune
        FROM public.tlogement
        WHERE statutloc IS DISTINCT FROM 'Sorti du parc'
        ORDER BY commune, adresse
      `,
    ])
    return Response.json(
      { data, logements, role },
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
