import { useEffect, useState } from 'react'
import { updateProject } from '../../../services/crmApi'

const standardOptions = ['Residential Plot', 'Commercial Plot', 'Apartment', 'Villa', 'Shop / Office']

function ProjectCRMEditor({ project, onClose, onUpdated }) {
  const [form, setForm] = useState(null)
  const [customOption, setCustomOption] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [draggedOption, setDraggedOption] = useState('')

  useEffect(() => {
    if (!project) return
    setForm({
      name: project.name,
      location: project.location,
      type: project.type,
      description: project.description || '',
      propertyOptions: project.propertyOptions?.length ? project.propertyOptions : standardOptions,
      status: project.status || 'active',
    })
    setError('')
  }, [project])

  if (!project || !form) return null

  const toggleOption = (option) => {
    setForm((current) => ({
      ...current,
      propertyOptions: current.propertyOptions.includes(option)
        ? current.propertyOptions.filter((item) => item !== option)
        : [...current.propertyOptions, option],
    }))
  }

  const addCustomOption = () => {
    const value = customOption.trim()
    if (!value || form.propertyOptions.includes(value)) return
    setForm((current) => ({ ...current, propertyOptions: [...current.propertyOptions, value] }))
    setCustomOption('')
  }

  const moveOption = (option, direction) => {
    setForm((current) => {
      const options = [...current.propertyOptions]
      const from = options.indexOf(option)
      const to = from + direction
      if (from < 0 || to < 0 || to >= options.length) return current
      ;[options[from], options[to]] = [options[to], options[from]]
      return { ...current, propertyOptions: options }
    })
  }

  const dropOption = (targetOption) => {
    if (!draggedOption || draggedOption === targetOption) {
      setDraggedOption('')
      return
    }
    setForm((current) => {
      const options = [...current.propertyOptions]
      const from = options.indexOf(draggedOption)
      const to = options.indexOf(targetOption)
      if (from < 0 || to < 0) return current
      options.splice(to, 0, options.splice(from, 1)[0])
      return { ...current, propertyOptions: options }
    })
    setDraggedOption('')
  }

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const result = await updateProject(project.id, form)
      onUpdated(result.project)
      onClose()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <section className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
        <header className="flex items-start justify-between border-b border-stone-100 p-6">
          <div><p className="text-xs font-bold uppercase tracking-wider text-amber-600">CRM configuration</p><h2 className="mt-1 text-2xl font-bold text-stone-950">Edit {project.name}</h2><p className="mt-1 text-xs text-stone-400">The existing public link remains the same after updates.</p></div>
          <button className="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-xl" onClick={onClose} type="button">×</button>
        </header>
        <form className="grid gap-5 p-6 sm:grid-cols-2" onSubmit={submit}>
          {[
            ['name', 'Project name'],
            ['location', 'Location'],
            ['type', 'Project category'],
          ].map(([field, label]) => (
            <label className="text-sm font-semibold text-stone-700" key={field}>{label}
              <input className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500" onChange={(event) => setForm((current) => ({ ...current, [field]: event.target.value }))} required value={form[field]} />
            </label>
          ))}
          <label className="text-sm font-semibold text-stone-700">CRM status
            <select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3 outline-none" onChange={(event) => setForm((current) => ({ ...current, status: event.target.value }))} value={form.status}><option value="active">Active</option><option value="inactive">Inactive</option></select>
          </label>
          <label className="text-sm font-semibold text-stone-700 sm:col-span-2">Description
            <textarea className="mt-2 min-h-24 w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500" onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} value={form.description} />
          </label>

          <div className="sm:col-span-2">
            <p className="text-sm font-bold text-stone-800">Property options shown on public CRM</p>
            <p className="mt-1 text-xs text-stone-400">Select options, then drag the grip to arrange their public-form order.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {[...new Set([...form.propertyOptions, ...standardOptions])].map((option) => (
                form.propertyOptions.includes(option) ? (
                  <div className={`flex items-center rounded-full border border-amber-400 bg-amber-100 text-amber-900 transition ${draggedOption === option ? 'scale-95 opacity-50' : ''}`} draggable key={option} onDragEnd={() => setDraggedOption('')} onDragOver={(event) => event.preventDefault()} onDragStart={() => setDraggedOption(option)} onDrop={() => dropOption(option)}>
                    <span aria-label={`Drag ${option} to reorder`} className="cursor-grab select-none py-2 pl-3 text-stone-400 active:cursor-grabbing" role="img">⋮⋮</span>
                    <button className="px-2 py-2 text-xs font-bold" onClick={() => toggleOption(option)} title="Remove option" type="button">✓ {option}</button>
                    <span className="mr-2 flex gap-0.5 sm:hidden"><button aria-label={`Move ${option} left`} className="px-1 text-xs disabled:opacity-30" disabled={form.propertyOptions.indexOf(option) === 0} onClick={() => moveOption(option, -1)} type="button">←</button><button aria-label={`Move ${option} right`} className="px-1 text-xs disabled:opacity-30" disabled={form.propertyOptions.indexOf(option) === form.propertyOptions.length - 1} onClick={() => moveOption(option, 1)} type="button">→</button></span>
                  </div>
                ) : <button className="rounded-full border border-stone-200 px-3 py-2 text-xs font-bold text-stone-500 transition hover:border-amber-300" key={option} onClick={() => toggleOption(option)} type="button">+ {option}</button>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <input className="flex-1 rounded-xl border border-stone-200 px-4 py-3 text-sm outline-none focus:border-amber-500" onChange={(event) => setCustomOption(event.target.value)} placeholder="Custom option, e.g. Penthouse" value={customOption} />
              <button className="rounded-xl bg-stone-100 px-4 text-sm font-bold text-stone-700" onClick={addCustomOption} type="button">Add option</button>
            </div>
          </div>

          {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-3 sm:col-span-2">
            <button className="rounded-xl px-5 py-3 text-sm font-bold text-stone-500" onClick={onClose} type="button">Cancel</button>
            <button className="rounded-xl bg-stone-950 px-6 py-3 text-sm font-bold text-white disabled:opacity-50" disabled={saving} type="submit">{saving ? 'Updating...' : 'Update CRM'}</button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default ProjectCRMEditor
