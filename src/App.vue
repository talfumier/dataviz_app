<script setup>
  import {
    ref,
    computed,
    watch,
    onMounted,
    onUnmounted,
    provide,
    readonly,
  } from 'vue'
  import { RouterView, useRoute } from 'vue-router'
  import { checkAuth } from './services/authService.mjs'
  import {      //statistiques de connexions tconnexion
    initConnexion,
    syncConnexion,
    closeConnexion,
  } from './services/connexionService.mjs'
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
  const expiresAt = ref(null)
  let expirationTimer = null
  let authChannel = null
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
  // ROLE DE LA CONNEXION
  const connexionRole = computed(() => {
    if (checkingAuth.value) return null
    if (
      authenticated.value &&
      ['admin', 'private'].includes(role.value)
    ) {
      return role.value
    }
    return url_role.value === 'public' ? 'public' : null
  })
  // Annulation du timer d'expiration
  function clearExpirationTimer() {
    if (expirationTimer !== null) {
      clearTimeout(expirationTimer)
      expirationTimer = null
    }
  }
  // Invalidation de la session
  function invalidateAuth() {
    clearExpirationTimer()
    authenticated.value = false
    role.value = ''
    expiresAt.value = null
    otpError.value = ''
  }
  // Vérification locale de l'expiration
  function checkExpiration() {
    if (
      authenticated.value &&
      (
        !Number.isSafeInteger(expiresAt.value) ||
        Date.now() >= expiresAt.value
      )
    ) {
      invalidateAuth()
    }
  }
  // Programmation de l'expiration
  function scheduleExpiration() {
    clearExpirationTimer()
    if (!authenticated.value) return
    if (!Number.isSafeInteger(expiresAt.value)) {
      invalidateAuth()
      return
    }
    const delay = expiresAt.value - Date.now()
    if (delay <= 0) {
      invalidateAuth()
      return
    }
    expirationTimer = setTimeout(
      scheduleExpiration,
      Math.min(delay, 2147483647)
    )
  }
  // Vérification de la session auprès du serveur
  async function setAuth() {
    checkingAuth.value = true
    try {
      const valid = await checkAuth()
      if (
        valid.authenticated &&
        ['admin', 'private'].includes(valid.role) &&
        Number.isSafeInteger(valid.expiresAt) &&
        valid.expiresAt > Date.now()
      ) {
        role.value = valid.role
        expiresAt.value = valid.expiresAt
        authenticated.value = true
      } else {
        invalidateAuth()
      }
    } catch (error) {
      invalidateAuth()
      console.error('Erreur vérification session :', error)
    } finally {
      checkingAuth.value = false
    }
  }
  // Reprogrammation du timer si la session change
  watch(
    [authenticated, expiresAt],
    scheduleExpiration
  )
  // SYNCHRONISATION DE LA CONNEXION
  watch(
    [connexionRole, checkingAuth],
    () => {
      if (!checkingAuth.value) {
        syncConnexion(connexionRole.value)
      }
    }
  )
  // Vérification au retour sur un onglet inactif
  function onVisibilityChange() {
  if (document.visibilityState === 'visible') {
    checkExpiration()
  }
}
  // Mise à disposition de l'authentification
  provide('auth', {
    url_role,
    authenticated: readonly(authenticated),
    role: readonly(role),
    checkingAuth: readonly(checkingAuth),
    expiresAt: readonly(expiresAt),
    canAccess,
    setAuth,
    invalidateAuth,
  })
  // NOTIFICATION DU RENOUVELLEMENT DE LA SESSION
  function notifyAuthUpdated() {
    authChannel?.postMessage({
      type: 'auth-updated',
    })
  }
  onMounted(() => {
    // SYNCHRONISATION DE LA SESSION ENTRE LES FENETRES
    authChannel = new BroadcastChannel('dataviz-auth')
    authChannel.onmessage = async (event) => {
      if (event.data?.type === 'auth-updated') {
        await setAuth()
      }
    }
    document.addEventListener(  //Vérification au retour sur un onglet masqué
      'visibilitychange',
      onVisibilityChange
    )
    window.addEventListener(  //Vérification au retour sur une fenêtre inactive
      'focus',
      checkExpiration
    )
    // INITIALISATION DU SUIVI DES CONNEXIONS
    initConnexion()
    window.addEventListener('pagehide', closeConnexion)

    setAuth()
    setAuth()
  })
  onUnmounted(() => {
    clearExpirationTimer()
    authChannel?.close()
    authChannel = null
    document.removeEventListener(
      'visibilitychange',
      onVisibilityChange
    )
    window.removeEventListener(
      'focus',
      checkExpiration
    )
    // ARRET DU SUIVI DES CONNEXIONS
    window.removeEventListener('pagehide', closeConnexion)
    closeConnexion()
  })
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
    v-model:expiresAt="expiresAt"
    @auth-updated="notifyAuthUpdated"
  />
  <RouterView />
</template>
<style scoped></style>