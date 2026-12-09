import { nf_getSession } from '../lib/nf_utilities.mjs'
// Cette fonction permettra à Vue de savoir si une session est déjà active, par exemple après un rafraîchissement de la page.
export default async (request) => {
  if (request.method !== 'GET') {
    return new Response('Méthode non autorisée', {
      status: 405,
    })
  }
  const result = nf_getSession(request)
  return Response.json(
    {
      authenticated: result !== null,
      role: result?.role ?? null,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
