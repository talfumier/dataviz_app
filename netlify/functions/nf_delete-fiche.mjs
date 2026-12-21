import { sql } from '../lib/nf_database.mjs'
import { nf_isAuthenticated, nf_isSameOrigin } from '../lib/nf_utilities.mjs'
export default async (request) => {
  //Linked records in ttache and tstatut_suivi deleted by CASCADE DELETE
  if (request.method !== 'DELETE') {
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
    if (!nf_isSameOrigin(request)) {
      return new Response('Origine non autorisée', {
        status: 403,
      })
    }
    const url = new URL(request.url)
    const idFichetvx = Number(url.searchParams.get('idFichetvx'))

    if (!Number.isInteger(idFichetvx) || idFichetvx <= 0 || idFichetvx > 2147483647) {
      return new Response('Identifiant fiche non valide', {
        status: 400,
      })
    }
    const deleted = await sql`
      DELETE FROM public.tfichetvx
      WHERE "idFichetvx" = ${idFichetvx}
        AND "idStatut" = 5
      RETURNING "idFichetvx"
    `
    if (!deleted.length) {
      return new Response('Fiche inexistante ou suppression non autorisée', { status: 409 })
    }
    return Response.json(
      { idFichetvx },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      },
    )
  } catch (error) {
    console.error('Erreur suppression fiche de travaux', error)
    return new Response('Erreur serveur', {
      status: 500,
    })
  }
}
