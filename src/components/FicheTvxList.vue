<script setup>
  import {
  ref,
  computed,
  onMounted,
  onUnmounted,
  watch,
  inject
  } from 'vue'
  import { useRoute, useRouter } from 'vue-router'
  import StatutBadge from './StatutBadge.vue'
  import ConfirmDialog from './ConfirmDialog.vue'
  import {
  loadFichesTvx,
  loadReferentiels,
  getNumFiche,deleteFicheTvx
  } from '../services/tvxService.mjs'
  import { normalize,formatDate,openWindow,isMobileDevice } from '../services/utilityService.mjs'
  import { getStatutStyle } from '../constants/statuts.mjs'
  import { getTypeIcon } from '../constants/types.mjs'
  import Header from './Header.vue'
  import LoadingErrorDialog from './LoadingErrorDialog.vue'

  const route = useRoute()
  const router = useRouter()
  const { role, canAccess } = inject('auth')
  // Données
  const fiches = ref([])
  const logements = ref([])
  const statuts = ref([])
  const types = ref([])
  // État du composant
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref('')
  // Filtres
  const filtreLogement = ref(String(route.query.idLogement ?? ''))
  const filtreStatut = ref('')
  const filtreType = ref('')
  const search = ref('')

  const deleting = ref(false)
  let channel
  const confirmDialog = ref(null)
  // Droits
  const canCreate = computed(() => canAccess.value)
  // Référentiels des fiches
  const statutsFiche = computed(() =>
    statuts.value.filter(s => s.objet === 'fiche'),
    )
  const typesFiche = computed(() =>
    types.value.filter(t => t.objet === 'fiche'),
    )
  // Chargement des référentiels
  async function init() {
    if (!canAccess.value) return
    error.value = ''
    try {
      const result = await loadReferentiels()
      if (!canAccess.value) return
      if (result.error) {
        throw new Error(result.error)
      }
      statuts.value = result.statuts
      types.value = result.types
      await updateList()
    } catch (err) {
      error.value = err.message
    }
  }
  // Actualisation des fiches
  async function updateList() {
    loading.value = true
    error.value = ''
    try {
      const result = await loadFichesTvx()
      if (result.error) {
        throw new Error(result.error)
      }
      fiches.value = result.data
      logements.value = result.logements
      loaded.value = true
    } catch (err) {
      error.value = err.message
      fiches.value = []
      logements.value = []
    } finally {
      loading.value = false
    }
  }
  // Filtres logement, type et search
  const filtered0 = computed(() => {
    const keys = normalize(search.value ?? '')
      .split(',')
      .map(word => word.trim())
      .filter(Boolean)
    return fiches.value.filter(fiche => {
      // Filtre par logement
      const matchLogement =
        !filtreLogement.value ||
        String(fiche.idLogement) === filtreLogement.value
      // Filtre par type
      const matchType =
        !filtreType.value ||
        String(fiche.idType) === filtreType.value
      // Construction du texte de recherche
      const searchableText = normalize([
        getNumFiche(fiche),
        fiche.adresse,
        fiche.adresse2,
        fiche.etage,
        fiche.codepostal,
        fiche.commune,
        fiche.type,
        fiche.responsable,
        fiche.demandeur,
        ...(fiche.contacts ?? []).map(c => c.nomfamille),
      ].join(' '))
      // Filtre par mots-clés
      const matchSearch =
        !keys.length ||
        keys.some(key => searchableText.includes(key))
      return matchLogement && matchType && matchSearch
    })
  })
  // Ajout du filtre statut
  const filtered = computed(() =>
    filtered0.value.filter(fiche =>
      !filtreStatut.value ||
      String(fiche.idStatut) === filtreStatut.value,
    ),
  )
  // Compteurs par statut
  function countStatut(idStatut) {
    return filtered0.value.filter(
      fiche => Number(fiche.idStatut) === Number(idStatut),
    ).length
  }
  // Sélection d'un compteur
  function selectStatut(idStatut) {
    const value = String(idStatut)
    filtreStatut.value =
      filtreStatut.value === value ? '' : value
  }
  function resetFilters() {
    filtreLogement.value = ''
    filtreStatut.value = ''
    filtreType.value = ''
    search.value = ''
  }
  // Avancement des tâches
  function getProgress(fiche) {
    if (!fiche.nb_taches) return 0
    return Math.round(
      fiche.nb_terminees / fiche.nb_taches * 100,
    )
  }
  // Filtre transmis depuis MarkerPopup.vue
  watch(
    () => route.query.idLogement,
    value => {
      filtreLogement.value = String(value ?? '')
    },
  )  
  //Etat de la fenêtre dataviz-fiche (si existante)
  let ficheWindow = null
  let ficheLastSeen = 0
  const FICHE_PRESENCE_TIMEOUT = 3000
  let windowTimer = null
  const ficheOpened = ref(false)
  function openFiche(route) {
    ficheWindow = openWindow(router, 'dataviz-fiche', route)
    checkFicheWindow()
  }
  //Suppression d'une fiche
  async function deleteFiche(fiche) {
    if (!canAccess.value || deleting.value || fiche.idStatut !== 5) return
    if (!await confirmDialog.value.confirm({
      title: `Supprimer la fiche ${getNumFiche(fiche)}`,
      message:
        'La fiche, l’ensemble de ses tâches et leurs historiques seront définitivement supprimés.\n\n' +
        'Cette opération est irréversible.',
      icon: 'delete_forever',
      confirmLabel: 'Supprimer la fiche',
      danger: true,
    })) return
    if (!canAccess.value || deleting.value) return
    deleting.value = true
    error.value = null
    try {
      const result = await deleteFicheTvx(fiche.idFichetvx)
      if (result.error) {
        throw new Error(result.error)
      }
      // Notification des autres onglets
      channel?.postMessage({
        type: 'fiche-deleted',
        idFichetvx: fiche.idFichetvx,
        idLogement: fiche.idLogement,
      })
      // Actualisation de la liste
      await updateList()
    } catch (err) {
      error.value = err.message
    } finally {
      deleting.value = false
    }
  }
  function requestFicheStatus() {
    channel?.postMessage({
      type: 'fiche-status-request',
    })
    checkFicheWindow()
  }
  function checkFicheWindow() {
    const directAccess =!!ficheWindow && !ficheWindow.closed
    const detectedAccess =Date.now() - ficheLastSeen < FICHE_PRESENCE_TIMEOUT
    ficheOpened.value = directAccess || detectedAccess
  }
  // Initialisation
  watch(
    canAccess,
    async (access) => {
      if (access) {
        await init()
      } else {
        fiches.value = []
        logements.value = []
        statuts.value = []
        types.value = []
        error.value = ''
        loaded.value = false
      }
    },
    { immediate: true }
  )
  onMounted(() => {
    window.name = 'dataviz-travaux'
    document.title = 'HHSG - Liste Travaux'
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('dataviz-travaux')
      channel.onmessage = event => {
        // DETECTION DE LA FENETRE FICHE
        if (event.data?.type === 'fiche-opened') {
          ficheLastSeen = Date.now()
          checkFicheWindow()
        }
        // ACTUALISATION DE LA LISTE
        if (
          canAccess.value &&
          ['fiche-updated', 'fiche-deleted'].includes(
            event.data?.type
          )
        ) {
          updateList()
        }
      }
    }
    // SURVEILLANCE DE LA FENETRE FICHE SUR PC
    if (!isMobileDevice()) {
      requestFicheStatus()
      windowTimer = setInterval(
        requestFicheStatus,
        1000
      )
      window.addEventListener('focus', requestFicheStatus)
    }
  })
  onUnmounted(() => {
    clearInterval(windowTimer)
    window.removeEventListener('focus', requestFicheStatus)
    channel?.close()
    channel = null
  })
