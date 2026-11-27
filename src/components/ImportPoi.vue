<script setup>
  import { ref, shallowRef, computed, onMounted } from 'vue'
  import { verifyOtp, checkAuth } from '@/services/authService'
  import { geocodePois } from '@/services/geocodageService'
  import {
    readExcel,
    updateExcel,
    generateExcel,
  } from '@/services/excelService'
  import { publishPois } from '@/services/publicationService'

  // Authentication through totp code
  const authenticated = ref(false)
  const checkingAuth = ref(true)
  const otpCode = ref('')
  const otpError = ref('')
  const authenticating = ref(false)
  async function authenticate() {
    otpError.value = ''
    authenticating.value = true
    try {
      await verifyOtp(otpCode.value)
      authenticated.value = true
      otpCode.value = ''
    } catch (error) {
      otpError.value = error.message
    } finally {
      authenticating.value = false
    }
  }
  async function isAuthValid() {    // Check if authentication is still valid (session is not expired)
    try {
      const valid = await checkAuth()
      if (!valid) {
        authenticated.value = false
        return false
      }
      return true
    } catch (error) {
      console.error('Erreur vérification session :', error)
      return false
    }
  }
  onMounted(async () => {
    try {
      authenticated.value = await checkAuth()
    } catch {
      otpError.value = 'Impossible de vérifier la session.'
    } finally {
      checkingAuth.value = false
    }
  })
  // Data file selection, geocoding, saving to Excel, publication
  const file = ref(null)
  const excelData = shallowRef(null)    //shallowRef évite que Vue transforme les objets internes du classeur ExcelJS en objets réactifs
  const treatment = ref(false)
  const progress = ref(0)
  const stage = ref('selection')
  const excelSaved = ref(false)
  const pois = ref([])

  const messages = ref({
    selection: { success: '', error: '' },
    geocoding: { success: '', error: '' },
    excel: { success: '', error: '' },
    publication: { success: '', error: '' },
  })
  function setMessage(step, type, message) {
    messages.value[step] = {
      success: type === 'success' ? message : '',
      error: type === 'error' ? message : '',
    }
  }
  function clearMessages() {
    for (const step of Object.keys(messages.value)) {
      messages.value[step] = {
        success: '',
        error: '',
      }
    }
  }

  const stats = ref({
    total: 0,
    existingGeocodes: 0,
    newGeocodes: 0,
    toCheck: 0,
  })

  const fileName = computed(() =>
    file.value?.name || 'Aucun fichier sélectionné'
  )

  async function selectFile(event) {
    if (!(await isAuthValid())) return    //Check session still active (not expired)
    pois.value = []
    excelData.value = null
    excelSaved.value = false
    file.value = event.target.files?.[0] ?? null
    progress.value = 0
    stage.value = 'selection'
    clearMessages()
    stats.value = {
      total: 0,
      existingGeocodes: 0,
      newGeocodes: 0,
      toCheck: 0,
    }

    if (file.value) {
      setMessage(
        'selection',
        'success',
        `Fichier sélectionné : ${file.value.name}`
      )
    }
  }  
  async function launchGeocoding() {
    if (!(await isAuthValid())) return    //Check session still active (not expired)
    if (!file.value || treatment.value) return
    treatment.value = true
    progress.value = 0
    setMessage('geocoding', 'success', '')
    try {
      // 1. Lecture de l'Excel
      const data = await readExcel(file.value)
      excelData.value = data
      // 2. Géocodage IGN
      const result = await geocodePois(
        data.pois,
        ({ percentage, stats: currentStats }) => {
          progress.value = percentage
          stats.value = currentStats
        }
      )
      // 3. Stockage des résultats
      pois.value = result.pois
      stats.value = result.stats
      // 4. Géocodage terminé
      progress.value = 100
      stage.value = 'geocodage_termine'
      setMessage(
        'geocoding',
        'success',
        `Géocodage terminé : ` +
        `${stats.value.existingGeocodes} POI déjà géocodés, ` +
        `${stats.value.newGeocodes} nouveaux géocodés, ` +
        `${stats.value.toCheck} à vérifier.`
      )
      console.table(pois.value)
    } catch (err) {
      stage.value = 'selection'
      excelData.value = null
      pois.value = []
      setMessage(
        'geocoding',
        'error',
        err.message || 'Erreur pendant le géocodage'
      )
    } finally {
      treatment.value = false
    }
  }  
  async function saveExcel() {
    if (!(await isAuthValid())) return    //Check session still active (not expired)
    if (
      stage.value !== 'geocodage_termine' ||
      !excelData.value ||
      treatment.value
    ) {
      return
    }
    let fileHandle = null
    // Ouvrir le sélecteur immédiatement après le clic.
    if ('showSaveFilePicker' in window) {
      try {
        fileHandle = await window.showSaveFilePicker({
          suggestedName: file.value?.name || 'poi_data.xlsx',
          types: [
            {
              description: 'Classeur Excel',
              accept: {
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
                  ['.xlsx'],
              },
            },
          ],
        })
      } catch (err) {
        if (err.name === 'AbortError') return
        setMessage(
          'excel',
          'error',
          `Sélection du fichier impossible : ${err.message}`
        )
        return
      }
    }
    treatment.value = true
    excelSaved.value = false
    setMessage('excel', 'success', '')
    try {
      // 1. Injecter les résultats dans le classeur.
      updateExcel(excelData.value, pois.value)
      // 2. Générer le fichier Excel enrichi.
      const buffer = await generateExcel(excelData.value)
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      if (fileHandle) {
        // 3a. Enregistrer à l'emplacement choisi.
        const writable = await fileHandle.createWritable()
        try {
          await writable.write(blob)
          await writable.close()
        } catch (err) {
          await writable.abort().catch(() => {})
          throw err
        }
        excelSaved.value = true
        stage.value = 'excel_enregistre'
        setMessage(
          'excel',
          'success',
          'Fichier Excel enregistré avec succès. ' +
          'Vérifier sa synchronisation OneDrive.'
        )
      } else {
        // 3b. Navigateur non compatible :
        // téléchargement classique du fichier.
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = file.value?.name || 'poi_data.xlsx'
        document.body.appendChild(link)
        link.click()
        link.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
        setMessage(
          'excel',
          'success',
          'Excel enrichi proposé au téléchargement. ' +
          'Remplace manuellement le fichier dans DATAVIZ.'
        )
        // La publication reste bloquée tant que
        // l'enregistrement dans DATAVIZ n'est pas confirmé.
      }
    } catch (err) {
      excelSaved.value = false
      stage.value = 'geocodage_termine'
      setMessage(
        'excel',
        'error',
        `Erreur lors de l'enregistrement : ${err.message}`
      )
    } finally {
      treatment.value = false
    }
  }  
  async function publishNetlify() {    
    if (!(await isAuthValid())) return    //Check session still active (not expired)
    if (
      stage.value !== 'excel_enregistre' ||
      !excelSaved.value ||
      treatment.value
    ) {
      return
    }
    treatment.value = true
    setMessage('publication', 'success', '')
    try {
      const result = await publishPois(pois.value)
      stage.value = 'publication_terminee'
      setMessage(
        'publication',
        'success',
        `${result.countPOI} POI publiés sur Netlify Blobs.`
      )
    } catch (err) {
      setMessage(
        'publication',
        'error',
        err.message || 'Erreur de publication'
      )
    } finally {
      treatment.value = false
    }
  }
