<script setup>
  import {
    ref,
    computed,
    watch,
    onBeforeUnmount,
  } from 'vue'
  import { prepareImage } from '../services/imageService.mjs'
  import ConfirmDialog from './ConfirmDialog.vue'

  const props = defineProps({
    idTache: {
      type: Number,
      default: null,
    },
    idFichetvx: {
    type: Number,
    default: null,
  },
    disabled: {
      type: Boolean,
      default: false,
    },
  })

  const model = defineModel({
    type: Object,
    required: true,
  })

  const emit = defineEmits(['processing'])

  const fileInput = ref(null)
  const cameraInput = ref(null)
  const confirmDialog = ref(null)
  const previewDialog = ref(null)

  const localUrl = ref(null)
  const processing = ref(false)
  watch(
    processing,
    (value) => {
      emit('processing', value)
    },
    { flush: 'sync' },
  )
  const error = ref(null)

  let disposed = false
  // AUTORISATION DE MODIFICATION
  const canEdit = computed(() => {
    const validTache =
      Number.isInteger(props.idTache) &&
      props.idTache > 0
    const validFiche =
      Number.isInteger(props.idFichetvx) &&
      props.idFichetvx > 0
    return (
      (validTache || validFiche) &&
      !props.disabled &&
      !processing.value
    )
  })
  // URL DE PREVISUALISATION
  const previewUrl = computed(() => {
    if (model.value.removed) return null
    if (model.value.pendingFile) {
      return localUrl.value
    }
    return model.value.fichier?.url ?? null
  })
  // NOM DU FICHIER
  const fileName = computed(() => {
    if (model.value.removed) return ''
    return (
      model.value.pendingFile?.name ??
      model.value.fichier?.nom ??
      ''
    )
  })
  const isPdf = computed(() => {
    if (model.value.removed) return false
    if (model.value.pendingFile) {
      return model.value.pendingFile.type === 'application/pdf'
    }
    return model.value.fichier?.mime_type === 'application/pdf'
  })
  const fileSize = computed(() =>
    model.value.pendingFile?.size ??
    model.value.fichier?.poids ??
    0
  )
  function formatFileSize(size) {
    if (size >= 1024 * 1024) {
      return `${(size / (1024 * 1024)).toFixed(1)} Mio`
    }

    return `${Math.ceil(size / 1024)} Kio`
  }
  // GESTION DE L'URL LOCALE
  function releaseLocalUrl() {
    if (localUrl.value) {
      URL.revokeObjectURL(localUrl.value)
      localUrl.value = null
    }
  }
  watch(
    () => model.value.pendingFile,
    (file) => {
      releaseLocalUrl()
      if (file instanceof File) {
        localUrl.value = URL.createObjectURL(file)
      }
    },
    { immediate: true }
  )
  // SELECTION D'UN FICHIER
  function selectFile() {
    if (!canEdit.value) return
    fileInput.value?.click()
  }
  // PRISE D'UNE PHOTO
  function takePhoto() {
    if (!canEdit.value) return
    cameraInput.value?.click()
  }
  const MAX_PDF_SIZE = 4 * 1024 * 1024
  // TRAITEMENT DU FICHIER SELECTIONNE
  async function onFileSelected(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !canEdit.value) return
    error.value = ''
    processing.value = true
    try {
      let preparedFile
      if (file.type === 'application/pdf') {
        // TRAITEMENT PDF
        if (!file.size) {
          throw new Error('Le fichier PDF est vide.')
        }
        if (file.size > MAX_PDF_SIZE) {
          throw new Error('Le fichier PDF dépasse 4 Mio.')
        }
        preparedFile = file
      } else {
        // TRAITEMENT IMAGE
        const result = await prepareImage(file)
        if (result.error) {
          throw new Error(result.error)
        }
        preparedFile = result.data
      }
      if (disposed) return
      model.value = {
        ...model.value,
        pendingFile: preparedFile,
        removed: false,
      }
    } catch (err) {
      if (!disposed) {
        error.value = err.message
      }
    } finally {
      processing.value = false
    }
  }
  // SUPPRESSION LOCALE DU FICHIER
  async function removeFile() {
    if (!canEdit.value || !previewUrl.value) return
    const confirmed = await confirmDialog.value.confirm({
      title: 'Suppression du fichier',
      message: 'Voulez-vous supprimer ce fichier ?',
      icon: 'delete_outline',
      confirmLabel: 'Supprimer',
      cancelLabel: 'Annuler',
      danger: true,
    })
    if (!confirmed || disposed || !canEdit.value) return
    model.value = {
      ...model.value,
      pendingFile: null,
      removed: Boolean(model.value.fichier),
    }
    error.value = null
  }
  // AGRANDISSEMENT DE LA PHOTO
  function openPreview() {
    if (!previewUrl.value) return
    if (isPdf.value) {
      window.open(
        previewUrl.value,
        '_blank',
        'noopener,noreferrer'
      )
      return    }

    previewDialog.value?.showModal()
  }
  // function openPreview() {
  //   if (!previewUrl.value) return
  //   previewDialog.value?.showModal()
  // }
  function closePreview() {
    previewDialog.value?.close()
  }
  // LIBERATION DES RESSOURCES
  onBeforeUnmount(() => {
    disposed = true
    releaseLocalUrl()
    if (processing.value) {
      processing.value = false
    }
  })
