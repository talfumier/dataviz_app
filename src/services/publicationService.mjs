import Papa from 'papaparse'
import { hasValidCoordinates } from './excelService'
export async function publishPois(pois, source_ts) {
  // Conserver uniquement les POI avec des coordonnées GPS valides.
  const validPois = pois.filter(hasValidCoordinates)
  if (validPois.length === 0) {
    throw new Error('Aucun POI valide à publier')
  }
  // Générer le CSV
  const csv = Papa.unparse(
    validPois.map((poi) => ({
      ID: poi.id,
      Adresse: poi.adresse,
      Adresse2: poi.adresse2,
      Etage: poi.etage,
      CodePostal: poi.codePostal,
      Commune: poi.commune,
      StatutLoc: poi.statut_loc,
      IDFamille: poi.id_famille,
      NomFamille: poi.nom_famille,
      TelFamille: poi.tel_famille,
      Latitude: poi.latitude,
      Longitude: poi.longitude,
      Type: poi.type ?? '',
      SurfaceH: poi.surfaceH ?? '',
      TypeProp: poi.typeProp ?? '',
      ScoreGeo: poi.scoreGeo ?? '',
      StatutGeo: poi.statutGeo ?? '',
    })),
  )
  // Publier le CSV sur PostgreSQL (timport_pois, tmaj)
  const response = await fetch(
    `/.netlify/functions/nf_upload-pois?source=${encodeURIComponent(source_ts)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
      },
      credentials: 'same-origin',
      body: csv,
    },
  )
  if (!response.ok) {
    const message = await response.text()
    throw new Error(`Publication impossible : ${message}`)
  }
  return await response.json()
}
