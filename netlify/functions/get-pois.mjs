import { getStore } from '@netlify/blobs'
import Papa from 'papaparse'
export default async function handler(request) {
  if (request.method !== 'GET') {
    return new Response('Méthode non autorisée', {
      status: 405,
    })
  }
  const store = getStore({
    name: 'dataviz',
    region: 'eu-central-1',
  })
  const csv = await store.get('pois.csv', {
    consistency: 'strong',
  })
  if (csv === null) {
    return new Response('Aucun CSV publié', {
      status: 404,
    })
  }
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}
export async function loadCsv() {
  const output = { data: null, error: null }
  try {
    // 1. Récupération du CSV depuis Netlify Blobs
    const response = await fetch(
      '/.netlify/functions/get-pois', //GET method is default
      { cache: 'no-store' },
    )
    if (!response.ok) {
      throw new Error(`Erreur de loading des POI : HTTP ${response.status}`)
    }
    // 2. Lecture du contenu CSV
    const csv = await response.text()
    // 3. Conversion CSV → objets JavaScript
    const result = Papa.parse(csv, {
      header: true,
      skipEmptyLines: true,
    })
    if (result.errors.length > 0) {
      throw new Error('Le fichier CSV contient des erreurs')
    }
    // 4. Conversion des données
    output.data = result.data
      .map((row, index) => {
        const latitude = Number(String(row.Latitude ?? '').replace(',', '.'))
        const longitude = Number(String(row.Longitude ?? '').replace(',', '.'))
        const surfaceH =
          String(row.SurfaceH ?? '').trim() !== ''
            ? Number(String(row.SurfaceH).replace(',', '.'))
            : null
        return {
          id: row.ID ?? '',
          adresse: row.Adresse ?? '',
          adresse2: row.Adresse2 ?? '',
          etage: row.Etage ?? '',
          codePostal: row.CodePostal ?? '',
          statut_loc: row.StatutLoc ?? '',
          id_famille: row.IDFamille ?? '',
          commune: row.Commune ?? '',
          latitude,
          longitude,
          type: row.Type ?? '',
          surfaceH,
          typeProp: row.TypeProp ?? '',
        }
      })
      // Conserver seulement les coordonnées valides
      .filter(
        (poi) =>
          Number.isFinite(poi.latitude) &&
          Number.isFinite(poi.longitude) &&
          poi.latitude >= -90 &&
          poi.latitude <= 90 &&
          poi.longitude >= -180 &&
          poi.longitude <= 180,
      )
  } catch (err) {
    output.error = err.message
    console.error('Erreur updateMap :', err)
  }
  return output
}
