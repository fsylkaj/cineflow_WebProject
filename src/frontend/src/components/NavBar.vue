<template>
  <nav class="cf-nav">
    <div class="nav-wrapper container">
      <router-link to="/" class="brand-logo">
        <img id="logo" src="../assets/CineFlow_Logo.png" alt="CineFlow" />
      </router-link>

      <template v-if="auth.user">
        <!-- Menu icon, shown on small screens -->
        <a href="#" data-target="mobile-menu" class="sidenav-trigger" aria-label="Open menu">
          <i class="material-icons">menu</i>
        </a>
        <ul class="right hide-on-med-and-down">
          <li v-for="link in links" :key="link.to">
            <router-link :to="link.to"><i class="material-icons left">{{ link.icon }}</i>{{ link.label }}</router-link>
          </li>
          <li>
            <a href="#" @click.prevent="auth.logout()"><i class="material-icons left">exit_to_app</i>Logout</a>
          </li>
        </ul>
      </template>

      <ul v-else class="right">
        <li v-if="route.name === 'Login'">
          <router-link to="/signup" class="btn waves-effect waves-light cf-red">Sign up</router-link>
        </li>
        <li v-else>
          <router-link to="/login" class="btn waves-effect waves-light cf-red">Login</router-link>
        </li>
      </ul>
    </div>
  </nav>

  <!-- Mobile sidenav, displayed when the menu icon is clicked -->
  <ul class="sidenav" id="mobile-menu" ref="sidenav">
    <li v-if="auth.user"><div class="sidenav-user grey-text">{{ auth.user.email }}</div></li>
    <li v-for="link in links" :key="link.to">
      <router-link :to="link.to" class="sidenav-close"><i class="material-icons left">{{ link.icon }}</i>{{ link.label }}</router-link>
    </li>
    <li>
      <a href="#" @click.prevent="auth.logout()"><i class="material-icons left">exit_to_app</i>Logout</a>
    </li>
  </ul>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import M from 'materialize-css'
import { auth } from '../store.js'

const route = useRoute()
const sidenav = ref(null)
let instance

// The Adminpanel entry only exists for the admin user
const links = computed(() => [
  ...(auth.user?.role === 'admin' ? [{ to: '/admin', icon: 'admin_panel_settings', label: 'Adminpanel' }] : []),
  { to: '/', icon: 'home', label: 'Discover' },
  { to: '/recommend', icon: 'auto_awesome', label: 'Recommend' },
  { to: '/watchlist', icon: 'bookmark', label: 'Watchlist' },
])

onMounted(() => {
  instance = M.Sidenav.init(sidenav.value, { edge: 'left', draggable: true })
})
onBeforeUnmount(() => instance?.destroy())
</script>