</script>
<template>
  <main class="travaux-page">
    <ConfirmDialog ref="confirmDialog" />
    <Header 
      h1="HHSG - Gestion des travaux"
      role="private"
      :ficheOpened="ficheOpened"
    >    
      <template #navigation>
        <button
          class="btn btn-primary"
          @click="openWindow(router,'dataviz-carte',{name:['admin','private'].includes(role)?'map-private':'map'})"
        >
          <span class="material-icons">arrow_back</span>
          <span class="btn-label">Retour carte</span>
        </button>
        <button v-if="!isMobileDevice()" 
          class="btn btn-primary "
          :disabled="!ficheOpened"
          @click="openWindow(router,'dataviz-fiche')"
        >
          <span class="btn-label">Accès fiche</span>
          <span class="material-icons">arrow_forward</span>
        </button>
      </template> 
        <!-- En-tête de la liste -->
      <template #bottom-lh>
        <h2 >Liste des fiches</h2>
      </template> 
      <template #bottom-rh>
        <button
          v-if="canCreate"
          class="bottom btn btn-primary"
          @click="openFiche({ name: 'fiche-tvx-new' })"
        >
          <span class="material-icons">note_add</span>
          <span class="btn-label">Créer une fiche</span>
        </button>
      </template> 
    </Header>      
    <!-- Compteurs des statuts -->
    <div class="statut-counters sticky">
      <button
        v-for="statut in statutsFiche"
        :key="statut.idStatut"
        class="statut-counter"
        :class="{
          selected: filtreStatut === String(statut.idStatut)
        }"
        :style="{
          backgroundColor: getStatutStyle(statut.idStatut).bg,
          color: getStatutStyle(statut.idStatut).color,
        }"
        @click="selectStatut(statut.idStatut)"
      >
        <div class="counter-value">
          <span class="material-icons">
            {{ getStatutStyle(statut.idStatut).icon }}
          </span>
            {{ countStatut(statut.idStatut) }}
          <span
            v-if="filtreStatut === String(statut.idStatut)"
            class="material-icons counter-selected"
          >
            check
          </span>
        </div>
        {{ statut.desc }}
      </button>
    </div>
    <section class="page-content">
      <!-- Filtres -->
      <div class="filters">
        <div class="field">
          <label for="filtre-logement">ID logement</label>
          <input
            id="filtre-logement"
            v-model.trim="filtreLogement"
            placeholder="Tous les logements"
          />
        </div>
        <div class="field">
          <label for="filtre-statut">Statut</label>
          <select
            id="filtre-statut"
            v-model="filtreStatut"
          >
            <option value="">Tous les statuts</option>
            <option
              v-for="statut in statutsFiche"
              :key="statut.idStatut"
              :value="String(statut.idStatut)"
            >
              {{ statut.desc }}
            </option>
          </select>
        </div>
        <div class="field">
          <label for="filtre-type">Type de travaux</label>
          <select
            id="filtre-type"
            v-model="filtreType"
          >
            <option value="">Tous les types</option>
            <option
              v-for="type in typesFiche"
              :key="type.idType"
              :value="String(type.idType)"
            >
              {{ type.desc }}
            </option>
          </select>
        </div>
        <div class="field">
          <label for="search">Recherche par mots clés</label>
          <input
            id="search"
            v-model="search"
            placeholder="Adresse, famille, responsable…"
          />
        </div>
      </div>
      <!-- Barre d'outils -->
      <div class="list-toolbar">
        <strong>{{ filtered.length }} fiche(s)</strong>
        <div class="toolbar-actions">
          <button
            class="btn-text"
            tooltip="Actualiser la liste"
            :disabled="loading"
            @click="updateList"
          >
            <span class="material-icons">refresh</span>
          </button>
          <button
            class="btn btn-text"
            tooltip="Réinitialiser les filtres"
            @click="resetFilters"
          >
            Réinitialiser
          </button>
        </div>
      </div>
      <LoadingErrorDialog v-if="canAccess && loading"
        message="Chargement des fiches …"
      />
      <LoadingErrorDialog v-if="canAccess && !loading && error"
        :message="error"
        type="error"
      />
      <LoadingErrorDialog v-if="canAccess && loaded && !loading && !error && !filtered.length"
        message="Aucune fiche trouvée"
        type="info"
      />
      <!-- Liste des fiches -->
      <div v-if="!loading" class="fiche-list">
        <article
          v-for="fiche in filtered"
          :key="fiche.idFichetvx"
          class="fiche-card"
        >
          <!-- Numéro et statut -->
          <header class="fiche-header">
            <div class="fiche-number">
              <span class="material-icons">assignment</span>
              {{ getNumFiche(fiche) }}
            </div>
            <StatutBadge
              :id-statut="Number(fiche.idStatut)"
              :label="fiche.statut ?? ''"
            />
          </header>
          <div class="fiche-content">
            <!-- Adresse et contacts -->
            <div class="logement-info">
              <span class="material-icons">location_on</span>
              <div class="logement-adresse">
                <div class="adresse">                 
                  {{ fiche.adresse }}
                </div>                
                <div class="commune">
                  {{ fiche.codepostal }}
                  {{ fiche.commune }}
                </div>
                <div
                  v-if="fiche.etage != null && fiche.etage !== ''"
                >
                  {{ fiche.etage }}
                </div>
                <div v-if="fiche.adresse2">
                  {{ fiche.adresse2 }}
                </div>
              </div>
              <div class="logement-contact">
                <div class="statut-loc">
                  {{ fiche.statutloc }}
                </div>
                <template
                  v-if="fiche.statutloc === 'Loué à une famille'"
                >
                  <div
                    v-for="contact in fiche.contacts"
                    :key="contact.idFamille"
                    class="contact"
                  >
                    <div class="icon-line">
                      <span class="material-icons">person</span>
                      {{ contact.nomfamille || 'Nom non renseigné' }}
                    </div>
                    <a
                      v-if="contact.telephone"
                      class="icon-line"
                      :href="'tel:' + contact.telephone.replace(/\s/g, '')"
                      tooltip="Appeler la famille"
                    >
                      <span class="material-icons">phone</span>
                      {{ contact.telephone }}
                    </a>
                    <div v-else class="secondary-text">
                      Téléphone non renseigné
                    </div>
                  </div>
                  <div
                    v-if="!fiche.contacts?.length"
                    class="secondary-text"
                  >
                    Contact non renseigné
                  </div>
                </template>
              </div>
            </div>
            <!-- Type et responsable -->
            <div class="fiche-details">
              <div>
                <label>Type de travaux</label>
                <div class="icon-line">
                  <span class="material-icons">
                    {{ getTypeIcon(fiche.idType) }}
                  </span>
                  <span class="type-label">
                    {{ fiche.type || '—' }}
                  </span>
                </div>
              </div>
              <div>
                <label>Responsable</label>
                {{ fiche.responsable || '—' }}
              </div>
              <div>
                <label>Date de visite</label>
                {{ formatDate(fiche.date_visite) }}
              </div>
            </div>
            <!-- Avancement -->
            <div class="progress-row">
              <div
                class="progress-track"
                role="progressbar"
              >
                <div
                  class="progress-value"
                  :class="{
                    completed: getProgress(fiche) === 100,
                  }"
                  :style="{
                    width: getProgress(fiche) + '%',
                  }"
                ></div>
              </div>
              <span>
                {{ fiche.nb_terminees }}/{{ fiche.nb_taches }}
                tâches
              </span>
            </div>
            <!-- Ouverture de la fiche -->
            <div class="card-actions">
               <button
                  v-show="fiche.idStatut === 5"
                  type="button"
                  class="btn btn-primary btn-danger"
                  @click.stop="deleteFiche(fiche)"
                >
                <span class="material-icons">delete_outline</span>
                Supprimer
              </button>
              <button
                class="btn-outline"
                @click="openFiche({
                  name: 'fiche-tvx',
                  params: { idFichetvx: fiche.idFichetvx }
                })"
              >
                Ouvrir la fiche
                <span class="material-icons">
                  open_in_new
                </span>
              </button>
            </div>
          </div>
        </article>
      </div>
    </section>
  </main>
