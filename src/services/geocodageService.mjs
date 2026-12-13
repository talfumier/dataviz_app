import { hasValidCoordinates } from './excelService'

const IGN_API = 'https://data.geopf.fr/geocodage/search'
const TIMEOUT_MS = 10000
const MIN_SCORE = 0.85
const verified_IDs = [
  //manually verified adresses in extract_400.xlsx (initially rejected < MIN_SCORE)
  38343, 9473, 3235, 3227, 18741, 14759, 4749, 16131, 3244, 3219, 13600, 5472, 9285, 4862, 17820,
  16266, 4861,
]
const DELAY_MS = 300

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function buildAddress(poi) {
  return [poi.adresse, poi.codePostal, poi.commune]
    .filter((value) => String(value ?? '').trim())
    .join(' ')
}
async function geocodeAddress(address) {
  const url = new URL(IGN_API)
  url.searchParams.set('q', address)
  url.searchParams.set('limit', '1')

  const response = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })

  if (!response.ok) {
    throw new Error(`IGN : erreur HTTP ${response.status}`)
  }
  const data = await response.json()
  const feature = data.features?.[0]
  if (!feature) return null
  const coordinates = feature.geometry?.coordinates
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    return null
  }
  const [longitude, latitude] = coordinates
  return {
    latitude: Number(latitude),
    longitude: Number(longitude),
    scoreGeo: Number(feature.properties?.score ?? 0),
    addressIGN: feature.properties?.label ?? '',
  }
}
export async function loadExistingGeocodes() {
  const output = { data: [], error: null }
  try {
    const response = await fetch('/.netlify/functions/nf_get-geocodes', { cache: 'no-store' })
    if (!response.ok) {
      throw new Error(`Erreur de loading des géocodes : HTTP ${response.status}`)
    }
    output.data = await response.json()
  } catch (err) {
    output.error = err.message
    console.error('Erreur loadExistingGeocodes :', err)
  }
  return output
}
export async function geocodePois(pois, existing, onProgress) {
  function hasExistingCoordinates(id) {
    return existing.find((item) => item.id === id)
  }
  const results = []
  const stats = {
    total: pois.length,
    existingGeocodes: 0,
    newGeocodes: 0,
    toCheck: 0,
  }
  for (const [index, original] of pois.entries()) {
    const existingPoi = hasExistingCoordinates(original.id)
    const poi = { ...original }
    if (existingPoi) {
      // On préserve les coordonnées déjà présentes dans le .csv
      poi.latitude = existingPoi.latitude
      poi.longitude = existingPoi.longitude
      poi.scoreGeo = existingPoi.scoreGeo
      poi.statutGeo = 'OK'
      stats.existingGeocodes++
    } else {
      const address = buildAddress(poi)
      // Une recherche sans adresse suffisamment précise serait peu fiable.
      if (!poi.adresse?.trim() || !poi.commune?.trim()) {
        poi.statutGeo = 'A_VERIFIER - Adresse incomplète'
        stats.toCheck++
      } else {
        try {
          const result = await geocodeAddress(address)
          if (!result) {
            poi.statutGeo = 'A_VERIFIER - Adresse introuvable'
            stats.toCheck++
          } else {
            poi.scoreGeo = result.scoreGeo
            const candidate = {
              latitude: result.latitude,
              longitude: result.longitude,
            }
            if (
              (result.scoreGeo >= MIN_SCORE || verified_IDs.includes(Number(poi.id))) &&
              hasValidCoordinates(candidate)
            ) {
              poi.latitude = result.latitude
              poi.longitude = result.longitude
              poi.statutGeo = 'OK'
              stats.newGeocodes++
            } else {
              poi.statutGeo =
                'A_VERIFIER - Adresse IGN : ' + (result.addressIGN || 'non disponible')
              // Ne pas enregistrer de coordonnées incertaines
              poi.latitude = null
              poi.longitude = null
              stats.toCheck++
            }
          }
        } catch (error) {
          poi.statutGeo = `ERREUR_API - ${error.message}`
          poi.latitude = null
          poi.longitude = null
          stats.toCheck++
        }
        await sleep(DELAY_MS)
      }
    }
    results.push(poi)

    onProgress?.({
      completed: index + 1,
      total: pois.length,
      percentage: Math.round(((index + 1) / pois.length) * 100),
      stats: { ...stats },
    })
  }
  return {
    pois: results,
    stats,
  }
}
