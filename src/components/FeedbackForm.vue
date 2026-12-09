<script setup>
  import { ref } from 'vue'

  defineProps({
    isOpen: {
      type: Boolean,
      default: false
    }
  })

  const emit = defineEmits(['close'])
  const subjects = [
    'Bug ou dysfonctionnement',
    'Mise à jour carte',
    'Autre'
  ]
  const subject = ref('')
  const email = ref('')
  const description = ref('')
  const website = ref('') // Champ piège anti-bot
  const sending = ref(false)
  const message = ref('')
  const messageType = ref('')

  function resetForm() {
    subject.value = ''
    email.value = ''
    description.value = ''
    website.value = ''
  }
  function closeModal() {
    if (sending.value) return
    message.value = ''
    messageType.value = ''
    emit('close')
  }
  function hasForbiddenContent(value) {
    return /<[^>]*>|[<>]|javascript\s*:|data\s*:\s*text\/html|onerror\s*=|onload\s*=/i.test(value)
  }
  function validateForm() {
    const cleanEmail = email.value.trim()
    const cleanDescription = description.value.trim()
    if (!subjects.includes(subject.value)) {
      return 'Veuillez sélectionner un objet.'
    }
    if (
      cleanEmail.length > 254 ||
      !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(cleanEmail) ||
      hasForbiddenContent(cleanEmail)
    ) {
      return 'Veuillez saisir une adresse email valide.'
    }
    if (cleanDescription.length < 10) {
      return 'La description doit contenir au moins 10 caractères.'
    }
    if (cleanDescription.length > 3000) {
      return 'La description ne doit pas dépasser 3 000 caractères.'
    }
    if (
      hasForbiddenContent(cleanDescription) ||
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(cleanDescription)
    ) {
      return 'La description contient des caractères ou du contenu non autorisés.'
    }
    return null
  }
  async function sendFeedback() {
    message.value = ''
    messageType.value = ''
    const error = validateForm()
    if (error) {
      message.value = error
      messageType.value = 'error'
      return
    }
    sending.value = true
    try {
      const response = await fetch('/api/feedback', {   //ref nf_send-feedback.mjs (point d'accès personnalisé)
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          subject: subject.value,
          email: email.value.trim(),
          description: description.value.trim(),
          website: website.value
        })
      })
      const result = await response.json()
      if (response.status === 429) {
        throw new Error(
          'Trop de tentatives. Veuillez réessayer dans quelques instants.'  //ref nf_send-feedback.mjs (limite de trois requêtes par minute par IP et domaine)
        )
      }
      if (!response.ok) {
        throw new Error(result.error || 'Impossible d’envoyer le message.')
      }
      resetForm()
      message.value = 'Votre message a bien été envoyé. Un accusé de réception vous a été adressé par email.'
      messageType.value = 'success'
    } catch (error) {
      message.value = error.message || 'Une erreur est survenue.'
      messageType.value = 'error'
    } finally {
      sending.value = false
    }
  }
</script>

<template>
  <div
    v-if="isOpen"
    class="feedback-overlay"
    @click.self="closeModal"
  >
    <section
      class="feedback-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-title"
    >
      <div class="feedback-header">
        <h2 id="feedback-title">Signaler un problème ou poser une question</h2>
        <button
          type="button"
          class="feedback-close"
          aria-label="Fermer"
          :disabled="sending"
          @click="closeModal"
        >
          ×
        </button>
      </div>
      <form class="feedback-form" @submit.prevent="sendFeedback">
        <label for="feedback-subject">Objet *</label>
        <select
          id="feedback-subject"
          v-model="subject"
          required
          :disabled="sending"
        >
          <option value="" disabled>Sélectionnez un objet</option>
          <option v-for="item in subjects" :key="item" :value="item">
            {{ item }}
          </option>
        </select>
        <label for="feedback-email">Votre adresse email *</label>
        <input
          id="feedback-email"
          v-model="email"
          type="email"
          autocomplete="email"
          maxlength="254"
          placeholder="nom@exemple.fr"
          required
          :disabled="sending"
        />
        <label for="feedback-description">Description *</label>
        <textarea
          id="feedback-description"
          v-model="description"
          rows="6"
          minlength="10"
          maxlength="3000"
          placeholder="Décrivez votre problème ou votre question..."
          required
          :disabled="sending"
        ></textarea>
        <!-- Champ invisible pour les robots -->
        <div class="feedback-honeypot" aria-hidden="true">
          <label for="feedback-website">Site web</label>
          <input
            id="feedback-website"
            v-model="website"
            type="text"
            tabindex="-1"
            autocomplete="off"
          />
        </div>
        <div class="feedback-actions">
          <button
            type="button"
            class="btn-cancel"
            :disabled="sending"
            @click="closeModal"
          >
            Annuler
          </button>
          <button type="submit" class="btn-send" :disabled="sending || subject.length==0 || email.length<10 || description.length<10">
            {{ sending ? 'Envoi en cours...' : 'Envoyer' }}
          </button>
        </div>
        <p
          v-if="message"
          :class="['feedback-message', messageType]"
          role="status"
          aria-live="polite"
        >
          {{ message }}
        </p>
      </form>
    </section>
  </div>
</template>

<style scoped>
  .feedback-overlay {
    position: fixed;
    inset: 0;
    z-index: 10000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(0, 0, 0, 0.55);
  }
  .feedback-modal {
    position: relative;
    width: 100%;
    max-width: 520px;
    max-height: 90vh;
    overflow-y: auto;
    padding: 24px;
    border-radius: 10px;
    background: white;
    color: #242424;
    box-shadow: 0 10px 35px rgba(0, 0, 0, 0.2);
  }
  .feedback-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    margin-bottom: 20px;
  }
  .feedback-header h2 {
    margin: 0;
    font-size: 1.15rem;
  }
  .feedback-close {
    border: none;
    background: transparent;
    font-size: 28px;
    cursor: pointer;
  }
  .feedback-form {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .feedback-form label {
    font-weight: 600;
    font-size: 0.9rem;
  }
  .feedback-form select,
  .feedback-form input,
  .feedback-form textarea {
    box-sizing: border-box;
    width: 100%;
    padding: 10px 12px;
    border: 1px solid #bbb;
    border-radius: 5px;
    font: inherit;
    background: white;
    color: #242424;
  }
  .feedback-form textarea {
    resize: vertical;
  }
  .feedback-actions {
    display: flex;
    justify-content: flex-end;
    gap: 12px;
    margin-top: 12px;
  }
  .btn-cancel,
  .btn-send {
    padding: 10px 18px;
    border-radius: 5px;
    cursor: pointer;
    font: inherit;
  }
  .btn-cancel {
    background: white;
    color: #333;
    border: 1px solid #aaa;
  }
  .btn-send {
    background: #2a81cb;
    color: white;
    border: 1px solid #2a81cb;
  }
  button:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
  .feedback-message {
    margin: 10px 0 0;
    font-size: 0.9rem;
  }
  .feedback-message.success {
    color: #176b3a;
  }
  .feedback-message.error {
    color: #b42318;
  }
  .feedback-honeypot {
    position: absolute;
    left: -9999px;
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
</style>
