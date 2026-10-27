export const IDLE_TIMEOUT_MS = 30 * 60 * 1000
const key = (role) => `crm:lastActivity:${role}`
export function sessionExpired(lastActivity, now = Date.now()) {
  return Number.isFinite(lastActivity) && now - lastActivity >= IDLE_TIMEOUT_MS
}
export function startSession(role) {
  localStorage.setItem(key(role), String(Date.now()))
}
export function isIdle(role) {
  const value = localStorage.getItem(key(role))
  return value !== null && sessionExpired(Number(value))
}
export function touchSession(role) {
  if (!isIdle(role)) startSession(role)
}
export function expireSession(role) {
  localStorage.setItem(key(role), '0')
  window.dispatchEvent(new CustomEvent('crm:session-expired', { detail: role }))
}
export function checkRequestSession(path) {
  const role = path.startsWith('/assistant/') ? 'assistant' : 'admin'
  if (path.endsWith('/logout') || path.endsWith('/login') || path.endsWith('/forgot-password') || path.endsWith('/reset-password') || path.includes('/public')) return
  if (isIdle(role)) {
    expireSession(role)
    throw new Error('Session expired after inactivity. Please sign in again.')
  }
}
export function handleUnauthorized(path) {
  if (path.endsWith('/me') || path.endsWith('/login') || path.endsWith('/logout')) return
  expireSession(path.startsWith('/assistant/') ? 'assistant' : 'admin')
}
