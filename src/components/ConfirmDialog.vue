
<script setup>
  import { ref, onUnmounted } from 'vue'

  const dialog = ref(null)
  const options = ref({})
  let resolveConfirm = null

  function confirm(params = {}) {
    if (!dialog.value || resolveConfirm) {
      return Promise.resolve(false)
    }
    options.value = {
      title: 'Confirmation',
      message: 'Souhaitez-vous continuer ?',
      icon: 'help_outline',
      confirmLabel: 'Confirmer',
      cancelLabel: 'Annuler',
      danger: false,
      ...params,
    }
    return new Promise(resolve => {
      resolveConfirm = resolve
      try {
        dialog.value.showModal()
      } catch {
        resolveConfirm = null
        resolve(false)
      }
    })
  }
  function close(result) {
    dialog.value?.close(result ? 'confirm' : 'cancel')
  }
  function onClose() {
    const result = dialog.value.returnValue === 'confirm'
    resolveConfirm?.(result)
    resolveConfirm = null
  }
  onUnmounted(() => {
    resolveConfirm?.(false)
    resolveConfirm = null
  })
  defineExpose({ confirm })
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm-dialog"
    :aria-label="options.title"
    @close="onClose"
    @cancel.prevent="close(false)"
  >
    <div
      class="confirm-header"
      :class="{ danger: options.danger }"
    >
      <div class="confirm-icon">
        <span class="material-icons">
          {{ options.icon }}
        </span>
      </div>
      <h3>{{ options.title }}</h3>
    </div>
    <div class="confirm-message">
      {{ options.message }}
    </div>
    <div class="confirm-actions">
      <button
        type="button"
        class="btn confirm-cancel"
        autofocus
        @click="close(false)"
      >
        {{ options.cancelLabel }}
      </button>
      <button
        type="button"
        class="btn btn-primary"
        :class="{ 'confirm-danger': options.danger }"
        @click="close(true)"
      >
        {{ options.confirmLabel }}
      </button>
    </div>
  </dialog>
</template>

<style scoped>
  .confirm-dialog {
    box-sizing: border-box;
    width: 440px;
    max-width: calc(100vw - 32px);
    padding: 10px;
    margin: auto;
    border: none;
    border-radius: 14px;
    background: var(--white, #ffffff);
    color: #333;
    font-family: inherit;
    box-shadow: 0 12px 40px rgb(0 0 0 / 25%);
  }
  .confirm-dialog[open] {
    animation: confirm-appear 0.18s ease-out;
  }
  .confirm-dialog::backdrop {
    background: rgb(0 0 0 / 45%);
    backdrop-filter: blur(2px);
  }
  .confirm-header {
    display: flex;
    align-items: center;
    gap: 14px;
    color: var(--blue, #30277e);
  }
  .confirm-header h3 {
    margin: 0;
    font-size: 1.15rem;
  }
  .confirm-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: #eeedf6;
  }
  .confirm-icon .material-icons {
    font-size: 28px;
  }
  .confirm-header.danger .confirm-icon {
    color: var(--orange, #ee7219);
    background: var(--beige, #f8eee3);
  }
  .confirm-message {
    margin: 20px 0;
    line-height: 1.6;
    white-space: pre-line;
    font-size: 0.95rem;
  }
  .confirm-actions {
    display: flex;
    justify-content: flex-end;
    align-items: stretch;
    flex-wrap: wrap;
    gap: 10px;
    padding-top: 16px;
    border-top: 1px solid #e5e5e5;
  }
  .confirm-cancel {
    background: transparent;
    border: 1px solid var(--blue, #30277e);
    color: var(--blue, #30277e);
  }
  .confirm-cancel:hover {
    background: #eeedf6;
  }
  .confirm-danger {
    background: var(--orange, #ee7219);
    border-color: var(--orange, #ee7219);
    color: #fff;
  }
  .confirm-danger:hover {
    background: #c65b12;
    border-color: #c65b12;
  }
  @keyframes confirm-appear {
    from {
      opacity: 0;
      transform: translateY(10px) scale(0.97);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .confirm-dialog[open] {
      animation: none;
    }
  }
</style>
