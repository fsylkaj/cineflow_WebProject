<template>
  <div class="container" style="margin-top: 30px">
    <div v-if="loading" class="progress"><div class="indeterminate"></div></div>
    <div v-if="error" class="card-panel red lighten-5 red-text text-darken-4" role="alert">{{ error }}</div>

    <template v-if="movie">
      <div class="row">
        <div class="col s8 offset-s2 m4 l3">
          <div class="card" style="margin-top: 0">
            <div class="card-image">
              <img v-if="movie.poster_path" :src="posterUrl(movie.poster_path, 'w500')" :alt="movie.title" />
              <div v-else class="poster-missing cf-black-bg"><i class="material-icons">movie</i></div>
            </div>
          </div>
          <!-- Add to / remove from the watchlist -->
          <button v-if="!entry" class="btn waves-effect waves-light cf-red btn-block" :disabled="busy" @click="add">
            <i class="material-icons left">bookmark_border</i>Add to Watchlist
          </button>
          <button v-else class="btn waves-effect waves-light cf-black btn-block" :disabled="busy" @click="remove">
            <i class="material-icons left">bookmark</i>On your Watchlist
          </button>
        </div>

        <div class="col s12 m8 l9">
          <h1 class="page-title" style="margin-top: 0.5rem">
            {{ movie.title }} <span v-if="movie.year">({{ movie.year }})</span>
          </h1>
          <!-- Chip for every genre -->
          <div class="chip cf-tag" v-for="genre in movie.genres" :key="genre.id">{{ genre.name }}</div>
          <p class="grey-text text-darken-1">
            <span v-if="movie.vote_average"><i class="material-icons tiny">star</i> {{ movie.vote_average.toFixed(1) }} / 10</span>
            <span v-if="movie.runtime"> &middot; {{ movie.runtime }} min</span>
            <span v-if="movie.number_of_seasons"> &middot; {{ movie.number_of_seasons }} seasons</span>
            <span v-if="movie.number_of_episodes"> &middot; {{ movie.number_of_episodes }} episodes</span>
          </p>
          <p>{{ movie.overview || 'No description available.' }}</p>

          <h2 class="section-title">Available on</h2>
          <div class="providers">
            <a
              v-for="provider in movie.providers"
              :key="provider.id"
              :href="movie.providers_link"
              target="_blank"
              rel="noopener"
              class="provider"
              :title="`${provider.name} (${provider.types.join(', ')})`"
            >
              <img :src="posterUrl(provider.logo_path, 'w92')" :alt="provider.name" />
              <span>{{ provider.name }}</span>
              <small class="grey-text">{{ provider.types.join(', ') }}</small>
            </a>
          </div>
          <p v-if="!movie.providers.length" class="grey-text">
            Currently, there is no streaming service in your region ({{ movie.region }}) which provides {{ movie.title }}
          </p>
          <p v-else class="grey-text" style="font-size: 0.8rem">Streaming data for {{ movie.region }} provided by JustWatch.</p>
        </div>
      </div>

      <template v-if="movie.similar.length">
        <h2 class="section-title">Similar to {{ movie.title }}</h2>
        <div class="row poster-grid">
          <div v-for="item in movie.similar" :key="item.id" class="col s6 m3 l2">
            <MovieCard :item="item" />
          </div>
        </div>
      </template>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { api, posterUrl, toast } from '../api.js'
import { watchlist } from '../store.js'
import MovieCard from '../components/MovieCard.vue'

const props = defineProps({ media: String, id: String })

const movie = ref(null)
const loading = ref(false)
const error = ref('')
const busy = ref(false)

const entry = computed(() => watchlist.find(props.id, props.media))

async function load() {
  movie.value = null
  error.value = ''
  loading.value = true
  try {
    const [details] = await Promise.all([
      api(`/movies/${props.media}/${props.id}`),
      watchlist.loaded ? null : watchlist.load(),
    ])
    movie.value = details
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function run(action, message) {
  busy.value = true
  try {
    await action()
    toast(message)
  } catch (err) {
    toast(err.message)
  } finally {
    busy.value = false
  }
}

const add = () => run(() => watchlist.add(movie.value), 'Added to your watchlist')
const remove = () => run(() => watchlist.remove(entry.value.id), 'Removed from your watchlist')

// Also reloads when a "similar" title is opened (same component, new params)
watch(() => [props.media, props.id], load, { immediate: true })
</script>

<style scoped>
.cf-black-bg {
  background: var(--cf-black);
  aspect-ratio: 2 / 3;
}
.providers {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}
.provider {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 96px;
  color: inherit;
  text-align: center;
  font-size: 0.85rem;
}
.provider img {
  width: 56px;
  height: 56px;
  border-radius: 10px;
  margin-bottom: 4px;
}
</style>
