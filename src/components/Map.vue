<script setup>
  import {
    inject,
    ref,
    computed,
    watch,
    onMounted,
    onUnmounted,
    createApp
  } from 'vue'
  import {useRouter } from 'vue-router'
  import L from 'leaflet'
  import 'leaflet/dist/leaflet.css'
  import markerIcon from 'leaflet/dist/images/marker-icon.png'
  import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
  import markerShadow from 'leaflet/dist/images/marker-shadow.png'
  import SidePanel from './SidePanel.vue'
  import MarkerPopup from './MarkerPopup.vue'
  import { loadData } from '../services/poiService.mjs'
  import { normalize,openWindow } from '../services/utilityService.mjs'
  import Header from './Header.vue'
  import LoadingErrorDialog from './LoadingErrorDialog.vue'

  const {
  authenticated,
  role,
  url_role,
  checkingAuth,
  canAccess
  } = inject('auth')
  const privateAccess = computed(() =>
    url_role.value === 'private' &&
    authenticated.value &&
    !checkingAuth.value &&
    ['admin', 'private'].includes(role.value)
  )

  const router=useRouter()
    
  const defaultIcon = L.icon({
    iconUrl: markerIcon,
    iconRetinaUrl: markerIcon2x,
    shadowUrl: markerShadow,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41],
  })
  const mapContainer = ref(null)
  let map = null
  let markersLayer = null
  const pois=ref([])
  const maj=ref(null)
  const search = ref('')
  const type = ref('')
  const status=ref('')
  const owner=ref('')
  const loading = ref(false)
  const error = ref('')

  const types = computed(() => {
    const values = new Set(
      pois.value.map(poi => poi.type).filter(value => value && privateAccess.value?true:normalize(value) !== 'parties communes')
    )
    return [
      { value: '', label: 'Tous les types' },
      ...Array.from(values).sort().map(value => ({
        value,
        label: value,
      })),
    ]
  }) 
   const statuses = computed(() => {
    const values = new Set(
      pois.value.map(poi => poi.statut_loc).filter(Boolean)
    )
    return [
      { value: '', label: 'Tous les statuts' },
      ...Array.from(values).sort().map(value => ({
        value,
        label: value,
      })),
    ]
  })  
  const owners = computed(() => {
    const values = new Set(
      pois.value.map(poi => poi.typeProp).filter(Boolean)
    )
    return [
      { value: '', label: 'Tous les types' },
      ...Array.from(values).sort().map(value => ({
        value,
        label: value,
      })),
    ]
  })  
  const filteredPois = computed(() => {
    const keys = normalize(search.value ?? '')     //comma separated string
    .split(',')
    .map(word => word.trim())
    .filter(Boolean)
    return pois.value.filter(poi => {
      // Filtre par mots clés
      const searchableText = normalize([
        poi.id,
        poi.id_famille,
        poi.adresse,
        poi.codePostal,
        poi.commune,
      ]
        .concat(
          privateAccess.value
            ? [poi.nom_famille, poi.tel_famille]
            : []
        )
        .map(value => String(value ?? ''))
        .join(' '))
      const matchSearch =
        !keys.length || keys.some(key => searchableText.includes(key))
      // Filtre par type
      const matchType =
        !type.value || (poi.type === type.value)  // && privateAccess.value?true:normalize(poi.type)!=='parties communes') 
      // Filtre par statut
      const matchStatus =
        !status.value || poi.statut_loc === status.value
      // Filtre par type de propriétaire
      const matchOwner =
        !owner.value || poi.typeProp === owner.value
      return matchSearch && matchType && matchStatus && matchOwner
    })
  })
  watch(filteredPois, () => {
    displayMarkers()
  })  
  onMounted(() => {      
    document.title = 'HHSG - Carte des logements'
    window.name = 'dataviz-carte'
    // Créer la carte, initialement centrée sur Toulouse
    map = L.map(mapContainer.value).setView(
      [43.6045, 1.444],
      11
    )
    // Fond OpenStreetMap classique
    const osmLayer = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
      }
    )
    // Fond satellite
    const satelliteLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution:
          'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community'
      }
    )
    // Fond topographique
    const topoLayer = L.tileLayer(
      'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 17,
        attribution:
          '&copy; OpenStreetMap contributors, SRTM | &copy; OpenTopoMap (CC-BY-SA)'
      }
    )
    // Fond par défaut
    osmLayer.addTo(map)
    // Sélecteur de fonds de carte
    L.control.layers(
      {
        'OpenStreetMap': osmLayer,
        'Satellite': satelliteLayer,
        'Topographique': topoLayer
      },
      null,
      {
        position: 'topright',
        collapsed: false
      }
    ).addTo(map)
    // Bouton refresh données carte
    addRefreshControl(map)
    // Couche contenant les marqueurs
    markersLayer = L.layerGroup().addTo(map)
    // full screen
    addFullscreenControl()
    document.addEventListener(
      'fullscreenchange',
      handleFullscreenChange
    )
    watch(
      [canAccess, url_role],
      ([access]) => {
        // Invalider les requêtes précédentes
        requestId++
        loading.value = false

        pois.value = []
        maj.value = null
        error.value = ''

        if (access) {
          updateMap()
        }
      },
      { immediate: true }
    )
  })
  onUnmounted(() => {
    requestId++
    if (map) {
      map.remove()
      map = null
      markersLayer = null
    }
    document.removeEventListener(
      'fullscreenchange',
      handleFullscreenChange
    )
  })
  let requestId = 0
  async function updateMap() {
    if (!canAccess.value || loading.value) return
    const currentRequest = ++requestId
    const requestedRole = url_role.value
    loading.value = true
    error.value = ''
    try {
      const result = await loadData(requestedRole)
      // Ignorer une réponse devenue obsolète
      if (
        currentRequest !== requestId ||
        !canAccess.value ||
        requestedRole !== url_role.value
      ) return
      if (result.error) {
        error.value = result.error
      } else {
        pois.value = result.data
        maj.value = result.maj
      }
    } catch (err) {
      if (currentRequest === requestId && canAccess.value) {
        error.value = err.message
      }
    } finally {
      if (currentRequest === requestId) {
        loading.value = false
      }
    }
  }
  // poi grouping
  function groupPoisByAddress(poisList) {
    const groups = new Map()
    for (const poi of poisList) {
      // Identifiant d'adresse : adresse + code postal + commune
      const address = normalize(poi.adresse)
      const postal = normalize(poi.codePostal)
      const commune = normalize(poi.commune)
      // Si l'adresse est absente, utiliser les coordonnées
      const key = address
        ? `${address}|${postal}|${commune}`
        : `${poi.latitude.toFixed(5)}|${poi.longitude.toFixed(5)}`
      if (!groups.has(key)) {
        groups.set(key, {
          latitude: poi.latitude,
          longitude: poi.longitude,
          adresse: poi.adresse,
          codePostal: poi.codePostal,
          commune: poi.commune,
          pinned:false,
          appartements: [],
        })
      }
      groups.get(key).appartements.push(poi)
    }
    return Array.from(groups.values())
  }  
  // group pop-up
  function createGroupPopup(group, marker) {
    const container = document.createElement('div')
    const popupApp = createApp(MarkerPopup, {
      group,
      tvx: privateAccess.value
    })
    popupApp.mount(container)
    marker.once('popupclose', () => {
      popupApp.unmount()
    })
    return container
  }  
  function displayMarkers() {
    if (!map || !markersLayer) return
    // Supprimer les anciens marqueurs
    markersLayer.clearLayers()
    // Regrouper les POI filtrés par adresse
    const groups = groupPoisByAddress(filteredPois.value)
    const bounds = []
    for (const group of groups) {
      const position = [
        group.latitude,
        group.longitude,
      ]
      const count = group.appartements.filter(
        item => !item.id.startsWith('MIG_')
      ).length
      // Icône standard pour un seul POI,
      // icône numérotée pour plusieurs appartements.
      const icon = count === 1
        ? defaultIcon
        : L.divIcon({
            className: 'poi-count-icon',
            html: `<span>${count}</span>`,
            iconSize: [38, 38],
            iconAnchor: [19, 19],
            popupAnchor: [0, -20],
          })
      const marker = L.marker(position, { icon })
      marker.bindPopup(() => createGroupPopup(group, marker), {
        autoClose: false,
        closeOnClick: false,
        closeOnEscapeKey: false,
        autoPan: false,
      })
      // Survol : affichage temporaire
      marker.on('mouseover', () => {      
        if (!group.pinned) {
          marker.openPopup()
        }
      })
      // Clic : rendre la popup permanente
      marker.on('click', () => 
      {  
        group.pinned = true        
        marker.openPopup()  
      })
      // Sortie du marqueur : fermer sauf si épinglé
      marker.on('mouseout', () => {
        if (!group.pinned) {
          marker.closePopup()
        }
      })
      // Fermeture : désépingler
      marker.on('popupclose', () => {
        group.pinned = false
      })
      marker.addTo(markersLayer)
      bounds.push(position)
    }
    // Ajuster le zoom selon les adresses visibles
    if (bounds.length > 0) {
      map.fitBounds(bounds, {
        padding: [30, 30],
        maxZoom: 15,
      })
    }
  }
  // full screen
  function addFullscreenControl() {
    const FullscreenControl = L.Control.extend({
      options: {
        position: 'topleft'
      },
      onAdd() {
        const button = L.DomUtil.create(
          'button',
          'leaflet-fullscreen-button'
        )
        button.type = 'button'
        function updateButton() {
          const isFullscreen =
            document.fullscreenElement === mapContainer.value
          button.innerHTML = isFullscreen
            ? `<svg xmlns="http://www.w3.org/2000/svg"
                width="20" height="20" viewBox="0 0 24 24"
                fill="none" stroke="currentColor"
                stroke-width="2" stroke-linecap="round"
                stroke-linejoin="round">
                <path d="M8 3v5H3M21 8h-5V3M3 16h5v5M16 21v-5h5"/>
              </svg>`
            : '⛶'
          button.title = isFullscreen
            ? 'Quitter le plein écran'
            : 'Afficher la carte en plein écran'
        }
        updateButton()
        L.DomEvent.disableClickPropagation(button)
        L.DomEvent.disableScrollPropagation(button)
        L.DomEvent.on(button, 'click', async () => {
          try {
            if (document.fullscreenElement === mapContainer.value) {
              await document.exitFullscreen()
            } else {
              await mapContainer.value.requestFullscreen()
            }
          } catch (error) {
            console.error('Erreur plein écran :', error)
          }
        })
        L.DomEvent.on(
          document,
          'fullscreenchange',
          updateButton
        )
        return button
      },
      onRemove() {
        L.DomEvent.off(
          document,
          'fullscreenchange'
        )
      }
    })
    new FullscreenControl().addTo(map)
  }
  function handleFullscreenChange() {
    requestAnimationFrame(() => {
      map?.invalidateSize()
    })
  }
  //refresh button
  function addRefreshControl(map) {
    const refreshControl = L.control({
      position: 'topright',
    })
    refreshControl.onAdd = function () {
      const container = L.DomUtil.create(
        'div',
        'leaflet-bar leaflet-control',
      )
      const button = L.DomUtil.create(
        'button',
        'map-refresh-btn',
        container,
      )
      button.type = 'button'
      button.title = 'Actualiser les données de la carte'
      button.innerHTML = `
        <span class="material-icons">refresh</span>
      `
      L.DomEvent.disableClickPropagation(container)
      L.DomEvent.disableScrollPropagation(container)
      L.DomEvent.on(button, 'click', async () => {
        button.disabled = true
        button.classList.add('refreshing')
        try {
          await updateMap()
        } finally {
          button.disabled = false
          button.classList.remove('refreshing')
        }
      })
      return container
    }
    refreshControl.addTo(map)
  }
