export async function loadReferentiels() {
  const output = {
    statuts: [],
    types: [],
    error: null,
  }
  try {
    const response = await fetch('/.netlify/functions/nf_get-referentiels', { cache: 'no-store' })
    if (!response.ok) {
      throw new Error(await response.text())
    }
    const { statuts, types } = await response.json()
    output.statuts = statuts
    output.types = types
  } catch (error) {
    output.error = error.message
  }
  return output
}
export async function loadFichesTvx({ mode = 'list', idFichetvx = null } = {}) {
  const output = {
    data: [],
    logements: [],
    taches: [],
    role: null,
    error: null,
  }
  try {
    const url = new URL('/.netlify/functions/nf_get-fiches-tvx', window.location.origin)
    url.searchParams.set('mode', mode)
    if (idFichetvx !== null) {
      url.searchParams.set('idFichetvx', idFichetvx)
    }
    const response = await fetch(url, { cache: 'no-store' })
    if (!response.ok) {
      throw new Error(await response.text())
    }
    const { data, logements, taches, role } = await response.json()
    output.data = data ?? []
    output.logements = logements ?? []
    output.taches = taches ?? []
    output.role = role ?? null
  } catch (error) {
    output.error = error.message
  }
  return output
}
export function getNumFiche(fiche) {
  return `${fiche.idLogement}-${String(fiche.numseq).padStart(2, '0')}`
}
export async function deleteFicheTvx(idFichetvx) {
  const output = {
    error: null,
  }
  try {
    const url = new URL('/.netlify/functions/nf_delete-fiche', window.location.origin)
    url.searchParams.set('idFichetvx', idFichetvx)
    const response = await fetch(url, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(await response.text())
    }
  } catch (error) {
    output.error = error.message
  }
  return output
}
export async function saveFicheTvx(fiche, taches = [], tachesDeleted = []) {
  const output = {
    idFichetvx: null,
    numseq: null,
    error: null,
  }
  try {
    const response = await fetch('/.netlify/functions/nf_save-fiche', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fiche,
        taches,
        tachesDeleted,
      }),
    })
    if (!response.ok) {
      throw new Error(await response.text())
    }
    const result = await response.json()
    output.idFichetvx = result.idFichetvx
    output.numseq = result.numseq
  } catch (error) {
    output.error = error.message
  }
  return output
}
