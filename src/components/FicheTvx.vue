<script setup>
  import { ref, computed, watch, onMounted, onUnmounted, nextTick,inject } from 'vue'
  import { useRoute, useRouter,onBeforeRouteLeave,onBeforeRouteUpdate } from 'vue-router'
  import Header from '@/components/Header.vue'
  import Tache from './Tache.vue'
  import ConfirmDialog from './ConfirmDialog.vue'
  import {
    loadFichesTvx,
    loadReferentiels,
    getNumFiche,
    saveFicheTvx
  } from '@/services/tvxService.mjs'
  import {uploadFile} from '../services/fileService.mjs'
  import { openWindow,formatDateInput,normalize } from '@/services/utilityService.mjs'
  import LoadingErrorDialog from './LoadingErrorDialog.vue'
  import FileSlot from './FileSlot.vue'

  const route = useRoute()
  const router = useRouter()

  const loading = ref(false)
  const saving = ref(false)
  const error = ref(null)

  const {canAccess } = inject('auth')
  
  const fiche = ref(null)
  const infosExpanded = ref(false)
  const taches = ref([])
  const tachesDeleted=ref([])
  const logements = ref([])
  const statuts = ref([])
  const types = ref([])
  const FILE_FIELDS = {
    pb1: 'idFichier_pb1',
    pb2: 'idFichier_pb2',
    res1: 'idFichier_res1',
    res2: 'idFichier_res2',
  }
  const FICHE_FILE_FIELDS = {
    f1: 'idFichier1',
    f2: 'idFichier2',
  }
  const processingFiles = ref(0)
  const isProcessingFiles = computed(
    () => processingFiles.value > 0
  )
  
  let channel
  const confirmDialog = ref(null)

  const idFichetvx = computed(() =>
    route.params.idFichetvx ?? null
  )
  const isCreation = computed(() =>
    idFichetvx.value === null
  )
  const title = computed(() =>
    isCreation.value
      ? 'Nouvelle fiche'
      : fiche.value
        ? `${getNumFiche(fiche.value)}`
        : ''
  )
  const statutsFiche = computed(() =>
    statuts.value.filter(s => s.objet === 'fiche')
  )
  const statutsTache = computed(() =>
    statuts.value.filter(s => s.objet === 'tache')
  )
  const typesFiche = computed(() =>
    types.value.filter(t => t.objet === 'fiche')
  )
  const typesTache = computed(() =>
    types.value.filter(t => t.objet === 'tache')
  )
  const logement = computed(() =>
    logements.value.find(l =>
      String(l.idLogement) === String(fiche.value?.idLogement)
    ) ?? null
  )
  const isPartiesCommunes = computed(() =>
    normalize(logement.value?.type_logement) === 'parties communes'
  )
  //Sélection du logement par recherche 
  const searchLogement = ref('')
  const showLogements = ref(false)
  const logementsFiltres = computed(() => {
    const keys = normalize(searchLogement.value)
      .split(',')
      .map(word => word.trim())
      .filter(Boolean)
    return logements.value.filter(l => {
      const searchableText = normalize([
        l.idLogement,
        l.adresse,
        l.adresse2,
        l.etage,
        l.codepostal,
        l.commune,
        ...(l.contacts ?? []).map(c => c.nomfamille)
      ].join(' '))
      return !keys.length ||
        keys.some(key => searchableText.includes(key))
    })
  })
  function selectLogement(l) {
    fiche.value.idLogement = l.idLogement
    searchLogement.value = ''
    showLogements.value = false
  }
  const datesError = computed(() => {
    if (!fiche.value) return null
    const dateDebut = fiche.value.date_debut
    const dateFin = fiche.value.date_fin
    // Vérification des dates de la fiche
    if (dateDebut && dateFin && dateFin < dateDebut) {
      return 'La date de fin de la fiche est antérieure à sa date de début.'
    }
    // Vérification des dates des tâches
    for (const [index, tache] of taches.value.entries()) {
      if (
        tache.date_debut &&
        tache.date_res &&
        tache.date_res < tache.date_debut
      ) {
        return `Tâche n° ${index + 1} : la date de résolution est antérieure à la date de début.`
      }
      if (
        tache.date_debut &&
        (!dateDebut || tache.date_debut < dateDebut)
      ) {
        return `Tâche n° ${index + 1} : la date de début est antérieure à celle de la fiche ou celle-ci n'est pas renseignée.`
      }
      if (
        tache.date_res &&
        (!dateFin || tache.date_res > dateFin)
      ) {
        return `Tâche n° ${index + 1} : la date de résolution est postérieure à la date de fin de la fiche ou celle-ci n'est pas renseignée.`
      }
    }
    return null
  })
  const isValid = computed(() =>
    !!fiche.value?.idLogement &&
    !!fiche.value?.idType &&
    !!fiche.value?.idStatut &&
    !datesError.value &&
    taches.value.every(tache =>
      !!tache.idType &&
      !!tache.idStatut
    )
  )
  function newFiche() {
    return {
      idFichetvx: null,
      idLogement: route.query.idLogement ?? '',
      numseq: null,
      idType: null,
      idStatut: 5,
      demandeur: '',
      responsable: '',
      date_visite: null,
      date_debut: null,
      date_fin: null,
      idFichier1: null,
      idFichier2: null,
      files: newFicheFileSlots(),
      mig_text: '',
    }
  }
  //Etat initial
  const initialState = ref(null)
  function getCurrentState() {
    return JSON.stringify({
      fiche: fiche.value,
      taches: taches.value,
      tachesDeleted: tachesDeleted.value,
    },
    (key, value) => {
      if (value instanceof File) {
        return {
          name: value.name,
          size: value.size,
          type: value.type,
          lastModified: value.lastModified,
        }
      }
      return value
    }
  )
  }
  const isModified = computed(() => {
    return initialState.value !== null &&
      getCurrentState() !== initialState.value
  })
 const canSave = computed(
    () =>
      canAccess.value &&
      isValid.value &&
      isModified.value &&
      !saving.value &&
      !loading.value &&
      !isProcessingFiles.value
  )
  //Enregister la fiche    
  async function saveFiche() {
    if (!canSave.value) return
    saving.value = true
    try {
      // PREPARATION DE LA FICHE ET UPLOAD DE SES FICHIERS
      const preparedFiche = await prepareFiche()
      // PREPARATION DES TACHES ET UPLOAD DE LEURS FICHIERS
      const preparedTaches = await prepareTaches()
      // ENREGISTREMENT DE LA FICHE
      const result = await saveFicheTvx(
        preparedFiche,
        preparedTaches,
        tachesDeleted.value,
      )
      if (result.error) {
        window.alert(result.error)
        return
      }
      // NOTIFICATION DES AUTRES FENETRES
      channel?.postMessage({
        type: 'fiche-updated',
        idFichetvx: result.idFichetvx,
      })
      if (isCreation.value) {
        // PASSAGE DU MODE CREATION AU MODE MODIFICATION
        allowSavedNavigation = true
        try {
          await router.replace({
            name: 'fiche-tvx',
            params: {
              idFichetvx: result.idFichetvx,
            },
          })
        } finally {
          allowSavedNavigation = false
        }
      } else {
        // RECHARGEMENT DE LA FICHE ET DE SES TACHES
        await init()
      }
    } catch (error) {
      window.alert(error.message)
    } finally {
      saving.value = false
    }
  }
  //Revenir à la version enregistrée (modification) ou aux valeurs par défaut (création)  
  const canUndo = computed(
    () =>
      canAccess.value &&
      isModified.value &&
      !saving.value &&
      !loading.value &&
      !isProcessingFiles.value
  )
  async function undoFiche() {
    if (!canUndo.value) return
    if (!await confirmDialog.value.confirm({
      title: 'Annuler les modifications',
      message: 'Toutes les modifications non enregistrées seront perdues.',
      icon: 'undo',
      confirmLabel: 'Confirmer',
      cancelLabel: 'Continuer la saisie',
    })) return
    const state = JSON.parse(initialState.value)
    fiche.value = state.fiche
    taches.value = state.taches
    tachesDeleted.value = state.tachesDeleted
  }
  let requestId=0
  //Initialisation
  let initializedPath = null
  async function init() {
    if (!canAccess.value) return
    const currentRequest = ++requestId
    const path = route.fullPath
    initializedPath = null
    fiche.value = null
    taches.value = []
    tachesDeleted.value = []
    initialState.value = null
    loading.value = true
    error.value = null
    try {
      const [result, refs] = await Promise.all([
        loadFichesTvx({
          mode: isCreation.value ? 'create' : 'edit',
          idFichetvx: idFichetvx.value
        }),
        loadReferentiels()
      ])
      // Ignorer les réponses obsolètes
      if (
        currentRequest !== requestId ||
        !canAccess.value ||
        path !== route.fullPath
      ) return
      if (result.error) {
        throw new Error(result.error)
      }
      if (refs.error) {
        throw new Error(refs.error)
      }
      logements.value = result.logements
      statuts.value = refs.statuts
      types.value = refs.types
      if (isCreation.value) {
        fiche.value = newFiche()
        taches.value = []
      } else {
        fiche.value = result.data[0] ?? null
        if (!fiche.value) {
          throw new Error('Fiche de travaux introuvable')
        }
        // Formatage des dates de la fiche
        fiche.value.date_visite = formatDateInput(fiche.value.date_visite)
        fiche.value.date_debut = formatDateInput(fiche.value.date_debut)
        fiche.value.date_fin = formatDateInput(fiche.value.date_fin)
        // Initialisation des fichiers de la fiche
        fiche.value.files = newFicheFileSlots(fiche.value)
        // Récupération des tâches
        taches.value = (result.taches ?? []).map(tache => ({
          ...tache,
          date_debut: formatDateInput(tache.date_debut),
          date_res: formatDateInput(tache.date_res),
          files: newFileSlots(tache),
        }))
      }
      initialState.value = getCurrentState()
      infosExpanded.value = isCreation.value
      initializedPath = path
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

  watch(
    [() => route.fullPath, canAccess],
    ([path, access]) => {
      window.name = 'dataviz-fiche'
      if (!access) {
        requestId++
        loading.value = false
        return
      }
      if (initializedPath !== path) {
        init()
      }
    },
    { immediate: true }
  )
  //GESTION DES TACHES
    // Ajustement des dates de la fiche en fonction des dates des tâches (fiche.date_debut : avancée si une tâche commence plus tôt,
    // fiche.date_fin : repoussée si une tâche se termine plus tard) - période de la fiche n'est jamais automatiquement raccourcie
  watch(
    () => taches.value.map(tache => [
      tache.date_debut,
      tache.date_res,
    ]),
    () => {
      if (!fiche.value || loading.value || saving.value) return
      for (const tache of taches.value) {
        // Ajustement de la date de début
        if (
          tache.date_debut &&
          (
            !fiche.value.date_debut ||
            tache.date_debut < fiche.value.date_debut
          )
        ) {
          fiche.value.date_debut = tache.date_debut
        }
        // Ajustement de la date de fin
        if (
          tache.date_res &&
          (
            !fiche.value.date_fin ||
            tache.date_res > fiche.value.date_fin
          )
        ) {
          fiche.value.date_fin = tache.date_res
        }
      }
    }
  )
  let tacheSeq = 0
  function newTache() {
    return {
      clientKey: ++tacheSeq,
      idTache: null,
      idFichetvx: fiche.value.idFichetvx,
      idType: null,
      idStatut: 25,
      pb_desc: '',
      idFichier_pb1: null,
      idFichier_pb2: null,
      date_debut: fiche.value.date_debut || '',
      res_desc: '',
      idFichier_res1: null,
      idFichier_res2: null,
      date_res: '',
      intervenant: '',
      files: newFileSlots(),
    }
  }
  function addTache() {
    if (
      !canAccess.value ||
      !fiche.value ||
      isCreation.value ||
      saving.value ||
      loading.value ||
      isProcessingFiles.value
    ) return
    taches.value.push(newTache())
  }
  async function removeTache(index) {
    if (
      !canAccess.value ||
      saving.value ||
      loading.value ||
      isProcessingFiles.value
    ) return
    const tache = taches.value[index]
    if (!tache) return
    if (!await confirmDialog.value.confirm({
      title: `Supprimer la tâche n° ${index + 1}`,
      message: tache.idTache != null
        ? 'La tâche et son historique seront définitivement supprimés lors de l’enregistrement de la fiche.'
        : 'Confirmez-vous la suppression de cette tâche ?',
      icon: 'delete',
      confirmLabel: 'Supprimer',
      danger: true,
    })) return
    if (!canAccess.value || taches.value[index] !== tache) return
    if (tache.idTache != null) {
      tachesDeleted.value.push(tache.idTache)
    }
    taches.value.splice(index, 1)
  }
  //FILE SLOTS
  function newFileSlot(fichier = null) {
    return {
      fichier,
      pendingFile: null,
      removed: false,
    }
  }
  function newFileSlots(tache = null) {
    return {
      pb1: newFileSlot(tache?.fichier_pb1 ?? null),
      pb2: newFileSlot(tache?.fichier_pb2 ?? null),
      res1: newFileSlot(tache?.fichier_res1 ?? null),
      res2: newFileSlot(tache?.fichier_res2 ?? null),
    }
  }
  function newFicheFileSlots(fiche = null) {
    return {
      f1: newFileSlot(fiche?.fichier1 ?? null),
      f2: newFileSlot(fiche?.fichier2 ?? null),
    }
  }
  function onFileProcessing(processing) {
    if (processing) {
      processingFiles.value++
    } else {
      processingFiles.value = Math.max(
        0,
        processingFiles.value - 1
      )
    }
  }  
  // PREPARATION DE LA FICHE
  async function prepareFiche() {
    const {
      files,
      fichier1,
      fichier2,
      ...preparedFiche
    } = fiche.value

    for (const [slot, field] of Object.entries(FICHE_FILE_FIELDS)) {
      const fileSlot = files[slot]

      if (fileSlot.pendingFile) {
        const result = await uploadFile(
          fileSlot.pendingFile,
          { idFichetvx: fiche.value.idFichetvx },
        )

        if (result.error) {
          throw new Error(result.error)
        }

        preparedFiche[field] = result.data.idFichier

      } else if (fileSlot.removed) {
        preparedFiche[field] = null

      } else {
        preparedFiche[field] = fiche.value[field] ?? null
      }
    }

    return preparedFiche
  }
  // PREPARATION DES TACHES
  async function prepareTaches() {
    const preparedTaches = []
    for (const tache of taches.value) {
      // COPIE DE LA TACHE SANS LES DONNEES LOCALES
      const {
        files,
        fichier_pb1,
        fichier_pb2,
        fichier_res1,
        fichier_res2,
        ...preparedTache
      } = tache
      // TRAITEMENT DES FICHIERS
      for (const [slot, field] of Object.entries(FILE_FIELDS)) {
        const fileSlot = files[slot]
        if (fileSlot.pendingFile) {
          // UPLOAD D'UN NOUVEAU FICHIER
          const result = await uploadFile(
            fileSlot.pendingFile,
            { idTache: tache.idTache }
          )
          if (result.error) {
            throw new Error(result.error)
          }
          preparedTache[field] = result.data.idFichier
        } else if (fileSlot.removed) {
          // SUPPRESSION DE LA REFERENCE
          preparedTache[field] = null
        } else {
          // CONSERVATION DE LA REFERENCE EXISTANTE
          preparedTache[field] = tache[field] ?? null
        }
      }
      preparedTaches.push(preparedTache)
    }
    return preparedTaches
  }
  //Screen resize observer
  const fichePage = ref(null)
  const ficheSticky = ref(null)
  let stickyObserver = null
  function updateStickyPositions() {
    const page = fichePage.value
    const sticky = ficheSticky.value
    const infos = infosHeader.value
    if (!page || !sticky) return
    // HAUTEUR DE L'ENTETE PRINCIPAL
    const stickyHeight = sticky.getBoundingClientRect().height
    page.style.setProperty(
      '--fiche-sticky-height',
      `${stickyHeight}px`,
    )
    // HAUTEUR DES INFORMATIONS GENERALES
    const infosHeight = infos
      ? infos.getBoundingClientRect().height
      : 0
    let offset = stickyHeight + infosHeight
    page.style.setProperty(
      '--infos-sticky-bottom',
      `${offset}px`,
    )
    // CALCUL DES POSITIONS DE CHAQUE TACHE
    for (const tache of page.querySelectorAll('.tache')) {
      const header = tache.querySelector('.tache-header')
      if (!header) continue
      const height = header.getBoundingClientRect().height
      tache.style.setProperty(
        '--tache-sticky-top',
        `${offset}px`,
      )
      offset += height
      tache.style.setProperty(
        '--tache-sticky-bottom',
        `${offset}px`,
      )
    }
  }
  function observeStickyHeaders() {
    if (!stickyObserver || !fichePage.value) return
    stickyObserver.disconnect()
    const headers = fichePage.value.querySelectorAll(
      '.sticky, .infos-header, .tache-header'
    )
    for (const header of headers) {
      stickyObserver.observe(header, {
        box: 'border-box',
      })
    }
    updateStickyPositions()
  }
  watch(
    () => [
      fiche.value,
      loading.value,
      error.value,
      ...taches.value.map(
        tache => tache.idTache ?? `new-${tache.clientKey}`
      ),
    ],
    observeStickyHeaders,
    { flush: 'post' },
  )
  //Sticky header
  const infosHeader = ref(null)
  const isInfosSticky = ref(false)
  function checkInfosSticky() {
    const header = infosHeader.value
    const content = infosContent.value
    if (!header || !content || !infosExpanded.value) {
      isInfosSticky.value = false
      return
    }
    isInfosSticky.value =
      content.getBoundingClientRect().top <
      header.getBoundingClientRect().bottom - 2
  }
  const infosContent = ref(null)
  const infosAnchor = ref(null)
  async function toggleInfosExpanded() {
    if (infosExpanded.value && !isInfosSticky.value) {
      // REPLIER LES INFORMATIONS GENERALES
      infosExpanded.value = false
    } else {
      // DEPLIER OU REVENIR AU DEBUT DU CONTENU
      infosExpanded.value = true
      await nextTick()
      infosAnchor.value?.scrollIntoView({
        behavior: 'instant',
        block: 'start',
      })
    }
    await nextTick()
    checkInfosSticky()
  }
  let allowSavedNavigation = false
  async function confirmNavigation() {
    if (allowSavedNavigation) return true
    // Interdire la navigation pendant un traitement
    if (saving.value || isProcessingFiles.value) {
      return false
    }
    // Aucune modification en cours
    if (!isModified.value) {
      return true
    }
    // Confirmation de l'abandon des modifications
    return await confirmDialog.value.confirm({
      title: 'Modifications non enregistrées',
      message: 'Des modifications n’ont pas été enregistrées.\n' +
        'Voulez-vous quitter cette fiche sans les enregistrer ?',
      icon: 'warning',
      confirmLabel: 'Quitter',
      cancelLabel: 'Rester',
      danger: true,
    })
  }
  // Navigation vers une autre page
  onBeforeRouteLeave(() => {
    return confirmNavigation()
  })
  // Navigation vers une autre fiche
  onBeforeRouteUpdate((to, from) => {
    if (to.fullPath === from.fullPath) {
      return true
    }
    return confirmNavigation()
  })
  function onBeforeUnload(event) {
    if (
      !isModified.value &&
      !saving.value &&
      !isProcessingFiles.value
    ) {
      return
    }
    event.preventDefault()
    event.returnValue = ''
  }
  watch(
    [isModified, saving, isProcessingFiles],
    ([modified, isSaving, isProcessing]) => {
      if (modified || isSaving || isProcessing) {
        window.addEventListener('beforeunload', onBeforeUnload)
      } else {
        window.removeEventListener('beforeunload', onBeforeUnload)
      }
    },
    { immediate: true }
  )
  function notifyFicheOpened() {
    if (window.name === 'dataviz-fiche') {
      channel?.postMessage({
        type: 'fiche-opened',
      })
    }
  }
  function notifyFicheClosed() {
    if (window.name === 'dataviz-fiche') {
      channel?.postMessage({
        type: 'fiche-closed',
      })
    }
  }
  onMounted(() => {
    document.title = 'HHSG - Fiche Travaux'
    channel = new BroadcastChannel('dataviz-travaux')
    channel.onmessage = async (event) => {
      // DEMANDE DE PRESENCE DE LA FENETRE FICHE
      if (event.data?.type === 'fiche-status-request') {
        notifyFicheOpened()
      }
      // SUPPRESSION DE LA FICHE EN COURS
      if (
        canAccess.value &&
        event.data?.type === 'fiche-deleted' &&
        !isCreation.value &&
        String(event.data.idFichetvx) === String(idFichetvx.value)
      ) {
        await init()
      }
    }
    // SIGNALER LA PRESENCE DE LA FENETRE
    notifyFicheOpened()
    stickyObserver = new ResizeObserver(updateStickyPositions)
    observeStickyHeaders()
    window.addEventListener('scroll', checkInfosSticky, {
      passive: true,
    })
    window.addEventListener('resize', checkInfosSticky)
    checkInfosSticky()
    window.addEventListener('pagehide', notifyFicheClosed)
  })
  onUnmounted(() => {
    requestId++
    notifyFicheClosed()
    window.removeEventListener('pagehide', notifyFicheClosed)
    channel?.close()
    channel = null
    stickyObserver?.disconnect()
    stickyObserver = null
    window.removeEventListener('scroll', checkInfosSticky)
    window.removeEventListener('resize', checkInfosSticky)
    window.removeEventListener('beforeunload', onBeforeUnload)
  })
</script>

<template>
  <main class="fiche-page" ref="fichePage">
    <ConfirmDialog ref="confirmDialog" />
    <LoadingErrorDialog v-if="canAccess && (loading || saving || isProcessingFiles)"
      :message="
        saving
          ? 'Enregistrement en cours...'
          : isProcessingFiles
            ? 'Préparation des fichiers...'
            : 'Chargement de la fiche...'
      "
    />
    <LoadingErrorDialog v-if="canAccess && !loading && error"
      :message="error"
      type="error"
    />
    <div class="sticky" ref="ficheSticky">
      <Header
        h1="HHSG - Fiche de travaux"
        role="private"
        window='dataviz-fiche'
        @retour-liste="openWindow(router,'dataviz-travaux',{name:'travaux'})"
      >     
        <template #navigation>
          <button 
            class="btn btn-primary "
            @click="openWindow(router,'dataviz-travaux',{name:'travaux'})"
          >
            <span class="material-icons">arrow_back</span>
            <span class="btn-label">Retour liste</span>
          </button>
        </template> 
        <template #bottom-lh>
          <div class="fiche-title">
            <h2>{{ title }}</h2>
          </div>
        </template>
        <template #bottom-rh>
          <div v-if="fiche && !error" class="fiche-actions">
            <button
              type="button"
              class="btn btn-primary undo"
              :disabled="!canUndo"
              tooltip="Annuler les modifications"
              @click="undoFiche"
            >
              <span class="material-icons">undo</span>
            </button>
            <button
              type="button"
              class="btn btn-primary btn-positive"
              :disabled="!canSave"
              @click="saveFiche"
            >
              <span class="material-icons">save</span>
              <span class="btn-label">
                {{ saving ? 'Enregistrement...' : isProcessingFiles ? 'Préparation...' : 'Enregistrer' }}
              </span>
            </button>
          </div>
        </template>
      </Header>      
    </div>
    <template v-if="fiche && !loading && !error">
      <!-- LOGEMENT RECHERCHE ET SELECTION -->
      <section class="fiche-section">
        <div v-if="isCreation" class="form-group">
          <label for="logement"><h2>{{isPartiesCommunes?'Résidence *':'Logement *'}}</h2></label>
          <div class="logement-select">
            <div class="logement-select-field">
              <input
                id="logement"
                v-model="searchLogement"
                type="text"
                autocomplete="off"
                :placeholder="logement
                  ? `${logement.idLogement} - ${logement.adresse}`
                  : 'Rechercher un logement...'"
                @focus="showLogements = true"
                @keydown.esc="showLogements = false"
              />
              <button
                type="button"
                class="logement-select-toggle"
                @click="showLogements = !showLogements"
              ></button>
            </div>
            <div
              v-if="showLogements"
              class="logement-options"
            >
              <div
                v-if="!logementsFiltres.length"
                class="logement-option"
              >
                Aucun logement trouvé
              </div>
              <button
                v-for="l in logementsFiltres"
                :key="l.idLogement"
                type="button"
                class="logement-option"
                :class="{
                  selected: fiche.idLogement === l.idLogement
                }"
                @click="selectLogement(l)"
              >
                <strong>
                  {{ l.idLogement }} - {{ l.adresse }}
                </strong>
                <div>
                  {{ l.codepostal }} {{ l.commune }}
                </div>
              </button>
            </div>
          </div>
        </div>
        <div v-if="logement" class="logement-info">
          <div class="logement-adresse">
            <span class="material-icons">home</span>
            <div>
              <strong>{{ logement.adresse }}</strong>
              <div v-if="logement.adresse2">
                {{ logement.adresse2 }}
              </div>
              <div v-if="logement.etage">
                {{ logement.etage }}
              </div>
              <div>
                {{ logement.codepostal }}
                {{ logement.commune }}
              </div>
            </div>
          </div>
          <!-- PARTIES COMMUNES -->
        <div v-if="isPartiesCommunes" class="logement-mig">
          <label for="mig-text">
            <strong>Parties communes</strong>
          </label>
          <textarea
            id="mig-text"
            v-model="fiche.mig_text"
            placeholder="Détails de la partie commune concernée (bâtiment, étage, escalier, local ...), personne à contacter ..."
            rows="4"
            :disabled="saving || !canAccess"
          ></textarea>
        </div>
        <!-- CONTACTS DE LA FAMILLE -->
        <div v-else-if="logement.contacts?.length"
          class="logement-contacts"
        >
          <div
            v-for="contact in logement.contacts"
            :key="contact.idFamille"
            class="contact"
          >
            <span class="material-icons">person</span>
            <div>
              <strong>{{ contact.nomfamille }}</strong>
              <div v-if="contact.telephone">
                <a :href="`tel:${contact.telephone}`">
                  {{ contact.telephone }}
                </a>
              </div>
            </div>
          </div>
        </div>
        <!-- STATUT DU LOGEMENT -->
        <div v-else class="logement-statut">
          {{ logement.statutloc || 'Statut non renseigné' }}
        </div>
        </div>
      </section>
     <!-- INFORMATIONS GENERALES -->
      <section class="fiche-section infos-section">
        <div ref="infosAnchor" class="infos-anchor"></div>
        <div
          ref="infosHeader"
          class="infos-header"
          :class="{ collapsed: !infosExpanded }"
        >
          <button
            type="button"
            class="fiche-section-toggle"
            @click="toggleInfosExpanded"
          >
            <span
              class="rotating-arrow"
              :class="{ expanded: infosExpanded && !isInfosSticky }"
            ></span>
            <h2>Informations générales</h2>
          </button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="isCreation || saving || isProcessingFiles"
            @click="addTache"
          >
            <span class="material-icons">add</span>
            <span class="btn-label">Ajouter une tâche</span>
          </button>
        </div>
        <div v-show="infosExpanded" 
          ref="infosContent"
          class="form-grid infos-content"
          >
          <div class="form-group">
            <label for="type">Type de travaux *</label>
            <select id="type" v-model="fiche.idType" required>
              <option :value="null" disabled>
                Sélectionner un type
              </option>
              <option
                v-for="type in typesFiche"
                :key="type.idType"
                :value="type.idType"
              >
                {{ type.desc }}
              </option>
            </select>
          </div>
          <div class="form-group">
            <label for="statut">Statut *</label>
            <select id="statut" v-model="fiche.idStatut" required>
              <option
                v-for="statut in statutsFiche"
                :key="statut.idStatut"
                :value="statut.idStatut"
              >
                {{ statut.desc }}
              </option>
            </select>
          </div>
          <div class="form-group">
            <label for="demandeur">Demandeur</label>
            <input
              id="demandeur"
              v-model.trim="fiche.demandeur"
              type="text"
            />
          </div>
          <div class="form-group">
            <label for="responsable">Responsable</label>
            <input
              id="responsable"
              v-model.trim="fiche.responsable"
              type="text"
            />
          </div>
          <div class="form-group">
            <label for="date-visite">Date de visite</label>

            <input
              id="date-visite"
              v-model="fiche.date_visite"
              type="date"
            />
          </div>
          <div class="form-group">
            <label for="date-debut">Date de début</label>
            <input
              id="date-debut"
              v-model="fiche.date_debut"
              type="date"
              :max="fiche.date_fin || undefined"
            />
          </div>
          <div class="form-group">
            <label for="date-fin">Date de fin</label>
            <input
              id="date-fin"
              v-model="fiche.date_fin"
              type="date"
              :min="fiche.date_debut || undefined"
            />
          </div>
          <div v-if="!isCreation" class="fiche-files">
            <FileSlot
              v-model="fiche.files.f1"
              :id-fichetvx="fiche.idFichetvx"
              :disabled="
                saving ||
                !canAccess ||
                (fiche.idFichier1 != null && !fiche.files.f1.fichier)
              "
              @processing="onFileProcessing"
            />
            <FileSlot
              v-model="fiche.files.f2"
              :id-fichetvx="fiche.idFichetvx"
              :disabled="
                saving ||
                !canAccess ||
                (fiche.idFichier2 != null && !fiche.files.f2.fichier)
              "
              @processing="onFileProcessing"
            />
          </div>          
          <div v-else class="fiche-files message">
            <span class="material-icons">info_outline</span>
            Enregistrez la fiche avant d'ajouter des fichiers.
          </div>
        </div>
      </section>
      <!-- TACHES -->
      <section class="fiche-section">
        <div class="taches-header">
          <h2>Tâches ({{ taches.length }})</h2>
        </div>
        <div v-if="datesError" class="dates-error" role="alert">
          <span class="material-icons">warning_amber</span>
          {{ datesError }}
        </div>
        <p v-if="!taches.length">
          Aucune tâche enregistrée
        </p>
        <div v-if="isCreation" class="fiche-section message">
            <span class="material-icons">info_outline</span>
            Enregistrez la fiche avant de pouvoir ajouter des tâches.
          </div>
        <Tache
          v-for="(tache, index) in taches"
          :key="tache.idTache !== null
            ? `db-${tache.idTache}`
            : `new-${tache.clientKey}`"
          :saving="saving"
          v-model="taches[index]"
          :numero="index + 1"
          :statuts="statutsTache"
          :types="typesTache"
          @remove="removeTache(index)"
          @processing="onFileProcessing"
        />
      </section>
    </template>
  </main>
</template>

<style scoped>
  .fiche-page {
    max-width: 800px;
    margin: 0 auto;
    color: var(--blue);
    font-size: 1.4rem;;
    padding:0 12px;
    --fiche-sticky-height: 157px;
    --tache-header-height: 44px;
  }
  .fiche-page * {
    box-sizing: border-box;
  } 
  .sticky :deep(.page-header) {
    position: static;
  }
  div.sticky {
    position:sticky;
    top:0;
    z-index: 100;
    background: var(--white);
  }
  .fiche-section {
    background-color: var(--white);
    border: 1px solid #d6dde5;
    border-radius: 10px;
    padding: 10px 10px 10px;
    margin-bottom: 16px;
  }
  .fiche-section:has(.taches-header) {
    border-radius: 0;
  }
  .infos-section {
    display: contents;
  }
  .infos-header {
    position: sticky;
    top: var(--fiche-sticky-height, 157px);
    height: auto;
    min-height: 44px;
    z-index: 21;
    box-sizing: border-box;
    background-color: var(--beige);
    width: 100%;
    border: 1px solid #d6dde5;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 0 12px;
  }
  .infos-header .rotating-arrow {
    transform: rotate(0deg);
  }
  .infos-header .rotating-arrow.expanded {
    transform: rotate(180deg);
  }
  .infos-header .fiche-section-toggle {
    flex: 1;
    width: auto;
    padding: 0;
    background: transparent;
    border: none;
    justify-content: flex-start;
    gap: 8px;
  }
  .infos-header .btn {
    flex-shrink: 0;
  }
  .infos-content {
    scroll-margin-top: var(--infos-sticky-bottom, 213px);
    border: 1px solid #d6dde5;
    border-top: none;
    border-radius: 0 0 8px 8px;
    margin-bottom: 12px;
  }
  .infos-anchor {
    height: 0;
    scroll-margin-top: var(--fiche-sticky-height, 157px);
    pointer-events: none;
  }
  .fiche-section h2 {
    color: var(--blue);
    font-size: 1.8rem;
    margin: 0 0 10px;
  }
  .fiche-title {
    display: flex;
    justify-content: space-between;
    align-items: center;
    /* flex-wrap: wrap; */
    height:30px;
    /* gap: 12px;
    margin-bottom: 16px; */
  }
  .fiche-title h2 {
    margin: 0;
  }
  .fiche-title .btn {
    flex-shrink: 0;
  }
  .fiche-actions {
    display: flex;
    align-items: stretch;
    gap: 8px;
  }
  .btn.btn-primary.undo {
    background-color: grey;
  }
  /* RECHERCHE ET SELECTION DES LOGEMENTS */
  .logement-select {
    position: relative;
  }
  .logement-select-field {
    position: relative;
  }
  .logement-select-field input {
    padding-right: 40px;
  }
  .logement-select-toggle {
    position: absolute;
    right: 10px;
    top: 50%;
    transform: translateY(-50%);
    width: 24px;
    height: 24px;
    padding: 0;
    border: none;
    background-color: transparent;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%2330277e' d='M4 8 L12 16 L20 8 Z'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-size: 24px 24px;
    background-position: center;
    cursor: pointer;
  }
  .logement-options {
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    z-index: 100;
    max-height: 300px;
    overflow-y: auto;
    background: var(--white);
    border: 1px solid #d6dde5;
    border-radius: 8px;
    margin-top: 4px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  }
  .logement-option {
    display: block;
    width: 100%;
    padding: 10px 12px;
    text-align: left;
    font: inherit;
    color: inherit;
    background: var(--white);
    border: none;
    border-bottom: 1px solid #eee;
    cursor: pointer;
  }
  .logement-option:hover {
    background: var(--beige);
  }
  .logement-option.selected {
    background: var(--beige);
    color: var(--blue);
    border-left: 4px solid var(--orange);
  }
  .form-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 10px;    
    background-color: var(--white);
    padding:16px;
  }
  .logement-info {
    background-color: var(--beige);
    border-radius: 8px;
    border: 1px solid #d6dde5;
    padding: 14px;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .logement-adresse,
  .contact {
    display: flex;
    align-items: flex-start;
    gap: 10px;
  }
  .logement-contacts {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .logement-info .material-icons {
    color: var(--blue);
    font-size: 2.4rem;
  }
  .logement-statut,
  .logement-contacts {
    border-left: 1px solid #ddd;
    padding-left: 12px;
  }
  .logement-statut {
    color: #666;
    font-weight: 600;
  }
  .contact a {
    color: var(--blue);
    text-decoration: none;
  }
  @media (max-width: 600px) {
    .form-grid,
    .logement-info {
      grid-template-columns: 1fr;
    }
    .logement-statut,
    .logement-contacts {
      border-left: none;
      border-top: 1px solid #ddd;
      padding-left: 0;
      padding-top: 10px;
    }
  }
  /* LOCALISATION PARTIES COMMUNES */
  .logement-mig {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 5px;
    min-width: 0;
    padding-left: 10px;
    border-left: 1px solid #ddd;
  }
  .logement-mig label {
    color: var(--blue);
    font-size: 1.3rem;
  }
  .logement-mig textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 6px 8px;
    border: 1px solid #ccc;
    border-radius: 5px;
    font-family: inherit;
    font-size: 1.4rem;;
    resize: vertical;
  }
  .logement-mig textarea:focus {
    outline: none;
    border-color: var(--cyan);
  }
  /* INFOS GENERALES TOGGLE */
  .fiche-section-toggle {
    display: flex;
    justify-content: flex-start;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 12px;
    color: var(--blue);
    cursor: pointer;
    font: inherit;
    text-align: left;
  }
  .fiche-section-toggle h2 {
    margin: 0;
  }
  /* TACHES */
  .taches-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 16px;
  }
  .taches-header h2 {
    margin: 0;
  }
  .dates-error {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px;
    margin-bottom: 12px;
    border-radius: 6px;
    background: #fef2f2;
    color: #b91c1c;
    font-size: 1.3rem;
  }
  .fiche-files {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    margin-top: 10px;
  }
  .fiche-section.message,.fiche-files.message {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 12px;
    padding: 10px;
    border-radius: 6px;
    background: var(--beige);
    color: var(--blue);
    font-size: 1.3rem;
  }
   
</style>