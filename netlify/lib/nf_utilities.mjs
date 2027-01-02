// Ce module assure le calcul et la vérification des codes, la signature des sessions ainsi que leur expiration.
// Une session valide est vérifiable sans base de données supplémentaire.
import { createHmac, timingSafeEqual } from 'node:crypto'

const TOTP_PERIOD = 30

function nf_getSessionSecret() {
  const secret = process.env.SESSION_SECRET
  if (!secret || secret.length < 32) {
    throw new Error('SESSION_SECRET invalide')
  }
  return secret
}
function nf_decodeBase32(value) {
  //decode from base32 to bytes
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567' //alphabet Base32 (32 caracters)
  const clean = value.toUpperCase().replace(/=+$/, '')
  if (!/^[A-Z2-7]+$/.test(clean)) {
    throw new Error('Secret TOTP Base32 invalide')
  }
  const bytes = []
  let buffer = 0
  let bits = 0
  for (const char of clean) {
    buffer = (buffer << 5) | alphabet.indexOf(char)
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >> bits) & 255)
      buffer &= (1 << bits) - 1
    }
  }
  return Buffer.from(bytes)
}
function nf_generateTotp(secret, timeStep) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(timeStep))
  const hash = createHmac('sha1', nf_decodeBase32(secret)).update(counter).digest()
  const offset = hash[hash.length - 1] & 0x0f
  const number = (hash.readUInt32BE(offset) & 0x7fffffff) % 1000000
  return String(number).padStart(6, '0')
}
export function nf_verifyTotp(role, code) {
  const secret = role === 'admin' ? process.env.ADMIN_TOTP_SECRET : process.env.PRIVATE_TOTP_SECRET
  if (!secret) {
    throw new Error(
      role === 'admin' ? 'ADMIN_TOTP_SECRET manquant' : 'PRIVATE_TOTP_SECRET manquant',
    )
  }
  if (!/^\d{6}$/.test(code)) {
    return null
  }
  const currentStep = Math.floor(Date.now() / 1000 / TOTP_PERIOD)
  // Tolérance de ±30 secondes
  for (const offset of [0, -1, 1]) {
    const timeStep = currentStep + offset
    const expected = nf_generateTotp(secret, timeStep)
    if (timingSafeEqual(Buffer.from(code), Buffer.from(expected))) {
      return timeStep
    }
  }
  return null
}
function nf_sign(payload) {
  return createHmac('sha256', nf_getSessionSecret()).update(payload).digest('base64url')
}
export function nf_createSession(role) {
  const payload = Buffer.from(
    JSON.stringify({
      role,
      exp:
        Math.floor(Date.now() / 1000) +
        60 *
          (role === 'admin'
            ? process.env.ADMIN_SESSION_DURATION
            : process.env.PRIVATE_SESSION_DURATION),
    }),
  ).toString('base64url')
  return `${payload}.${nf_sign(payload)}`
}
export function nf_getSession(request) {
  const cookie = request.headers.get('cookie') || ''
  const session = cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('dataviz_session='))
  if (!session) return null
  const token = session.slice('dataviz_session='.length)
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [payload, signature] = parts
  const expected = nf_sign(payload)
  const receivedBuffer = Buffer.from(signature)
  const expectedBuffer = Buffer.from(expected)
  if (
    receivedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(receivedBuffer, expectedBuffer)
  ) {
    return null
  }
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    // Vérification de l'expiration
    if (!Number.isSafeInteger(data.exp) || data.exp <= Math.floor(Date.now() / 1000)) {
      return null
    }
    // Vérification du rôle
    if (!['admin', 'private'].includes(data.role)) {
      return null
    }
    return data
  } catch {
    return null
  }
}
export function nf_isAuthenticated(request) {
  const result = nf_getSession(request)
  return {
    authenticated: result !== null,
    role: result?.role ?? null,
    expiresAt: result ? result.exp * 1000 : null,
  }
}
export function nf_sessionCookie(role, request, token) {
  const secure = new URL(request.url).protocol === 'https:'
  return [
    `dataviz_session=${token}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${
      60 *
      (role === 'admin' ? process.env.ADMIN_SESSION_DURATION : process.env.PRIVATE_SESSION_DURATION)
    }`,
    ...(secure ? ['Secure'] : []),
  ].join('; ')
}
export function nf_getSessionExpiration(token) {
  const [payload] = token.split('.')

  const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))

  return data.exp * 1000
}
export function nf_clearSessionCookie(request) {
  const secure = new URL(request.url).protocol === 'https:'
  return [
    'dataviz_session=',
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    'Max-Age=0',
    ...(secure ? ['Secure'] : []),
  ].join('; ')
}
// À utiliser pour les requêtes qui modifient des données
export function nf_isSameOrigin(request) {
  const origin = request.headers.get('origin')
  return origin === new URL(request.url).origin
}
export async function nf_cleanupOTP(store) {
  const minTimeStep = Math.floor(Date.now() / 30000) - 5760 //5760 = 48heures * 3600 / 30s
  const { blobs } = await store.list({
    prefix: 'auth/used-totp/',
  })
  let deleted = 0
  for (const blob of blobs) {
    const match = blob.key.match(/\/(\d+)$/)
    if (!match) continue
    const timeStep = Number(match[1])
    if (timeStep <= minTimeStep) {
      await store.delete(blob.key)
      deleted++
    }
  }
  return deleted
}
export function validId(value) {
  return Number.isInteger(value) && value > 0 && value <= 2147483647
}
