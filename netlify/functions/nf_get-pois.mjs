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

  const pois = await sql`
    SELECT
      l."idLogement" AS id,
      l.adresse,
      l.adresse2,
      l.etage,
      l.codepostal AS "codePostal",
      l.commune,
      l.statutloc AS statut_loc,
      l.latitude,
      l.longitude,
      l.type,
      l.surfaceh AS "surfaceH",
      l.typeprop AS "typeProp",
      f."idFamille" AS id_famille,
      f.nomfamille AS nom_famille,
      f.telephone AS tel_famille,
      COALESCE(tvx.nb_fiches, 0) AS "nbFichesTvx"
    FROM public.tlogement AS l
    LEFT JOIN public.tlogement_famille AS lf
      ON l."idLogement" = lf."idLogement"
    LEFT JOIN public.tfamille AS f
      ON lf."idFamille" = f."idFamille"
    LEFT JOIN (
        SELECT
            "idLogement",
            COUNT(*)::INTEGER AS nb_fiches
        FROM public.tfichetvx
        GROUP BY "idLogement"
    ) tvx ON tvx."idLogement" = l."idLogement"
     ORDER BY
      CASE
        WHEN LEFT(l."idLogement", 4) = 'MIG_' THEN 0
        ELSE 1
      END,
      l."idLogement" ASC;
  `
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
