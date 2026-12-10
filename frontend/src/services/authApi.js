import { checkRequestSession, handleUnauthorized } from './session'
const API_URL = import.meta.env.VITE_API_URL?.replace(/\/$/, '') || (/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname) ? `${window.location.protocol}//${window.location.hostname}:5000/api` : `${window.location.origin}/api`)

async function apiRequest(path, options = {}) {
  checkRequestSession(path)
  const response = await fetch(`${API_URL}${path}`, {
    credentials: 'include',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  })

  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401) handleUnauthorized(path)
    const error = new Error(data.message || 'Something went wrong')
    error.status = response.status
    throw error
  }
  return data
}

export function adminLogin(username, password) {
  return apiRequest('/auth/admin/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
}

export function getCurrentAdmin() {
  return apiRequest('/auth/me')
}

export const updateAdminAccount = (payload) => apiRequest('/auth/admin/account', { method: 'PATCH', body: JSON.stringify(payload) })

export function adminLogout() {
  return apiRequest('/auth/logout', { method: 'POST' })
}

export function changeAdminPassword(payload) {
  return apiRequest('/auth/admin/change-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export const requestAdminPasswordReset = (username) => apiRequest('/auth/admin/forgot-password', { method: 'POST', body: JSON.stringify({ username }) })
export const resetAdminPassword = (token, newPassword) => apiRequest('/auth/admin/reset-password', { method: 'POST', body: JSON.stringify({ token, newPassword }) })
export const completeAdminSetup = (setup) => apiRequest('/auth/admin/complete-setup', { method: 'POST', body: JSON.stringify(setup) })

export const assistantLogin = (username, password) => apiRequest('/assistant/login', {
  method: 'POST',
  body: JSON.stringify({ username, password }),
})
export const getCurrentAssistant = () => apiRequest('/assistant/me')
export const assistantLogout = () => apiRequest('/assistant/logout', { method: 'POST' })