</script>

<template>
  <div class="map-page">
    <Header
      h1="HHSG - Parc de logements"
    >     
      <template #source >
        <p v-if="maj && (url_role==='public' || (url_role==='private' && authenticated))"
          class="source"
        >
          <strong> Source : </strong>données ISIS - {{maj.date_source}}
        </p>
      </template> 
      <template #navigation>
        <button v-if="authenticated && (role==='admin' || role==='private')"
          class="btn btn-primary "
          @click="openWindow(router,'dataviz-travaux',{name:'travaux'})"
        >
          <span class="material-icons">arrow_forward</span>
          <span class="btn-label">Accès travaux</span>
        </button>
        <RouterLink v-if="authenticated && role==='admin'" to="/import" class="btn btn-primary">
          <span class="material-icons ">upload_file</span>
          <span class="btn-label">Import des données</span>
        </RouterLink>
      </template>
    </Header>  
      <main class="map-layout ">
      <aside class="side-panel">
        <SidePanel
          v-model:search="search"
          v-model:type="type"
          v-model:status="status"
          v-model:owner="owner"
          :types
          :owners
          :statuses
          :n="filteredPois.filter(
            item => !item.id.startsWith('MIG_')
          ).length"
          :N="pois.filter(
            item => !item.id.startsWith('MIG_')
          ).length"
          :role="url_role"
          :loading
        >
        </SidePanel>
      </aside>  
      <section class="map-container">
        <div
          ref="mapContainer"
          class="leaflet-map"
        ></div>
        <LoadingErrorDialog v-if="loading"
          message="Chargement des POI ..."
        ></LoadingErrorDialog>
        <LoadingErrorDialog v-if="error"
          :message="error"
          type="error"
        ></LoadingErrorDialog>
      </section>
    </main>
  </div>
