import { getStore } from '@netlify/blobs'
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
