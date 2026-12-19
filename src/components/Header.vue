<script setup>
  const props=defineProps({
    h1:{type:String},
    role:{type:String,default:""}, //authenticated session role
    url_role:{type:String}, 
    window:{type:String},
    maj:{type:String,default:""},
    authenticated:{type:Boolean,default:false},
    loading:{type:Boolean,default:false}
  })
  const emit = defineEmits(['retourCarte','accesTravaux','retourListe','accesFiche'])
  function handleClick(cs){
    emit(cs)
  }  
</script>

<template>
  <header :class="['page-header',(url_role==='private' || url_role==='admin') && !authenticated?'center':'space']">
    <img src="../assets/logo.jpg" alt="logo_HH">
    <div class="title">
      <h1>{{ h1 }}</h1>
      <p v-if="window==='dataviz-carte' && (url_role==='public' || (url_role==='private' && authenticated))"><strong> Source : </strong>données ISIS - {{ maj}}</p>
    </div>  
    <div class="buttons">
      <button v-if="window==='dataviz-carte' && authenticated && (role==='admin' || role==='private')"
        class="btn btn-primary "
        @click="handleClick('accesTravaux')"
      >
        <span class="material-icons">arrow_forward</span>
        <span>Accès travaux</span>
      </button>
      <RouterLink v-if="window==='dataviz-carte' && authenticated && role==='admin'" to="/import" class="btn btn-primary">
        <span class="material-icons">upload_file</span>
        <span>Import des données</span>
      </RouterLink>
      <RouterLink v-if="window==='dataviz-import' && authenticated && role==='admin'" to="/map-private" class="btn btn-primary">
        <span class="material-icons">arrow_back</span>
        <span>Retour carte</span>
      </RouterLink>
      <button v-if="window==='dataviz-travaux'"
        class="btn btn-primary max-w"
        @click="handleClick('retourCarte')"
      >
        <span class="material-icons">arrow_back</span>
        <span>Retour carte</span>
      </button>
      <button v-if="window==='dataviz-travaux'"
        class="btn btn-primary max-w "
        @click="handleClick('accesFiche')"
      >
        <span>Accès fiche</span>
        <span class="material-icons">arrow_forward</span>
      </button>
      <button v-if="window==='dataviz-fiche'"
        class="btn btn-primary "
        @click="handleClick('retourListe')"
      >
        <span class="material-icons">arrow_back</span>
        <span>Retour liste</span>
      </button>
    </div> 
  </header> 
</template>

<style scoped>
  .page-header {  
    position: sticky;
    top: 0px;
    z-index: 1000;
    background: var(--white);
    display:flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    flex-shrink: 0;
    padding:5px 0;
  }
  .page-header.center {
    justify-content: center;
    gap:20px;
  }
  .page-header h1 {
    text-align: center;
    margin: 0 0 6px;
    font-size: 28px;
    color:var(--cyan);
    font-weight: 700;
  }
  .page-header p {
    margin: 0;
    color: #718096;
    font-size: larger;
    font-weight: bolder;
  }
  .page-header img {
    display: block;
    width: auto;
    height: 100%;
    max-width: 180px;
    object-fit: contain;
    flex-shrink: 0;
  }
  .title {
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  div.title p {
    font-weight: 400;
    font-size: 18px;
    text-align: center;
    font-style: italic;
  }
  a.btn {
    text-decoration: none;
  }
  span.material-icons {
    font-size: 25px;
  }
  .buttons {
    display:flex;
    justify-content: end;
    align-items: center;
    gap: 15px;
  }  
  .btn-primary.max-w {
    width:155px;
    min-width: 135px;
  }
  /* =========================================
      RESPONSIVE TABLETTE
    ========================================= */
  @media (max-width: 1024px) {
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
  @media (max-width: 876px) {
    .page-header {
      flex-direction: column;
      align-items: center;
      gap: 5px;
      margin-bottom: 5px;
    }
    .page-header .buttons {
      justify-content: center;
    }
  }
  @media (max-width: 768px) {
    /* .page-header {
      flex-direction: column;
      align-items: center;
      gap: 5px;
      margin-bottom: 5px;
    } */
    .page-header h1 {
      font-size: 22px;
    }
    .page-header .btn {
      width: 100%;
    }
  }
</style>