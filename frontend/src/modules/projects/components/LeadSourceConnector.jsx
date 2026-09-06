import { useEffect, useMemo, useState } from 'react'
import { getProjectIntegration } from '../../../services/crmApi'
import MetaLeadAdsConnector from './MetaLeadAdsConnector'

const sources = [
  ['elementor', 'Elementor', 'Elementor Pro forms'],
  ['wordpress', 'WordPress', 'WPForms, Fluent Forms, Contact Form 7'],
  ['custom', 'Coded Website', 'React, PHP, Laravel, Node or HTML'],
  ['meta', 'Meta Ads', 'Facebook and Instagram Lead Ads'],
  ['other', 'Other / API', 'Webhook tools and other systems'],
]

const sourceMarks = { elementor: 'E', wordpress: 'W', custom: '</>', meta: 'm', other: '+' }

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

  useEffect(() => {
    if (!project) return
    getProjectIntegration(project.id).then((result) => {
      setIntegration(result.integration)
      const detected = new URL(result.integration.webhookUrl).origin
      setPublicBaseUrl((current) => !current || /localhost|127\.0\.0\.1/.test(current) ? detected : current)
    }).catch((requestError) => setError(requestError.message))
  }, [project])

  const webhookUrl = useMemo(() => integration ? `${publicBaseUrl.replace(/\/$/, '')}${new URL(integration.webhookUrl).pathname}` : '', [integration, publicBaseUrl])
  const codeExample = `fetch('${webhookUrl}', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Client Name', email: 'client@example.com', phone: '03001234567', propertyType: '10 Marla Villa', callTime: '6 PM to 9 PM' }) })`

  if (!project) return null
  const copyWebhook = async () => {
    await navigator.clipboard.writeText(webhookUrl)
    window.localStorage.setItem('crm_public_api_url', publicBaseUrl.replace(/\/$/, ''))
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  return <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
    <section aria-label={`Connect ${project.name}`} aria-modal="true" role="dialog" className="crm-connector-dialog max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
      <header className="flex items-start justify-between border-b border-stone-100 p-6"><div><p className="text-xs font-bold uppercase tracking-wider text-emerald-600">Lead source connection</p><h2 className="mt-1 text-2xl font-bold text-stone-950">Connect {project.name}</h2><p className="mt-1 text-xs text-stone-500">Select a platform to see its exact setup procedure.</p></div><button className="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-xl" onClick={onClose} type="button">×</button></header>
      <div className="space-y-5 p-6">
        {error && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
        {!integration ? <p className="text-sm text-stone-500">Generating secure connection…</p> : <>
          {source !== 'meta' && <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5"><p className="text-sm font-bold text-emerald-950">Secure project webhook URL</p><p className="mt-1 text-xs text-emerald-700">Leads sent here automatically belong to {project.name}. Keep this URL private.</p><label className="mt-4 block text-xs font-bold text-emerald-900">Public CRM/API address<input className="mt-2 w-full rounded-xl border border-emerald-200 bg-white px-3 py-3 text-sm font-normal outline-none" onChange={(event) => setPublicBaseUrl(event.target.value)} value={publicBaseUrl} /></label><div className="mt-3 break-all rounded-xl bg-white p-3 text-xs font-medium leading-5 text-stone-700">{webhookUrl}</div><button className="mt-3 w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white" onClick={copyWebhook} type="button">{copied ? 'Copied!' : 'Copy Webhook URL'}</button></section>}

          <section><h3 className="text-sm font-bold text-stone-950">Choose your lead source</h3><div className="source-choice-grid">{sources.map(([key, label, detail]) => <button className="source-choice" aria-pressed={source === key} key={key} onClick={() => setSource(key)} type="button"><span className="source-choice-mark" aria-hidden="true">{sourceMarks[key]}</span><span className="source-choice-copy"><span>{label}</span><small>{detail}</small></span><span className="source-choice-radio" aria-hidden="true" /></button>)}</div></section>

          {source === 'elementor' && <Steps title="Elementor setup"><li>1. Add <b>Webhook</b> under Actions After Submit.</li><li>2. Paste the secure URL above into Webhook URL.</li><li>3. Use IDs <code>name</code>, <code>email</code>, and <code>phone</code>.</li><li>4. Use <code>propertyType</code> for property/product interest.</li><li>5. Every dropdown needs a unique Label and ID, such as Villa Type and Call Time.</li><li>6. Update the page and submit a test lead.</li></Steps>}
          {source === 'wordpress' && <Steps title="WordPress form plugin setup"><li>1. Open WPForms, Fluent Forms, Contact Form 7 or your form plugin.</li><li>2. Enable its Webhook feature/add-on and choose HTTP <b>POST</b>.</li><li>3. Paste the secure URL and choose JSON or Form Data.</li><li>4. Map required keys: <code>name</code>, <code>email</code>, <code>phone</code>.</li><li>5. Map interest to <code>propertyType</code>; extra keys save automatically.</li><li>6. Save and send a test submission.</li></Steps>}
          {source === 'custom' && <Steps title="Custom-coded website"><li>Give this code and the secure URL to the developer:</li><li><pre className="overflow-x-auto rounded-xl bg-stone-950 p-4 text-xs leading-5 text-emerald-300"><code>{codeExample}</code></pre></li><li>Name, email and phone are required. Any additional JSON keys become extra lead details.</li></Steps>}
          {source === 'meta' && <MetaLeadAdsConnector project={project} />}
          {source === 'other' && <Steps title="Other system / webhook API"><li>Send an HTTP <b>POST</b> request to the secure URL using JSON or form-urlencoded data.</li><li><b>Required:</b> name, email, phone</li><li><b>Recommended:</b> propertyType</li><li><b>Success response:</b> HTTP 200</li><li><b>Extra keys:</b> saved automatically</li></Steps>}

          {source !== 'meta' && <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs leading-5 text-blue-900"><b>Customer interest:</b> Use <code className="rounded bg-white px-1">propertyType</code> where the visitor selects a villa, apartment, plot, package or product.</div>}
        </>}
      </div>
    </section>
  </div>
}

export default LeadSourceConnector
