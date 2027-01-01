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
        SELECT public.get_fiches_tvx(
          ${mode}::text,
          ${mode === 'edit' ? idFichetvx : null}::integer
        ) AS fiche
      `)
    }
    // LOGEMENTS
    queries.push(sql`
      SELECT public.get_logements_tvx(
        ${mode}::text,
        ${mode === 'edit' ? idFichetvx : null}::integer
      ) AS logement
    `)
    // TACHES
    if (mode === 'edit') {
      queries.push(sql`
        SELECT public.get_taches_tvx(
          ${idFichetvx}::integer
        ) AS tache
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
    data = data.map((row) => row.fiche)
    logements = logements.map((row) => row.logement)
    taches = taches.map((row) => row.tache)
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