</script>

<template>
  <div class="import-page">
    <header class="page-header">
      <div>
        <h1>Import des points d'intérêt</h1>
        <div class="title">
          <img src="../assets/logo.jpg" alt="logo_HH">
          <p>DATAVIZ — Habitat et Humanisme</p>
        </div>
      </div>
      <RouterLink to="/map" class="back-link">
        ← Retour à la carte
      </RouterLink>
    </header>
    <section v-if="checkingAuth || !authenticated" class="content card">
      <div v-if="checkingAuth" class="auth-loading">
        Vérification de la session...
      </div>
      <div v-else-if="!authenticated" class="auth-panel">
        <h2>Accès administrateur DATAVIZ</h2>
        <p>
          Saisissez le code à 6 chiffres affiché dans
          votre application OTP (téléphone portable).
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
              class="btn btn-primary"
            >
              {{ authenticating ? 'Vérification...' : 'Valider le code' }}
            </button>
          </div>
        </form>
        <p v-if="otpError" class="auth-error">
          {{ otpError }}
        </p>
      </div>
    </section>
    <main v-else class="content">
      <section class="card">
        <div class="section-heading">
          <span class="step-number">1</span>
          <div>
            <h2>Sélection du fichier Excel</h2>
            <p>
              Sélectionner le fichier poi_data.xlsx
              depuis OneDrive.
            </p>
          </div>
        </div>
        <div class="upload-zone">
          <span class="upload-icon">📊</span>
          <label for="excel-file" class="upload-label">
            Choisir un fichier Excel
          </label>
          <input
            id="excel-file"
            type="file"
            accept=".xlsx"
            @change="selectFile"
          />
          <p class="filename">{{ fileName }}</p>
        </div>
        <p v-if="messages.selection.success" class="success" role="status">
          {{ messages.selection.success }}
        </p>
        <p v-if="messages.selection.error" class="error" role="alert">
          {{ messages.selection.error }}
        </p>
      </section>
      <section class="card">
        <div class="section-heading">
          <span class="step-number">2</span>
          <div>
            <h2>Géocodage des adresses</h2>
            <p>
              Les coordonnées GPS manquantes seront
              recherchées avec l'API IGN.
            </p>
          </div>
        </div>
        <button
          class="btn btn-primary"
          :disabled="!file || treatment || stage !== 'selection'"
          @click="launchGeocoding"
        >
          Lancer le géocodage
        </button>                            
        <div v-if="treatment || stage !== 'selection'" class="progress-section">
          <div class="progress-header">
            <span>progression</span>
            <strong>{{ progress }} %</strong>
          </div>
          <progress :value="progress" max="100" />
        </div>
        <div
          v-if="stage !== 'selection'"
          class="stats-grid"
        >
          <div class="stat">
            <strong>{{ stats.total }}</strong>
            <span>POI analysés</span>
          </div>
          <div class="stat">
            <strong>{{ stats.existingGeocodes }}</strong>
            <span>Déjà géocodés</span>
          </div>
          <div class="stat">
            <strong>{{ stats.newGeocodes }}</strong>
            <span>Nouveaux géocodés</span>
          </div>
          <div class="stat">
            <strong>{{ stats.toCheck }}</strong>
            <span>À vérifier</span>
          </div>
        </div>
        <p v-if="messages.geocoding.success" class="success" role="status">
          {{ messages.geocoding.success }}
        </p>
        <p v-if="messages.geocoding.error" class="error" role="alert">
          {{ messages.geocoding.error }}
        </p>
      </section>
      <section class="card">
        <div class="section-heading">
          <span class="step-number">3</span>
          <div>
            <h2>Enregistrement de l'Excel enrichi</h2>
            <p>
              Mise à jour des colonnes Latitude,
              Longitude, ScoreGeo et StatutGeo.
            </p>
          </div>
        </div>
        <button
          class="btn btn-primary"
          :disabled="treatment || stage !== 'geocodage_termine'"
          @click="saveExcel"
        >
          Enregistrer le fichier Excel
        </button>
        <p v-if="messages.excel.success" class="success" role="status">
          {{ messages.excel.success }}
        </p>
        <p v-if="messages.excel.error" class="error" role="alert">
          {{ messages.excel.error }}
        </p>
      </section>
      <section class="card">
        <div class="section-heading">
          <span class="step-number">4</span>
          <div>
            <h2>Publication cartographique</h2>
            <p>
              Conversion des POI en CSV et publication
              dans Netlify Blobs.
            </p>
          </div>
        </div>
        <button
          class="btn btn-primary"
          :disabled="treatment || stage !== 'excel_enregistre'"
          @click="publishNetlify"
        >
          Publier les POI sur Netlify
        </button>
        <p v-if="messages.publication.success" class="success" role="status">
          {{ messages.publication.success }}
        </p>
        <p v-if="messages.publication.error" class="error" role="alert">
          {{ messages.publication.error }}
        </p>
      </section>
    </main>
  </div>