</template>

<style scoped>
  .travaux-page {
    margin: 0;
    color: var(--blue);
    font-size: 1.4rem;;
    padding:0 15px 15px;
  }
  .travaux-page * {
    box-sizing: border-box;
  }  
  .travaux-page h2 {
    font-size: 2rem;
    margin:0;
  }
  .list-toolbar,
  .card-actions,
  .toolbar-actions {
    position:relative;
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    font-size: larger;
  }
  .list-toolbar {
    justify-content: space-between;
    padding: 10px 0;
  }
  .bottom.btn.btn-primary {
    background-color:var(--blue);
  }
  .bottom.btn.btn-primary:hover:not(:disabled) {
    background-color: var(--cyan);
  }
  /* Compteurs des statuts */
  .statut-counters {
    z-index: 1000;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
    margin-bottom: 20px;
  }
  .statut-counter {
    border: 4px solid transparent;
    border-radius: 8px;
    padding: 14px;
    text-align: left;
    cursor: pointer;
    font-family: inherit;
    font-weight: 600;
  }
  .statut-counter.selected {
    border-color: orange;
  }
  .counter-value {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 2rem;
    margin-bottom: 5px;
  }
  .counter-value strong {
    font-size: 2.8rem;
  }
  .counter-value .material-icons {
    font-size: 3rem;
  }
  .counter-selected {
    margin-left: auto;
  }
  .btn-text  .material-icons {
    font-size: 2.5rem;
  }
  /* Filtres */
  .filters {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 15px;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }
  .travaux-page input,
  .travaux-page select {
    width: 100%;
    min-width: 0;
    padding: 10px;
    border: 1px solid #ccc;
    border-radius: 6px;
    color: var(--blue);
    font-family: inherit;
    font-size: 1.4rem;;
  }
  /* Création */
  .create-panel {
    background: var(--beige);
    padding: 15px;
    border-radius: 8px;
    margin-bottom: 15px;
  }
  .create-panel select {
    margin: 10px 0;
  }
  /* Cartes des fiches */
  .fiche-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 15px;
  }
  .fiche-card {
    background: var(--white);
    border: 1px solid #ddd;
    border-radius: 8px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .fiche-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding: 12px;
    background: var(--beige);
  }
  .fiche-number {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 1.7rem;
    font-weight: 600;
  }
  .fiche-content {
    display: grid;
    grid-template-rows: auto 1fr auto auto;
    flex: 1;
    padding: 5px;
  }
  /* Adresse et contacts */
  .logement-info {
    display: grid;
    grid-template-columns: 15px 1.2fr 1fr;
    gap: 12px;
  }
  .logement-adresse,
  .logement-contact {
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 1.4rem;;
    line-height: 1.6;
  }
  .logement-info .material-icons {
    font-size: 2.5rem;
    flex-shrink: 0;
  }
  .logement-adresse .adresse {
    display: flex;
    align-items: flex-start;
    gap: 6px;
  }
  .logement-contact {
    border-left: 1px solid #ddd;
    padding-left: 12px;
  }
  .statut-loc {
    font-size: 1.4rem;;
    font-weight: 600;
    color: #666;
    margin-bottom: 5px;
  }
  .contact {
    margin-bottom: 6px;
  }
  .icon-line {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .icon-line .material-icons {
    font-size: 1.8rem;
    flex-shrink: 0;
  }
  .logement-contact a {
    color: #007eaf;
    text-decoration: none;
  }
  .adresse,.commune {
    font-weight: 700;
  }
  /* Détails de la fiche */
  .fiche-details {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    border-top: 1px solid #ddd;
    margin-top: 12px;
    padding-top: 12px;
    font-size: 1.4rem;;
  }
  .fiche-details label {
    display: block;
    font-size: 1.4rem;;
    color: #777;
    margin-bottom: 3px;
  }
  .type-label {
    text-transform: capitalize;
  }
  /* Avancement */
  .progress-row {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 10px 0;
    font-size: 1.2rem;
  }
  .progress-track {
    flex: 1;
    background: #e9ecef;
    height: 7px;
    border-radius: 5px;
    overflow: hidden;
  }
  .progress-value {
    height: 100%;
    background: var(--cyan);
    transition: width 0.3s;
  }
  .progress-value.completed {
    background: #278447;
  }
 .card-actions {
    justify-content: flex-end;
    flex-wrap: nowrap;
  }
  .card-actions .btn-danger {
    margin-right: auto;
  }
  .secondary-text {
    color: #777;
    font-size: 1.2rem;
  }
   @media (min-width: 600px) {
    div.sticky {
      position:sticky;
      top:108px;
      z-index: 1000;
      background-color: var(--white);
    }
  }
  @media (min-width: 661px) {
    div.sticky {
      top:126px;
    }
  }
   @media (min-width: 1200px) {
    .travaux-page {
      max-width: 1200px;
      margin: 0 auto;
    }
    div.sticky {
      top:132px;
    }
  }
   /* Smartphone */
  @media (max-width: 850px) {
    .fiche-list {
      grid-template-columns: 1fr;
    }
  }
  @media (max-width: 600px) {
    .statut-counters {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .fiche-content {
      padding: 10px;
    }
    .logement-info {
      gap: 8px;
    }
    .logement-contact {
      padding-left: 8px;
    }
    .logement-adresse,
    .logement-contact {
      font-size: 1.2rem;
    }
    .fiche-details {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>