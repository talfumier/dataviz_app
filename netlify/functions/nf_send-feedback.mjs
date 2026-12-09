export const config = {
  //limite de trois requêtes par minute par IP et domaine
  path: '/api/feedback', //point d'accès personnalisé remplace /netlify/functions/nf_send-feedback
  rateLimit: {
    action: 'rate_limit',
    windowLimit: 3,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
}

const SUBJECTS = ['Bug ou dysfonctionnement', 'Mise à jour carte', 'Autre']

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}
function hasForbiddenContent(value) {
  return (
    /<[^>]*>|[<>]|javascript\s*:|data\s*:\s*text\/html|onerror\s*=|onload\s*=/i.test(value) ||
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)
  )
}
function validateFeedback(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return 'Données invalides.'
  }
  if (!SUBJECTS.includes(data.subject)) {
    return 'Objet invalide.'
  }
  if (typeof data.email !== 'string') {
    return 'Adresse email invalide.'
  }
  const email = data.email.trim()
  if (
    email.length > 254 ||
    !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) ||
    hasForbiddenContent(email)
  ) {
    return 'Adresse email invalide.'
  }
  if (typeof data.description !== 'string') {
    return 'Description invalide.'
  }
  const description = data.description.trim()
  if (description.length < 10 || description.length > 3000 || hasForbiddenContent(description)) {
    return 'La description contient du contenu non autorisé ou sa longueur est invalide.'
  }
  return null
}
export default async function handler(request) {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Méthode non autorisée.' }, 405)
  }
  const origin = request.headers.get('origin')
  const expectedOrigin = new URL(request.url).origin
  if (origin !== expectedOrigin) {
    return jsonResponse({ error: 'Origine non autorisée.' }, 403)
  }
  const contentType = request.headers.get('content-type') || ''
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return jsonResponse({ error: 'Format non autorisé.' }, 415)
  }
  let data
  try {
    const raw = await request.text()
    if (raw.length > 8000) {
      return jsonResponse({ error: 'Requête trop volumineuse.' }, 413)
    }
    data = JSON.parse(raw)
  } catch {
    return jsonResponse({ error: 'JSON invalide.' }, 400)
  }
  // Un robot qui renseigne le champ invisible
  // ne déclenche aucun email.
  if (typeof data?.website === 'string' && data.website !== '') {
    return jsonResponse({ success: true })
  }
  const validationError = validateFeedback(data)
  if (validationError) {
    return jsonResponse({ error: validationError }, 400)
  }
  const apiKey = process.env.MAILJET_API_KEY
  const secretKey = process.env.MAILJET_SECRET_KEY
  const senderEmail = process.env.MAILJET_SENDER_EMAIL
  const adminEmail = process.env.FEEDBACK_ADMIN_EMAIL
  if (!apiKey || !secretKey || !senderEmail || !adminEmail) {
    console.error('Configuration Mailjet manquante.')
    return jsonResponse(
      {
        error: 'Le service de messagerie est temporairement indisponible.',
      },
      503,
    )
  }
  const email = data.email.trim()
  const description = data.description.trim()
  const subject = data.subject
  const messages = [
    {
      From: {
        Email: senderEmail,
        Name: 'DATAVIZ',
      },
      To: [
        {
          Email: adminEmail,
        },
      ],
      ReplyTo: {
        Email: email,
      },
      Subject: `[DATAVIZ] ${subject}`,
      TextPart: [
        'Nouveau retour utilisateur DATAVIZ',
        '',
        `Objet : ${subject}`,
        `Email : ${email}`,
        '',
        'Description :',
        description,
      ].join('\n'),
    },
    {
      From: {
        Email: senderEmail,
        Name: 'DATAVIZ',
      },
      To: [
        {
          Email: email,
        },
      ],
      Subject: '[DATAVIZ] Confirmation de réception',
      TextPart: [
        'Bonjour,',
        '',
        'Votre message a bien été transmis à l’équipe DATAVIZ.',
        '',
        `Objet : ${subject}`,
        '',
        'Votre message :',
        description,
        '',
        'Ceci est un accusé de réception automatique.',
        '',
        'L’équipe DATAVIZ',
      ].join('\n'),
    },
  ]
  try {
    const credentials = Buffer.from(`${apiKey}:${secretKey}`).toString('base64')
    const response = await fetch('https://api.mailjet.com/v3.1/send', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ Messages: messages }),
      signal: AbortSignal.timeout(12000),
    })
    if (!response.ok) {
      console.error('Mailjet HTTP status :', response.status)
      return jsonResponse(
        {
          error: 'L’envoi a échoué. Veuillez réessayer ultérieurement.',
        },
        502,
      )
    }
    const result = await response.json()
    const statuses = result.Messages?.map((item) => item.Status)
    if (statuses?.length !== 2 || statuses.some((status) => status !== 'success')) {
      console.error('Envoi Mailjet partiellement ou totalement refusé.', statuses)
      return jsonResponse(
        {
          error:
            'Au moins un des emails n’a pas été accepté par Mailjet. Contactez l’administrateur avant de renvoyer votre message.',
        },
        502,
      )
    }
    return jsonResponse({ success: true })
  } catch (error) {
    console.error('Erreur appel Mailjet :', error.message)
    return jsonResponse(
      {
        error: 'Le service de messagerie est temporairement indisponible.',
      },
      502,
    )
  }
}
