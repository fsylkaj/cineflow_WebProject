<template>
  <router-link
    :to="{ name: 'MovieDetail', params: { media: item.media_type, id: item.id } }"
    class="card hoverable poster-card"
    :title="item.title"
  >
    <div class="card-image">
      <img v-if="item.poster_path" :src="posterUrl(item.poster_path)" :alt="item.title" loading="lazy" />
      <div v-else class="poster-missing">
        <i class="material-icons">movie</i>
        <span>{{ item.title }}</span>
      </div>
      <span v-if="item.media_type === 'tv'" class="series-badge">Series</span>
    </div>
  </router-link>
</template>

<script setup>
import { posterUrl } from '../api.js'

defineProps({ item: { type: Object, required: true } })
</script>
