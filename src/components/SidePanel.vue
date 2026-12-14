<script setup>
  import { ref } from 'vue'
  import FeedbackForm from './FeedbackForm.vue'

  defineProps({
    types:{type:Object},
    owners:{type:Object},
    statuses:{type:Object},
    n:{type:Number}, // count of filteredPois
    N:{type:Number}, // count of pois
    role:{type:String},
    loading:{type:Boolean}
  })
  const search = defineModel('search')
  const type = defineModel('type')
  const status=defineModel('status')
  const owner = defineModel('owner')  
  function resetFilters() {
    search.value = ''
    type.value = ''
    status.value=''
    owner.value = ''
  }    
  const showFeedbackForm = ref(false)

</script>

<template>
  <h2>Filtres</h2>
  <div class="form-group">
    <label for="search">Mots clés</label>
    <input
      id="search"
      v-model="search"
      type="search"
      :placeholder="`ID, ${role==='private'?'N° famille, nom, ':''}adresse ...`"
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
    <label for="statutLoc">Statut</label>
    <select id="statutLoc" v-model="status">
      <option
        v-for="item in statuses"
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
    <span>{{`Logement${n>1?"s":""}`}}</span>
    <strong>
      {{ n }} / {{N }}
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
    <button
      type="button"
      class="feedback-trigger btn btn-secondary"
      @click="showFeedbackForm = true"
    >
      Aide & Support
    </button>
  </div>
  <FeedbackForm
    :is-open="showFeedbackForm"
    @close="showFeedbackForm = false"
  />
</template>

<style scoped>
  /* =========================================
    PANNEAU DES FILTRES
  ========================================= */
  h2 {
    margin: 0 0 24px;
    font-size: 18px;
    font-weight: 700;
  }  
  label {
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
    color: var(--orange);
  }
  .reset {
    display:flex;
    justify-content: center;
    margin-top: 30px;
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
</style>