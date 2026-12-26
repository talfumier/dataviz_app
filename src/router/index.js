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
      meta: {
        requiresAuth: false,
      },
    },
    {
      path: '/map-private',
      name: 'map-private',
      component: Map,
      meta: {
        requiresAuth: true,
      },
    },
    {
      path: '/travaux',
      name: 'travaux',
      component: FicheTvxList,
      meta: {
        requiresAuth: true,
      },
    },
    {
      path: '/travaux/new',
      name: 'fiche-tvx-new',
      component: FicheTvx,
      meta: {
        requiresAuth: true,
      },
    },
    {
      path: '/travaux/:idFichetvx',
      name: 'fiche-tvx',
      component: FicheTvx,
      meta: {
        requiresAuth: true,
      },
    },
    {
      path: '/import',
      name: 'import',
      component: ImportPoi,
      meta: {
        requiresAuth: true,
        requiresAdmin: true,
      },
    },
  ],
})

export default router
