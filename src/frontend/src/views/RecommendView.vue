<template>
  <div class="container" style="margin-top: 20px">
    <!-- Prompt -->
    <div class="row">
      <div class="col s12 m10 offset-m1 l8 offset-l2">
        <div class="card">
          <form class="card-content" @submit.prevent="recommend">
            <div class="input-field" style="margin-top: 0">
              <i class="material-icons prefix">auto_awesome</i>
              <textarea
                id="mood"
                class="materialize-textarea"
                v-model="prompt"
                maxlength="500"
                placeholder="Hello! What are you in the mood for?"
                aria-label="Describe your interests and how you feel"
                @keydown.enter.exact.prevent="recommend"
              ></textarea>
              <span class="helper-text">Tell us what interests you and how you feel right now.</span>
            </div>
            <div>
              <div v-for="example in examples" :key="example" class="chip cf-chip" role="button" tabindex="0" @click="prompt = example" @keydown.enter="prompt = example">
                {{ example }}
              </div>
            </div>
            <div class="right-align" style="margin-top: 12px">
              <button type="submit" class="btn waves-effect waves-light cf-red" :disabled="loading || prompt.trim().length < 3">
                <i class="material-icons left">movie_filter</i>Recommend
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <div v-if="loading" class="center-align">
      <div class="progress"><div class="indeterminate"></div></div>
      <p>Finding categories that match your mood...</p>
    </div>
    <div v-if="error" class="card-panel red lighten-5 red-text text-darken-4" role="alert">{{ error }}</div>

    <div v-if="!categories && !loading && !error" class="center-align grey-text text-darken-1">
      <p>Your results will be displayed here</p>
      <i class="material-icons">expand_more</i>
    </div>

    <template v-if="categories && !loading">
      <p v-if="!categories.length" class="center-align">No matching movies were found. Try describing your mood differently.</p>

      <template v-else>
        <p v-if="source === 'fallback'" class="grey-text" style="font-size: 0.85rem">
          The AI service is currently not available. These categories were matched by keywords.
        </p>

        <!-- The generated categories work as filters -->
        <div class="row" style="margin-bottom: 0">
          <div class="col s12">
            <b style="margin-right: 10px">Categories for you:</b>
            <div
              v-for="category in categories"
              :key="category.name"
              class="chip cf-chip"
              :class="{ selected: selected.includes(category.name) }"
              role="button"
              tabindex="0"
              :aria-pressed="selected.includes(category.name)"
              @click="toggle(category.name)"
              @keydown.enter="toggle(category.name)"
            >
              {{ category.name }}<i v-if="selected.includes(category.name)" class="material-icons">close</i>
            </div>
          </div>
        </div>

        <section v-for="category in visibleCategories" :key="category.name">
          <h2 class="section-title" style="margin-bottom: 0">{{ category.name }}</h2>
          <p style="margin: 4px 0 8px">
            {{ category.explanation }}
            <span class="grey-text">({{ category.genres.join(', ') }})</span>
          </p>
          <div class="row poster-grid">
            <div v-for="movie in category.movies" :key="movie.id" class="col s6 m3 l2">
              <MovieCard :item="movie" />
            </div>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { api } from '../api.js'
import MovieCard from '../components/MovieCard.vue'

const examples = [
  'I had a stressful week and want something light and funny',
  'I love space and feel curious today',
  'Rainy evening, in the mood for a clever mystery',
]

const prompt = ref('')
const categories = ref(null)
const selected = ref([]) // names of the categories used as filter; empty = show all
const source = ref('')
const loading = ref(false)
const error = ref('')

const visibleCategories = computed(() =>
  selected.value.length ? categories.value.filter((c) => selected.value.includes(c.name)) : categories.value,
)

function toggle(name) {
  const index = selected.value.indexOf(name)
  if (index === -1) selected.value.push(name)
  else selected.value.splice(index, 1)
}

async function recommend() {
  if (loading.value || prompt.value.trim().length < 3) return
  loading.value = true
  error.value = ''
  try {
    const data = await api('/recommendations', { method: 'POST', body: { prompt: prompt.value.trim() } })
    categories.value = data.categories
    source.value = data.source
    selected.value = []
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}
</script>
