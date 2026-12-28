<script setup>
  import {ref, watch, onMounted,inject, nextTick} from 'vue'
  import { verifyOtp } from '@/services/authService.mjs'

  const props=defineProps({
    url_role:{type:String,default:'private'}
  })
  
  const authenticating = ref(false)
  const authenticated = defineModel('authenticated')
  const checkingAuth = defineModel('checkingAuth')
  const otpCode = ref('')
  const otpError = defineModel('otpError')
  const role=defineModel('role')
  const expiresAt = defineModel('expiresAt', {
    type: Number,
    default: null,
  })

  const { canAccess } = inject('auth')
  const emit = defineEmits(['auth-updated'])

  async function authenticate() {
    otpError.value = ''
    authenticating.value = true
    try {
      const res = await verifyOtp(
        props.url_role,
        otpCode.value
      )
      role.value = res.role
      expiresAt.value = res.expiresAt
      authenticated.value = true
      otpCode.value = ''      
      // NOTIFICATION DES AUTRES FENETRES
      emit('auth-updated')
      await nextTick()
    } catch (error) {
      authenticated.value = false
      role.value = ''
      otpError.value = error.message
    } finally {
      authenticating.value = false
    }
  }
  // Modal dialog operation
  const dialog = ref(null)
  function updateDialog() {
    const el = dialog.value
    if (!el) return
    if (!checkingAuth.value && !canAccess.value) {
      if (!el.open) el.showModal()
    } else {
      if (el.open) el.close()
    }
  }
  watch([checkingAuth, canAccess], updateDialog, {
    flush: 'post'
  })
  onMounted(updateDialog)
</script>

<template>
  <dialog  
    ref="dialog"
    class="content card auth"
    @cancel.prevent
  >    
    <div class="auth-panel">
      <h2>Accès {{url_role==='admin'?'administrateur':'authentifié'}}</h2>      
      <p>
        Saisissez le code à 6 chiffres généré par
        votre application OTP (validité {{url_role==='admin'?'30 mn':'3 h'}}).
      </p>
      <form @submit.prevent="authenticate">
        <div class="form-group">
          <input
            v-model="otpCode"
            type="text"
            inputmode="numeric"
            pattern="[0-9]{6}"
            maxlength="6"
            autocomplete="one-time-code"
            placeholder="* * * * * *"
            required
          />
          <button
            type="submit"
            :disabled="authenticating || !/^\d{6}$/.test(otpCode)"
            class="btn btn-primary auth"
          >
            {{ authenticating ? 'Vérification ...' : 'Valider le code' }}
          </button>
        </div>
      </form>
      <p v-if="otpError" class="auth-error error">
        {{ otpError }}
      </p>
    </div>
  </dialog>
</template>

<style scoped>
  dialog.auth::backdrop {
    background: rgba(0, 0, 0, 0.4);
  }
  .form-group {
    max-width: 200px;
  }
  .content {
    /* max-width: 950px; */
    margin: auto;
    display: flex;
    flex-direction: column;
    z-index: 2000;
    gap: 20px;
  }
  .content.auth {
    /* max-width: 400px; */
    width:300px;
    margin-top: 20px;
  }
  .card {
    background: var(--beige);
    border: 1px solid #e3e8ee;
    padding: 15px;
    border-radius: 12px;
  }
  div.auth-panel {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  div.form-group button.btn.btn-primary.auth {
    margin-left: 0;
  }
  div.auth-panel p {
    text-align: center;
    max-width: 300px;
  }
  .card {
    background: var(--beige);
    border: 1px solid #e3e8ee;
    padding: 15px;
    border-radius: 12px;
  }

</style>