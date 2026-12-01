<script setup>
  import {
    ref,
    computed,
    watch,
    onMounted,
    onUnmounted,
  } from 'vue'
  import Papa from 'papaparse'
  import L from 'leaflet'
  import 'leaflet/dist/leaflet.css'
  import markerIcon from 'leaflet/dist/images/marker-icon.png'
  import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
  import markerShadow from 'leaflet/dist/images/marker-shadow.png'
  import { checkAuth } from '@/services/authService.mjs'
  import FeedBackForm from './FeedbackForm.vue'
  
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
  const search = ref('')
  const type = ref('')
  const owner=ref('')
  const loading = ref(false)
  const error = ref('')

  const types = computed(() => {
    const values = new Set(
      pois.value.map(poi => poi.type).filter(Boolean)
    )
    return [
      { value: '', label: 'Tous les types' },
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
  function resetFilters(){
    search.value=''
    type.value=''
    owner.value=''
  }
  const filteredPois = computed(() => {
    const query = search.value.trim().toLowerCase()
    return pois.value.filter(poi => {
      // Recherche sur plusieurs champs
      const searchableText = [
        poi.id,
        poi.adresse,
        poi.codePostal,
        poi.commune,
        poi.type,
        poi.typeProp,
      ]
        .map(value => String(value ?? ''))
        .join(' ')
        .toLowerCase()
      const matchSearch =
        !query || searchableText.includes(query)
      // Filtre par type
      const matchType =
        !type.value || poi.type === type.value
      // Filtre par type de propriétaire
      const matchOwner =
        !owner.value || poi.typeProp === owner.value
      return matchSearch && matchType && matchOwner
    })
  })
  watch(filteredPois, () => {
    displayMarkers()
  })
  const isAdmin = ref(false)
  async function checkAdminAuth() {
    try {
      isAdmin.value = await checkAuth()
    } catch (error) {
      console.error('Erreur vérification admin :', error)
      isAdmin.value = false
    }
  }  
  onMounted(async() => {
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
    // Couche contenant les marqueurs
    markersLayer = L.layerGroup().addTo(map)
    // full screen
    addFullscreenControl()
    document.addEventListener(
      'fullscreenchange',
      handleFullscreenChange
    )
    // Charger automatiquement les POI
    updateMap()    
    await checkAdminAuth()
  })
  onUnmounted(() => {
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
  async function updateMap() {
    if (loading.value) return
    loading.value = true
    error.value = ''
    try {
      // 1. Récupération du CSV depuis Netlify Blobs
      const response = await fetch(
        '/.netlify/functions/get-pois', //GET method is default
        { cache: 'no-store' }
      )
      if (!response.ok) {
        throw new Error(
          `Erreur de loading des POI : HTTP ${response.status}`
        )
      }
      // 2. Lecture du contenu CSV
      const csv = await response.text()
      // 3. Conversion CSV → objets JavaScript
      const result = Papa.parse(csv, {
        header: true,
        skipEmptyLines: true,
      })
      if (result.errors.length > 0) {
        throw new Error('Le fichier CSV contient des erreurs')
      }
      // 4. Conversion des données
      pois.value = result.data
        .map((row, index) => {
          const latitude = Number(
            String(row.Latitude ?? '').replace(',', '.')
          )
          const longitude = Number(
            String(row.Longitude ?? '').replace(',', '.')
          )
          const surfaceH =
            String(row.SurfaceH ?? '').trim() !== ''
              ? Number(
                  String(row.SurfaceH).replace(',', '.')
                )
              : null
          return {
            id: row.ID ?? '',
            adresse: row.Adresse ?? '',
            codePostal: row.CodePostal ?? '',
            commune: row.Commune ?? '',
            latitude,
            longitude,
            type: row.Type ?? '',
            surfaceH,
            typeProp: row.TypeProp ?? '',
          }
        })
        // Conserver seulement les coordonnées valides
        .filter(poi =>
          Number.isFinite(poi.latitude) &&
          Number.isFinite(poi.longitude) &&
          poi.latitude >= -90 &&
          poi.latitude <= 90 &&
          poi.longitude >= -180 &&
          poi.longitude <= 180
        )
    } catch (err) {
      error.value = err.message
      console.error('Erreur updateMap :', err)
    } finally {
      loading.value = false
    }
  }
  // poi grouping
  function groupPoisByAddress(poisList) {
    const groups = new Map()
    const normalize = value =>
      String(value ?? '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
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
          appartements: [],
        })
      }
      groups.get(key).appartements.push(poi)
    }
    return Array.from(groups.values())
  }
  function createGroupPopup(group) {
    const container = document.createElement('div')
    container.className = 'poi-group-popup'
    // En-tête : adresse du bâtiment
    const header = document.createElement('div')
    header.className = 'poi-title-container'
    const title = document.createElement('strong')
    title.className = 'poi-title'
    // Adresse
    const adresse = document.createElement('div')
    adresse.textContent = group.adresse || 'Adresse non renseignée'
    title.appendChild(adresse)
    // Ligne ville + Street View
    const cityRow = document.createElement('div')
    cityRow.className = 'poi-city-row'
    const city = document.createElement('span')
    city.textContent = `${group.codePostal} ${group.commune}`
    cityRow.appendChild(city)
    // Bouton Street View with Pegman icon
    const streetViewButton = document.createElement('button')
    streetViewButton.type = 'button'
    streetViewButton.className = 'streetview-link'
    streetViewButton.title = 'Voir dans Google Street View'
    streetViewButton.setAttribute('aria-label', streetViewButton.title)
    streetViewButton.innerHTML = `
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="12" cy="4" r="3" fill="#F4B400"/>
        <path
          d="M8 9 L16 9 L18 16 L15 17 L14 22 L10 22 L9 17 L6 16 Z"
          fill="#F4B400"
          stroke="#C58B00"
          stroke-width="0.8"
          stroke-linejoin="round"
        />
        <path
          d="M8 10 L5 15 M16 10 L19 15"
          stroke="#F4B400"
          stroke-width="3"
          stroke-linecap="round"
        />
      </svg>
    `
    streetViewButton.addEventListener('click', () => {
      openStreetView(group.latitude, group.longitude)
    })
    cityRow.appendChild(streetViewButton)
    title.appendChild(cityRow)
    header.appendChild(title)
    // Nombre d'appartements
    const count = document.createElement('p')
    count.className = 'poi-count'
    count.textContent = `${group.appartements.length} appartement(s)`
    header.appendChild(count)
    container.appendChild(header)
    // Zone défilante pour les appartements
    const scrollArea = document.createElement('div')
    scrollArea.className = 'poi-scroll-list'
    function addLine(parent, label, value) {
      if (
        value === null ||
        value === undefined ||
        String(value).trim() === ''
      ) return
      const line = document.createElement('p')
      line.style.margin = '4px 0'
      const strong = document.createElement('strong')
      strong.textContent = `${label} : `
      line.appendChild(strong)
      line.appendChild(
        document.createTextNode(String(value))
      )
      parent.appendChild(line)
    }
    const sortedApartments = [...group.appartements].sort((a, b) => {
      return Number(a.id) - Number(b.id)
    })
    for (const poi of sortedApartments) {
      const item = document.createElement('div')
      item.className = 'poi-apartment'
      addLine(item, 'ID', poi.id)
      addLine(item, 'Type', poi.type)
      if (
        poi.surfaceH !== null &&
        Number.isFinite(poi.surfaceH)
      ) {
        addLine(item, 'Surface habitable', `${poi.surfaceH} m²`)
      }
      addLine(item, 'Propriétaire', poi.typeProp)
      scrollArea.appendChild(item)
    }
    container.appendChild(scrollArea)
    return container
  }  
  function openStreetView(lat, lng) {
    const url = new URL('https://www.google.com/maps/@?api=1')

    url.searchParams.set('map_action', 'pano')
    url.searchParams.set('viewpoint', `${lat},${lng}`)

    window.open(url.toString(), '_blank', 'noopener,noreferrer')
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
      const count = group.appartements.length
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
      let pinned = false
      marker.bindPopup(createGroupPopup(group), {
        closeButton: true,
        autoClose: false,
        closeOnClick: false,
        maxWidth: 360,
        minWidth: 250,
      })
      // Survol : affichage temporaire
      marker.on('mouseover', () => {
        if (!pinned) {
          marker.openPopup()
        }
      })
      // Sortie du marqueur : fermer sauf si épinglé
      marker.on('mouseout', () => {
        if (!pinned) {
          marker.closePopup()
        }
      })
      // Clic : rendre la popup permanente
      marker.on('click', () => {
        pinned = true
        marker.openPopup()
      })
      // Fermeture : désépingler
      marker.on('popupclose', () => {
        pinned = false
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
        position: 'topright'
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
          button.setAttribute('aria-label', button.title)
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
    if (map) {
      requestAnimationFrame(() => {
        map.invalidateSize()
      })
    }
  }
  // Feedback form
  const showFeedbackForm = ref(false)
</script>

<template>
  <div class="map-page">
    <header class="page-header">
        <img src="../assets/logo.jpg" alt="logo_HH">
        <h1>HHSG - Cartographie des logements</h1>
      <div class="buttons">
        <RouterLink v-if="isAdmin" to="/import" class="back-link">
          ← Retour administration
        </RouterLink>
        <button
          class="btn btn-primary"
          :disabled="loading"
          @click="updateMap"
        >
          Actualiser la carte
        </button>
      </div> 
      <p v-if="loading">Chargement des POI...</p>
      <p v-if="error" class="error" role="alert">
        {{ error }}
      </p>
    </header>
    <main class="map-layout">
      <aside class="filters-panel">
        <h2>Filtres</h2>
        <div class="form-group">
          <label for="search">Mots clés</label>
          <input
            id="search"
            v-model="search"
            type="search"
            placeholder="ID, adresse ..."
          />
        </div>
        <div class="form-group">
          <label for="type">Type</label>
          <select id="type" v-model="type">
            <option
              v-for="item in types"
              :key="item.value"
              :value="item.value"
            >
              {{ item.label }}
            </option>
          </select>
        </div>        
        <div class="form-group">
          <label for="typeProp">Propriétaire</label>
          <select id="typeProp" v-model="owner">
            <option
              v-for="item in owners"
              :key="item.value"
              :value="item.value"
            >
              {{ item.label }}
            </option>
          </select>
        </div>
        <div class="stats">
          <span>Logements</span>
          <strong>
            {{ filteredPois.length }} / {{ pois.length }}
          </strong>
        </div>
        <div class="reset">
          <button
            class="btn btn-primary "
            :disabled="loading"
            @click="resetFilters"
          >
            Réinitialiser les filtres
          </button>
        </div>
        <button
          type="button"
          class="feedback-trigger btn btn-secondary"
          @click="showFeedbackForm = true"
        >
          Aide & Support
        </button>
      </aside>      
      <section class="map-container">
        <div
          ref="mapContainer"
          class="leaflet-map"
        ></div>
        <div v-if="loading" class="map-status">
          Chargement des POI...
        </div>
        <div v-if="error" class="map-error" role="alert">
          {{ error }}
        </div>
      </section>
      <FeedBackForm
        :is-open="showFeedbackForm"
        @close="showFeedbackForm = false"
      />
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
    padding: 12px;
  }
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
    PANNEAU DES FILTRES
  ========================================= */
  .filters-panel {
    min-height: 0;
    overflow-y: auto;
    padding: 22px;
    background: #f8eee3;
    border: 1px solid #e3e8ee;
    border-radius: 12px;
    box-sizing: border-box;
  }
  .filters-panel h2 {
    margin: 0 0 24px;
    font-size: 18px;
    font-weight: 700;
  }  
  .filters-panel label {
    font-size: 15px;
    font-weight: 700;
  }
  /* =========================================
    STATISTIQUES
  ========================================= */
  .stats {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-top: 10px;
    padding-top: 20px;
    border-top: 1px solid #edf0f3;
  }
  .stats span {
    font-size: 15px;
  }
  .stats strong {
    font-size: 20px;
    color: #ee7219;
  }
  /* =========================================
    FEEDBACK
  ========================================= */  
  .feedback-trigger {
    position:absolute;
    bottom: 0px;
    left:0;
    border: 1px solid #2a81cb;
    border-radius: 12px;
    background: white;
    color: #2a81cb;
    font: inherit;
    cursor: pointer;
    height:25px;
  }
  .feedback-trigger:hover {
    background: #eef6fc;
  }
  @media (max-width: 768px) {
    .feedback-trigger{
      position:relative;
      margin-top:30px;
    }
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
    ÉTATS DE CHARGEMENT / ERREURS
  ========================================= */
  .map-status,
  .map-error {
    position: absolute;
    top: 16px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 1000;
    max-width: calc(100% - 32px);
    padding: 12px 18px;
    border-radius: 8px;
    box-shadow: 0 2px 12px #00000020;
    font-size: 14px;
    text-align: center;
  }
  .map-status {
    background: white;
    color: #253547;
  }
  .map-error {
    background: #fff1f0;
    color: #a61b1b;
  }
  /* =========================================
    BOUTONS
  ========================================= */
  .buttons {
    display:flex;
    justify-content: end;
    align-items: center;
    gap: 15px;
  }
  .reset {
    display:flex;
    justify-content: center;
    margin-top: 30px;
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
    font-size: 15px;
    box-sizing: border-box;
  }
  :deep(.poi-count-icon span) {
    line-height: 1;
  }
  /* =========================================
    POPUPS LEAFLET
  ========================================= */
  :deep(.poi-group-popup) {
    min-width: 230px;
    max-width: 330px;
    color: #253547;
    font-size: 13px;
    line-height: 1.5;
  }
  :deep(.poi-group-popup > div:first-child) {
    padding-bottom: 8px;
    margin-bottom: 8px;
    border-bottom: 1px solid #e3e8ee;
  }
  :deep(.poi-group-popup > div:first-child strong) {
    font-size: 14px;
    color: #253547;
  }
  :deep(.poi-group-popup > div:first-child p) {
    margin: 5px 0 0;
    color: #718096;
  }
  :deep(.poi-group-popup .poi-title) {
    display: table;
    width: auto;
    max-width: 100%;
    margin: 0 auto;
    white-space: pre-line;
    text-align: center;
  }
  :deep(.poi-city-row) {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  :deep(.streetview-link) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 2px;
    border: none;
    background: transparent;
    cursor: pointer;
  }
  :deep(.streetview-link svg) {
    display: block;
    transition: transform 0.2s ease;
  }
  :deep(.streetview-link:hover svg) {
    transform: scale(1.15);
  }
  :deep(.poi-count) {
    text-align: center;
    width: 100%;
  }
  /* =========================================
    LISTE D'APPARTEMENTS AVEC ASCENSEUR
  ========================================= */
  :deep(.poi-scroll-list) {
    max-height: 280px;
    overflow-y: auto;
    overflow-x: hidden;
    padding-right: 8px;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: #aab9b0 #f1f4f2;
  }
  :deep(.poi-scroll-list::-webkit-scrollbar) {
    width: 7px;
  }
  :deep(.poi-scroll-list::-webkit-scrollbar-track) {
    background: #f1f4f2;
    border-radius: 8px;
  }
  :deep(.poi-scroll-list::-webkit-scrollbar-thumb) {
    background: #aab9b0;
    border-radius: 8px;
  }
  :deep(.poi-scroll-list::-webkit-scrollbar-thumb:hover) {
    background: #287a57;
  }
  /* =========================================
    FICHE DE CHAQUE APPARTEMENT
  ========================================= */
  :deep(.poi-apartment) {
    padding: 10px 0;
    border-bottom: 1px solid #edf0f3;
  }
  :deep(.poi-apartment:first-child) {
    padding-top: 2px;
  }
  :deep(.poi-apartment:last-child) {
    border-bottom: none;
    padding-bottom: 2px;
  }
  :deep(.poi-apartment p) {
    margin: 4px 0;
  }
  :deep(.poi-apartment strong) {
    color: #253547;
  }     
  /* =========================================
    SELECTEUR DE FONDS
  ========================================= */
  :deep(.leaflet-control-layers-toggle),
  :deep(.leaflet-control-layers label),
  :deep(.leaflet-control-layers input) {
    cursor: pointer;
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
    font-size: 24px;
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
    .map-page {
      padding: 16px;
    }
    .filters-panel {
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
      padding: 14px;
    }
    .map-layout {
      display: flex;
      flex-direction: column;
      gap: 14px;
      flex: none;
    }
    .filters-panel {
      min-height: auto;
      overflow: visible;
      padding: 18px;
    }
    .filters-panel h2 {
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
    .map-page {
      padding: 10px;
    }
    .filters-panel {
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

