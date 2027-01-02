const URL = '/.netlify/functions/nf_connexion'
const DISCOVERY_DELAY = 400

let channel = null
let windowId = null
let connexion = null
let connexionRole = null
let discoveryTimer = null
let discovering = false
let ready = false
let syncing = false
let syncPending = false

const windows = new Map()
// APPEL DE LA NETLIFY FUNCTION
async function requestConnexion(data) {
  const response = await fetch(URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
    keepalive: true,
  })
  if (!response.ok) {
    throw new Error(await response.text())
  }
  return await response.json()
}
// CREATION D'UNE CONNEXION
async function startConnexion() {
  const result = await requestConnexion({
    action: 'start',
  })
  return {
    idConnexion: result.idConnexion,
    role: result.role,
  }
}
// CLOTURE D'UNE CONNEXION
async function endConnexion(idConnexion) {
  await requestConnexion({
    action: 'end',
    idConnexion,
  })
}
// NOTIFICATION DES AUTRES FENETRES
function notify(type, data = {}) {
  channel?.postMessage({
    type,
    windowId,
    ...data,
  })
}
// DETERMINATION DE LA FENETRE RESPONSABLE
function isLeader() {
  return [...windows.keys(), windowId].sort()[0] === windowId
}
// SYNCHRONISATION DE LA CONNEXION
async function reconcileConnexion() {
  if (!channel || discovering || !ready || !isLeader()) return
  if (syncing) {
    syncPending = true
    return
  }
  syncing = true
  try {
    // CONSERVATION DE LA CONNEXION EXISTANTE
    if (connexion?.role === connexionRole) return
    // ATTENTE DE L'AUTHENTIFICATION
    if (!connexionRole && connexion?.role === 'public') return
    // CLOTURE DE L'ANCIENNE CONNEXION
    if (connexion) {
      await endConnexion(connexion.idConnexion)
      connexion = null
      notify('connexion-updated', {
        connexion,
      })
    }
    // CREATION DE LA NOUVELLE CONNEXION
    if (connexionRole && channel) {
      connexion = await startConnexion()
      notify('connexion-updated', {
        connexion,
      })
    }
  } catch (error) {
    console.error('Erreur suivi des connexions :', error)
  } finally {
    syncing = false
    if (syncPending) {
      syncPending = false
      reconcileConnexion()
    }
  }
}
// INITIALISATION DE LA FENETRE
export function initConnexion() {
  if (channel) return
  windowId = `${String(Date.now()).padStart(13, '0')}-${crypto.randomUUID()}`
  discovering = true
  channel = new BroadcastChannel('dataviz-connexion')
  channel.onmessage = (event) => {
    const data = event.data
    if (!data || data.windowId === windowId) return
    switch (data.type) {
      // NOUVELLE FENETRE
      case 'window-opened':
        windows.set(data.windowId, true)
        notify('window-status', {
          target: data.windowId,
          connexion,
        })
        break
      // REPONSE D'UNE FENETRE EXISTANTE
      case 'window-status':
        if (data.target !== windowId) return
        windows.set(data.windowId, true)
        if (discovering && data.connexion) {
          connexion = data.connexion
        }
        break
      // MODIFICATION DE LA CONNEXION
      case 'connexion-updated':
        windows.set(data.windowId, true)
        connexion = data.connexion
        break
      // FERMETURE D'UNE FENETRE
      case 'window-closed':
        windows.delete(data.windowId)
        reconcileConnexion()
        break
    }
  }
  // RECHERCHE DES FENETRES DEJA OUVERTES
  notify('window-opened')
  discoveryTimer = setTimeout(() => {
    discovering = false
    discoveryTimer = null
    reconcileConnexion()
  }, DISCOVERY_DELAY)
}
// SYNCHRONISATION AVEC L'AUTHENTIFICATION
export function syncConnexion(newRole) {
  connexionRole = newRole
  ready = true

  reconcileConnexion()
}
// FERMETURE DE LA FENETRE
export function closeConnexion() {
  if (!channel) return
  if (discoveryTimer !== null) {
    clearTimeout(discoveryTimer)
    discoveryTimer = null
  }
  // DERNIERE FENETRE CONNUE
  if (!windows.size && connexion) {
    const data = new Blob(
      [
        JSON.stringify({
          action: 'end',
          idConnexion: connexion.idConnexion,
        }),
      ],
      { type: 'application/json' },
    )
    const queued = navigator.sendBeacon(URL, data)
    if (!queued) {
      endConnexion(connexion.idConnexion).catch((error) => {
        console.error('Erreur clôture connexion :', error)
      })
    }
  }
  // NOTIFICATION DES AUTRES FENETRES
  notify('window-closed')
  channel.close()
  channel = null
  connexion = null
  connexionRole = null
  ready = false
  discovering = false
  windows.clear()
}
