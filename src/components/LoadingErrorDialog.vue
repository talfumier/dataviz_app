<script setup>
  defineProps({
    message: {
      type: String,
      default: 'Veuillez patienter...',
    },
    type:{
      type: String,default: 'loading',
      validator: value => ['loading', 'error', 'info'].includes(value),
    },
  })
</script>

<template>
  <Teleport to="body" :disabled="type !== 'loading'">
    <div :class="type === 'loading' ? 'loading-overlay' : 'message-container'">
      <div :class="['loading-dialog', type]" role="status">
        <span v-if="type === 'loading'" class="loading-spinner"></span>
        <span>{{ message }}</span>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
  .loading-overlay {
    position: fixed;
    inset: 0;
    z-index: 10000;
    background: rgba(0, 0, 0, 0.35);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .loading-dialog {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 16px;
    padding: 10px;
    background: var(--white);
    font-size: 1.7rem;
    color: var(--blue);
    border-radius: 8px;
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.2);
    font-weight: 600;
    max-width: 90vw;
    min-width:150px;
  }
  .loading-dialog.error {
    color:red;
  }
  .loading-spinner {
    width: 28px;
    height: 28px;
    flex-shrink: 0;
    border: 3px solid #ddd;
    border-top-color: var(--blue);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  .message-container {
  display: flex;
    justify-content: center;
    padding: 15px;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>