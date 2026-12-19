<script setup>
  import {ref} from 'vue'
  import { verifyOtp } from '@/services/authService.mjs'

  const props=defineProps({
    role:{type:String,default:'private'}
  })
  
  const authenticating = ref(false)
  const authenticated = defineModel('authenticated')
  const checkingAuth = defineModel('checkingAuth')
  const otpCode = ref('')
  const otpError = defineModel('otpError')

  const emit = defineEmits(['updateMap','updateRole'])

  async function authenticate() {
    otpError.value = ''
    authenticating.value = true
    try {
      await verifyOtp(props.role,otpCode.value)
      authenticated.value = true
      emit('updtateRole',props.role)
      otpCode.value = ''
    } catch (error) {
      authenticated.value = false
      emit('updtateRole',null)
      otpError.value = error.message
    } finally {
      authenticating.value = false
      emit('updateMap')
    }
  }
</script>

<template>
  <section v-if="checkingAuth || !authenticated" class="content card auth">
    <div v-if="checkingAuth" class="auth-loading">
      Vérification de la session...
    </div>
    <div v-else-if="!authenticated" class="auth-panel">
      <h2>Accès {{role==='admin'?'administrateur':'authentifié'}}</h2>      
      <p>
        Saisissez le code à 6 chiffres généré par
        votre application OTP (validité {{role==='admin'?'30 mn':'3 h'}}).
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
            {{ authenticating ? 'Vérification...' : 'Valider le code' }}
          </button>
        </div>
      </form>
      <p v-if="otpError" class="auth-error error">
        {{ otpError }}
      </p>
    </div>
  </section>
</template>

<style scoped>
  .form-group {
    max-width: 200px;
  }
  .content {
    /* max-width: 950px; */
    margin: auto;
    display: flex;
    flex-direction: column;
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