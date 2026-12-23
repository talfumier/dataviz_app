// UPLOAD FICHIER
export async function uploadFile(file, idTache) {
  try {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('idTache', String(idTache))
    const response = await fetch('/.netlify/functions/nf_upload-file', {
      method: 'POST',
      body: formData,
    })
    if (!response.ok) {
      throw new Error(await response.text())
    }
    const data = await response.json()
    return {
      data,
      error: null,
    }
  } catch (error) {
    return {
      data: null,
      error: error.message,
    }
  }
}
