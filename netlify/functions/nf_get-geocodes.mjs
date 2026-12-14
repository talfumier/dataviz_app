import { nf_isAuthenticated } from '../lib/nf_utilities.mjs'
import { sql } from '../lib/nf_database.mjs'

export default async function handler(request) {
  //returns existing geocodes from timport_pois
  const auth = nf_isAuthenticated(request)
  if (!auth.authenticated || auth.role !== 'admin') {
    return new Response('Accès non autorisé', { status: 403 })
  }
  if (request.method !== 'GET') {
    return new Response('Méthode non autorisée', { status: 405 })
  }
  try {
    const geocodes = await sql`
      SELECT
        "ID" AS id,
        "Adresse" AS adresse,
        "Adresse2" AS adresse2,
        "CodePostal" AS codePostal,
        "Commune" AS commune,
        "Latitude"::DOUBLE PRECISION AS latitude,
        "Longitude"::DOUBLE PRECISION AS longitude,
        "ScoreGeo" AS "scoreGeo",
        "StatutGeo" AS "statutGeo"
      FROM public.timport_pois
    `
    return Response.json(geocodes, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    console.error('Erreur SQL :', error.code)
    return new Response('Erreur du serveur', { status: 500 })
  }
}