</template>

<style scoped>
  .import-page {
    min-height: 100vh;
    padding: 24px;
    background: #f5f7f8;
    color: #253547;
  }
  .page-header {
    max-width: 950px;
    margin: 0 auto 28px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 20px;
  }
  .page-header h1 {
    margin: 0 0 6px;
    font-size: 28px;
  }
  .page-header p {
    margin: 0;
    color: #718096;
    font-size: larger;
    font-weight: bolder;
  }
  div.title {
    display:flex;
    align-items: center;
  }
  .page-header img {
      display: block;
      width: auto;
      height: 60px;
      max-width: 180px;
      object-fit: contain;
      flex-shrink: 0;
  }
  .back-link {
    text-decoration: none;
    color: #287a57;
    font-weight: 600;
  }
  .form-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 20px;
    max-width: 200px;
  }
  .form-group label {
    font-size: 14px;
    font-weight: 600;
  }
  .form-group input {
    width: 100%;
    padding: 11px 12px;
    border: 1px solid #d6dde5;
    border-radius: 8px;
    font: inherit;
    background: white;
    color: inherit;
    box-sizing: border-box;
  }
  .form-group input:focus {
    outline: 2px solid #287a57;
    outline-offset: 1px;
  }
  .content {
    max-width: 950px;
    margin: auto;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .card {
    background: white;
    border: 1px solid #e3e8ee;
    padding: 28px;
    border-radius: 12px;
  }
  .section-heading {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    margin-bottom: 24px;
  }
  .step-number {
    display: grid;
    place-items: center;
    min-width: 36px;
    height: 36px;
    border-radius: 50%;
    background: #e0f1e8;
    color: #287a57;
    font-weight: 700;
  }
  .section-heading h2 {
    margin: 0 0 7px;
    font-size: 19px;
  }
  .section-heading p {
    margin: 0;
    line-height: 1.5;
    color: #718096;
  }
  .upload-zone {
    border: 2px dashed #ccd8d2;
    border-radius: 12px;
    padding: 32px;
    text-align: center;
    background: #f8fbf9;
  }
  .upload-icon {
    display: block;
    font-size: 36px;
    margin-bottom: 14px;
  }
  .upload-label {
    display: inline-block;
    background: #287a57;
    color: white;
    padding: 12px 18px;
    border-radius: 8px;
    font-weight: 600;
    cursor: pointer;
  }
  .upload-zone input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }
  .filename {
    margin: 14px 0 0;
    color: #718096;
    font-size: 14px;
    overflow-wrap: anywhere;
  }
  .btn {
    padding: 12px 18px;
    border: none;
    border-radius: 8px;
    cursor: pointer;
    font: inherit;
    font-weight: 600;
  }
  .btn-primary {
    background: #287a57;
    color: white;
  }
  form .btn-primary {
    margin-top: 10px;
  }
  .btn-secondary {
    background: #e0f1e8;
    color: #287a57;
  }
  .btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .progress-section {
    margin-top: 24px;
  }
  .progress-header {
    display: flex;
    justify-content: space-between;
    margin-bottom: 10px;
  }
  progress {
    width: 100%;
    height: 30px;
    accent-color: #287a57;
  }
  .stats-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 12px;
    margin-top: 22px;
  }
  .stat {
    display: flex;
    flex-direction: column;
    gap: 8px;
    background: #f5f7f8;
    padding: 16px;
    border-radius: 8px;
  }
  .stat strong {
    font-size: 24px;
  }
  .stat span {
    font-size: 13px;
    color: #718096;
  }
  .success,.error {
    margin: 16px 0 0;
    border-radius: 8px;
    padding: 12px 16px;
    font-size: 14px;
    line-height: 1.5;
    }
  .success {
    background: #e0f1e8;
    color: #206448;
  }
  .error {
    background: #fff1f0;
    color: #a61b1b;
  }
  @media (max-width: 768px) {
    .import-page {
      padding: 14px;
    }
    .page-header {
      flex-direction: column;
      align-items: flex-start;
    }
    .card {
      padding: 20px;
    }
    .stats-grid {
      grid-template-columns: repeat(2, 1fr);
    }
  }
</style>
