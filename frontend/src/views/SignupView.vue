<template>
  <div class="auth-background">
    <div class="card auth-box">
      <div class="card-content">
        <span class="card-title">Sign up</span>
        <form @submit.prevent="handleSignup">
          <div class="input-field">
            <input id="email" type="email" v-model.trim="email" autocomplete="email" required />
            <label class="active" for="email">Email</label>
          </div>
          <div class="input-field">
            <input id="password" type="password" v-model="password" autocomplete="new-password" minlength="8" maxlength="72" required />
            <label class="active" for="password">Password</label>
            <span class="helper-text">At least 8 characters</span>
          </div>
          <div class="input-field">
            <input id="password2" type="password" v-model="passwordRepeat" autocomplete="new-password" required />
            <label class="active" for="password2">Repeat password</label>
          </div>
          <button type="submit" class="btn waves-effect waves-light cf-red btn-block" :disabled="loading">
            Create account
          </button>
          <p v-if="error" class="center-align red-text" role="alert">{{ error }}</p>
          <div class="center-align" style="margin-top: 15px">
            <span>Already registered? </span>
            <router-link to="/login" class="cf-link">Login</router-link>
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
const passwordRepeat = ref('')
const error = ref('')
const loading = ref(false)

async function handleSignup() {
  error.value = ''
  if (password.value !== passwordRepeat.value) {
    error.value = 'The passwords do not match.'
    return
  }
  loading.value = true
  try {
    await auth.register(email.value, password.value)
    router.push('/')
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}
</script>
