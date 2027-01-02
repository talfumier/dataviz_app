<script setup>
  import { ref, computed,nextTick, onMounted, onUnmounted } from 'vue'
  import FileSlot from './FileSlot.vue'

  const props = defineProps({
    numero: {
      type: Number,
      required: true
    },
    statuts: {
      type: Array,
      default: () => []
    },
    types: {
      type: Array,
      default: () => []
    },
    files: {
      pb1: {
        fichier: null,
        pendingFile: null,
        removed: false,
      },
      pb2: {
        fichier: null,
        pendingFile: null,
        removed: false,
      },
      res1: {
        fichier: null,
        pendingFile: null,
        removed: false,
      },
      res2: {
        fichier: null,
        pendingFile: null,
        removed: false,
      },
    },
    saving: {
      type: Boolean,
      default: false,
    }
  })

  const tache = defineModel({
    type: Object,
    required: true
  }) 

  const emit = defineEmits(['remove','processing'])

  const expanded = ref(true)
  const tacheHeader = ref(null)

  const statut = computed(() =>
    props.statuts.find(s =>
      s.idStatut === tache.value.idStatut
    ) ?? null
  )
  const type = computed(() =>
    props.types.find(t =>
      t.idType === tache.value.idType
    ) ?? null
  )
  const canAddFiles = computed(() => {
    return (
      Number.isInteger(tache.value.idTache) &&
      tache.value.idTache > 0 &&
      !!tache.value.files
    )
  })
  //Sticky headers
  const isSticky = ref(false)
  function checkSticky() {
    const header = tacheHeader.value
    const content = tacheContent.value
    if (!header || !content || !expanded.value) {
      isSticky.value = false
      return
    }
    isSticky.value =
      content.getBoundingClientRect().top <
      header.getBoundingClientRect().bottom - 2
  }
  const tacheContent = ref(null)
  async function toggleExpanded() {
    if (expanded.value && !isSticky.value) {
      // REPLIER LA TACHE
      expanded.value = false
    } else {
      // DEPLIER OU REVENIR AU DEBUT DE LA TACHE
      expanded.value = true
      await nextTick()
      tacheContent.value?.scrollIntoView({
        behavior: 'instant',
        block: 'start',
      })
    }
    await nextTick()
    checkSticky()
  }
  onMounted(() => {
    window.addEventListener('scroll', checkSticky, {
      passive: true,
    })
    window.addEventListener('resize', checkSticky)
    checkSticky()
  })
  onUnmounted(() => {
    window.removeEventListener('scroll', checkSticky)
    window.removeEventListener('resize', checkSticky)
  })
</script>
<template>
  <article class="tache" :style="{ '--tache-index': numero - 1 }">
    <!-- ENTETE DE LA TACHE -->
    <div class="tache-header" ref="tacheHeader">
      <button
        type="button"
        class="tache-toggle"
        @click="toggleExpanded"
      >
        <span
          class="rotating-arrow"
          :class="{ expanded: expanded && !isSticky }"
        ></span>
        <strong>Tâche n° {{ numero }}</strong>
        <span v-if="type" class="label">
          — {{ type.desc }}
        </span>
      </button>
      <span class="tache-statut">
        {{ statut?.desc ?? '' }}
      </span>
      <button
        type="button"
        class="btn-remove"
        tooltip="Retirer la tâche"
        @click="emit('remove')"
      >
        <span class="material-icons">delete_outline</span>
      </button>
    </div>
    <!-- CONTENU DE LA TACHE -->
    <div v-show="expanded" class="tache-content" ref="tacheContent">
      <div class="form-grid">
        <div class="form-group">
          <label>Type de tâche *</label>
          <select v-model="tache.idType" required>
            <option :value="null" disabled>
              Sélectionner un type
            </option>
            <option
              v-for="type in types"
              :key="type.idType"
              :value="type.idType"
            >
              {{ type.desc }}
            </option>
          </select>
        </div>
        <div class="form-group">
          <label>Statut *</label>
          <select v-model="tache.idStatut" required>
            <option
              v-for="statut in statuts"
              :key="statut.idStatut"
              :value="statut.idStatut"
            >
              {{ statut.desc }}
            </option>
          </select>
        </div>
      </div>
      <!-- PROBLEME -->
      <section class="tache-section">
        <h3>Problème constaté</h3>
        <div class="form-group">
          <label>Description du problème</label>
          <textarea
            v-model="tache.pb_desc"
            rows="4"
            placeholder="Décrire le problème constaté..."
          ></textarea>
          <div v-if="canAddFiles" class="tache-files">
            <FileSlot
              v-model="tache.files.pb1"
              :id-tache="tache.idTache"
              :disabled="tache.idFichier_pb1 != null &&
                !tache.files.pb1.fichier"
              @processing="emit('processing', $event)"
            />
            <FileSlot
              v-model="tache.files.pb2"
              :id-tache="tache.idTache"
              :disabled="tache.idFichier_pb2 != null &&
                !tache.files.pb2.fichier"
              @processing="emit('processing', $event)"
            />
          </div>
          <!-- MESSAGE NOUVELLE TACHE -->
          <div v-else class="tache-files-message">
            <span class="material-icons">info_outline</span>
            Enregistrez la tâche avant d'ajouter des fichiers.
          </div>
        </div>
      </section>
      <!-- RESOLUTION -->
      <section class="tache-section">
        <h3>Résolution</h3>
        <div class="form-group">
          <label>Description de la résolution</label>
          <textarea
            v-model="tache.res_desc"
            rows="4"
            placeholder="Décrire l'intervention réalisée..."
          ></textarea>
          <div v-if="canAddFiles" class="tache-files">
            <FileSlot
              v-model="tache.files.res1"
              :id-tache="tache.idTache"
              :disabled="tache.idFichier_res1 != null &&
                !tache.files.res1.fichier"
              @processing="emit('processing', $event)"
            />
            <FileSlot
              v-model="tache.files.res2"
              :id-tache="tache.idTache"
              :disabled="tache.idFichier_res2 != null &&
                !tache.files.res2.fichier"
              @processing="emit('processing', $event)"
            />
          </div>
        </div>
        <!-- <div class="form-grid">
          <div class="form-group">
            <label>Intervenant</label>
            <input
              v-model.trim="tache.intervenant"
              type="text"
            />
          </div>
          <div class="form-group">
            <label>Date de résolution</label>
            <input
              v-model="tache.date_res"
              type="date"
            />
          </div>
        </div> -->
        <div class="form-grid">
          <div class="form-group intervenant">
            <label>Intervenant</label>
            <input
              v-model.trim="tache.intervenant"
              type="text"
            />
          </div>
          <div class="form-group">
            <label>Date de début</label>
            <input
              v-model="tache.date_debut"
              type="date"
              :max="tache.date_res || undefined"
            />
          </div>
          <div class="form-group">
            <label>Date de résolution</label>
            <input
              v-model="tache.date_res"
              type="date"
              :min="tache.date_debut || undefined"
            />
          </div>
        </div>
      </section>
    </div>
  </article>