</script>

<template>
  <div class="file-slot" :class="{ 'file-slot-empty': !previewUrl }">
    <!-- SELECTEUR DE FICHIER -->
    <input
      ref="fileInput"
      type="file"
      accept="image/*,.heic,.heif,application/pdf,.pdf"
      hidden
      :disabled="!canEdit"
      @change="onFileSelected"
    />
    <!-- APPAREIL PHOTO -->
    <input
      ref="cameraInput"
      type="file"
      accept="image/*"
      capture="environment"
      hidden
      :disabled="!canEdit"
      @change="onFileSelected"
    />
    <!-- PREVISUALISATION -->
    <div class="file-slot-preview" :class="{ 'has-file': previewUrl }">
      <div
        v-if="processing"
        class="file-slot-placeholder"
      >
        <span class="material-icons file-slot-spinner">
          sync
        </span>
        <span>Traitement en cours...</span>
      </div>
      <!-- PDF -->
      <div
        v-else-if="previewUrl && isPdf"
        class="file-slot-placeholder pdf-preview"
      >
        <span class="material-icons pdf-icon">
          picture_as_pdf
        </span>
        <span class="pdf-name">{{ fileName }}</span>
        <span class="pdf-size">{{ formatFileSize(fileSize) }}</span>
      </div>
      <!-- IMAGE -->
      <img
        v-else-if="previewUrl"
        :src="previewUrl"
        :alt="fileName"
        loading="lazy"
        draggable="false"
        @contextmenu.prevent
      />
      <!-- AUCUN FICHIER -->
      <div
        v-else
        class="file-slot-placeholder"
      >
        <span class="material-icons">
          attach_file
        </span>
        <span>Aucun fichier</span>
      </div>
    </div>
    <!-- NOM DU FICHIER -->
    <div v-if="fileName"      
      class="file-slot-name"
      :title="fileName"
    >
      {{ fileName || '\u00A0' }}
    </div>
    <!-- BOUTONS -->
    <div class="file-slot-actions">
      <!-- AGRANDIR -->
      <button
        v-if="previewUrl"
        type="button"
        class="btn btn-primary"
        :tooltip="isPdf ? 'Ouvrir le PDF' : 'Agrandir la photographie'"
        :disabled="processing"
        @click="openPreview"
      >
        <span class="material-icons">
          {{ isPdf ? 'open_in_new' : 'zoom_in' }}
        </span>
      </button>
      <!-- SELECTIONNER -->
      <button
        type="button"
        class="btn btn-primary"
        :tooltip="
          previewUrl
            ? 'Remplacer le fichier'
            : 'Choisir un fichier'
        "
        :disabled="!canEdit"
        @click="selectFile"
      >
        <span class="material-icons">
          folder_open
        </span>
      </button>
      <!-- PRENDRE UNE PHOTO -->
      <button
        type="button"
        class="btn btn-primary"
        data-tooltip="Prendre une photographie"
        :disabled="!canEdit"
        @click="takePhoto"
      >
        <span class="material-icons">
          photo_camera
        </span>
      </button>
      <!-- SUPPRIMER -->
      <button
        v-if="previewUrl"
        type="button"
        class="btn file-slot-delete"
        data-tooltip="Supprimer la photographie"
        :disabled="!canEdit"
        @click="removeFile"
      >
        <span class="material-icons">
          delete_outline
        </span>
      </button>
    </div>
    <!-- MESSAGE D'ERREUR -->
    <div
      v-if="error"
      class="file-slot-error"
      role="alert"
    >
      {{ error }}
    </div>
    <!-- CONFIRMATION -->
    <ConfirmDialog ref="confirmDialog" />
    <!-- PHOTO AGRANDIE -->
    <dialog
      ref="previewDialog"
      class="file-slot-dialog"
      @click.self="closePreview"
    >
      <div class="file-slot-dialog-content">
        <button
          type="button"
          class="btn btn-primary file-slot-dialog-close"
          @click="closePreview"
        >
          <span class="material-icons">
            close
          </span>
        </button>
        <img
          v-if="previewUrl"
          :src="previewUrl"
          :alt="fileName"
          draggable="false"
          @contextmenu.prevent
        />
      </div>
    </dialog>
  </div>
