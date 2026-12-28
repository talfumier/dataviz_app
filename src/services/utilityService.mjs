// Normalisation des recherches
export function normalize(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}
// Format d'affichage des dates
export function formatDate(value) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('fr-FR', {
    timeZone: 'Europe/Paris',
  })
}
// Format de saisie des dates
export function formatDateInput(value) {
  if (!value) return ''
  return new Intl.DateTimeFormat('fr-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value))
}
export function randomInt(min, max) {
  //Separate browser window : name > window name, route={name:..., params:{....}}
  return Math.floor(Math.random() * (max - min + 1)) + min
}
export function isMobileDevice() {
  return window.matchMedia('(pointer: coarse) and (hover: none)').matches
}
export function openWindow(router, name, route = null) {
  // NAVIGATION SUR SMARTPHONE ET TABLETTE
  if (isMobileDevice()) {
    if (route) {
      router.push(route)
    }
    return null
  }
  // NAVIGATION MULTIFENETRE SUR ORDINATEUR
  const page = window.open('', name)
  if (!page || page.closed) return null
  if (route) {
    const url = new URL(router.resolve(route).href, window.location.origin).href
    if (page.location.href !== url) {
      page.location.href = url
    }
  }
  page.focus()
  return page
}
export function modifyError(error) {
  //Provide additional details on error message
  if (['Accès non autorisé'].includes(error)) return `${error} - authentification nécessaire`
}
