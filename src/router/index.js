import { createRouter, createWebHistory } from 'vue-router'
import Map from '@/components/Map.vue'
import ImportPoi from '@/components/ImportPoi.vue'
import FicheTvxList from '@/components/FicheTvxList.vue'
import FicheTvx from '@/components/FicheTvx.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),

  routes: [
    {
      path: '/',
      redirect: '/map',
    },
    {
      path: '/map',
      name: 'map',
      component: Map,
    },
    {
      path: '/map-private',
      name: 'map-private',
      component: Map,
    },
    {
      path: '/travaux',
      name: 'travaux',
      component: FicheTvxList,
    },
    {
      path: '/travaux/new',
      name: 'fiche-tvx-new',
      component: FicheTvx,
    },
    {
      path: '/travaux/:idFichetvx',
      name: 'fiche-tvx',
      component: FicheTvx,
    },
    {
      path: '/import',
      name: 'import',
      component: ImportPoi,
    },
  ],
})

export default router
