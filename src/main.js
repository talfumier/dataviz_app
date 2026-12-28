import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import '@quasar/extras/material-icons/material-icons.css'
import './assets/main.css'

const app = createApp(App)

app.use(router)
app.mount('#app')
