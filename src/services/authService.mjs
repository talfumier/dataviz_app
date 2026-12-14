const API_BASE = '/.netlify/functions'
//Netlify expose automatiquement les fonctions à travers une URL commençant par /.netlify/functions/.
// ex: http://localhost:8888/.netlify/functions/nf_verify-otp
export async function verifyOtp(role, code) {
  const response = await fetch(`${API_BASE}/nf_verify-otp`, {
    //see nf_verify-otp.mjs (point d'accès personnalisé)
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ role, code }),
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
  //session is not expired
  const response = await fetch(`${API_BASE}/nf_auth-status`, {
    credentials: 'same-origin',
    cache: 'no-store',
  })
  if (!response.ok) {
    throw new Error('Vérification de session impossible.')
  }
  return response.json()
}
