// Normalisation des recherches
export function normalize(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}
export function formatDate(value) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('fr-FR', {
    timeZone: 'Europe/Paris',
  })
}
export function openWindow(router, name, route) {
  //Separate browser window : name > window name, route={name:..., params:{....}}
  const page = window.open('', name)
  if (!page || page.closed) return
  if (page.location.href === 'about:blank') {
    page.location.href = router.resolve(route).href
  }
  page.focus()
}
