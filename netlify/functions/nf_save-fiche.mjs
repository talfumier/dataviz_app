import { sql } from '../lib/nf_database.mjs'
import { nf_isAuthenticated, nf_isSameOrigin } from '../lib/nf_utilities.mjs'

const FILE_FIELDS = ['idFichier_pb1', 'idFichier_pb2', 'idFichier_res1', 'idFichier_res2']
const FICHE_FILE_FIELDS = ['idFichier1', 'idFichier2']

function validId(value) {
  return Number.isInteger(value) && value > 0 && value <= 2147483647
}
export default async (request) => {
  if (request.method !== 'POST') {
    return new Response('Méthode non autorisée', { status: 405 })
  }
  try {
    // AUTHENTIFICATION
    const { authenticated, role } = nf_isAuthenticated(request)
    if (!authenticated || !['admin', 'private'].includes(role)) {
      return new Response('Accès non autorisé', { status: 403 })
    }
    if (!nf_isSameOrigin(request)) {
      return new Response('Origine non autorisée', { status: 403 })
    }
    // RECUPERATION DES DONNEES
    const { fiche, taches = [], tachesDeleted = [] } = await request.json()
    // VALIDATION DE LA FICHE
    if (
      !fiche ||
      typeof fiche.idLogement !== 'string' ||
      !fiche.idLogement.trim() ||
      ![5, 10, 15, 20].includes(fiche.idStatut) ||
      ![5, 10, 15, 20, 25, 30].includes(fiche.idType)
    ) {
      return new Response('Fiche non valide', { status: 400 })
    }
    if (!Array.isArray(taches) || !Array.isArray(tachesDeleted)) {
      return new Response('Liste des tâches non valide', { status: 400 })
    }
    // VALIDATION DE LA LOCALISATION DES PARTIES COMMUNES
    if (fiche.mig_text != null && typeof fiche.mig_text !== 'string') {
      return new Response('Localisation des parties communes non valide', {
        status: 400,
      })
    }
    const migText = fiche.mig_text?.trim() || null
    // VALIDATION DES FICHIERS DE LA FICHE
    for (const field of FICHE_FILE_FIELDS) {
      if (fiche.idFichetvx != null && !Object.hasOwn(fiche, field)) {
        return new Response('Référence fichier de la fiche manquante', { status: 400 })
      }
      const idFichier = fiche[field] ?? null
      if (idFichier !== null && !validId(idFichier)) {
        return new Response('Identifiant fichier de la fiche non valide', { status: 400 })
      }
      if (fiche.idFichetvx == null && idFichier !== null) {
        return new Response('La fiche doit être enregistrée avant l’ajout de fichiers', {
          status: 400,
        })
      }
    }
    // CREATION DE LA FICHE
    if (fiche.idFichetvx == null) {
      if (taches.length || tachesDeleted.length) {
        return new Response('La fiche doit être enregistrée avant ses tâches', { status: 400 })
      }
      const [, , result] = await sql.transaction(
        [
          sql`SET LOCAL TIME ZONE 'Europe/Paris'`,
          // Verrouillage du logement pour le calcul de numseq
          sql`
          SELECT "idLogement"
          FROM public.tlogement
          WHERE "idLogement" = ${fiche.idLogement}
          FOR UPDATE
        `,
          // Insertion de la fiche
          sql`
          INSERT INTO public.tfichetvx (
            "idLogement",
            numseq,
            "idType",
            "idStatut",
            demandeur,
            responsable,
            date_visite,
            date_debut,
            date_fin,
            mig_text
          )
          SELECT
            l."idLogement",
            (
              SELECT COALESCE(MAX(f.numseq), 0) + 1
              FROM public.tfichetvx f
              WHERE f."idLogement" = l."idLogement"
            ),
            ${fiche.idType},
            ${fiche.idStatut},
            ${fiche.demandeur || null},
            ${fiche.responsable || null},
            ${fiche.date_visite || null}::date,
            ${fiche.date_debut || null}::date,
            ${fiche.date_fin || null}::date,
            CASE
              WHEN LOWER(TRIM(l.type)) = 'parties communes'
              THEN ${migText}::text
              ELSE NULL
            END
          FROM public.tlogement l
          WHERE l."idLogement" = ${fiche.idLogement}
            AND l.statutloc IS DISTINCT FROM 'Sorti du parc'
          RETURNING "idFichetvx", numseq
        `,
        ],
        {
          isolationLevel: 'ReadCommitted',
        },
      )
      if (!result.length) {
        return new Response('Logement inexistant ou sorti du parc', { status: 409 })
      }
      return Response.json(result[0], {
        headers: {
          'Cache-Control': 'no-store',
        },
      })
    }
    // MODIFICATION DE LA FICHE
    const idFichetvx = fiche.idFichetvx
    if (!validId(idFichetvx)) {
      return new Response('Identifiant fiche non valide', { status: 400 })
    }
    // VALIDATION DES TACHES
    if (
      taches.some(
        (t) =>
          !t ||
          ![25, 30, 35, 40].includes(t.idStatut) ||
          ![35, 40, 45, 50, 55, 60, 65, 70, 75].includes(t.idType) ||
          (t.idTache != null && !validId(t.idTache)),
      )
    ) {
      return new Response('Tâche non valide', { status: 400 })
    }
    const idsTaches = taches.filter((t) => t.idTache != null).map((t) => t.idTache)
    if (new Set(idsTaches).size !== idsTaches.length) {
      return new Response('Identifiants tâches en double', { status: 400 })
    }
    if (
      tachesDeleted.some((id) => !validId(id)) ||
      tachesDeleted.some((id) => idsTaches.includes(id))
    ) {
      return new Response('Liste des tâches à supprimer non valide', { status: 400 })
    }
    // VALIDATION DES REFERENCES FICHIERS
    for (const tache of taches) {
      for (const field of FILE_FIELDS) {
        const idFichier = tache[field]
        if (idFichier !== null && !validId(idFichier)) {
          return new Response('Identifiant fichier non valide', {
            status: 400,
          })
        }
        if (tache.idTache == null && idFichier !== null) {
          return new Response('La tâche doit être enregistrée avant d’ajouter des fichiers', {
            status: 400,
          })
        }
      }
    }
    // INITIALISATION DE LA TRANSACTION
    const queries = [
      sql`SET LOCAL TIME ZONE 'Europe/Paris'`,
      // Verrouillage de la fiche
      sql`
        SELECT "idFichetvx"
        FROM public.tfichetvx
        WHERE "idFichetvx" = ${idFichetvx}
        FOR UPDATE
      `,
      // Vérification de la fiche et du logement
      sql`
        SELECT 1 / CASE WHEN EXISTS (
          SELECT 1
          FROM public.tfichetvx
          WHERE "idFichetvx" = ${idFichetvx}
            AND "idLogement" = ${fiche.idLogement}
        ) THEN 1 ELSE 0 END
      `,
      // Mise à jour de la fiche si changement dans son contenu
      sql`
        UPDATE public.tfichetvx
        SET
          "idType" = ${fiche.idType},
          "idStatut" = ${fiche.idStatut},
          demandeur = ${fiche.demandeur || null},
          responsable = ${fiche.responsable || null},
          date_visite = ${fiche.date_visite || null}::date,
          date_debut = ${fiche.date_debut || null}::date,
          date_fin = ${fiche.date_fin || null}::date,
          "idFichier1" = ${fiche.idFichier1 ?? null},
          "idFichier2" = ${fiche.idFichier2 ?? null},
          mig_text = CASE
            WHEN EXISTS (
              SELECT 1
              FROM public.tlogement l
              WHERE l."idLogement" = ${fiche.idLogement}
                AND LOWER(TRIM(l.type)) = 'parties communes'
            )
            THEN ${migText}::text
            ELSE NULL
          END,
          date_modif = DEFAULT
        WHERE "idFichetvx" = ${idFichetvx}
        AND (
          "idType",
          "idStatut",
          demandeur,
          responsable,
          date_visite,
          date_debut,
          date_fin,
          "idFichier1",
          "idFichier2",
          mig_text
        ) IS DISTINCT FROM (
          ${fiche.idType}::integer,
          ${fiche.idStatut}::integer,
          ${fiche.demandeur || null}::varchar,
          ${fiche.responsable || null}::varchar,
          ${fiche.date_visite || null}::date,
          ${fiche.date_debut || null}::date,
          ${fiche.date_fin || null}::date,
          ${fiche.idFichier1 ?? null}::integer,
          ${fiche.idFichier2 ?? null}::integer,
          CASE
            WHEN EXISTS (
              SELECT 1
              FROM public.tlogement l
              WHERE l."idLogement" = ${fiche.idLogement}
                AND LOWER(TRIM(l.type)) = 'parties communes'
            )
            THEN ${migText}::text
            ELSE NULL
          END
        )
      `,
    ]
    // SUPPRESSION DES TACHES
    if (tachesDeleted.length) {
      queries.push(sql`
        DELETE FROM public.ttache
        WHERE "idFichetvx" = ${idFichetvx}
          AND "idTache" = ANY(${tachesDeleted}::integer[])
      `)
    }
    // ENREGISTREMENT DES TACHES
    for (const tache of taches) {
      if (tache.idTache == null) {
        // Création d'une tâche
        queries.push(sql`
          INSERT INTO public.ttache (
            "idFichetvx",
            "idType",
            "idStatut",
            pb_desc,
            res_desc,
            intervenant,
            date_res
          )
          VALUES (
            ${idFichetvx},
            ${tache.idType},
            ${tache.idStatut},
            ${tache.pb_desc || null},
            ${tache.res_desc || null},
            ${tache.intervenant || null},
            ${tache.date_res || null}::date
          )
        `)
      } else {
        // Vérification de l'appartenance de la tâche
        queries.push(sql`
          SELECT 1 / CASE WHEN EXISTS (
            SELECT 1
            FROM public.ttache
            WHERE "idTache" = ${tache.idTache}
              AND "idFichetvx" = ${idFichetvx}
          ) THEN 1 ELSE 0 END
        `)
        // Modification d'une tâche si changement dans son contenu > IS DISTINCT FROM
        queries.push(sql`
          UPDATE public.ttache
          SET
            "idType" = ${tache.idType},
            "idStatut" = ${tache.idStatut},
            pb_desc = ${tache.pb_desc || null},
            res_desc = ${tache.res_desc || null},
            intervenant = ${tache.intervenant || null},
            date_res = ${tache.date_res || null}::date,
            "idFichier_pb1" = ${tache.idFichier_pb1},
            "idFichier_pb2" = ${tache.idFichier_pb2},
            "idFichier_res1" = ${tache.idFichier_res1},
            "idFichier_res2" = ${tache.idFichier_res2},
            date_modif = DEFAULT
          WHERE "idTache" = ${tache.idTache}
            AND "idFichetvx" = ${idFichetvx}
            AND (
              "idType",
              "idStatut",
              pb_desc,
              res_desc,
              intervenant,
              date_res,
              "idFichier_pb1",
              "idFichier_pb2",
              "idFichier_res1",
              "idFichier_res2"
            ) IS DISTINCT FROM (
              ${tache.idType}::integer,
              ${tache.idStatut}::integer,
              ${tache.pb_desc || null}::text,
              ${tache.res_desc || null}::text,
              ${tache.intervenant || null}::text,
              ${tache.date_res || null}::date,
              ${tache.idFichier_pb1}::integer,
              ${tache.idFichier_pb2}::integer,
              ${tache.idFichier_res1}::integer,
              ${tache.idFichier_res2}::integer
            )
        `)
      }
    }
    // RECUPERATION DU NUMERO DE FICHE
    queries.push(sql`
      SELECT "idFichetvx", numseq
      FROM public.tfichetvx
      WHERE "idFichetvx" = ${idFichetvx}
    `)
    // EXECUTION DE LA TRANSACTION
    const results = await sql.transaction(queries, {
      isolationLevel: 'ReadCommitted',
    })
    return Response.json(results.at(-1)[0], {
      headers: {
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    if (error.code === '22012') {
      return new Response('Fiche, logement ou tâche non valide', { status: 409 })
    }
    if (error.code === '23503') {
      return new Response('Une référence de la fiche ou de ses tâches est inexistante', {
        status: 409,
      })
    }
    console.error('Erreur enregistrement fiche de travaux', error)
    return new Response('Erreur serveur', { status: 500 })
  }
}
