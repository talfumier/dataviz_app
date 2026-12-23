// PARAMETRES DE TRAITEMENT
const MAX_WIDTH = 1600
const MAX_HEIGHT = 1600
const MAX_SIZE = 2 * 1024 * 1024
const INITIAL_QUALITY = 0.8
const MIN_QUALITY = 0.5
const QUALITY_STEP = 0.1
const RESIZE_FACTOR = 0.8
const PREFERRED_TYPE = 'image/webp'
const FALLBACK_TYPE = 'image/jpeg'
// DETECTION HEIC / HEIF
function isHeic(file) {
  return (
    ['image/heic', 'image/heif'].includes(file.type.toLowerCase()) ||
    /\.(heic|heif)$/i.test(file.name)
  )
}
// CONVERSION HEIC / HEIF
async function convertHeic(file) {
  const { default: heic2any } = await import('heic2any')
  const result = await heic2any({
    blob: file,
    toType: 'image/jpeg',
    quality: 1,
  })
  return Array.isArray(result) ? result[0] : result
}
// CHARGEMENT DE L'IMAGE
function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Impossible de lire cette image'))
    }
    image.src = url
  })
}
// DECODAGE DE L'IMAGE
async function decodeImage(file) {
  try {
    return await loadImage(file)
  } catch (error) {
    if (!isHeic(file)) {
      throw error
    }
    const converted = await convertHeic(file)
    return await loadImage(converted)
  }
}
// CONVERSION DU CANVAS EN BLOB
function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob)
        } else {
          reject(new Error('Impossible de convertir cette image'))
        }
      },
      type,
      quality,
    )
  })
}
// PREPARATION D'UNE IMAGE
export async function prepareImage(file) {
  try {
    // VALIDATION
    if (!(file instanceof File) || !file.size) {
      throw new Error('Fichier invalide')
    }
    if (
      !file.type.startsWith('image/') &&
      !isHeic(file) &&
      !/\.(jpe?g|png|webp)$/i.test(file.name)
    ) {
      throw new Error('Le fichier sélectionné doit être une image')
    }
    // FORMAT DE SORTIE
    let outputType = PREFERRED_TYPE
    // CHARGEMENT DE L'IMAGE
    const image = await decodeImage(file)
    const originalWidth = image.naturalWidth
    const originalHeight = image.naturalHeight
    if (!originalWidth || !originalHeight) {
      throw new Error('Dimensions de l’image invalides')
    }
    // CALCUL DES DIMENSIONS
    const ratio = Math.min(MAX_WIDTH / originalWidth, MAX_HEIGHT / originalHeight, 1)
    let width = Math.max(1, Math.round(originalWidth * ratio))
    let height = Math.max(1, Math.round(originalHeight * ratio))
    // CREATION DU CANVAS
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Traitement d’image indisponible')
    }
    let blob = null
    // REDIMENSIONNEMENT ET COMPRESSION
    try {
      while (true) {
        canvas.width = width
        canvas.height = height
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        // FOND BLANC POUR LES IMAGES TRANSPARENTES
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(image, 0, 0, width, height)
        let quality = INITIAL_QUALITY
        while (true) {
          // ENCODAGE WEBP OU JPEG
          try {
            blob = await canvasToBlob(canvas, outputType, quality)
          } catch (error) {
            if (outputType !== PREFERRED_TYPE) {
              throw error
            }
            outputType = FALLBACK_TYPE
            blob = await canvasToBlob(canvas, outputType, quality)
          }
          // REPLI JPEG SI WEBP NON SUPPORTE
          if (outputType === PREFERRED_TYPE && blob.type !== PREFERRED_TYPE) {
            outputType = FALLBACK_TYPE
            blob = await canvasToBlob(canvas, outputType, quality)
          }
          // VERIFICATION DU FORMAT
          if (blob.type !== outputType) {
            throw new Error('Format de conversion non supporté')
          }
          // CONTROLE DU POIDS
          if (blob.size <= MAX_SIZE) {
            break
          }
          if (quality <= MIN_QUALITY) {
            break
          }
          quality = Math.max(MIN_QUALITY, quality - QUALITY_STEP)
        }
        if (blob.size <= MAX_SIZE) {
          break
        }
        if (width === 1 && height === 1) {
          throw new Error('Impossible de compresser cette image')
        }
        // REDUCTION SUPPLEMENTAIRE DES DIMENSIONS
        width = Math.max(1, Math.floor(width * RESIZE_FACTOR))
        height = Math.max(1, Math.floor(height * RESIZE_FACTOR))
      }
    } finally {
      // LIBERATION DE LA MEMOIRE
      canvas.width = 0
      canvas.height = 0
    }
    // EXTENSION DU FICHIER FINAL
    const extension = blob.type === 'image/webp' ? 'webp' : 'jpg'
    const name = file.name.replace(/\.[^.]+$/, '') + '.' + extension
    // CREATION DU FICHIER FINAL
    const processedFile = new File([blob], name, {
      type: blob.type,
      lastModified: file.lastModified,
    })
    return {
      data: processedFile,
      width,
      height,
      originalSize: file.size,
      error: null,
    }
  } catch (error) {
    return {
      data: null,
      width: null,
      height: null,
      originalSize: file?.size ?? null,
      error: error.message || 'Impossible de traiter cette image',
    }
  }
}
