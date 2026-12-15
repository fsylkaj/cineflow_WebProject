<template>
  <div class="container" style="margin-top: 10px">
    <!-- Search bar -->
    <div class="row" style="margin-bottom: 0">
      <div class="input-field col s12 m8 offset-m2">
        <i class="material-icons prefix">search</i>
        <input type="text" id="search" placeholder="Search.." v-model="searchQuery" @input="onSearchInput" aria-label="Search by title" />
      </div>
    </div>
    <div class="row">
      <div class="col s12 m8 offset-m2">
        <router-link to="/recommend" class="cf-link valign-wrapper">
          <i class="material-icons" style="margin-right: 8px">auto_awesome</i>Recommend me some movies
        </router-link>
      </div>
    </div>

    <!-- Filters: genres, movies / series -->
    <div class="row" style="margin-bottom: 10px">
      <div class="col s12">
        <div
          v-for="genre in genres"
          :key="genre.id"
          class="chip cf-chip"
          :class="{ selected: selectedGenres.includes(genre.id) }"
          role="button"
          tabindex="0"
          :aria-pressed="selectedGenres.includes(genre.id)"
          @click="toggleGenre(genre.id)"
          @keydown.enter="toggleGenre(genre.id)"
        >
          {{ genre.name }}<i v-if="selectedGenres.includes(genre.id)" class="material-icons">close</i>
        </div>
      </div>
    </div>
    <div class="row valign-wrapper" style="margin-bottom: 10px">
      <div class="col s7">
        <!-- Switch to differentiate between series and movies -->
        <div class="switch">
          <label>
            Movies
            <input type="checkbox" v-model="isSeries" />
            <span class="lever"></span>
            Series
          </label>
        </div>
      </div>
      <div class="col s5 right-align">
        <b v-if="loaded">{{ totalResults.toLocaleString('en') }} results</b>
      </div>
    </div>

    <div v-if="loading" class="progress"><div class="indeterminate"></div></div>
    <div v-if="error" class="card-panel red lighten-5 red-text text-darken-4" role="alert">{{ error }}</div>

    <!-- The movies are rendered here -->
    <div class="row poster-grid">
      <div v-for="movie in movies" :key="movie.id" class="col s6 m3 l2">
        <MovieCard :item="movie" />
      </div>
    </div>

    <div v-if="loaded && !error && movies.length === 0" class="center-align">
      <p>No results were found for this search query</p>
    </div>

    <a v-if="page < totalPages && !loading" href="#" class="load-more center-align" title="Show more" @click.prevent="load(false)">
      <i class="material-icons">expand_more</i>
    </a>
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { api } from '../api.js'
import MovieCard from '../components/MovieCard.vue'

const movies = ref([])
const genres = ref([])
const selectedGenres = ref([])
const isSeries = ref(false)
const searchQuery = ref('')
const page = ref(0)
const totalPages = ref(0)
const totalResults = ref(0)
const loading = ref(false)
const loaded = ref(false)
const error = ref('')

let requestId = 0
let debounceTimer = null

const media = () => (isSeries.value ? 'tv' : 'movie')

// Loads the first page (reset) or appends the next one.
async function load(reset = true) {
  const id = ++requestId
  const nextPage = reset ? 1 : page.value + 1
  const query = searchQuery.value.trim()
  const path = query
    ? `/movies/search?media=${media()}&q=${encodeURIComponent(query)}&page=${nextPage}`
    : `/movies/discover?media=${media()}&genres=${selectedGenres.value.join(',')}&page=${nextPage}`

  loading.value = true
  error.value = ''
  try {
    const data = await api(path)
    if (id !== requestId) return // a newer request has been started meanwhile
    const known = new Set(reset ? [] : movies.value.map((m) => m.id))
    movies.value = (reset ? [] : movies.value).concat(data.results.filter((m) => !known.has(m.id)))
    page.value = data.page
    totalPages.value = data.total_pages
    totalResults.value = data.total_results
    loaded.value = true
  } catch (err) {
    if (id === requestId) error.value = err.message
  } finally {
    if (id === requestId) loading.value = false
  }
}

async function loadGenres() {
  try {
    genres.value = await api(`/movies/genres?media=${media()}`)
  } catch {
    genres.value = []
  }
}

function onSearchInput() {
  // Title search and genre filter are two different TMDB endpoints
  selectedGenres.value = []
  clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => load(), 350)
}

function toggleGenre(id) {
  searchQuery.value = ''
  const index = selectedGenres.value.indexOf(id)
  if (index === -1) selectedGenres.value.push(id)
  else selectedGenres.value.splice(index, 1)
  load()
}

watch(isSeries, () => {
  selectedGenres.value = [] // movie and series genres have different ids
  loadGenres()
  load()
})

onMounted(() => {
  loadGenres()
  load()
})
</script>
