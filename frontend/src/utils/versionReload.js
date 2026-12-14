// Reload open tabs onto a newly deployed version.
// Checks the live index.html for a new main script; reloads only when nobody is
// typing and no lead pop-up is open, so unsaved work is never lost.

const CHECK_EVERY = 60 * 1000
const RETRY_SAFE_EVERY = 5 * 1000
const scriptPattern = /\/assets\/index-[\w-]+\.js/

export const currentScript = () => {
  const script = [...document.querySelectorAll('script[src]')].find((item) => scriptPattern.test(item.getAttribute('src') || ''))
  return script ? script.getAttribute('src').match(scriptPattern)[0] : ''
}

const isSafeToReload = () => {
  const active = document.activeElement
  const typing = active && (active.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName))
  const dialogOpen = document.querySelector('.crm-lead-dialog, [data-keep-open="true"]')
  return !typing && !dialogOpen
}

export function startVersionReload() {
  const running = currentScript()
  if (!running || typeof fetch !== 'function') return () => {}
  let waiting = 0
  const reloadWhenSafe = () => {
    if (isSafeToReload()) window.location.reload()
    else waiting = window.setTimeout(reloadWhenSafe, RETRY_SAFE_EVERY)
  }
  const check = async () => {
    if (waiting) return
    try {
      const response = await fetch(`/?version-check=${Date.now()}`, { cache: 'no-store', credentials: 'same-origin' })
      const latest = (await response.text()).match(scriptPattern)?.[0]
      if (latest && latest !== running) reloadWhenSafe()
    } catch { /* offline: try again later */ }
  }
  const interval = window.setInterval(check, CHECK_EVERY)
  const onVisible = () => { if (document.visibilityState === 'visible') check() }
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('focus', check)
  return () => {
    window.clearInterval(interval)
    window.clearTimeout(waiting)
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('focus', check)
  }
}
