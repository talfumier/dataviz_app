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
    // Ajouter le fond OpenStreetMap
    L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }
    ).addTo(map)
    // Couche contenant les marqueurs
    markersLayer = L.layerGroup().addTo(map)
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
    const title = document.createElement('strong')
    title.className = 'poi-title'
//     title.style.whiteSpace = 'pre-line'
// title.style.width = 'fit-content'
// title.style.margin = '0 auto'
// title.style.textAlign = 'left'
    title.textContent = [
      `${group.adresse}
      ${group.codePostal} ${group.commune}`
    ].filter(Boolean).join('') || 'Adresse non renseignée'
    header.appendChild(title)
    const count = document.createElement('p')
    count.className = 'poi-count'
    count.textContent =
      `${group.appartements.length} appartement(s)`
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
</script>

<template>
  <div class="map-page">
    <header class="page-header">
      <div>
        <h1>Cartographie des POI</h1>
        <div class="title">
          <img src="../assets/logo.jpg" alt="logo_HH">
          <p>HHSG - DATAVIZ</p>
        </div>
      </div>     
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
          <label for="search">Rechercher un POI</label>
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
          <span>Points d'intérêt</span>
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

    padding: 24px;
    background: #f5f7f8;
    color: #253547;
  }
  /* =========================================
    EN-TÊTE
  ========================================= */
  .page-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 20px;
    margin-bottom: 24px;
    flex-shrink: 0;
  }
  .page-header h1 {
    margin: 0 0 6px;
    font-size: 28px;
    font-weight: 700;
  }
  .page-header p {
    margin: 0;
    color: #718096;
    font-size: larger;
    font-weight: bolder;
  }  
  div.title {
    display:flex;
    align-items: center;
    gap:15px;
  }
  .page-header img {
      display: block;
      width: auto;
      height: 60px;
      max-width: 180px;
      object-fit: contain;
      flex-shrink: 0;
  }
  .buttons {
    display:flex;
    justify-content: end;
    align-items: center;
    gap: 15px;
  }
  .back-link {
    text-decoration: none;
    color: #287a57;
    font-weight: 600;
  }
  /* =========================================
    ORGANISATION CARTE + FILTRES
  ========================================= */
  .map-layout {
    display: grid;
    grid-template-columns: 300px minmax(0, 1fr);
    gap: 20px;
    flex: 1;
    min-height: 0;
  }
  /* =========================================
    PANNEAU DES FILTRES
  ========================================= */
  .filters-panel {
    min-height: 0;
    overflow-y: auto;
    padding: 22px;
    background: white;
    border: 1px solid #e3e8ee;
    border-radius: 12px;
    box-sizing: border-box;
  }
  .filters-panel h2 {
    margin: 0 0 24px;
    font-size: 18px;
    font-weight: 600;
  }
  .form-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 20px;
  }
  .form-group label {
    font-size: 14px;
    font-weight: 600;
  }
  .form-group input,
  .form-group select {
    width: 100%;
    padding: 11px 12px;
    border: 1px solid #d6dde5;
    border-radius: 8px;
    font: inherit;
    background: white;
    color: inherit;
    box-sizing: border-box;
  }
  .form-group input:focus,
  .form-group select:focus {
    outline: 2px solid #287a57;
    outline-offset: 1px;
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
    font-size: 14px;
  }
  .stats strong {
    font-size: 20px;
    color: #287a57;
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
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 12px 18px;
    border: none;
    border-radius: 8px;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.2s ease;
  }
  .btn-primary {
    background: #287a57;
    color: white;
  }
  .reset {
    display:flex;
    justify-content: center;
    margin-top: 30px;
  }
  .btn-primary:hover:not(:disabled) {
    background: #206448;
  }
  .btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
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
    .page-header {
      margin-bottom: 16px;
    }
    .page-header h1 {
      font-size: 24px;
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
    .page-header {
      flex-direction: column;
      align-items: flex-start;
      gap: 14px;
      margin-bottom: 16px;
    }
    .page-header h1 {
      font-size: 22px;
    }
    .page-header .btn {
      width: 100%;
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

