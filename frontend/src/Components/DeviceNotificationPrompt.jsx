import { useEffect, useState } from 'react'
import {
  isDeviceNotificationSupported,
  isDeviceRemembered,
  rememberAndSubscribeDevice,
  sendTestPushNotification,
} from '../utils/webPushClient'
import { playNotificationSound } from '../utils/notificationSound'

export default function DeviceNotificationPrompt({ role = 'admin', userId = '' }) {
  const [supported, setSupported] = useState(false)
  const [remembered, setRemembered] = useState(false)
  const [loading, setLoading] = useState(false)
  const [testing, setTesting] = useState(false)
  const [message, setMessage] = useState('')
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    setSupported(isDeviceNotificationSupported())
    setRemembered(isDeviceRemembered())
  }, [])

  const isAlreadyGranted = typeof Notification !== 'undefined' && Notification.permission === 'granted'
  if (!supported || dismissed || remembered || isAlreadyGranted) return null

  const handleEnableDevice = async () => {
    setLoading(true)
    setMessage('')
    try {
      playNotificationSound()
      await rememberAndSubscribeDevice({ role, userId })
      setRemembered(true)
      setDismissed(true)
    } catch (err) {
      setMessage(`⚠️ ${err.message || 'Unable to enable device notifications.'}`)
      setLoading(false)
    }
  }

  return (
    <aside aria-label="Device alerts" className="relative mb-6 overflow-hidden rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-amber-500/10 p-4 shadow-sm backdrop-blur-sm transition-all dark:border-amber-700/60 dark:from-amber-950/30 dark:via-stone-900 dark:to-amber-950/20">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-500 text-stone-950 shadow-sm">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
          </div>
          <div>
            <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Remember This Device for Lead Alerts
            </h2>
            <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">
              Enable alerts on this device (Mobile or PC) so Chrome rings and displays lead notifications even if you close the tab or log out.
            </p>
            {message && (
              <p className="mt-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                {message}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          <button
            type="button"
            onClick={handleEnableDevice}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 shadow-sm transition hover:bg-amber-400 active:scale-95 disabled:opacity-50"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
            </svg>
            {loading ? 'Enabling...' : 'Enable Lead Alerts'}
          </button>

          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-200/60 hover:text-stone-600 dark:text-stone-500 dark:hover:bg-stone-800 dark:hover:text-stone-300"
            title="Dismiss"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="6" />
            </svg>
          </button>
        </div>
      </div>
    </aside>
  )
}
