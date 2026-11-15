import { reactive } from 'vue'
import { api } from './api.js'

// ---------- Logged-in user ----------

export const auth = reactive({
  user: null,
  ready: false,

  // Asks the gateway once whether the session cookie is still valid.
  async init() {
    if (this.ready) return
    try {
      this.user = (await api('/auth/me')).user
    } catch {
      this.user = null
    }
    this.ready = true
  },
  async login(email, password) {
    this.user = (await api('/auth/login', { method: 'POST', body: { email, password } })).user
  },
  async register(email, password) {
    this.user = (await api('/auth/register', { method: 'POST', body: { email, password } })).user
  },
  async logout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {})
    // A full reload throws away everything the previous user had in memory.
    window.location.assign('/login')
  },
})

// ---------- Watchlist (shared by the detail page and the watchlist page) ----------

export const watchlist = reactive({
  entries: [],
  loaded: false,

  async load() {
    this.entries = await api('/watchlist')
    this.loaded = true
  },
  find(tmdbId, mediaType) {
    return this.entries.find((e) => e.tmdb_id === Number(tmdbId) && e.media_type === mediaType)
  },
  async add(item) {
    const entry = await api('/watchlist', {
      method: 'POST',
      body: { tmdb_id: item.id, media_type: item.media_type, title: item.title, poster_path: item.poster_path },
    })
    this.entries.unshift(entry)
  },
  async update(id, changes) {
    const updated = await api(`/watchlist/${id}`, { method: 'PATCH', body: changes })
    const index = this.entries.findIndex((e) => e.id === id)
    if (index !== -1) this.entries[index] = updated
  },
  async remove(id) {
    await api(`/watchlist/${id}`, { method: 'DELETE' })
    this.entries = this.entries.filter((e) => e.id !== id)
  },
})
