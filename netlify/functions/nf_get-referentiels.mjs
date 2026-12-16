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
    const [statuts, types] = await sql.transaction([
      sql`
        SELECT s."idStatut", s.objet, s."desc"
        FROM public.tstatut s
        ORDER BY s."idStatut"
      `,
      sql`
        SELECT t."idType", t.objet, t."desc"
        FROM public.ttype t
        ORDER BY t."idType"
      `,
    ])
    return Response.json(
      { statuts, types },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      },
    )
  } catch (error) {
    console.error('Erreur récupération des référentiels')
    return new Response('Erreur serveur', {
      status: 500,
    })
  }
}
