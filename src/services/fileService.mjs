// UPLOAD FICHIER
export async function uploadFile(file, { idTache = null, idFichetvx = null } = {}) {
  try {
    if ((idTache === null) === (idFichetvx === null)) {
      throw new Error('Un identifiant de fiche ou de tâche doit être renseigné')
    }
    const formData = new FormData()
    formData.append('file', file)
    if (idTache !== null) {
      formData.append('idTache', String(idTache))
    }
    if (idFichetvx !== null) {
      formData.append('idFichetvx', String(idFichetvx))
    }
    const response = await fetch('/.netlify/functions/nf_upload-file', {
      method: 'POST',
      body: formData,
    })
    if (!response.ok) {
      throw new Error(await response.text())
    }
    return {
      data: await response.json(),
      error: null,
    }
  } catch (error) {
    return {
      data: null,
      error: error.message,
    }
  }
}
