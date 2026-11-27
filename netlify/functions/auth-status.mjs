import { isAuthenticated } from '../lib/auth.mjs'
// Cette fonction permettra à Vue de savoir si une session est déjà active, par exemple après un rafraîchissement de la page.
export default async (request) => {
  if (request.method !== 'GET') {
    return new Response('Méthode non autorisée', {
      status: 405,
    })
  }
  return Response.json(
    { authenticated: isAuthenticated(request) },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
