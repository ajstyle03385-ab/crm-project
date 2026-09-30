import { useEffect, useState } from 'react'
import { createLead, getProjects, createAssistantLead, getAssistantProjects } from '../../../services/crmApi'

const emptyForm = {
  name: '',
  phone: '',
  email: '',
  projectSlug: '',
  budget: '',
  propertyType: '',
  message: '',
}

function NewLeadModal({ open, onClose, onCreated, mode = 'admin' }) {
  const [form, setForm] = useState(emptyForm)
  const [projects, setProjects] = useState([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [loadingProjects, setLoadingProjects] = useState(false)

  useEffect(() => {
    if (!open) return
    let active = true
    setLoadingProjects(true)
    setError('')
    setProjects([])
    const loadProjects = mode === 'assistant' ? getAssistantProjects : getProjects
    loadProjects()
      .then((result) => {
        if (!active) return
        setProjects(result.projects)
        setForm((current) => ({ ...current, projectSlug: result.projects.some((project) => project.slug === current.projectSlug) ? current.projectSlug : result.projects[0]?.slug || '' }))
      })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoadingProjects(false) })
    return () => { active = false }
  }, [open, mode])

  if (!open) return null

  const updateField = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const result = await (mode === 'assistant' ? createAssistantLead : createLead)(form)
      const refreshed = await onCreated(result)
      setForm({ ...emptyForm, projectSlug: projects[0]?.slug || '' })
      onClose(refreshed)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={`fixed inset-0 z-50 grid place-items-center bg-stone-950/60 backdrop-blur-sm ${mode === 'assistant' ? 'p-0 sm:p-4' : 'p-4'}`} onMouseDown={() => { if (!saving) onClose() }}>
      <section role="dialog" aria-modal="true" aria-labelledby="new-lead-title" className={`w-full max-w-2xl overflow-y-auto overscroll-contain bg-white shadow-2xl ${mode === 'assistant' ? 'h-[100dvh] sm:h-auto sm:max-h-[90dvh] sm:rounded-2xl' : 'max-h-[90dvh] rounded-2xl'}`} onMouseDown={(event) => event.stopPropagation()}>
        <header className="sticky top-0 z-10 flex items-start justify-between border-b border-stone-100 bg-white p-4 sm:p-6">
          <div><p className="text-xs font-bold uppercase tracking-wider text-amber-600">CRM lead</p><h2 id="new-lead-title" className="mt-1 text-2xl font-bold text-stone-950">Add new lead</h2></div>
          <button aria-label="Close add lead" className="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-xl" disabled={saving} onClick={onClose} type="button">×</button>
        </header>
        <form className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6" onSubmit={submit}>
          {mode === 'assistant' && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 sm:col-span-2">This lead will be assigned to you and will also appear in the admin CRM.</p>}
          {[
            ['name', 'Client name', 'text', true],
            ['phone', 'Phone number', 'tel', true],
            ['email', mode === 'assistant' ? 'Email address (optional)' : 'Email address', 'email', mode !== 'assistant'],
            ['budget', 'Budget', 'text', false],
            ['propertyType', 'Property type', 'text', false],
          ].map(([name, label, type, required]) => (
            <label className="text-sm font-semibold text-stone-700" key={name}>
              {label}
              <input className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500" name={name} onChange={updateField} required={required} type={type} value={form[name]} />
            </label>
          ))}
          <label className="text-sm font-semibold text-stone-700">
            Project
            <select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3 outline-none focus:border-amber-500" disabled={loadingProjects} name="projectSlug" onChange={updateField} required value={form.projectSlug}>
              {!projects.length && <option value="">{loadingProjects ? 'Loading projects...' : 'No available projects'}</option>}
              {projects.map((project) => <option key={project.id} value={project.slug}>{project.name}</option>)}
            </select>
          </label>
          {!loadingProjects && !projects.length && !error && <p className="text-sm text-amber-800 sm:col-span-2">{mode === 'assistant' ? 'No active projects are available to you. Ask your admin to add you to a project team.' : 'Create an active project before adding a lead.'}</p>}
          <label className="text-sm font-semibold text-stone-700 sm:col-span-2">
            Notes / message
            <textarea className="mt-2 min-h-24 w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500" name="message" onChange={updateField} value={form.message} />
          </label>
          {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-3 sm:col-span-2">
            <button className="rounded-xl px-5 py-3 text-sm font-bold text-stone-500" disabled={saving} onClick={onClose} type="button">Cancel</button>
            <button className="rounded-xl bg-stone-950 px-6 py-3 text-sm font-bold text-white disabled:opacity-50" disabled={saving || loadingProjects || !projects.length} type="submit">{saving ? 'Saving...' : 'Save lead'}</button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default NewLeadModal
