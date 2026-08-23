import { useEffect, useMemo, useState } from 'react'
import { getMetaConnection, getProjectIntegration, removeMetaConnection, saveMetaConnection } from '../../../services/crmApi'

const sources = [
  ['elementor', 'Elementor', 'Elementor Pro forms'],
  ['wordpress', 'WordPress', 'WPForms, Fluent Forms, Contact Form 7'],
  ['custom', 'Coded Website', 'React, PHP, Laravel, Node or HTML'],
  ['meta', 'Meta Ads', 'Facebook and Instagram Lead Ads'],
  ['other', 'Other / API', 'Webhook tools and other systems'],
]

function Steps({ children, title, tone = 'stone' }) {
  const colors = tone === 'blue' ? 'border-blue-200 bg-blue-50 text-blue-900' : 'border-stone-200 text-stone-600'
  return <section className={`rounded-2xl border p-5 ${colors}`}><h3 className="font-bold text-stone-950">{title}</h3><ol className="mt-3 space-y-2 text-sm leading-6">{children}</ol></section>
}

function LeadSourceConnector({ onClose, project }) {
  const [integration, setIntegration] = useState(null)
  const [publicBaseUrl, setPublicBaseUrl] = useState(() => window.localStorage.getItem('crm_public_api_url') || '')
  const [source, setSource] = useState('elementor')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [metaInfo, setMetaInfo] = useState(null)
  const [metaForm, setMetaForm] = useState({ pageId: '', pageName: '', formId: '', formName: '', pageAccessToken: '' })
  const [metaSaving, setMetaSaving] = useState(false)
  const [metaMessage, setMetaMessage] = useState('')
  const [metaTokenCopied, setMetaTokenCopied] = useState(false)

  useEffect(() => {
    if (!project) return
    getProjectIntegration(project.id).then((result) => {
      setIntegration(result.integration)
      const detected = new URL(result.integration.webhookUrl).origin
      setPublicBaseUrl((current) => !current || /localhost|127\.0\.0\.1/.test(current) ? detected : current)
    }).catch((requestError) => setError(requestError.message))
  }, [project])

  useEffect(() => {
    if (!project || source !== 'meta') return
    getMetaConnection(project.id).then((result) => {
      setMetaInfo({ ...result, connections: result.connections || (result.connection ? [result.connection] : []) })
    }).catch((requestError) => setError(requestError.message))
  }, [project, source])

  const webhookUrl = useMemo(() => integration ? `${publicBaseUrl.replace(/\/$/, '')}${new URL(integration.webhookUrl).pathname}` : '', [integration, publicBaseUrl])
  const codeExample = `fetch('${webhookUrl}', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Client Name', email: 'client@example.com', phone: '03001234567', propertyType: '10 Marla Villa', callTime: '6 PM to 9 PM' }) })`

  if (!project) return null
  const copyWebhook = async () => {
    await navigator.clipboard.writeText(webhookUrl)
    window.localStorage.setItem('crm_public_api_url', publicBaseUrl.replace(/\/$/, ''))
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  const connectMeta = async (event) => {
    event.preventDefault()
    setMetaSaving(true); setError(''); setMetaMessage('')
    try {
      const result = await saveMetaConnection(project.id, metaForm)
      setMetaInfo((current) => ({ ...current, connections: [...(current?.connections || []).filter((item) => item.id !== result.connection.id), result.connection] }))
      setMetaForm({ pageId: '', pageName: '', formId: '', formName: '', pageAccessToken: '' })
      setMetaMessage(result.message)
    } catch (requestError) { setError(requestError.message) } finally { setMetaSaving(false) }
  }

  const copyMetaVerifyToken = async () => {
    await navigator.clipboard.writeText(metaInfo.verifyToken)
    setMetaTokenCopied(true)
    window.setTimeout(() => setMetaTokenCopied(false), 2000)
  }

  const disconnectMeta = async (connection) => {
    if (!window.confirm(`Disconnect ${connection.pageName || connection.pageId}${connection.formId ? ` / ${connection.formName || connection.formId}` : ' / All forms'}?`)) return
    setError(''); setMetaMessage('')
    try {
      const result = await removeMetaConnection(project.id, connection.id)
      setMetaInfo((current) => ({ ...current, connections: (current?.connections || []).filter((item) => item.id !== connection.id) }))
      setMetaMessage(result.warning || result.message)
    } catch (requestError) { setError(requestError.message) }
  }

  return <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
    <section className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
      <header className="flex items-start justify-between border-b border-stone-100 p-6"><div><p className="text-xs font-bold uppercase tracking-wider text-emerald-600">Lead source connection</p><h2 className="mt-1 text-2xl font-bold text-stone-950">Connect {project.name}</h2><p className="mt-1 text-xs text-stone-500">Select a platform to see its exact setup procedure.</p></div><button className="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-xl" onClick={onClose} type="button">×</button></header>
      <div className="space-y-5 p-6">
        {error && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
        {!integration ? <p className="text-sm text-stone-500">Generating secure connection…</p> : <>
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5"><p className="text-sm font-bold text-emerald-950">Secure project webhook URL</p><p className="mt-1 text-xs text-emerald-700">Leads sent here automatically belong to {project.name}. Keep this URL private.</p><label className="mt-4 block text-xs font-bold text-emerald-900">Public CRM/API address<input className="mt-2 w-full rounded-xl border border-emerald-200 bg-white px-3 py-3 text-sm font-normal outline-none" onChange={(event) => setPublicBaseUrl(event.target.value)} value={publicBaseUrl} /></label><div className="mt-3 break-all rounded-xl bg-white p-3 text-xs font-medium leading-5 text-stone-700">{webhookUrl}</div><button className="mt-3 w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white" onClick={copyWebhook} type="button">{copied ? 'Copied!' : 'Copy Webhook URL'}</button></section>

          <section><h3 className="text-sm font-bold text-stone-950">Which platform do you want to connect?</h3><div className="mt-3 grid gap-2 sm:grid-cols-2">{sources.map(([key, label, detail]) => <button className={`rounded-xl border p-3 text-left transition ${source === key ? 'border-amber-400 bg-amber-50' : 'border-stone-200'}`} key={key} onClick={() => setSource(key)} type="button"><span className="block text-sm font-bold text-stone-900">{label}</span><span className="mt-1 block text-[10px] leading-4 text-stone-500">{detail}</span></button>)}</div></section>

          {source === 'elementor' && <Steps title="Elementor setup"><li>1. Add <b>Webhook</b> under Actions After Submit.</li><li>2. Paste the secure URL above into Webhook URL.</li><li>3. Use IDs <code>name</code>, <code>email</code>, and <code>phone</code>.</li><li>4. Use <code>propertyType</code> for property/product interest.</li><li>5. Every dropdown needs a unique Label and ID, such as Villa Type and Call Time.</li><li>6. Update the page and submit a test lead.</li></Steps>}
          {source === 'wordpress' && <Steps title="WordPress form plugin setup"><li>1. Open WPForms, Fluent Forms, Contact Form 7 or your form plugin.</li><li>2. Enable its Webhook feature/add-on and choose HTTP <b>POST</b>.</li><li>3. Paste the secure URL and choose JSON or Form Data.</li><li>4. Map required keys: <code>name</code>, <code>email</code>, <code>phone</code>.</li><li>5. Map interest to <code>propertyType</code>; extra keys save automatically.</li><li>6. Save and send a test submission.</li></Steps>}
          {source === 'custom' && <Steps title="Custom-coded website"><li>Give this code and the secure URL to the developer:</li><li><pre className="overflow-x-auto rounded-xl bg-stone-950 p-4 text-xs leading-5 text-emerald-300"><code>{codeExample}</code></pre></li><li>Name, email and phone are required. Any additional JSON keys become extra lead details.</li></Steps>}
          {source === 'meta' && <div className="space-y-4">
            <Steps title="Meta Lead Ads setup" tone="blue"><li>1. Create a Meta Business app and add the Webhooks product.</li><li>2. In the Page webhook, use the callback URL shown below and the server&apos;s private verify token.</li><li>3. Generate a Page Access Token with lead access, then enter Page ID and token here.</li><li>4. Form ID is optional: leave blank to accept every lead form from this Page.</li><li>5. Saving tests the token and subscribes the Page to <code>leadgen</code> automatically.</li><li>Full name, email and phone are required in the Meta Instant Form. Every extra question is saved automatically.</li></Steps>
            {metaInfo && <section className="rounded-2xl border border-blue-200 p-5">
              <p className="text-sm font-bold text-stone-950">Meta webhook callback URL</p>
              <p className="mt-2 break-all rounded-xl bg-stone-100 p-3 text-xs text-stone-700">{metaInfo.webhookUrl}</p>
              {metaInfo.verifyToken && <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3"><p className="text-xs font-bold text-blue-950">System-generated Meta Verify Token</p><p className="mt-2 break-all rounded-lg bg-white p-3 font-mono text-xs text-blue-900">{metaInfo.verifyToken}</p><button className="mt-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white" onClick={copyMetaVerifyToken} type="button">{metaTokenCopied ? 'Copied!' : 'Copy Verify Token'}</button></div>}
              {!metaInfo.configured && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">Meta configuration is incomplete on the deployed server. Add META_APP_ID, META_APP_SECRET and META_TOKEN_ENCRYPTION_KEY in Render Environment, then save and wait for the redeploy to finish.</p>}
              {metaInfo.configured && <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">Meta server configuration is ready. Enter the Facebook Page details and Page Access Token below to connect lead delivery.</p>}
              {(metaInfo.connections || []).map((connection) => <div className="mt-3 flex flex-col gap-3 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800 sm:flex-row sm:items-center sm:justify-between" key={connection.id}><span>Connected: {connection.pageName || connection.pageId}{connection.formId ? ` / Form ${connection.formName || connection.formId}` : ' / All forms'}</span><div className="flex gap-2"><button className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-emerald-800" onClick={() => setMetaForm({ pageId: connection.pageId, pageName: connection.pageName || '', formId: connection.formId || '', formName: connection.formName || '', pageAccessToken: '' })} type="button">Update token</button><button className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-rose-700" onClick={() => disconnectMeta(connection)} type="button">Disconnect</button></div></div>)}
            </section>}
            {!!metaInfo?.connections?.length && <button className="w-full rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-bold text-blue-700" onClick={() => { setMetaForm({ pageId: '', pageName: '', formId: '', formName: '', pageAccessToken: '' }); setError(''); setMetaMessage('') }} type="button">+ Add another Facebook Page / Form</button>}
            <form className="grid gap-3 rounded-2xl border border-stone-200 p-5 sm:grid-cols-2" onSubmit={connectMeta}>
              <label className="text-xs font-bold text-stone-700">Facebook Page ID<input className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-3 font-normal" onChange={(event) => setMetaForm((current) => ({ ...current, pageId: event.target.value }))} required value={metaForm.pageId} /></label>
              <label className="text-xs font-bold text-stone-700">Page name (optional)<input className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-3 font-normal" onChange={(event) => setMetaForm((current) => ({ ...current, pageName: event.target.value }))} value={metaForm.pageName} /></label>
              <label className="text-xs font-bold text-stone-700">Instant Form ID (optional)<input className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-3 font-normal" onChange={(event) => setMetaForm((current) => ({ ...current, formId: event.target.value }))} value={metaForm.formId} /></label>
              <label className="text-xs font-bold text-stone-700">Form name (optional)<input className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-3 font-normal" onChange={(event) => setMetaForm((current) => ({ ...current, formName: event.target.value }))} value={metaForm.formName} /></label>
              <label className="text-xs font-bold text-stone-700 sm:col-span-2">Page Access Token<input autoComplete="off" className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-3 font-normal" onChange={(event) => setMetaForm((current) => ({ ...current, pageAccessToken: event.target.value }))} placeholder="Token is encrypted before storage" required value={metaForm.pageAccessToken} /></label>
              <button className="rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2" disabled={metaSaving || !metaInfo?.configured} type="submit">{metaSaving ? 'Connecting...' : 'Connect Facebook Page / Form'}</button>
              {error && <p className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700 sm:col-span-2">{error}</p>}
              {metaMessage && <p className="text-xs font-semibold text-emerald-700 sm:col-span-2">{metaMessage}</p>}
            </form>
          </div>}
          {source === 'other' && <Steps title="Other system / webhook API"><li>Send an HTTP <b>POST</b> request to the secure URL using JSON or form-urlencoded data.</li><li><b>Required:</b> name, email, phone</li><li><b>Recommended:</b> propertyType</li><li><b>Success response:</b> HTTP 200</li><li><b>Extra keys:</b> saved automatically</li></Steps>}

          {source !== 'meta' && <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs leading-5 text-blue-900"><b>Customer interest:</b> Use <code className="rounded bg-white px-1">propertyType</code> where the visitor selects a villa, apartment, plot, package or product.</div>}
        </>}
      </div>
    </section>
  </div>
}

export default LeadSourceConnector
