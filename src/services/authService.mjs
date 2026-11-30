const API_BASE = '/.netlify/functions'
//Netlify expose automatiquement les fonctions à travers une URL commençant par /.netlify/functions/.
// ex: http://localhost:8888/.netlify/functions/verify-otp
export async function verifyOtp(code) {
  const response = await fetch(`${API_BASE}/verify-otp`, {
    //see verify-otp.mjs (point d'accès personnalisé)
    //
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ code }),
  })
  if (!response.ok) {
    if (response.status === 429) {
      throw new Error('Trop de tentatives de connexion. Réessayez dans une minute.')
    }
    if (response.status === 409) {
      throw new Error('Ce code a déjà été utilisé. Attendez le suivant.')
    }
    if (response.status === 401) {
      throw new Error('Code TOTP incorrect ou expiré.')
    }
    throw new Error('Impossible de vérifier le code TOTP.')
  }
  return response.json()
}
export async function checkAuth() {
  const response = await fetch(`${API_BASE}/auth-status`, {
    credentials: 'same-origin',
    cache: 'no-store',
  })
  if (!response.ok) {
    throw new Error('Vérification de session impossible.')
  }
  const data = await response.json()
  return data.authenticated === true
}
