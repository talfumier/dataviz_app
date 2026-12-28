import { nf_isAuthenticated } from '../lib/nf_utilities.mjs'
// Cette fonction permettra à Vue de savoir si une session est déjà active, par exemple après un rafraîchissement de la page.
export default async (request) => {
  if (request.method !== 'GET') {
    return new Response('Méthode non autorisée', {
      status: 405,
    })
  }
  return Response.json(nf_isAuthenticated(request), { headers: { 'Cache-Control': 'no-store' } })
}
