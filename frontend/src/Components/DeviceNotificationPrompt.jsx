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

  if (!supported || dismissed || remembered) return null

  const handleEnableDevice = async () => {
    setLoading(true)
    setMessage('')
    try {
      playNotificationSound()
      const result = await rememberAndSubscribeDevice({ role, userId })
      setRemembered(true)
      setMessage(`✅ Device remembered! Alerts enabled.`)
      setTimeout(() => {
        setDismissed(true)
      }, 1000)
    } catch (err) {
      setMessage(`⚠️ ${err.message || 'Unable to enable device notifications.'}`)
    } finally {
      setLoading(false)
    }
  }

  const handleTestAlert = async () => {
    setTesting(true)
    try {
      await sendTestPushNotification()
      setMessage('🔊 Test alert sent! You should hear the sound and see the notification.')
    } catch (err) {
      setMessage(`⚠️ ${err.message || 'Test notification failed.'}`)
    } finally {
      setTesting(false)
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
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                {remembered ? 'Device Remembered for Alerts' : 'Remember This Device for Lead Alerts'}
              </h2>
              {remembered && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse"></span>
                  Active
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">
              {remembered
                ? 'You will receive instant alerts with sound for new leads, follow-ups, and overdue leads even when logged out or when Chrome is closed.'
                : 'Enable alerts on this device (Mobile or PC) so Chrome rings and displays lead notifications even if you close the tab or log out.'}
            </p>
            {message && (
              <p className="mt-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 animate-fade-in">
                {message}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          {!remembered ? (
            <button
              type="button"
              onClick={handleEnableDevice}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 shadow-sm transition hover:bg-amber-400 active:scale-95 disabled:opacity-50"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
              </svg>
              {loading ? 'Remembering Device...' : 'Remember This Device (Enable Alerts)'}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleTestAlert}
              disabled={testing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white/90 px-3.5 py-1.5 text-xs font-bold text-stone-800 shadow-sm transition hover:bg-stone-50 active:scale-95 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700 disabled:opacity-50"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 text-amber-600" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              </svg>
              {testing ? 'Testing...' : '🔊 Test Sound & Notification'}
            </button>
          )}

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