</template>

<style scoped>
  /* =========================================
    PAGE PRINCIPALE
  ========================================= */
  .map-page {
    width: 100%;
    height: 100dvh;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    padding:0 10px 10px;
  }
  p.source {
    margin: 0;
    color: #718096;
    font-weight: 400;
    /* font-size managed in Header */ 
    text-align: center;
    font-style: italic;
  }
  span.material-icons {
    font-size: 2.5rem;
  }
  /* .buttons {
    display:flex;
    justify-content: end;
    align-items: center;
    gap: 15px;
  }  */
  /* =========================================
    ORGANISATION CARTE + FILTRES + FEEDBACK
  ========================================= */
  .map-layout {
    display: grid;
    grid-template-columns: 300px minmax(0, 1fr);
    gap: 20px;
    flex: 1;
    min-height: 0;
  }  
  aside {
    position: relative;
  }
  /* =========================================
    CONTENEUR LEAFLET
  ========================================= */
  .map-container {
    position: relative;
    min-width: 0;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    background: #eaf0ed;
    border: 1px solid #e3e8ee;
    border-radius: 12px;
    box-sizing: border-box;
  }
  .leaflet-map {
    width: 100%;
    height: 100%;
    min-height: 0;
    z-index: 0;
  } 
   /* =========================================
   SIDE PANEL
  ========================================= */
  .side-panel {
    min-height: 0;
    overflow-y: auto;
    padding: 22px;
    background: var(--beige);
    border: 1px solid #e3e8ee;
    border-radius: 12px;
    box-sizing: border-box;
  }
  /* =========================================
    MARQUEURS LEAFLET NUMÉROTÉS
  ========================================= */
  :deep(.poi-count-icon) {
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: #2a81cb; /* Bleu Leaflet */
    color: white;
    border: 3px solid white;
    border-radius: 50%;
    box-shadow: 0 2px 8px #00000040;
    font-weight: 700;
    font-size: 1.5rem;
    box-sizing: border-box;
  }
  :deep(.poi-count-icon span) {
    line-height: 1;
  }  
  /* =========================================
    SELECTEUR DE FONDS
  ========================================= */
  :deep(.leaflet-control-layers-toggle),
  :deep(.leaflet-control-layers label),
  :deep(.leaflet-control-layers input) {
    font-size: 1.3rem;
    cursor: pointer;
  }   
  /* =========================================
    BOUTON DE REFRESH
  ========================================= */
  :deep(.map-refresh-btn) {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: none;
    background: white;
    color: var(--blue);
    cursor: pointer;
  }

  :deep(.map-refresh-btn:hover) {
    background: #f4f4f4;
  }

  :deep(.map-refresh-btn .material-icons) {
    font-size: 2.2rem;
  }

  :deep(.map-refresh-btn:disabled) {
    cursor: wait;
    opacity: 0.6;
  }

  :deep(.map-refresh-btn.refreshing .material-icons) {
    animation: map-refresh-spin 1s linear infinite;
  }

  @keyframes map-refresh-spin {
    from {
      transform: rotate(0deg);
    }

    to {
      transform: rotate(360deg);
    }
  }
  /* =========================================
    PLEIN ECRAN
  ========================================= */
  :deep(.leaflet-fullscreen-button) {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    background: white;
    color: #333;
    border: 2px solid rgba(0, 0, 0, 0.2);
    border-radius: 4px;
    font-size: 2.4rem;
    font-weight: 400;
    cursor: pointer;
  }
  :deep(.leaflet-fullscreen-button:hover) {
    background: #f4f4f4;
  }
  .leaflet-map:fullscreen {
    width: 100vw;
    height: 100vh;
    border-radius: 0;
  }
  /* =========================================
    RESPONSIVE TABLETTE
  ========================================= */
  @media (max-width: 1024px) {
    .map-layout {
      grid-template-columns: 250px minmax(0, 1fr);
      gap: 14px;
    }
    .side-panel {
      padding: 18px;
    }
  }
  /* =========================================
    RESPONSIVE MOBILE
  ========================================= */
  @media (max-width: 768px) {
    .map-page {
      height: auto;
      min-height: 100dvh;
    }
    .map-layout {
      display: flex;
      flex-direction: column;
      gap: 14px;
      flex: none;
    }
    .side-panel {
      min-height: auto;
      overflow: visible;
      padding: 18px;
    }
    .side-panel h2 {
      margin-bottom: 16px;
    }
    .map-container {
      height: 65dvh;
      min-height: 400px;
      flex: none;
    }
    .leaflet-map {
      height: 100%;
      min-height: 400px;
    }
    :deep(.poi-group-popup) {
      min-width: 180px;
      max-width: 260px;
    }
    :deep(.poi-scroll-list) {
      max-height: 220px;
    }
  }
  /* =========================================
    PETITS ÉCRANS
  ========================================= */
  @media (max-width: 420px) {
    .side-panel {
      padding: 14px;
    }
    .map-container {
      min-height: 350px;
    }
    .leaflet-map {
      min-height: 350px;
    }
  }
</style>