</template>

<style scoped>
  .file-slot {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .file-slot-empty {
    order: 1;
  }
  .file-slot-preview {
    width: 100%;
    height: 180px;
    box-sizing: border-box;
    border: 1px dashed #b9b9b9;
    border-radius: 6px;
    background: #f5f5f5;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }  
  .file-slot-preview.has-file {
    border-style: solid;
  }
  @media (max-width: 600px) {
    .file-slot-preview {
      height: 130px;
    }
  }
  .file-slot-preview img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    user-select: none;
    -webkit-user-drag: none;
    -webkit-touch-callout: none;
  }
  .file-slot-placeholder {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    color: #777;
    font-size: 1.3rem;
    text-align: center;
  }
  .file-slot-placeholder .material-icons {
    font-size: 3.6rem;
  }
  .file-slot-name {
    font-size: 1.2rem;
    color: #666;
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .file-slot-actions {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .file-slot-actions .btn {
    width: 36px;
    height: 36px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .file-slot-actions .material-icons {
    font-size: 2.2rem;
  }
  .file-slot-delete {
    background: var(--orange);
    color: var(--white);
    border: none;
  }
  .file-slot-actions .btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  .file-slot-error {
    color: #b3261e;
    font-size: 1.3rem;
    text-align: center;
  }
  /* ANIMATION DE TRAITEMENT */
  .file-slot-spinner {
    animation: file-slot-spin 1s linear infinite;
  }
  @keyframes file-slot-spin {
    to {
      transform: rotate(360deg);
    }
  }
  /* PHOTO AGRANDIE */
  .file-slot-dialog {
    padding: 0;
    border: none;
    border-radius: 8px;
    max-width: 95vw;
    max-height: 95vh;
    background: #222;
  }
  .file-slot-dialog::backdrop {
    background: rgb(0 0 0 / 80%);
  }
  .file-slot-dialog-content {
    position: relative;
    padding: 10px;
  }
  .file-slot-dialog-content img {
    display: block;
    max-width: 90vw;
    max-height: 85vh;
    object-fit: contain;
    user-select: none;
    -webkit-user-drag: none;
    -webkit-touch-callout: none;
  }
  .file-slot-dialog-close {
    position: absolute;
    top: 16px;
    right: 16px;
    z-index: 1;
    width: 36px;
    height: 36px;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  /* PDF */
  .pdf-preview {
    width: 100%;
    min-width: 0;
    padding: 8px;
    box-sizing: border-box;
  }
  .pdf-preview .material-icons.pdf-icon {
    font-size: 4.8rem;
    color: #b71c1c;
  }
  .pdf-name {
    font-size: 1.2rem;
    font-weight: 600;
    color: var(--blue);
    text-align: center;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .pdf-size {
    font-size: 1.1rem;
    color: #777;
  }
</style>
