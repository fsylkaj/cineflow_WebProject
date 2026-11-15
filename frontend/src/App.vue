<template>
  <NavBar />
  <main>
    <!-- keep-alive: search, filters and the mood input survive navigating away and back -->
    <router-view v-slot="{ Component }">
      <keep-alive include="DashboardView,RecommendView">
        <component :is="Component" />
      </keep-alive>
    </router-view>
  </main>
  <footer v-if="auth.user" class="center-align grey-text tmdb-note">
    This product uses the TMDB API but is not endorsed or certified by TMDB.
  </footer>
</template>

<script setup>
import NavBar from './components/NavBar.vue'
import { auth } from './store.js'
</script>
