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
export async function loadFichesTvx() {
  const output = {
    data: [],
    logements: [],
    role: null,
    error: null,
  }
  try {
    const response = await fetch('/.netlify/functions/nf_get-fiches-tvx', { cache: 'no-store' })
    if (!response.ok) {
      throw new Error(await response.text())
    }
    const { data, logements, role } = await response.json()
    output.data = data
    output.logements = logements
    output.role = role
  } catch (error) {
    output.error = error.message
  }
  return output
}
export function getNumFiche(fiche) {
  return `${fiche.idLogement}-${String(fiche.numseq).padStart(2, '0')}`
}
