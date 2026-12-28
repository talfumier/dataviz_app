import { sql } from '../lib/nf_database.mjs'
import { cloudinary } from '../lib/nf_cloudinary.mjs'
import { nf_isAuthenticated } from '../lib/nf_utilities.mjs'

export default async (request) => {
  if (request.method !== 'GET') {
    return new Response('Méthode non autorisée', { status: 405 })
  }
  try {
    // AUTHENTIFICATION
    const { authenticated, role } = nf_isAuthenticated(request)
    if (!authenticated || !['admin', 'private'].includes(role)) {
      return new Response('Accès non autorisé', { status: 403 })
    }
    // IDENTIFIANT DU FICHIER
    const url = new URL(request.url)
    const idFichier = Number(url.searchParams.get('idFichier'))
    if (!Number.isInteger(idFichier) || idFichier <= 0 || idFichier > 2147483647) {
      return new Response('Identifiant fichier non valide', {
        status: 400,
      })
    }
    // RECUPERATION DES METADONNEES
    const [fichier] = await sql`
      SELECT *
      FROM public.tfichier
      WHERE "idFichier" = ${idFichier}
    `
    if (!fichier) {
      return new Response('Fichier introuvable', {
        status: 404,
      })
    }
    // GENERATION DE L'URL TEMPORAIRE
    const cloudinaryUrl = cloudinary.utils.private_download_url(fichier.public_id, fichier.format, {
      resource_type: fichier.resource_type,
      type: 'authenticated',
      expires_at: Math.floor(Date.now() / 1000) + 60,
      attachment: false,
    })
    // RECUPERATION DU FICHIER
    const response = await fetch(cloudinaryUrl)
    if (!response.ok) {
      console.error('Erreur lecture Cloudinary', response.status)
      return new Response('Fichier indisponible', {
        status: 502,
      })
    }
    const buffer = await response.arrayBuffer()
    // RETOUR DU FICHIER
    return new Response(buffer, {
      headers: {
        'Content-Type': fichier.mime_type,
        'Content-Length': String(buffer.byteLength),
        'Content-Disposition': 'inline',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    console.error('Erreur consultation fichier', error.code ?? error.name)
    return new Response('Erreur consultation fichier', {
      status: 500,
    })
  }
}
