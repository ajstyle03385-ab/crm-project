import { useEffect } from 'react'

export default function LiveLeadNotificationToast({ notification, onOpen, onDismiss }) {
  useEffect(() => {
    if (!notification) return undefined
    const timer = setTimeout(() => {
      onDismiss()
    }, 15000)
    return () => clearTimeout(timer)
  }, [notification, onDismiss])

  if (!notification) return null

  const isNewLead = notification.type === 'new_lead' || notification.type === 'lead_assigned'
  const isDue = notification.type === 'follow_up_due'
  const isOverdue = notification.type === 'follow_up_overdue'

  const lead = notification.lead || {}
  const title = notification.title || (isNewLead ? '🔥 New Lead Arrived' : (isDue ? '⏰ Follow-up Due' : '⚠️ Lead Overdue'))
  const projectName = lead.projectName || notification.projectName || ''
  const phone = lead.phone || ''
  const message = lead.message || notification.message || ''

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed top-4 right-4 z-50 max-w-md w-[calc(100vw-2rem)] animate-bounce-in rounded-2xl border border-amber-300/80 bg-stone-950 p-4 text-stone-100 shadow-2xl backdrop-blur-md dark:border-amber-500/50"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl font-bold shadow-md ${
            isOverdue ? 'bg-rose-500 text-white' : isDue ? 'bg-amber-500 text-stone-950' : 'bg-emerald-500 text-white'
          }`}>
            {isOverdue ? '⚠️' : isDue ? '⏰' : '🔥'}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">{title}</h3>
              <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                JUST NOW
              </span>
            </div>

            <div className="mt-1 text-xs text-stone-300">
              {projectName && <span className="font-semibold text-amber-400">{projectName}</span>}
              {phone && <span className="ml-2 font-mono text-stone-400">· 📞 {phone}</span>}
            </div>

            {message && (
              <div className="mt-2 rounded-lg bg-stone-900/90 p-2 text-xs text-stone-300 border border-stone-800 line-clamp-2">
                💬 &ldquo;{message}&rdquo;
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          className="rounded-lg p-1 text-stone-400 hover:bg-stone-800 hover:text-white"
          title="Close notification"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="6" />
          </svg>
        </button>
      </div>

      <div className="mt-3.5 flex items-center justify-end gap-2 border-t border-stone-800 pt-3">
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-xl px-3 py-1.5 text-xs font-semibold text-stone-400 hover:bg-stone-800 hover:text-white transition"
        >
          Dismiss
        </button>
        <button
          type="button"
          onClick={() => {
            onOpen(notification)
            onDismiss()
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-1.5 text-xs font-bold text-stone-950 shadow-md transition hover:bg-amber-400 active:scale-95"
        >
          <span>Open in Dashboard</span>
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </button>
      </div>
    </div>
  )
}
