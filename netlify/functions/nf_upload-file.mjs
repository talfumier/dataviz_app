import { randomUUID } from 'node:crypto'
import { sql } from '../lib/nf_database.mjs'
import { cloudinary, cloudinaryFolder } from '../lib/nf_cloudinary.mjs'
import { nf_isAuthenticated, nf_isSameOrigin } from '../lib/nf_utilities.mjs'

const MAX_SIZE = 2 * 1024 * 1024

const ALLOWED_TYPES = {
  'image/jpeg': {
    resource_type: 'image',
    allowed_formats: ['jpg', 'jpeg'],
  },
  'image/webp': {
    resource_type: 'image',
    allowed_formats: ['webp'],
  },
}
// UPLOAD CLOUDINARY
function uploadFile(buffer, publicId, options) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        public_id: publicId,
        asset_folder: cloudinaryFolder,
        type: 'authenticated',
        overwrite: false,
        ...options,
      },
      (error, result) => {
        if (error) reject(error)
        else resolve(result)
      },
    )
    stream.on('error', reject)
    stream.end(buffer)
  })
}
export default async (request) => {
  if (request.method !== 'POST') {
    return new Response('Méthode non autorisée', {
      status: 405,
    })
  }
  let uploaded = null
  try {
    // AUTHENTIFICATION
    const { authenticated, role } = nf_isAuthenticated(request)
    if (!authenticated || !['admin', 'private'].includes(role)) {
      return new Response('Accès non autorisé', {
        status: 403,
      })
    }
    if (!nf_isSameOrigin(request)) {
      return new Response('Origine non autorisée', {
        status: 403,
      })
    }
    // RECUPERATION DE L'IDENTIFIANT TACHE ET DU FICHIER
    const formData = await request.formData()
    const idTache = Number(formData.get('idTache'))
    const file = formData.get('file')
    // VALIDATION DE L'IDENTIFIANT TACHE
    if (!Number.isInteger(idTache) || idTache <= 0 || idTache > 2147483647) {
      return new Response('Identifiant tâche non valide', {
        status: 400,
      })
    }
    // VALIDATION DU FICHIER
    if (!(file instanceof File) || !file.size) {
      return new Response('Fichier manquant', {
        status: 400,
      })
    }
    const fileType = Object.hasOwn(ALLOWED_TYPES, file.type) ? ALLOWED_TYPES[file.type] : null
    if (!fileType) {
      return new Response('Type de fichier non autorisé', { status: 415 })
    }
    if (file.size > MAX_SIZE) {
      return new Response('Fichier trop volumineux', {
        status: 413,
      })
    }
    // VERIFICATION DE L'EXISTENCE DE LA TACHE
    const [tache] = await sql`
      SELECT "idTache"
      FROM public.ttache
      WHERE "idTache" = ${idTache}
    `
    if (!tache) {
      return new Response('Tâche introuvable', {
        status: 404,
      })
    }
    // PREPARATION DU FICHIER
    const buffer = Buffer.from(await file.arrayBuffer())
    const publicId = `${cloudinaryFolder}/${randomUUID()}`
    // ENVOI VERS CLOUDINARY
    uploaded = await uploadFile(buffer, publicId, fileType)
    // GENERATION DE L'URL SIGNEE
    const signedUrl = cloudinary.url(uploaded.public_id, {
      resource_type: uploaded.resource_type,
      type: 'authenticated',
      format: uploaded.format,
      version: uploaded.version,
      secure: true,
      sign_url: true,
    })
    // ENREGISTREMENT DANS POSTGRESQL
    const [result] = await sql`
      INSERT INTO public.tfichier (
        nom,
        poids,
        public_id,
        format,
        mime_type,
        resource_type,
        url
      )
      VALUES (
        ${file.name},
        ${uploaded.bytes},
        ${uploaded.public_id},
        ${uploaded.format},
        ${file.type},
        ${uploaded.resource_type},
        ${signedUrl}
      )
      RETURNING *
    `
    return Response.json(result, {
      headers: {
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    // NETTOYAGE CLOUDINARY EN CAS D'ECHEC
    if (uploaded?.public_id) {
      try {
        await cloudinary.uploader.destroy(uploaded.public_id, {
          resource_type: uploaded.resource_type,
          type: 'authenticated',
          invalidate: true,
        })
      } catch {
        console.error('Echec nettoyage Cloudinary')
      }
    }
    console.error('Erreur upload fichier', error.code ?? error.http_code ?? error.name)
    return new Response('Erreur enregistrement fichier', { status: 500 })
  }
}
