<template>
  <div class="container" style="margin-top: 10px">
    <h1 class="page-title center-align">Adminpanel</h1>

    <!-- Add a user -->
    <div class="card-panel">
      <h2 class="section-title" style="margin-top: 0">Add user</h2>
      <form class="row" style="margin-bottom: 0" @submit.prevent="addUser">
        <div class="input-field col s12 m5">
          <input id="new-email" type="email" v-model.trim="email" autocomplete="off" required />
          <label class="active" for="new-email">Email</label>
        </div>
        <div class="input-field col s12 m4">
          <input id="new-password" type="password" v-model="password" autocomplete="new-password" minlength="8" maxlength="72" required />
          <label class="active" for="new-password">Password</label>
          <span class="helper-text">At least 8 characters</span>
        </div>
        <div class="input-field col s12 m3">
          <button type="submit" class="btn waves-effect waves-light cf-red btn-block" :disabled="saving">
            <i class="material-icons left">person_add</i>Add
          </button>
        </div>
      </form>
      <p v-if="formError" class="red-text" role="alert" style="margin: 0">{{ formError }}</p>
    </div>

    <!-- All users -->
    <h2 class="section-title">Users ({{ users.length }})</h2>
    <div v-if="loading" class="progress"><div class="indeterminate"></div></div>
    <div v-if="error" class="card-panel red lighten-5 red-text text-darken-4" role="alert">{{ error }}</div>

    <table v-if="users.length" class="highlight responsive-table">
      <thead>
        <tr>
          <th>Email</th>
          <th>Role</th>
          <th>Registered</th>
          <th>Watchlist entries</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="user in users" :key="user.id">
          <td>{{ user.email }}</td>
          <td><span class="chip" :class="{ 'cf-tag': user.role === 'admin' }">{{ user.role }}</span></td>
          <td>{{ formatDate(user.created_at) }}</td>
          <td>{{ user.watchlist_count }}</td>
          <td class="right-align">
            <button
              v-if="user.role !== 'admin'"
              class="btn-small waves-effect waves-light cf-black btn"
              :disabled="removing === user.id"
              @click="removeUser(user)"
            >
              <i class="material-icons left">delete</i>Remove
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { api, toast } from '../api.js'

const users = ref([])
const loading = ref(true)
const error = ref('')

const email = ref('')
const password = ref('')
const formError = ref('')
const saving = ref(false)
const removing = ref(null)

const formatDate = (value) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

async function load() {
  try {
    users.value = await api('/admin/users')
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function addUser() {
  formError.value = ''
  saving.value = true
  try {
    const user = await api('/admin/users', { method: 'POST', body: { email: email.value, password: password.value } })
    users.value.push(user)
    toast(`${user.email} was added`)
    email.value = ''
    password.value = ''
  } catch (err) {
    formError.value = err.message
  } finally {
    saving.value = false
  }
}

async function removeUser(user) {
  if (!window.confirm(`Remove ${user.email}? The account and its watchlist are deleted permanently.`)) return
  removing.value = user.id
  try {
    await api(`/admin/users/${user.id}`, { method: 'DELETE' })
    users.value = users.value.filter((u) => u.id !== user.id)
    toast(`${user.email} was removed`)
  } catch (err) {
    toast(err.message)
  } finally {
    removing.value = null
  }
}

onMounted(load)
</script>
