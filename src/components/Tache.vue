<script setup>
  import { ref, computed } from 'vue'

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
    }
  })

  const tache = defineModel({
    type: Object,
    required: true
  }) 

  const emit = defineEmits(['remove'])

  const expanded = ref(true)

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
</script>
<template>
  <article class="tache">
    <!-- ENTETE DE LA TACHE -->
    <div class="tache-header">
      <button
        type="button"
        class="tache-toggle"
        @click="expanded = !expanded"
      >
        <span
          class="rotating-arrow"
          :class="{ expanded: expanded }"
        ></span>
        <strong>Tâche n° {{ numero }}</strong>
        <span v-if="type">
          — {{ type.desc }}
        </span>
      </button>
      <span class="tache-statut">
        {{ statut?.desc ?? '' }}
      </span>
      <button
        v-if="tache.idTache === null"
        type="button"
        class="btn-remove"
        title="Retirer la tâche"
        @click="emit('remove')"
      >
        <span class="material-icons">delete_outline</span>
      </button>
    </div>
    <!-- CONTENU DE LA TACHE -->
    <div v-show="expanded" class="tache-content">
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
        </div>
        <!-- Photos du problème à intégrer ultérieurement -->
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
        </div>
        <!-- Photos de la résolution à intégrer ultérieurement -->
        <div class="form-grid">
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
        </div>
      </section>
    </div>
  </article>
</template>
<style scoped>
  .tache {
    border: 1px solid #d6dde5;
    border-radius: 8px;
    background-color: var(--white);
    margin-bottom: 12px;
  }
  .tache-header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    padding: 12px;
    background-color: var(--beige);
    border-radius: 8px 8px 0 0;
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
    font-size: 24px;
  }
  .tache-statut {
    font-size: 13px;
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
  .tache-content {
    padding: 16px 16px 0;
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
    font-size: 16px;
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
</style>