import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  connectMetaOAuthPage,
  getMetaConnection,
  getMetaOAuthFlow,
  getMetaRecovery,
  removeMetaConnection,
  replayMetaDelivery,
  saveMetaConnection,
  startMetaOAuth,
  startMetaReconciliation,
  testMetaConnection,
} from '../../../services/crmApi'

const emptyManualForm = { pageId: '', formId: '', pageAccessToken: '' }

const healthPresentation = {
  connected: ['Connected', 'bg-emerald-100 text-emerald-800'],
  token_expiring: ['Token expiring', 'bg-amber-100 text-amber-900'],
  reconnect_required: ['Reconnect required', 'bg-rose-100 text-rose-800'],
  error: ['Connection error', 'bg-rose-100 text-rose-800'],
  needs_check: ['Health check needed', 'bg-stone-200 text-stone-700'],
}

function formatDate(value) {
  if (!value) return 'Not yet'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString()
}

function MetaLeadAdsConnector({ project }) {
  const [info, setInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [manualForm, setManualForm] = useState(emptyManualForm)
  const [manualSaving, setManualSaving] = useState(false)
  const [oauthStarting, setOauthStarting] = useState(false)
  const [oauthFlow, setOauthFlow] = useState(null)
  const [connectingPageId, setConnectingPageId] = useState('')
  const [testingId, setTestingId] = useState('')
  const [recoveringId, setRecoveringId] = useState('')
  const [replayingId, setReplayingId] = useState('')
  const [recovery, setRecovery] = useState(null)
  const [recoveryError, setRecoveryError] = useState('')
  const [copied, setCopied] = useState('')
  const popupRef = useRef(null)

  const loadInfo = useCallback(async () => {
    const result = await getMetaConnection(project.id)
    setInfo({ ...result, connections: result.connections || (result.connection ? [result.connection] : []) })
    return result
  }, [project.id])

  const loadRecovery = useCallback(async () => {
    try {
      const result = await getMetaRecovery(project.id)
      setRecovery(result)
      setRecoveryError('')
      return result
    } catch (requestError) {
      setRecoveryError(requestError.message)
      throw requestError
    }
  }, [project.id])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setInfo(null)
    setRecovery(null)
    setRecoveryError('')
    setOauthFlow(null)
    setError('')
    setMessage('')
    Promise.allSettled([getMetaConnection(project.id), getMetaRecovery(project.id)]).then(([connectionResult, recoveryResult]) => {
      if (cancelled) return
      if (connectionResult.status === 'fulfilled') {
        const result = connectionResult.value
        setInfo({ ...result, connections: result.connections || (result.connection ? [result.connection] : []) })
      } else setError(connectionResult.reason?.message || 'Unable to load the Meta connection')
      if (recoveryResult.status === 'fulfilled') setRecovery(recoveryResult.value)
      else setRecoveryError(recoveryResult.reason?.message || 'Unable to load lead recovery status')
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => {
      cancelled = true
      popupRef.current?.close()
    }
  }, [project.id])

  useEffect(() => {
    const activeRecovery = recovery?.reconciliations?.some((job) => ['queued', 'processing', 'retry'].includes(job.status))
    if (!activeRecovery) return undefined
    const interval = window.setInterval(() => loadRecovery().catch(() => {}), 3000)
    return () => window.clearInterval(interval)
  }, [loadRecovery, recovery?.reconciliations])

  const refreshOAuthFlow = useCallback(async (flowId) => {
    try {
      const result = await getMetaOAuthFlow(flowId)
      if (String(result.flow.projectId) !== String(project.id)) return
      setOauthFlow(result.flow)
      if (result.flow.status === 'failed') setError(result.flow.errorMessage || 'Facebook connection failed. Use the manual backup or try again.')
    } catch (requestError) {
      setError(requestError.message)
      setOauthFlow(null)
    }
  }, [project.id])

  useEffect(() => {
    if (!oauthFlow?.flowId || !['pending', 'exchanging'].includes(oauthFlow.status)) return undefined
    const interval = window.setInterval(() => refreshOAuthFlow(oauthFlow.flowId), 2000)
    return () => window.clearInterval(interval)
  }, [oauthFlow?.flowId, oauthFlow?.status, refreshOAuthFlow])

  const callbackOrigin = useMemo(() => {
    try { return info?.oauth?.callbackUrl ? new URL(info.oauth.callbackUrl).origin : '' } catch { return '' }
  }, [info?.oauth?.callbackUrl])

  useEffect(() => {
    const handleOAuthMessage = (event) => {
      if (!popupRef.current || event.source !== popupRef.current || !callbackOrigin || event.origin !== callbackOrigin || event.data?.type !== 'meta-oauth-result') return
      if (!event.data.flowId || (oauthFlow?.flowId && event.data.flowId !== oauthFlow.flowId)) return
      if (event.data.status === 'ready') void refreshOAuthFlow(event.data.flowId)
      else {
        setError(event.data.message || 'Facebook login was cancelled or failed.')
        setOauthFlow(null)
      }
    }
    window.addEventListener('message', handleOAuthMessage)
    return () => window.removeEventListener('message', handleOAuthMessage)
  }, [callbackOrigin, oauthFlow?.flowId, refreshOAuthFlow])

  const beginOAuth = async () => {
    setError(''); setMessage(''); setOauthStarting(true); setOauthFlow(null)
    const popup = window.open('about:blank', 'crm-meta-oauth', 'popup,width=620,height=760,resizable=yes,scrollbars=yes')
    if (!popup) {
      setOauthStarting(false)
      setError('Facebook login popup was blocked. Allow popups for this CRM and try again.')
      return
    }
    popupRef.current = popup
    popup.document.title = 'Opening Facebook'
    popup.document.body.textContent = 'Opening Facebook securely...'
    try {
      const result = await startMetaOAuth(project.id)
      setOauthFlow({ flowId: result.flowId, status: 'pending', pages: [], expiresAt: result.expiresAt })
      popup.location.replace(result.authorizationUrl)
    } catch (requestError) {
      popup.close()
      setError(requestError.message)
    } finally { setOauthStarting(false) }
  }

  const selectPage = async (page) => {
    setConnectingPageId(page.pageId); setError(''); setMessage('')
    try {
      const result = await connectMetaOAuthPage(project.id, oauthFlow.flowId, page.pageId)
      await loadInfo()
      setOauthFlow(null)
      setMessage(result.message)
    } catch (requestError) { setError(requestError.message) } finally { setConnectingPageId('') }
  }

  const saveManual = async (event) => {
    event.preventDefault()
    setManualSaving(true); setError(''); setMessage('')
    try {
      const result = await saveMetaConnection(project.id, manualForm)
      await loadInfo()
      setManualForm(emptyManualForm)
      setMessage(result.message)
    } catch (requestError) { setError(requestError.message) } finally { setManualSaving(false) }
  }

  const testConnection = async (connection) => {
    setTestingId(connection.id); setError(''); setMessage('')
    try {
      const result = await testMetaConnection(project.id, connection.id)
      setInfo((current) => ({ ...current, connections: current.connections.map((item) => item.id === result.connection.id ? result.connection : item) }))
      setMessage(result.message)
    } catch (requestError) {
      setError(requestError.message)
      await loadInfo().catch(() => {})
    } finally { setTestingId('') }
  }

  const disconnect = async (connection) => {
    if (!window.confirm(`Disconnect ${connection.pageName || connection.pageId}${connection.formId ? ` / ${connection.formName || connection.formId}` : ' / all forms'}?`)) return
    setError(''); setMessage('')
    try {
      const result = await removeMetaConnection(project.id, connection.id)
      await loadInfo()
      setMessage(result.warning || result.message)
    } catch (requestError) { setError(requestError.message) }
  }

  const recoverMissedLeads = async (connection) => {
    setRecoveringId(connection.id); setError(''); setMessage('')
    try {
      const result = await startMetaReconciliation(project.id, connection.id)
      setMessage(result.message)
      await loadRecovery()
    } catch (requestError) { setError(requestError.message) } finally { setRecoveringId('') }
  }

  const replayDelivery = async (delivery) => {
    setReplayingId(delivery.id); setError(''); setMessage('')
    try {
      const result = await replayMetaDelivery(project.id, delivery.id)
      setMessage(result.message)
      await loadRecovery()
    } catch (requestError) { setError(requestError.message) } finally { setReplayingId('') }
  }

  const copyValue = async (key, value) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(key)
      window.setTimeout(() => setCopied(''), 2000)
    } catch { setError('Unable to copy. Select the value and copy it manually.') }
  }

  if (loading) return <p className="rounded-2xl border border-stone-200 p-5 text-sm text-stone-500">Loading Meta connection...</p>

  return <div className="space-y-4">
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm font-semibold text-rose-700">{error}</p>}
    {message && <p className="rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">{message}</p>}
    {recoveryError && <p className="rounded-xl bg-amber-50 p-4 text-sm font-semibold text-amber-900">Lead recovery status is temporarily unavailable: {recoveryError}. Facebook connection controls remain available.</p>}

    <section className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-white p-5">
      <p className="text-xs font-bold uppercase tracking-wider text-blue-600">Recommended setup</p>
      <h3 className="mt-1 text-lg font-bold text-stone-950">Connect Facebook automatically</h3>
      <p className="mt-2 text-sm leading-6 text-stone-600">Login with Meta, choose a Page, and the CRM will obtain the correct Page token, verify permissions, subscribe <code>leadgen</code>, encrypt the token and sync every current and future Instant Form.</p>
      {info?.oauth?.configured ? <button className="mt-4 w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm disabled:opacity-50" disabled={oauthStarting || Boolean(connectingPageId)} onClick={beginOAuth} type="button">{oauthStarting ? 'Opening Facebook...' : 'Connect Facebook'}</button> : <div className="mt-4 rounded-xl bg-amber-50 p-3 text-xs font-semibold leading-5 text-amber-900">{info?.oauth?.enabled ? 'OAuth is enabled but incomplete on the server. Add META_LOGIN_CONFIG_ID and the exact callback URL in Meta Business Login.' : 'Automatic Facebook connection is currently disabled. The Advanced / Manual backup below remains available.'}</div>}
    </section>

    {oauthFlow && ['pending', 'exchanging'].includes(oauthFlow.status) && <section className="rounded-2xl border border-blue-200 p-5 text-center"><div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" /><p className="mt-3 text-sm font-bold text-stone-900">Waiting for Facebook login...</p><p className="mt-1 text-xs text-stone-500">Complete permissions in the popup. This screen will update automatically.</p></section>}

    {oauthFlow?.status === 'ready' && <section className="rounded-2xl border border-blue-200 p-5">
      <h3 className="font-bold text-stone-950">Choose the Facebook Page</h3>
      <p className="mt-1 text-xs leading-5 text-stone-500">Only Pages available to the logged-in Facebook user are shown. One Page will be assigned to {project.name}.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">{oauthFlow.pages.map((page) => <button className="rounded-xl border border-stone-200 p-4 text-left transition hover:border-blue-400 hover:bg-blue-50 disabled:opacity-50" disabled={Boolean(connectingPageId)} key={page.pageId} onClick={() => selectPage(page)} type="button"><span className="block text-sm font-bold text-stone-950">{page.pageName || 'Facebook Page'}</span><span className="mt-1 block text-xs text-stone-500">Page ID: {page.pageId}</span><span className="mt-3 block text-xs font-bold text-blue-700">{connectingPageId === page.pageId ? 'Validating and connecting...' : 'Connect this Page →'}</span></button>)}</div>
    </section>}

    {!!info?.connections?.length && <section className="space-y-3">
      <div><h3 className="text-sm font-bold text-stone-950">Connected Facebook Pages</h3><p className="mt-1 text-xs text-stone-500">Connection health is checked server-side; tokens are never returned to this browser.</p></div>
      {info.connections.map((connection) => {
        const [healthLabel, healthClass] = healthPresentation[connection.health] || healthPresentation.needs_check
        return <article className="rounded-2xl border border-stone-200 p-4" key={connection.id}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><h4 className="font-bold text-stone-950">{connection.pageName || connection.pageId}</h4><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${healthClass}`}>{healthLabel}</span><span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700">{connection.connectionMethod === 'oauth' ? 'OAuth' : 'Manual backup'}</span></div><p className="mt-1 text-xs text-stone-500">Page {connection.pageId} · {connection.formId ? `Form ${connection.formName || connection.formId}` : 'All current and future forms'}</p></div><div className="text-right text-xs font-bold"><p className={connection.subscriptionStatus === 'active' ? 'text-emerald-700' : 'text-amber-700'}>leadgen: {connection.subscriptionStatus}</p><p className={connection.leadAccessStatus === 'verified' ? 'mt-1 text-emerald-700' : 'mt-1 text-amber-700'}>lead access: {connection.leadAccessStatus === 'no_forms' ? 'no forms found' : connection.leadAccessStatus}</p></div></div>
          <dl className="mt-4 grid gap-2 text-xs text-stone-600 sm:grid-cols-2"><div><dt className="font-bold text-stone-800">Token expiry</dt><dd>{connection.tokenExpiresAt ? formatDate(connection.tokenExpiresAt) : 'No fixed expiry reported'}</dd></div><div><dt className="font-bold text-stone-800">Last health check</dt><dd>{formatDate(connection.lastCheckedAt)}</dd></div><div><dt className="font-bold text-stone-800">Last webhook</dt><dd>{formatDate(connection.lastWebhookAt)}</dd></div><div><dt className="font-bold text-stone-800">Last synced lead</dt><dd>{formatDate(connection.lastLeadAt)}</dd></div></dl>
          {connection.lastError && <p className={`mt-3 rounded-xl p-3 text-xs font-semibold ${connection.lastErrorTransient ? 'bg-amber-50 text-amber-900' : 'bg-rose-50 text-rose-700'}`}>{connection.lastErrorTransient ? 'Meta was temporarily unavailable; lead ingestion remains active. ' : ''}{connection.lastError}</p>}
          {!connection.lastError && connection.lastDeliveryError && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">The Facebook connection is healthy, but the latest lead needs attention: {connection.lastDeliveryError}</p>}
          <div className="mt-4 flex flex-wrap gap-2"><button className="rounded-lg border border-stone-200 px-3 py-2 text-xs font-bold text-stone-700 disabled:opacity-50" disabled={testingId === connection.id} onClick={() => testConnection(connection)} type="button">{testingId === connection.id ? 'Testing...' : 'Test connection'}</button><button className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 disabled:opacity-50" disabled={recoveringId === connection.id} onClick={() => recoverMissedLeads(connection)} type="button">{recoveringId === connection.id ? 'Queuing recovery...' : 'Recover missed leads'}</button>{info?.oauth?.configured && <button className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700" onClick={beginOAuth} type="button">Reconnect Facebook</button>}<button className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700" onClick={() => disconnect(connection)} type="button">Disconnect</button></div>
        </article>
      })}
    </section>}

    {recovery && <details className="rounded-2xl border border-amber-200 bg-amber-50/50">
      <summary className="cursor-pointer p-5 text-sm font-bold text-stone-900">Lead delivery recovery · {recovery.counts.failed} failed · {recovery.counts.retry} retrying</summary>
      <div className="space-y-4 border-t border-amber-200 p-5">
        <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-6">{Object.entries(recovery.counts).map(([status, count]) => <div className="rounded-xl bg-white p-3" key={status}><span className="block text-lg font-bold text-stone-950">{count}</span><span className="capitalize text-stone-500">{status}</span></div>)}</div>
        <p className="text-xs leading-5 text-stone-600">Webhook events are stored before processing. Failed records can be replayed after fixing permissions/token issues. “Recover missed leads” also checks recent Meta forms for leads whose webhook never arrived; Meta Lead ID keeps this duplicate-safe.</p>
        {recovery.deliveries.length ? <div className="space-y-2"><h4 className="text-xs font-bold uppercase tracking-wide text-stone-700">Needs attention</h4>{recovery.deliveries.map((delivery) => <div className="rounded-xl border border-rose-100 bg-white p-3 text-xs" key={delivery.id}><div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-bold text-stone-900">Lead {delivery.metaLeadId}</p><p className="mt-1 text-stone-500">{delivery.status} · {delivery.attempts} attempts · updated {formatDate(delivery.updatedAt)}</p></div><button className="rounded-lg bg-rose-600 px-3 py-2 font-bold text-white disabled:opacity-50" disabled={replayingId === delivery.id} onClick={() => replayDelivery(delivery)} type="button">{replayingId === delivery.id ? 'Queuing...' : delivery.status === 'failed' ? 'Replay safely' : 'Retry now'}</button></div>{delivery.lastError && <p className="mt-2 rounded-lg bg-rose-50 p-2 font-semibold text-rose-700">{delivery.lastError}</p>}</div>)}</div> : <p className="rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">No failed or retrying Meta leads.</p>}
        {!!recovery.reconciliations.length && <div className="space-y-2"><h4 className="text-xs font-bold uppercase tracking-wide text-stone-700">Recent missed-lead recovery</h4>{recovery.reconciliations.slice(0, 5).map((job) => <div className="rounded-xl bg-white p-3 text-xs text-stone-600" key={job.id}><p><b className="capitalize text-stone-900">{job.status}</b> · {job.trigger} · {job.formsScanned} forms · {job.leadsFound} found · {job.deliveriesQueued} queued</p>{job.truncated && <p className="mt-1 font-semibold text-amber-800">More Meta records remain. A saved checkpoint will continue older pages on the next recovery run while still checking the newest leads.</p>}{job.lastError && <p className="mt-1 font-semibold text-rose-700">{job.lastError}</p>}</div>)}</div>}
      </div>
    </details>}

    <details className="rounded-2xl border border-stone-200 bg-stone-50">
      <summary className="cursor-pointer p-5 text-sm font-bold text-stone-900">Advanced / Manual backup setup</summary>
      <div className="border-t border-stone-200 p-5"><p className="text-xs leading-5 text-stone-600">Use this only for internal testing or when OAuth is unavailable. The backend still validates the App, Page, permissions, expiry, optional Form ownership and webhook subscription before encrypting the token.</p>
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={saveManual}>
          <label className="text-xs font-bold text-stone-700">Facebook Page ID<input className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 font-normal" inputMode="numeric" onChange={(event) => setManualForm((current) => ({ ...current, pageId: event.target.value }))} required value={manualForm.pageId} /></label>
          <label className="text-xs font-bold text-stone-700">Instant Form ID (optional)<input className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 font-normal" inputMode="numeric" onChange={(event) => setManualForm((current) => ({ ...current, formId: event.target.value }))} value={manualForm.formId} /></label>
          <label className="text-xs font-bold text-stone-700 sm:col-span-2">Page Access Token<input autoComplete="off" className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 font-normal" onChange={(event) => setManualForm((current) => ({ ...current, pageAccessToken: event.target.value }))} required type="password" value={manualForm.pageAccessToken} /></label>
          <button className="rounded-xl bg-stone-900 px-4 py-3 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2" disabled={manualSaving || !info?.configured} type="submit">{manualSaving ? 'Validating...' : 'Validate and connect manually'}</button>
        </form>
      </div>
    </details>

    <details className="rounded-2xl border border-blue-200 bg-blue-50">
      <summary className="cursor-pointer p-5 text-sm font-bold text-blue-950">Meta Developer setup values</summary>
      <div className="space-y-4 border-t border-blue-200 p-5 text-xs"><div><p className="font-bold text-blue-950">Page webhook callback URL</p><p className="mt-2 break-all rounded-xl bg-white p-3 text-stone-700">{info?.webhookUrl}</p><button className="mt-2 rounded-lg bg-blue-600 px-3 py-2 font-bold text-white" onClick={() => copyValue('webhook', info.webhookUrl)} type="button">{copied === 'webhook' ? 'Copied!' : 'Copy webhook URL'}</button></div>{info?.verifyToken && <div><p className="font-bold text-blue-950">System-generated Verify Token</p><p className="mt-2 break-all rounded-xl bg-white p-3 font-mono text-blue-900">{info.verifyToken}</p><button className="mt-2 rounded-lg bg-blue-600 px-3 py-2 font-bold text-white" onClick={() => copyValue('token', info.verifyToken)} type="button">{copied === 'token' ? 'Copied!' : 'Copy verify token'}</button></div>}{info?.oauth?.callbackUrl && <div><p className="font-bold text-blue-950">Facebook Login valid OAuth redirect URI</p><p className="mt-2 break-all rounded-xl bg-white p-3 text-stone-700">{info.oauth.callbackUrl}</p><button className="mt-2 rounded-lg bg-blue-600 px-3 py-2 font-bold text-white" onClick={() => copyValue('oauth', info.oauth.callbackUrl)} type="button">{copied === 'oauth' ? 'Copied!' : 'Copy OAuth callback'}</button></div>}<p className="font-semibold leading-5 text-blue-900">In Meta Webhooks select the Page object and subscribe the <code>leadgen</code> field. Never change the verify token after Meta accepts it.</p></div>
    </details>
  </div>
}

export default MetaLeadAdsConnector
