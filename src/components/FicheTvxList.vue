<script setup>
  import {
  ref,
  computed,
  onMounted,
  onUnmounted,
  watch,
  } from 'vue'
  import { useRoute, useRouter } from 'vue-router'
  import StatutBadge from './StatutBadge.vue'
  import {
  loadFichesTvx,
  loadReferentiels,
  getNumFiche,
  } from '../services/tvxService.mjs'
  import { getStatutStyle } from '../constants/statuts.mjs'
  import { getTypeIcon } from '../constants//types.mjs'

  const route = useRoute()
  const router = useRouter()
  // Données
  const fiches = ref([])
  const logements = ref([])
  const statuts = ref([])
  const types = ref([])
  // État du composant
  const loading = ref(false)
  const error = ref('')
  const role = ref(null)
  // Filtres
  const filtreLogement = ref(String(route.query.idLogement ?? ''))
  const filtreStatut = ref('')
  const filtreType = ref('')
  const recherche = ref('')
  // Création d'une fiche
  const creating = ref(false)
  const nouveauLogement = ref('')
  let channel
  // Droits
  const canCreate = computed(() =>
  ['admin', 'private'].includes(role.value),
  )
  // Référentiels des fiches
  const statutsFiche = computed(() =>
    statuts.value.filter(s => s.objet === 'fiche'),
    )
  const typesFiche = computed(() =>
    types.value.filter(t => t.objet === 'fiche'),
    )
  // Chargement des référentiels
  async function init() {
    const result = await loadReferentiels()
    if (result.error) {
      error.value = result.error
      return
    }
    statuts.value = result.statuts
    types.value = result.types
    await updateList()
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
      role.value = result.role
    } catch (err) {
      error.value = err.message
      fiches.value = []
      logements.value = []
      role.value = null
    } finally {
      loading.value = false
    }
  }
  // Normalisation des recherches
  function normalize(value) {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
  }
  // Filtres logement, type et recherche
  const fichesBase = computed(() => {
    const search = normalize(recherche.value.trim())
    return fiches.value.filter(fiche => {
      const matchLogement =
        !filtreLogement.value ||
        String(fiche.idLogement) === filtreLogement.value
      const matchType =
        !filtreType.value ||
        String(fiche.idType) === filtreType.value
      const texte = normalize([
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
      return (
        matchLogement &&
        matchType &&
        texte.includes(search)
      )
    })
  })
  // Ajout du filtre statut
  const fichesFiltrees = computed(() =>
    fichesBase.value.filter(fiche =>
      !filtreStatut.value ||
      String(fiche.idStatut) === filtreStatut.value,
    ),
  )
  // Compteurs par statut
  function countStatut(idStatut) {
    return fichesBase.value.filter(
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
    recherche.value = ''
  }
  // Avancement des tâches
  function getProgress(fiche) {
    if (!fiche.nb_taches) return 0
    return Math.round(
      fiche.nb_terminees / fiche.nb_taches * 100,
    )
  }
  // Formatage des dates
  function formatDate(value) {
    if (!value) return '—'
    return new Date(value).toLocaleDateString('fr-FR', {
      timeZone: 'Europe/Paris',
    })
  }
  // Ouverture de la troisième fenêtre
  function openWindow(location) {
    try {
      const url = router.resolve(location).href
      const popup = window.open(
        url,
        'dataviz-fiche',
        'popup=yes,width=1100,height=900',
      )
      if (popup) {
        popup.focus()
      } else {
        error.value = 'Le navigateur a bloqué la nouvelle fenêtre.'
      }
    } catch {
      error.value = 'La page de gestion de la fiche est indisponible.'
    }
  }
  function openFiche(idFichetvx) {
    openWindow({
      name: 'fiche-tvx',
      params: { idFichetvx },
    })
  }
  // Création d'une fiche
  function createFiche() {
    if (!canCreate.value) return
    if (
      filtreLogement.value &&
      logements.value.some(
        l => String(l.idLogement) === filtreLogement.value,
      )
    ) {
      openNewFiche(filtreLogement.value)
    } else {
      nouveauLogement.value = ''
      creating.value = true
    }
  }
  function openNewFiche(idLogement) {
    if (!canCreate.value || !idLogement) return
    if (!logements.value.some(
      l => String(l.idLogement) === String(idLogement),
    )) return
    creating.value = false
    openWindow({
      name: 'fiche-tvx-new',
      query: { idLogement },
    })
  }
  // Filtre transmis depuis MarkerPopup.vue
  watch(
    () => route.query.idLogement,
    value => {
      filtreLogement.value = String(value ?? '')
    },
  )
  // Retour carte
  function retourCarte() {
    const page = window.open('', 'dataviz-carte')
    page?.focus()
  }
  // Initialisation
  onMounted(async () => {
    document.title = 'HHSG - Travaux'
    await init()
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('dataviz-travaux')
      channel.onmessage = event => {
        if (
          ['fiche-updated', 'fiche-deleted'].includes(
            event.data?.type,
          )
        ) {
          updateList()
        }
      }
    }
  })
  onUnmounted(() => {
    channel?.close()
  })
</script>
<template>
  <main class="travaux-page">
    <header class="page-header">
        <img src="../assets/logo.jpg" alt="logo_HH">
        <div class="title">
          <h1>HHSG - Gestion des travaux</h1>
        </div>        
      <div class="buttons">
        <div
          class="back-link"
          @click="retourCarte"
        >          
          ← Retour à la carte
        </div>   
      </div> 
    </header>    
    <section class="page-content">
      <!-- En-tête de la liste -->
      <div class="list-header">
        <h2>Liste des fiches</h2>
        <button
          v-if="canCreate"
          class="btn-primary"
          @click="createFiche"
        >
          <span class="material-icons">note_add</span>
          Créer une fiche
        </button>
      </div>
      <!-- Sélection du logement -->
      <div v-if="creating" class="create-panel">
        <label for="nouveau-logement">
          Sélectionner le logement
        </label>
        <select
          id="nouveau-logement"
          v-model="nouveauLogement"
        >
          <option value="">Choisir un logement</option>
          <option
            v-for="logement in logements"
            :key="logement.idLogement"
            :value="String(logement.idLogement)"
          >
            {{ logement.idLogement }} —
            {{ logement.adresse }}
            {{ logement.adresse2 }}
            {{ logement.etage ? logement.etage : '' }}
            {{ logement.commune }}
          </option>
        </select>
        <div class="card-actions">
          <button
            class="btn-outline"
            @click="creating = false"
          >
            Annuler
          </button>
          <button
            class="btn-primary"
            :disabled="!nouveauLogement"
            @click="openNewFiche(nouveauLogement)"
          >
            Continuer
            <span class="material-icons">open_in_new</span>
          </button>
        </div>
      </div>
      <!-- Compteurs des statuts -->
      <div class="statut-counters">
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
          <label for="recherche">Recherche</label>
          <input
            id="recherche"
            v-model="recherche"
            placeholder="Adresse, famille, responsable…"
          />
        </div>
      </div>
      <!-- Barre d'outils -->
      <div class="list-toolbar">
        <strong>{{ fichesFiltrees.length }} fiche(s)</strong>
        <div class="toolbar-actions">
          <button
            class="btn-text"
            title="Actualiser la liste"
            :disabled="loading"
            @click="updateList"
          >
            <span class="material-icons">refresh</span>
          </button>
          <button
            class="btn-text"
            @click="resetFilters"
          >
            Réinitialiser
          </button>
        </div>
      </div>
      <div v-if="loading" class="message">
        Chargement des fiches…
      </div>
      <div v-if="error" class="error">
        {{ error }}
      </div>
      <div
        v-if="!loading && !error && !fichesFiltrees.length"
        class="message"
      >
        Aucune fiche trouvée
      </div>
      <!-- Liste des fiches -->
      <div v-if="!loading" class="fiche-list">
        <article
          v-for="fiche in fichesFiltrees"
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
              <div class="logement-adresse">
                <div class="icon-line">
                  <span class="material-icons">
                    location_on
                  </span>
                  <strong>{{ fiche.adresse }}</strong>
                </div>
                <div v-if="fiche.adresse2">
                  {{ fiche.adresse2 }}
                </div>
                <div
                  v-if="fiche.etage != null && fiche.etage !== ''"
                >
                  {{ fiche.etage }}
                </div>
                <div class="commune">
                  {{ fiche.codepostal }}
                  {{ fiche.commune }}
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
                      title="Appeler la famille"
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
                aria-label="Avancement des tâches"
                :aria-valuenow="getProgress(fiche)"
                aria-valuemin="0"
                aria-valuemax="100"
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
                class="btn-outline"
                @click="openFiche(fiche.idFichetvx)"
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
    max-width: 1200px;
    margin: 0 auto;
    color: var(--blue);
    font-size: 14px;
  }
  .travaux-page * {
    box-sizing: border-box;
  }
  /* En-tête */
  .page-header {
    position: sticky;
    top: 0;
    z-index: 1000;
    background: var(--white);
    display:flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;

  }
  .page-header img {
    padding-top: 20px;
    width:max-content;
    height:max-content ;
  }
  .page-header h1 {
    text-align: center;
  }
  .page-content {
    padding: 15px;
  }
  .list-header,
  .list-toolbar,
  .card-actions,
  .toolbar-actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    font-size: larger;
  }
  .list-header,
  .list-toolbar {
    justify-content: space-between;
    margin-bottom: 15px;
  }
  .list-header h2 {
    margin: 0;
    font-size: 18px;
  }
  /* Boutons */
  .buttons {
    display:flex;
    justify-content: end;
    align-items: center;
    gap: 15px;    
  }
  .back-link {
    font-size: larger;
    cursor: pointer;
  }
  .page-content .btn-primary,
  .btn-outline,
  .btn-text {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 8px 12px;
    border-radius: 6px;
    font-family: inherit;
    font-size: 14px;
    font-weight: bolder;
    cursor: pointer;
  }
  .page-content .btn-primary {
    background: var(--blue);
    color: var(--white);
    border: 1px solid var(--blue);
    font-weight: 600;
  }
  .btn-outline {
    background: var(--white);
    color: var(--blue);
    border: 1px solid var(--blue);
  }
  .btn-text {
    color: var(--blue);
    background: transparent;
    border: none;
  }
  .page-content .btn-primary:hover {
    background: #43399b;
  }
  .btn-outline:hover,
  .btn-text:hover {
    background: var(--beige);
  }
  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .page-content .btn-primary .material-icons,
  .btn-outline .material-icons,
  .btn-text .material-icons {
    font-size: 19px;
  }
  /* Compteurs des statuts */
  .statut-counters {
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
    font-size: 20px;
    margin-bottom: 5px;
  }
  .counter-value strong {
    font-size: 28px;
  }
  .counter-value .material-icons {
    font-size: 30px;
  }
  .counter-selected {
    margin-left: auto;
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
    background: var(--white);
    font-family: inherit;
    font-size: 14px;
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
    font-size: 17px;
    font-weight: 600;
  }
  .fiche-content {
    padding: 15px;
  }
  /* Adresse et contacts */
  .logement-info {
    display: grid;
    grid-template-columns: 1.2fr 1fr;
    gap: 12px;
  }
  .logement-adresse,
  .logement-contact {
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 13px;
    line-height: 1.6;
  }
  .logement-contact {
    border-left: 1px solid #ddd;
    padding-left: 12px;
  }
  .statut-loc {
    font-size: 14px;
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
    font-size: 18px;
    flex-shrink: 0;
  }
  .logement-contact a {
    color: #007eaf;
    text-decoration: none;
  }
  .commune {
    font-weight: 600;
  }
  /* Détails de la fiche */
  .fiche-details {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    border-top: 1px solid #ddd;
    margin-top: 12px;
    padding-top: 12px;
    font-size: 14px;
  }
  .fiche-details label {
    display: block;
    font-size: 14px;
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
    margin: 15px 0;
    font-size: 12px;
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
  }
  .secondary-text {
    color: #777;
    font-size: 12px;
  }
  .message,
  .error {
    text-align: center;
    padding: 20px;
  }
  .error {
    color: #c10015;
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
    .page-header h1 {
      /* font-size: 19px; */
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
      font-size: 12px;
    }
    .fiche-details {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>