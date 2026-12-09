import { useEffect, useRef } from 'react'

const scriptId = 'cloudflare-turnstile-script'
let loadingPromise

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (loadingPromise) return loadingPromise
  loadingPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById(scriptId)
    const script = existing || document.createElement('script')
    const loaded = () => window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile did not initialize'))
    script.addEventListener('load', loaded, { once: true })
    script.addEventListener('error', () => reject(new Error('Unable to load security verification')), { once: true })
    if (!existing) {
      script.id = scriptId
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.defer = true
      document.head.appendChild(script)
    }
  }).catch((error) => {
    loadingPromise = undefined
    throw error
  })
  return loadingPromise
}

// invisible: runs silently and only shows a challenge if Cloudflare needs the visitor to interact.
function TurnstileWidget({ onError, onVerify, siteKey, invisible = false }) {
  const containerRef = useRef(null)
  const callbacksRef = useRef({ onError, onVerify })
  callbacksRef.current = { onError, onVerify }

  useEffect(() => {
    if (!siteKey) return undefined
    let active = true
    let widgetId
    loadTurnstile()
      .then((turnstile) => {
        if (!active || !containerRef.current) return
        widgetId = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action: 'crm_lead',
          theme: 'light',
          size: 'flexible',
          ...(invisible ? { appearance: 'interaction-only' } : {}),
          callback: (token) => callbacksRef.current.onVerify(token),
          'expired-callback': () => callbacksRef.current.onVerify(''),
          'error-callback': () => callbacksRef.current.onError('Security verification could not load. Please refresh and try again.'),
        })
      })
      .catch(() => callbacksRef.current.onError('Security verification could not load. Please refresh and try again.'))
    return () => {
      active = false
      if (widgetId !== undefined && window.turnstile) window.turnstile.remove(widgetId)
    }
  }, [siteKey, invisible])

  if (!siteKey) return null
  return <div className="sm:col-span-2" ref={containerRef} />
}

export default TurnstileWidget
