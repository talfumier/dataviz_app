import { getStore } from '@netlify/blobs'
import {
  nf_verifyTotp,
  nf_createSession,
  nf_sessionCookie,
  nf_isSameOrigin,
  nf_cleanupOTP,
  nf_getSessionExpiration,
} from '../lib/nf_utilities.mjs'
export const config = {
  // Utilisé par netlify functions pour limiter le nombre de tentatives de connexion
  rateLimit: {
    path: '/.netlify/functions/nf_verify-otp',
    action: 'rate_limit',
    windowLimit: 5,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
}
// Cette fonction vérifie le code TOTP, assure la consommation atomique
// du créneau et transmet un cookie de session dont la durée de validité
// dépend du rôle, ainsi que sa date d'expiration.
export default async (request) => {
  if (request.method !== 'POST') {
    return new Response('Méthode non autorisée', {
      status: 405,
    })
  }
  if (!nf_isSameOrigin(request)) {
    return new Response('Origine non autorisée', {
      status: 403,
    })
  }
  try {
    const { code, role } = await request.json()
    if (!['admin', 'private'].includes(role)) {
      return new Response('Rôle non valide', {
        status: 400,
      })
    }
    const timeStep = nf_verifyTotp(role, code)
    if (timeStep === null) {
      return new Response('Code TOTP invalide', {
        status: 401,
      })
    }
    const session = nf_createSession(role)
    const expiresAt = nf_getSessionExpiration(session)
    const store = getStore({
      name: 'dataviz',
      region: 'eu-central-1',
    })
    // Création atomique : un créneau ne peut être consommé qu'une seule fois (une seule session possible par code totp).
    // Ex: 2 admin générent un code totp dans le même laps de temps (les 2 codes sont identiques) >>> une seule session sera créée
    const result = await store.set(`auth/used-totp/${timeStep}`, 'used', { onlyIfNew: true })
    if (result.modified !== true) {
      return new Response('Code TOTP déjà utilisé', {
        status: 409,
      })
    }
    // Nettoyage des anciennes clés TOTP (>= 48 h)
    try {
      const deleted = await nf_cleanupOTP(store)
      console.info(`Nettoyage TOTP : ${deleted} clé(s) supprimée(s)`)
    } catch (error) {
      console.error('Erreur nettoyage OTP :', error.message)
    }
    return Response.json(
      { authenticated: true, role, expiresAt },
      {
        headers: {
          'Set-Cookie': nf_sessionCookie(role, request, session),
          'Cache-Control': 'no-store',
        },
      },
    )
  } catch (error) {
    console.error('Erreur authentification :', error.message)
    return new Response('Authentification impossible', {
      status: 500,
    })
  }
}
