<template>
  <div class="auth-background">
    <div class="card auth-box">
      <div class="card-content">
        <span class="card-title">Login</span>
        <form @submit.prevent="handleLogin">
          <div class="input-field">
            <input id="email" type="email" v-model.trim="email" autocomplete="email" required />
            <label class="active" for="email">Email</label>
          </div>
          <div class="input-field">
            <input id="password" type="password" v-model="password" autocomplete="current-password" required />
            <label class="active" for="password">Password</label>
          </div>
          <button type="submit" class="btn waves-effect waves-light cf-red btn-block" :disabled="loading">Login</button>
          <p v-if="error" class="center-align red-text" role="alert">{{ error }}</p>
          <div class="center-align" style="margin-top: 15px">
            <span>No account? </span>
            <router-link to="/signup" class="cf-link">Sign up</router-link>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { auth } from '../store.js'

const router = useRouter()
const email = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)

async function handleLogin() {
  error.value = ''
  loading.value = true
  try {
    await auth.login(email.value, password.value)
    router.push('/')
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}
</script>