</template>
<style scoped>
  .tache {
    display: contents;
  }
  .tache-header {
    position: sticky;
    top: var(--tache-sticky-top, 213px);
    height: auto;
    min-height: 44px;
    z-index: 20;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    padding: 4px 12px;
    box-sizing: border-box;
    background-color: var(--beige);
    border: 1px solid #d6dde5;
  }
  .tache-toggle {
    display: flex;
    align-items: center;
    flex: 1;
    gap: 8px;
    border: none;
    background: none;
    color: var(--blue);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .tache-toggle .material-icons {
    font-size: 2.4rem;
  }
  .tache-statut {
    font-size: 1.3rem;
    font-weight: 600;
  }
  .btn-remove {
    display: flex;
    align-items: center;
    border: none;
    background: none;
    color: #b91c1c;
    cursor: pointer;
  }
  .btn-remove .material-icons {
    font-size: 3rem;
  }
  .tache-content {
    padding: 16px 16px 0;
    border: 1px solid #d6dde5;
    border-top: none;
    border-radius: 0 0 8px 8px;
    background-color: var(--white);
    margin-bottom: 12px;
    scroll-margin-top: var(--tache-sticky-bottom, 269px);
  }
  .tache-section {
    /* margin-top: 16px; */
    margin-bottom: 10px;
    padding: 5px 12px;
    background-color: #f5f6f7;
    border-radius: 8px;
  }
  .tache-section h3 {
    color: var(--blue);
    font-size: 1.6rem;
    margin: 0 0 12px;
  }
  .form-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .tache-section .form-grid {
    margin-top: 12px;
  }
  .form-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .form-group.intervenant {
    grid-column: 1 / -1;
  }
  .form-group textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 10px 12px;
    border: 1px solid #d6dde5;
    border-radius: 8px;
    font: inherit;
    color: inherit;
    resize: vertical;
    min-height: 80px;
  }
  @media (max-width: 600px) {
    .form-grid {
      grid-template-columns: 1fr;
    }
    .tache-content {
      padding: 10px;
    }
  }
  /* FILES */
  .tache-files {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    margin-top: 12px;
    margin-bottom: 12px;
  }
  .tache-files-message {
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
  .tache-files-message .material-icons {
    font-size: 2rem;
    flex-shrink: 0;
  }
  .tache-toggle .rotating-arrow {
    transform: rotate(0deg);
  }
  .tache-toggle .rotating-arrow.expanded {
    transform: rotate(180deg);
  }
  @media (max-width: 600px) {
    .tache-header {
      position: static;
    }
    .tache-content {
      scroll-margin-top: var(--infos-sticky-bottom, 0px);
    }
  }
</style>