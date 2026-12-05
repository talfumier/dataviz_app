<script setup>
  import { ref, shallowRef, computed, onMounted } from 'vue'
  import { verifyOtp, checkAuth } from '@/services/authService'
  import { geocodePois } from '@/services/geocodageService'
  import {
    readExcel,
    updateExcel,
    generateExcel,
    getDateSuffix
  } from '@/services/excelService'
  import { publishPois } from '@/services/publicationService'
import { loadCsv } from '../../netlify/functions/get-pois.mjs'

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
  const file= ref({300:null,400:null})
  const excelData = shallowRef(null)    //shallowRef évite que Vue transforme les objets internes du classeur ExcelJS en objets réactifs
  const treatment = ref(false)
  const progress = ref(0)
  const stage = ref('selection')
  const excelSaved = ref(false)
  const pois = ref([])
  const occupants = ref([])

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
  const fileName = computed(() => {
    return {
      300: file.value[300]?.name || 'Aucun fichier sélectionné',
      400: file.value[400]?.name || 'Aucun fichier sélectionné'
    }
  })
  async function selectFile(event,cs) {
    if (!(await isAuthValid())) return    //Check session still active (not expired)  
    file.value[cs] = event.target.files?.[0] ?? null  
    if(file.value[300] && !fileName.value[300].includes('extract_300')) {
      setMessage(
        'selection',
        'error',
        'Nom du 1er fichier doit contenir : extract_300'
      )
      return
    }
    if(file.value[400] && !fileName.value[400].includes('extract_400')) {
      setMessage(
        'selection',
        'error',
        'Nom du 2e fichier doit contenir : extract_400'
      )
      return
    }
    switch(cs){
      case 300:
        if (file.value[300]){
          pois.value = []
          excelData.value = null
          progress.value = 0
          clearMessages()
          stats.value = {
            total: 0,
            existingGeocodes: 0,
            newGeocodes: 0,
            toCheck: 0,
          }
        }
        break
      case 400:
        if (file.value[400]) {
          occupants.value=[]          
        }
    }
    if(file.value[300] && file.value[400]) {
      setMessage(
        'selection',
        'success',
        `2 fichiers sélectionnés : ${file.value[300].name} | ${file.value[400].name}`
      )
      stage.value='geocodage'
    }
  }  
  async function launchGeocoding() {
    if (!(await isAuthValid())) return    //Check session still active (not expired)
    if (!file.value[300] || !file.value[400] || treatment.value) return
    treatment.value = true
    progress.value = 0
    setMessage('geocoding', 'success', '')
    try {
      // 1. Lecture des fichiers source et des pois valides déjà existants
      const data={}
      let res=await readExcel(file.value[300],300)
      data[300]=res
      excelData.value=res
      res=await readExcel(file.value[400],400)
      data[400]=res
      const existing=await loadCsv()
      // 2. Géocodage IGN
      const result = await geocodePois(
        data[300].data,
        existing,
        ({ percentage, stats: currentStats }) => {
          progress.value = percentage
          stats.value = currentStats
        }
      )
      // 3. Ajout des id famille et Stockage des résultats
      pois.value = result.pois
      pois.value.forEach(poi => {
        const fam_ids = data[400].data.filter(row => row.id === poi.id)
        poi.id_famille = fam_ids.length >= 1?fam_ids.map(item => item.id_famille).join(','):'NIL'
      })  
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
          suggestedName: `poi_data_${getDateSuffix()}.xlsx`,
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
        <img src="../assets/logo.jpg" alt="logo_HH">
        <h1>HHSG - Mise à jour des données</h1>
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
          Saisissez le code à 6 chiffres généré par
          votre application OTP (validité 30 mn).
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
        <p v-if="otpError" class="auth-error error">
          {{ otpError }}
        </p>
      </div>
    </section>
    <main v-else class="content">
      <section class="card">
        <div class="section-heading">
          <span class="step-number">1</span>
          <div>
            <h2>Sélection des fichiers Excel sources depuis OneDrive</h2>
          </div>
        </div>
        <div class="upload-container">        
          <div class="upload-zone">
            <span class="upload-icon">📊</span>
            <label for="excel-file1" class="btn btn-primary">
              Choisir le fichier 'extract_300...'
            </label>
            <input
              id="excel-file1"
              type="file"
              accept=".xlsx"
              @change="(event) => {
                selectFile(event,300)
              }"
            />
            <p class="filename">{{ fileName[300] }}</p>
          </div>        
          <div class="upload-zone">
            <span class="upload-icon">📊</span>
            <label for="excel-file2" class="btn btn-primary">
              Choisir le fichier 'extract_400...'
            </label>
            <input
              id="excel-file2"
              type="file"
              accept=".xlsx"
              @change="(event) => {
                selectFile(event,400)
              }"
            />
            <p class="filename">{{ fileName[400] }}</p>
          </div>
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
          :disabled="messages.selection.error || treatment || stage !== 'geocodage'"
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
        <div class="card-button">
        <button
          class="btn btn-primary"
          :disabled="treatment || stage !== 'geocodage_termine'"
          @click="saveExcel"
        >
          Enregistrer le fichier Excel
        </button></div>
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
    padding: 24px;
  }
  .page-header {
    max-width: 950px;
    margin: 0 auto;
  }
  .form-group {
    max-width: 200px;
  }
  .content {
    max-width: 950px;
    margin: auto;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .card {
    background: #f8eee3;
    border: 1px solid #e3e8ee;
    padding: 15px;
    border-radius: 12px;
  }
  .card.step1 {
    display:flex;
  }
  .section-heading {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    margin-bottom: 10px;
  }
  .step-number {
    display: grid;
    place-items: center;
    min-width: 36px;
    height: 36px;
    border-radius: 50%;
    background: #C6DFE4;
    color: #30277e;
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
  .upload-container {
    display: flex;
    flex-wrap: wrap;
    justify-content:space-evenly;
  }
  .upload-zone {
    border: 2px dashed #ccd8d2;
    border-radius: 12px;
    padding: 10px 32px;
    text-align: center;
    background: #f8fbf9;
  }
  .upload-icon {
    display: block;
    font-size: 36px;
    margin-bottom: 14px;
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
  form .btn-primary {
    margin-top: 10px;
  }
  .card:nth-child(n+2) .btn-primary  {
    margin-left:50px;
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
    .card {
      padding: 20px;
    }
    .stats-grid {
      grid-template-columns: repeat(2, 1fr);
    }
  }
</style>
