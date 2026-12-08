import { createRouter, createWebHistory } from 'vue-router'
import { auth } from './store.js'
import LoginView from './views/LoginView.vue'
import SignupView from './views/SignupView.vue'
import DashboardView from './views/DashboardView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', name: 'Login', component: LoginView, meta: { public: true } },
    { path: '/signup', name: 'Signup', component: SignupView, meta: { public: true } },
    { path: '/', name: 'Dashboard', component: DashboardView },
    { path: '/recommend', name: 'Recommend', component: () => import('./views/RecommendView.vue') },
    { path: '/watchlist', name: 'Watchlist', component: () => import('./views/WatchlistView.vue') },
    { path: '/admin', name: 'Admin', component: () => import('./views/AdminView.vue'), meta: { admin: true } },
    {
      path: '/title/:media(movie|tv)/:id(\\d+)',
      name: 'MovieDetail',
      component: () => import('./views/MovieDetailView.vue'),
      props: true,
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior: (to, from, saved) => saved || { top: 0 },
})

router.beforeEach(async (to) => {
  await auth.init()
  if (!to.meta.public && !auth.user) return { name: 'Login' }
  if (to.meta.public && auth.user) return { name: 'Dashboard' }
  // Only hides the page; the real check happens in the gateway and the service.
  if (to.meta.admin && auth.user.role !== 'admin') return { name: 'Dashboard' }
})

// After a new build, a page that is still open asks for files that no longer exist
// and the click would do nothing. Load the target page freshly instead.
router.onError((error, to) => {
  if (!/dynamically imported module|module script failed|preload CSS/i.test(error.message)) return
  try {
    // At most once every 10 seconds, so a file that is really missing causes no endless reload.
    if (Date.now() - Number(sessionStorage.getItem('lastReload')) < 10_000) return
    sessionStorage.setItem('lastReload', String(Date.now()))
  } catch {
    return
  }
  window.location.assign(to.fullPath)
})

export default router
