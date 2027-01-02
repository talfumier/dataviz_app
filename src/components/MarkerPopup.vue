<script setup>
  import { computed } from 'vue'
  import router from '@/router'
  import { normalize, openWindow } from '@/services/utilityService.mjs';
  import pegmanIcon from '@/assets/pegman.png'
  // Données du bâtiment et de ses appartements
  const props = defineProps({
    group: {
      type: Object,
      required: true
    },
    tvx:{type:Boolean,default:false}    //tvx > privateAccess
  })
  // Filtrer et trier les appartements par ID croissant
  const sortedApartments = computed(() =>
    [...props.group.appartements].filter(appt => props.tvx?true:normalize(appt.type)!=='parties communes')
    .sort((a, b) => {
      if (String(a.id).startsWith('MIG_')) return -1
      if (String(b.id).startsWith('MIG_')) return 1
      return Number(a.id) - Number(b.id)
    })
  )
  // Vérifier si une valeur est renseignée
  function hasValue(value) {
    return (
      value !== null &&
      value !== undefined &&
      String(value).trim() !== ''
    )
  }
  // Vérifier la surface habitable
  function hasSurface(value) {
    return (
      value !== null &&
      Number.isFinite(value)
    )
  }
  // Ouvrir Google Street View
  function openStreetView() {
    const { latitude, longitude } = props.group
    const url = new URL('https://www.google.com/maps/@?api=1')
    url.searchParams.set('map_action', 'pano')
    url.searchParams.set(
      'viewpoint',
      `${latitude},${longitude}`
    )
    window.open(
      url.toString(),
      '_blank',
      'noopener,noreferrer'
    )
  }
 // Ouvrir la liste des fiches du logement
  function showTravaux(idLogement) {
    openWindow(router, 'dataviz-travaux', {
      name: 'travaux',
      query: { idLogement },
    })
  }

  // Créer une nouvelle fiche pour le logement
  function createFiche(idLogement) {
    openWindow(router, 'dataviz-fiche', {
      name: 'fiche-tvx-new',
      query: { idLogement },
    })
  }
</script>

<template>
  <div class="poi-group-popup">
    <div class="poi-title-container">
      <div class="poi-title">
        <div class="poi-address">
          {{ group.adresse || 'Adresse non renseignée' }}
        </div>
        <div class="poi-city-row">
          <span>
            {{ group.codePostal }} {{ group.commune }}
          </span>
          <button
            type="button"
            class="streetview-link"
            title="Voir dans Google Street View"
            @click="openStreetView"
          >
            <img
              :src="pegmanIcon"
              alt=""
              width="22"
              height="22"
            />
          </button>
        </div>
      </div>
      <p v-if="group.appartements.length>1" class="poi-count">
        {{ `${group.appartements.filter(
              item => !item.id.startsWith('MIG_')
            ).length} logements` }}
      </p>
    </div>
    <div class="poi-scroll-list">
      <div
        v-for="(poi, index) in sortedApartments"
        :key="`${poi.id}-${index}`"
        class="poi-apartment"
      >
        <div v-if="hasValue(poi.id)" class="ID">
          <p><strong>ID :</strong> {{ poi.id }}</p>
          <p v-if="tvx">
            <button v-if="poi.nb_fiche>0"
              type="button"
              class="travaux-btn"
              title="Fiches de travaux existantes"
              @click="showTravaux(poi.id)"
            >
              <span class="material-icons">assignment</span>
              <span class="travaux-badge">
                {{ poi.nb_fiche }}
              </span>
            </button>
            <button
              type="button"
              class="travaux-btn"
              title="Créer une nouvelle fiche de travaux"
              @click="createFiche(poi.id)"
            >
              <span class="material-icons">note_add</span>
            </button>
          </p>
        </div>
        <div class="details" v-if="hasValue(poi.adresse2) || hasValue(poi.etage)">
          <strong>Détails :</strong>
          <span>{{ `${poi.adresse2?poi.adresse2:''}`}}{{ `${poi.adresse2 && poi.etage?' - ':''}` }}{{ `${poi.etage?poi.etage:''}`}}</span>
        </div>
        <p v-if="hasValue(poi.type)">
          <strong>Type :</strong> {{ poi.type }}
        </p>
        <p v-if="hasSurface(poi.surfaceH)">
          <strong>Surface habitable :</strong>
          {{ poi.surfaceH }} m²
        </p>
        <p v-if="poi.statut_loc">
          <strong>Statut :</strong>
          {{ poi.statut_loc }}
        </p>
        <p v-if="poi.id_famille" class="details"> 
          <strong>Famille :</strong>
          {{ poi.id_famille }}{{ `${poi.nom_famille?', ':''}${poi.nom_famille?poi.nom_famille:''}`}}{{ `${poi.tel_famille?', ':''}${poi.tel_famille?poi.tel_famille.replace(/\s/g, ''):''}`}}
        </p>
        <p v-if="hasValue(poi.typeProp)">
          <strong>Propriétaire :</strong> {{ poi.typeProp }}
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
  .poi-group-popup {
    min-width: 220px;
    max-width: 320px;
    font-size: 1.3rem;
    color: #333;
  }
  .poi-title-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    margin-bottom: 10px;
  }
  .poi-title {
    font-weight: 700;
    line-height: 1.5;
  }
  .poi-address {
    text-align: left;
  }
  .poi-city-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .details {
    display: flex;
    align-items: baseline;
    gap: 4px;
  }
  .details strong {
    flex-shrink: 0;
  }
  .streetview-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 2px;
    border: none;
    background: transparent;
    cursor: pointer;
  }
  .streetview-link img {
    display: block;
    width: 22px;
    height: 22px;
    object-fit: contain;
    transform-origin: center bottom;
  }
  .streetview-link:hover img {
    animation: pegman-wiggle 0.5s ease-in-out;
  }
  @keyframes pegman-wiggle {
    0% {
      transform: rotate(0deg) scale(1);
    }
    50% {
      transform: rotate(-15deg) scale(1.15);
    }
    100% {
      transform: rotate(0deg) scale(1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .streetview-link:hover img {
      animation: none;
    }
  }
  .poi-count {
    width: 100%;
    margin: 8px 0 0;
    text-align: center;
    font-weight: 600;
  }
  .poi-scroll-list {
    max-height: 230px;
    overflow-y: auto;
    padding-right: 0px;
  }
  .poi-apartment {
    padding: 8px 0;
    border-bottom: 1px solid #ddd;
  }
  .poi-apartment:last-child {
    border-bottom: none;
  }  
  .poi-apartment div.ID {
    display: flex;
    flex-wrap: nowrap;
    justify-content: space-between;
    align-items: center;
  }
  .poi-apartment p {
    margin: 4px 0;
    line-height: 1.4;
  }
  .poi-apartment strong {
    font-weight: 600;
  }
.travaux-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.travaux-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 4px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--cyan);
  cursor: pointer;
}
.travaux-btn .material-icons {
  font-size: 2.8rem;
}
.travaux-btn:hover {
  background-color: var(--beige);
}
.travaux-badge {
  position: absolute;
  top: -4px;
  right: -5px;
  min-width: 16px;
  height: 16px;
  padding: 0 3px;
  box-sizing: border-box;
  border-radius: 10px;
  background-color: var(--orange);
  color: var(--white);
  font-size: 1rem;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
