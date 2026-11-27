// Ce module assure le calcul et la vérification des codes, la signature des sessions ainsi que leur expiration.
// Une session valide est vérifiable sans base de données supplémentaire.
import { createHmac, timingSafeEqual } from 'node:crypto'

const SESSION_DURATION = 30 * 60 // 30 minutes
const TOTP_PERIOD = 30

function getSessionSecret() {
  const secret = process.env.DATAVIZ_SESSION_SECRET
  if (!secret || secret.length < 32) {
    throw new Error('DATAVIZ_SESSION_SECRET invalide')
  }
  return secret
}
function decodeBase32(value) {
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
function generateTotp(secret, timeStep) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(timeStep))
  const hash = createHmac('sha1', decodeBase32(secret)).update(counter).digest()
  const offset = hash[hash.length - 1] & 0x0f
  const number = (hash.readUInt32BE(offset) & 0x7fffffff) % 1000000
  return String(number).padStart(6, '0')
}
export function verifyTotp(code) {
  const secret = process.env.DATAVIZ_TOTP_SECRET
  if (!secret) {
    throw new Error('DATAVIZ_TOTP_SECRET manquant')
  }
  if (!/^\d{6}$/.test(code)) {
    return null
  }
  const currentStep = Math.floor(Date.now() / 1000 / TOTP_PERIOD)
  // Tolérance de ±30 secondes
  for (const offset of [0, -1, 1]) {
    const timeStep = currentStep + offset
    const expected = generateTotp(secret, timeStep)
    if (timingSafeEqual(Buffer.from(code), Buffer.from(expected))) {
      return timeStep
    }
  }
  return null
}
function sign(payload) {
  return createHmac('sha256', getSessionSecret()).update(payload).digest('base64url')
}
export function createSession() {
  const payload = Buffer.from(
    JSON.stringify({
      exp: Math.floor(Date.now() / 1000) + SESSION_DURATION,
    }),
  ).toString('base64url')
  return `${payload}.${sign(payload)}`
}
export function isAuthenticated(request) {
  const cookie = request.headers.get('cookie') || ''
  const session = cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('dataviz_session='))
  if (!session) return false
  const token = session.slice('dataviz_session='.length)
  const parts = token.split('.')
  if (parts.length !== 2) return false

  const [payload, signature] = parts
  const expected = sign(payload)

  const receivedBuffer = Buffer.from(signature)
  const expectedBuffer = Buffer.from(expected)
  if (
    receivedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(receivedBuffer, expectedBuffer)
  ) {
    return false
  }
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    return Number.isSafeInteger(data.exp) && data.exp > Math.floor(Date.now() / 1000)
  } catch {
    return false
  }
}
export function sessionCookie(request, token) {
  const secure = new URL(request.url).protocol === 'https:'
  return [
    `dataviz_session=${token}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${SESSION_DURATION}`,
    ...(secure ? ['Secure'] : []),
  ].join('; ')
}
export function clearSessionCookie(request) {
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
export function isSameOrigin(request) {
  const origin = request.headers.get('origin')
  return origin === new URL(request.url).origin
}
