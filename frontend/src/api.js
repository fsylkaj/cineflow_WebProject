// All requests go to the API Gateway (same origin, /api/v1). The session is an
// httpOnly cookie that the browser attaches by itself - no token in JavaScript.
import M from 'materialize-css'

const BASE = '/api/v1'
const IMAGE_BASE = 'https://image.tmdb.org/t/p/'

export async function api(path, { method = 'GET', body } = {}) {
  let response
  try {
    response = await fetch(BASE + path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('The server could not be reached.')
  }

  if (response.status === 204) return null
  const data = await response.json().catch(() => null)

  if (!response.ok) {
    // Session expired while using the app -> back to the login page.
    if (response.status === 401 && !path.startsWith('/auth/')) {
      window.location.assign('/login')
    }
    const error = new Error(data?.error || 'Something went wrong.')
    error.status = response.status
    throw error
  }
  return data
}

export function posterUrl(path, size = 'w342') {
  return path ? `${IMAGE_BASE}${size}${path}` : null
}

export function toast(message) {
  const span = document.createElement('span')
  span.textContent = message // never interpret messages as HTML
  M.toast({ html: span.outerHTML })
}
