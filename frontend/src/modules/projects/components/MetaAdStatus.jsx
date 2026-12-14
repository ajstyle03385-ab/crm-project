import { timeAgo } from '../../leads/leadDisplay'

const LABELS = {
  running: ['Meta ad running', 'Leads are coming in'],
  slow: ['Meta ad slow', 'No new Meta lead for a while'],
  stopped: ['Meta ad likely stopped', 'No Meta lead for 2+ days'],
  none: ['No Meta ad', 'Meta is not connected to this project'],
}

function MetaAdStatus({ status, loading }) {
  if (loading) return <div className="meta-ad-status is-loading">Checking Meta ads…</div>
  const state = status?.state || 'none'
  const [title, hint] = LABELS[state]
  const last = status?.lastLeadAt ? `Last Meta lead ${timeAgo(status.lastLeadAt)}` : (state === 'none' ? hint : 'No Meta lead in 30 days')
  return (
    <div className={`meta-ad-status is-${state}`} title={status?.forms?.length ? `Forms: ${status.forms.join(', ')}` : hint}>
      <div className="meta-ad-status-head"><i aria-hidden="true" /><strong>{title}</strong></div>
      <p>{last}</p>
      {state !== 'none' && <p className="meta-ad-status-counts"><span><b>{status?.last24h || 0}</b> in 24h</span><span><b>{status?.last7d || 0}</b> in 7 days</span></p>}
      {status?.connectionError && <p className="meta-ad-status-error">⚠ Connection problem: {status.connectionError}</p>}
    </div>
  )
}

export default MetaAdStatus
