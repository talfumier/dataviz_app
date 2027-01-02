import { sql } from '../lib/nf_database.mjs'
import { nf_isAuthenticated } from '../lib/nf_utilities.mjs'
export default async function handler(request) {
  if (request.method !== 'GET') {
    return new Response('Méthode non autorisée', {
      status: 405,
    })
  }
  const params = new URL(request.url).searchParams
  const role = params.get('role')

  const pois = (await sql`SELECT public.get_pois() AS poi`).map((row) => row.poi)
  const auth = nf_isAuthenticated(request)
  const privateAccess = auth.authenticated && ['admin', 'private'].includes(role)
  const data = pois.map((poi) => ({
    id: poi.id,
    adresse: poi.adresse,
    codePostal: poi.codePostal,
    commune: poi.commune,
    statut_loc: poi.statut_loc,
    latitude: poi.latitude,
    longitude: poi.longitude,
    type: poi.type,
    surfaceH: poi.surfaceH,
    typeProp: poi.typeProp,
    ...(privateAccess
      ? {
          adresse2: poi.adresse2,
          etage: poi.etage,
          id_famille: poi.id_famille,
          nom_famille: poi.nom_famille,
          tel_famille: poi.tel_famille,
          nb_fiche: poi.nbFichesTvx,
        }
      : {}),
  }))
  const [maj] = await sql`
    SELECT
      TO_CHAR(date_source AT TIME ZONE 'Europe/Paris',
        'DD/MM/YYYY HH24:MI') AS date_source,
      TO_CHAR(date_import AT TIME ZONE 'Europe/Paris',
        'DD/MM/YYYY HH24:MI') AS date_import
    FROM public.tmaj
    ORDER BY date_import DESC NULLS LAST
    LIMIT 1
  `
  return Response.json(
    { data, maj: maj ?? null },
    {
      headers: { 'Cache-Control': 'no-store' },
    },
  )
}
