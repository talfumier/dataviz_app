import { sql } from '../lib/nf_database.mjs'
import { nf_isAuthenticated, nf_isSameOrigin, validId } from '../lib/nf_utilities.mjs'
import { isIP } from 'node:net'
export default async (request, context) => {
  if (request.method !== 'POST') {
    return new Response('Méthode non autorisée', { status: 405 })
  }
  try {
    // VERIFICATION DE L'ORIGINE
    if (!nf_isSameOrigin(request)) {
      return new Response('Origine non autorisée', { status: 403 })
    }
    // DETERMINATION DU ROLE
    const { authenticated, role, expiresAt } = nf_isAuthenticated(request)
    const connexionRole = authenticated && ['admin', 'private'].includes(role) ? role : 'public'
    // RECUPERATION DES DONNEES
    const { action, idConnexion } = await request.json()
    // VALIDATION
    if (!['start', 'end'].includes(action)) {
      return new Response('Action non valide', { status: 400 })
    }
    if (action === 'end' && !validId(idConnexion)) {
      return new Response('Identifiant de connexion non valide', {
        status: 400,
      })
    }
    // CREATION DE LA CONNEXION
    if (action === 'start') {
      // ADRESSE IP ET LOCALISATION
      const ip = isIP(context?.ip ?? '') ? context.ip : null
      const pays = context?.geo?.country?.name ?? null
      const region = context?.geo?.subdivision?.name ?? null
      const ville = context?.geo?.city ?? null
      // DATE D'EXPIRATION DU JETON
      const dateExpiration =
        connexionRole !== 'public' && expiresAt ? new Date(expiresAt).toISOString() : null
      const result = await sql`
        SELECT public.start_connexion(
          ${connexionRole}::varchar,
          ${ip}::inet,
          ${pays}::varchar,
          ${region}::varchar,
          ${ville}::varchar,
          ${dateExpiration}::timestamptz
        ) AS "idConnexion"
      `
      return Response.json(
        {
          idConnexion: result[0].idConnexion,
          role: connexionRole,
        },
        {
          headers: { 'Cache-Control': 'no-store' },
        },
      )
    }
    // FIN DE LA CONNEXION
    if (action === 'end') {
      await sql`
        SELECT public.end_connexion(
          ${idConnexion}::integer
        )
      `
      return Response.json(
        {
          success: true,
        },
        {
          headers: { 'Cache-Control': 'no-store' },
        },
      )
    }
  } catch (error) {
    console.error('Erreur suivi des connexions', error)
    return new Response('Erreur serveur', { status: 500 })
  }
}
