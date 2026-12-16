<script setup>
  import { computed } from 'vue'
  import { getStatutStyle } from '@/constants/statuts.mjs'

  const props = defineProps({
    idStatut: {
      type: Number,
      required: true,
    },
    label: {
      type: String,
      default: '',
    },
  })
  const statutStyle = computed(() =>
    getStatutStyle(props.idStatut)
  )
</script>

<template>
  <span
    class="statut-badge"
    :style="{
      color: statutStyle.color,
      backgroundColor: statutStyle.bg,
    }"
  >
    <span class="material-icons" aria-hidden="true">
      {{ statutStyle.icon }}
    </span>
    {{ label || 'Indéfini' }}
  </span>
</template>

<style scoped>
  .statut-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 6px 10px;
    border-radius: 6px;
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
  }
  .statut-badge .material-icons {
    font-size: 20px;
  }
</style>