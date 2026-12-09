import { nf_isAuthenticated, nf_isSameOrigin } from '../lib/nf_utilities.mjs'
import { getStore } from '@netlify/blobs'
import Papa from 'papaparse'

const MAX_SIZE = 1024 * 1024
const MAX_POIS = 5000

export default async function handler(request) {
  if (!nf_isSameOrigin(request)) {
    return new Response('Origine non autorisée', {
      status: 403,
    })
  }
  const valid = nf_isAuthenticated(request)
  if (!valid.authenticated || valid.role !== 'admin') {
    return new Response('Session absente ou expirée', {
      status: 401,
    })
  }
  if (request.method !== 'POST') {
    return new Response('Méthode non autorisée', {
      status: 405,
    })
  }
  const type = request.headers.get('content-type') || ''

  if (!type.startsWith('text/csv')) {
    return new Response('Format CSV attendu', {
      status: 415,
    })
  }
  try {
    const csv = await request.text()

    if (new TextEncoder().encode(csv).length > MAX_SIZE) {
      return new Response('CSV trop volumineux', {
        status: 413,
      })
    }

    const parsed = Papa.parse(csv, {
      header: true,
      skipEmptyLines: true,
    })

    const required = [
      'ID',
      'Adresse',
      'CodePostal',
      'Commune',
      'Latitude',
      'Longitude',
      'Type',
      'SurfaceH',
      'TypeProp',
    ]

    const fields = parsed.meta.fields ?? []

    if (
      parsed.errors.length > 0 ||
      parsed.data.length === 0 ||
      parsed.data.length > MAX_POIS ||
      !required.every((name) => fields.includes(name))
    ) {
      return new Response('Structure CSV invalide', {
        status: 400,
      })
    }
    const valid = parsed.data.every((poi) => {
      const lat = Number(poi.Latitude)
      const lon = Number(poi.Longitude)
      const surfaceText = poi.SurfaceH?.trim() ?? ''
      const surface = Number(surfaceText.replace(',', '.'))
      const surfaceValid = surfaceText === '' || (Number.isFinite(surface) && surface >= 0)
      return (
        typeof poi.ID === 'string' &&
        poi.ID.trim().length > 0 &&
        poi.ID.length <= 200 &&
        typeof poi.Adresse === 'string' &&
        typeof poi.CodePostal === 'string' &&
        typeof poi.Commune === 'string' &&
        poi.Latitude?.trim() &&
        poi.Longitude?.trim() &&
        Number.isFinite(lat) &&
        Number.isFinite(lon) &&
        lat >= -90 &&
        lat <= 90 &&
        lon >= -180 &&
        lon <= 180 &&
        surfaceValid
      )
    })
    if (!valid) {
      return new Response('Données POI invalides', {
        status: 400,
      })
    }
    const store = getStore({
      name: 'dataviz',
      region: 'eu-central-1',
    })
    // Publier la nouvelle version
    await store.set('pois.csv', csv)
    return Response.json({
      success: true,
      countPOI: parsed.data.length,
    })
  } catch (error) {
    console.error('Erreur de publication :', error)
    return new Response('Erreur du serveur', {
      status: 500,
    })
  }
}
