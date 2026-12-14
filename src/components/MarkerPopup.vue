<script setup>
  import { computed } from 'vue'
  import pegmanIcon from '@/assets/pegman.png'

  // Données du bâtiment et de ses appartements
  const props = defineProps({
    group: {
      type: Object,
      required: true
    }
  })
  // Trier les appartements par ID croissant
  const sortedApartments = computed(() =>
    [...props.group.appartements].sort(
      (a, b) => Number(a.id) - Number(b.id)
    )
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
            aria-label="Voir dans Google Street View"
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
        {{ `${group.appartements.length} logements` }}
      </p>
    </div>
    <div class="poi-scroll-list">
      <div
        v-for="(poi, index) in sortedApartments"
        :key="`${poi.id}-${index}`"
        class="poi-apartment"
      >
        <p v-if="hasValue(poi.id)">
          <strong>ID :</strong> {{ poi.id }}
        </p>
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
    font-size: 13px;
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
    padding-right: 5px;
  }
  .poi-apartment {
    padding: 8px 0;
    border-bottom: 1px solid #ddd;
  }
  .poi-apartment:last-child {
    border-bottom: none;
  }
  .poi-apartment p {
    margin: 4px 0;
    line-height: 1.4;
  }
  .poi-apartment strong {
    font-weight: 600;
  }
</style>
