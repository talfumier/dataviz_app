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
    return (
      Number.isInteger(props.idTache) &&
      props.idTache > 0 &&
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
  // TRAITEMENT DU FICHIER SELECTIONNE
  async function onFileSelected(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !canEdit.value) return
    error.value = null
    processing.value = true
    try {
      const result = await prepareImage(file)
      if (disposed) return
      if (result.error) {
        error.value = result.error
        return
      }
      model.value = {
        ...model.value,
        pendingFile: result.data,
        removed: false,
      }
    } catch (err) {
      if (!disposed) {
        error.value =
          err.message || 'Impossible de traiter le fichier'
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
    previewDialog.value?.showModal()
  }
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
      accept="image/*,.heic,.heif"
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
      <img
        v-else-if="previewUrl"
        :src="previewUrl"
        :alt="fileName"
        loading="lazy"
        draggable="false"
        @contextmenu.prevent
      />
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
        data-tooltip="Agrandir la photographie"
        :disabled="processing"
        @click="openPreview"
      >
        <span class="material-icons">
          zoom_in
        </span>
      </button>
      <!-- SELECTIONNER -->
      <button
        type="button"
        class="btn btn-primary"
        :data-tooltip="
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
    font-size: 13px;
    text-align: center;
  }
  .file-slot-placeholder .material-icons {
    font-size: 36px;
  }
  .file-slot-name {
    font-size: 12px;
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
    font-size: 22px;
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
    font-size: 13px;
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
</style>
