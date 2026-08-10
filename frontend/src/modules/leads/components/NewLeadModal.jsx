import { useEffect, useState } from 'react'
import { createLead, getProjects } from '../../../services/crmApi'

const emptyForm = {
  name: '',
  phone: '',
  email: '',
  projectSlug: '',
  budget: '',
  propertyType: '',
  message: '',
}

function NewLeadModal({ open, onClose, onCreated }) {
  const [form, setForm] = useState(emptyForm)
  const [projects, setProjects] = useState([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    getProjects()
      .then((result) => {
        setProjects(result.projects)
        setForm((current) => ({ ...current, projectSlug: current.projectSlug || result.projects[0]?.slug || '' }))
      })
      .catch((requestError) => setError(requestError.message))
  }, [open])

  if (!open) return null

  const updateField = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await createLead(form)
      const refreshed = await onCreated()
      setForm({ ...emptyForm, projectSlug: projects[0]?.slug || '' })
      onClose(refreshed)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <section className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
        <header className="flex items-start justify-between border-b border-stone-100 p-6">
          <div><p className="text-xs font-bold uppercase tracking-wider text-amber-600">CRM lead</p><h2 className="mt-1 text-2xl font-bold text-stone-950">Add new lead</h2></div>
          <button className="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-xl" onClick={onClose} type="button">×</button>
        </header>
        <form className="grid gap-4 p-6 sm:grid-cols-2" onSubmit={submit}>
          {[
            ['name', 'Client name', 'text', true],
            ['phone', 'Phone number', 'tel', true],
            ['email', 'Email address', 'email', true],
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
            <select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3 outline-none focus:border-amber-500" name="projectSlug" onChange={updateField} required value={form.projectSlug}>
              {projects.map((project) => <option key={project.id} value={project.slug}>{project.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-stone-700 sm:col-span-2">
            Notes / message
            <textarea className="mt-2 min-h-24 w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500" name="message" onChange={updateField} value={form.message} />
          </label>
          {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-3 sm:col-span-2">
            <button className="rounded-xl px-5 py-3 text-sm font-bold text-stone-500" onClick={onClose} type="button">Cancel</button>
            <button className="rounded-xl bg-stone-950 px-6 py-3 text-sm font-bold text-white disabled:opacity-50" disabled={saving} type="submit">{saving ? 'Saving...' : 'Save lead'}</button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default NewLeadModal
