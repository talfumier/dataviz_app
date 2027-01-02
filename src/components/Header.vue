<script setup>
  const props=defineProps({
    h1:{type:String}
  })
</script>

<template>
  <header :class="['page-header']">
    <img src="../assets/logo.jpg" alt="logo_HH">    
    <div class="title">
      <h1>{{ h1 }}</h1>
      <div class="source">
        <slot name="source" />
      </div>
    </div>  
    <!-- BOUTONS DE NAVIGATION -->
    <div class="buttons">
      <slot name="navigation" />
    </div>
    <!-- CONTENU COMPLEMENTAIRE -->
    <div class="bottom-lh">
      <slot name="bottom-lh" />
    </div>
    <div class="bottom-rh">
      <slot name="bottom-rh" />
    </div>
  </header> 
</template>

<style scoped>
  .page-header {  
    position: sticky;
    top: 0px;
    z-index: 1000;
    background: var(--white);
    display:grid;
    grid-template-rows: auto auto;
    grid-template-columns: auto minmax(0, 1fr) max-content;
    column-gap: 5px;
    row-gap: 2px;
    padding:10px 0;
  }
  .page-header img {
    grid-area: 1/1;
    display: block;
    width: 100%;
    height: auto;
    max-width: 130px;
    object-fit: contain;
    flex-shrink: 0;
  }
  .page-header .title {
    grid-area:1/2;
    display: flex;
    flex-direction: column;
    justify-content: center;    
    gap:5px;
  }
  .page-header h1 {   
    text-align: center;
    margin: 0;
    font-size: 2rem;
    color:var(--cyan);
    font-weight: 700;
    line-height: 20px;
  }
  .page-header .source {
    display:none;
  }
  .buttons {
    grid-area:1/3;    
  }  
  .page-header .bottom-lh {
    grid-row:2;
    grid-column: 1/span 2;
  }
  .page-header .bottom-rh {
    grid-area: 2/3;
  }
  .buttons,.bottom-rh {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: center;
    gap: 5px;
  }
  .buttons :slotted(.btn),
  .bottom-rh :slotted(.btn) {
    width: 100%;
    white-space: nowrap;
    justify-content: center;
    box-sizing: border-box;
  }
  @media (min-width: 470px) {
    .page-header .source {
      display:block;
      font-size: 1.2rem;
    }
  }
  @media (min-width: 600px) {
    .page-header .source {
      display:block;
      font-size: 1.2rem;
    }
    .page-header h1 {
      font-size: 2.2rem;
    }
    .page-header .source {
      font-size: 1.5rem;
    }
    .page-header .btn {
      width: 100%;
    }
  }
  @media (min-width: 1024px) {
    .page-header h1 {
      font-size: 2.4rem;
    }
  }  
  @media (min-width: 1200px){
    .page-header h1 {   
      font-size: 2.8rem;
    }
    .page-header img {
      max-width: 180px;
    }
    .page-header .source {
      padding-top: 5px;
      font-size: 1.8rem;
    }
  }
</style>