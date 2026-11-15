<template>
  <div class="container" style="margin-top: 10px">
    <h1 class="page-title center-align">Your Watchlist</h1>

    <!-- Search bar for the watchlist -->
    <div class="row" style="margin-bottom: 0">
      <div class="input-field col s12 m8 offset-m2">
        <i class="material-icons prefix">search</i>
        <input type="text" id="search" v-model="searchQuery" placeholder="Search..." aria-label="Search your watchlist" />
      </div>
    </div>

    <div class="row valign-wrapper" style="margin-bottom: 10px">
      <div class="col s12 m7">
        <div
          v-for="option in filters"
          :key="option.value"
          class="chip cf-chip"
          :class="{ selected: filter === option.value }"
          role="button"
          tabindex="0"
          :aria-pressed="filter === option.value"
          @click="filter = option.value"
          @keydown.enter="filter = option.value"
        >
          {{ option.label }} ({{ count(option.value) }})
        </div>
      </div>
      <div class="col m5 right-align hide-on-small-only">
        <b v-if="watchlist.loaded">You have watched {{ count('watched') }} {{ count('watched') === 1 ? 'title' : 'titles' }}</b>
      </div>
    </div>

    <div v-if="!watchlist.loaded && !error" class="progress"><div class="indeterminate"></div></div>
    <div v-if="error" class="card-panel red lighten-5 red-text text-darken-4" role="alert">{{ error }}</div>

    <!-- Here the watchlist entries are shown -->
    <div v-for="item in filteredEntries" :key="item.id" class="card-panel watchlist-row">
      <div class="row valign-wrapper" style="margin-bottom: 0">
        <div class="col s4 m2">
          <router-link :to="detailRoute(item)">
            <img v-if="item.poster_path" :src="posterUrl(item.poster_path, 'w185')" :alt="item.title" class="responsive-img" />
            <i v-else class="material-icons large grey-text">movie</i>
          </router-link>
        </div>
        <div class="col s8 m8">
          <h2 class="entry-title">
            <router-link :to="detailRoute(item)" class="black-text">{{ item.title }}</router-link>
            <span v-if="details[key(item)]?.year"> ({{ details[key(item)].year }})</span>
          </h2>
          <span v-if="item.media_type === 'tv'" class="chip cf-tag">Series</span>
          <p class="overview hide-on-small-only">{{ details[key(item)]?.overview }}</p>

          <!-- Personal rating, only for watched titles -->
          <div v-if="item.status === 'watched'" class="stars" :aria-label="`Your rating: ${item.rating || 0} of 5`">
            <a v-for="star in 5" :key="star" href="#" :title="`Rate ${star} of 5`" @click.prevent="rate(item, star)">
              <i class="material-icons">{{ star <= (item.rating || 0) ? 'star' : 'star_border' }}</i>
            </a>
            <span class="grey-text" style="margin-left: 8px">Watched on {{ formatDate(item.watched_at) }}</span>
          </div>

          <div class="hide-on-med-and-up" style="margin-top: 8px">
            <a href="#" class="action" :title="toggleTitle(item)" @click.prevent="toggleWatched(item)">
              <i class="material-icons">{{ item.status === 'watched' ? 'check_circle' : 'check_circle_outline' }}</i>
            </a>
            <a href="#" class="action grey-text text-darken-2" title="Remove from watchlist" @click.prevent="remove(item)">
              <i class="material-icons">delete</i>
            </a>
          </div>
        </div>
        <div class="col m2 center-align hide-on-small-only">
          <a href="#" class="action big" :title="toggleTitle(item)" @click.prevent="toggleWatched(item)">
            <i class="material-icons">{{ item.status === 'watched' ? 'check_circle' : 'check_circle_outline' }}</i>
          </a>
          <br />
          <a href="#" class="action grey-text text-darken-2" title="Remove from watchlist" @click.prevent="remove(item)">
            <i class="material-icons">delete</i>
          </a>
        </div>
      </div>
    </div>

    <div v-if="watchlist.loaded && !filteredEntries.length" class="center-align" style="margin: 40px 0">
      <template v-if="!watchlist.entries.length">
        <p>Your watchlist is still empty.</p>
        <router-link to="/" class="btn waves-effect waves-light cf-red">Discover movies</router-link>
      </template>
      <p v-else>No results found.</p>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { api, posterUrl, toast } from '../api.js'
import { watchlist } from '../store.js'

const filters = [
  { value: 'all', label: 'All' },
  { value: 'planned', label: 'Planned' },
  { value: 'watched', label: 'Watched' },
]

const searchQuery = ref('')
const filter = ref('all')
const error = ref('')
// Only id, title and poster are stored in the database. Year and description
// are fetched live from TMDB (through the movie service).
const details = reactive({})

const key = (item) => `${item.media_type}-${item.tmdb_id}`
const detailRoute = (item) => ({ name: 'MovieDetail', params: { media: item.media_type, id: item.tmdb_id } })
const count = (status) =>
  status === 'all' ? watchlist.entries.length : watchlist.entries.filter((e) => e.status === status).length
const toggleTitle = (item) => (item.status === 'watched' ? 'Set back to planned' : 'Mark as watched')
const formatDate = (value) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

const filteredEntries = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  return watchlist.entries.filter(
    (item) => (filter.value === 'all' || item.status === filter.value) && item.title.toLowerCase().includes(query),
  )
})

async function attempt(action) {
  try {
    await action()
  } catch (err) {
    toast(err.message)
  }
}

const toggleWatched = (item) =>
  attempt(() => watchlist.update(item.id, { status: item.status === 'watched' ? 'planned' : 'watched' }))
// Clicking the current rating again removes it
const rate = (item, star) => attempt(() => watchlist.update(item.id, { rating: item.rating === star ? null : star }))
const remove = (item) => attempt(() => watchlist.remove(item.id))

onMounted(async () => {
  try {
    await watchlist.load()
  } catch (err) {
    error.value = err.message
    return
  }
  for (const item of watchlist.entries) {
    api(`/movies/${item.media_type}/${item.tmdb_id}`)
      .then((data) => (details[key(item)] = data))
      .catch(() => {})
  }
})
</script>

<style scoped>
.watchlist-row {
  border: 1px solid var(--cf-black);
  border-radius: 6px;
  box-shadow: none;
}
.entry-title {
  font-size: 1.4rem;
  font-weight: 700;
  margin: 0 0 6px;
}
.overview {
  margin: 6px 0;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.action .material-icons {
  font-size: 2rem;
  color: var(--cf-red);
}
.action.big .material-icons {
  font-size: 3.2rem;
}
.action.grey-text .material-icons {
  color: inherit;
}
.stars {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
}
.stars .material-icons {
  color: var(--cf-red);
}
</style>
