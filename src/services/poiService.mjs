export async function loadData(url_role) {
  const output = { data: null, maj: null, error: null }
  try {
    // Récupération des données dans PostGreSQL (hébergée sur Neon)
    const params = new URLSearchParams({
      role: url_role,
    })
    const response = await fetch(
      `/.netlify/functions/nf_get-pois?${params}`, //GET method is default
      { cache: 'no-store' },
    )
    if (!response.ok) {
      return {
        data: [],
        maj: [],
        error: `Erreur de loading des POI : HTTP ${response.status}`,
      }
    }
    const { data, maj } = await response.json()
    output.data = data
    output.maj = maj
  } catch (err) {
    output.error = err.message
    console.error('Erreur updateMap :', err)
  }
  return output
}
