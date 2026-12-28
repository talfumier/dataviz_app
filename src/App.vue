<script setup>
  import { ref, computed, onMounted, provide, readonly } from 'vue'
  import { RouterView, useRoute } from 'vue-router'
  import { checkAuth } from './services/authService.mjs'
  import LoginPanel from './components/LoginPanel.vue'
  import LoadingErrorDialog from './components/LoadingErrorDialog.vue'

  const route = useRoute()
  // Niveau d'accès demandé par la route
  const url_role = computed(() =>
    route.meta.requiresAdmin
      ? 'admin'
      : route.meta.requiresAuth
        ? 'private'
        : 'public'
  )
  // Etat de la session
  const authenticated = ref(false)
  const role = ref('')
  const checkingAuth = ref(true)
  const otpError = ref('')
  // Autorisation d'accès à la route actuelle
  const canAccess = computed(() =>
    url_role.value === 'public' ||
    (
      authenticated.value &&
      !checkingAuth.value &&
      (
        url_role.value === 'admin'
          ? role.value === 'admin'
          : ['admin', 'private'].includes(role.value)
      )
    )
  )
  // Vérification de la session
  async function setAuth() {
    checkingAuth.value = true
    try {
      const valid = await checkAuth()
      if (
        valid.authenticated &&
        ['admin', 'private'].includes(valid.role)
      ) {
        role.value = valid.role
        authenticated.value = true
      } else {
        authenticated.value = false
        role.value = ''
      }
    } catch (error) {
      authenticated.value = false
      role.value = ''
      console.error('Erreur vérification session :', error)
    } finally {
      checkingAuth.value = false
    }
  }
  function invalidateAuth() {
    authenticated.value = false
    role.value = ''
    otpError.value = ''
  }
  // Mise à disposition de l'authentification
  provide('auth', {
    url_role,
    authenticated: readonly(authenticated),
    role: readonly(role),
    checkingAuth: readonly(checkingAuth),
    canAccess,
    setAuth,
    invalidateAuth,
  })

  onMounted(setAuth)
</script>

<template>
  <LoadingErrorDialog
    v-if="url_role !== 'public' && checkingAuth"
    message="Vérification de la session ..."
  />
  <LoginPanel
    v-if="url_role !== 'public' && !checkingAuth && !canAccess"
    :url_role="url_role"
    v-model:checkingAuth="checkingAuth"
    v-model:authenticated="authenticated"
    v-model:otpError="otpError"
    v-model:role="role"
  />
  <RouterView />
</template>

<style scoped></style>
