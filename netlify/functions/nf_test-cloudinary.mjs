import { cloudinary, cloudinaryFolder } from '../lib/nf_cloudinary.mjs'
import { nf_isAuthenticated } from '../lib/nf_utilities.mjs'

export default async (request) => {
  //Tester la connexion à Cloudinary
  if (request.method !== 'GET') {
    return new Response('Méthode non autorisée', { status: 405 })
  }
  try {
    const { authenticated, role } = nf_isAuthenticated(request)
    if (!authenticated || role !== 'admin') {
      return new Response('Accès non autorisé', { status: 403 })
    }
    const result = await cloudinary.api.ping()
    return Response.json(
      {
        status: result.status,
        folder: cloudinaryFolder,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      },
    )
  } catch (error) {
    console.error('Erreur Cloudinary', error.http_code ?? error.name)
    return new Response('Erreur de connexion Cloudinary', {
      status: 500,
    })
  }
}
