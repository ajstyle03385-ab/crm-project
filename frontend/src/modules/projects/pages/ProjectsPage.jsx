import { useEffect, useState } from 'react'
import { createProject, deleteProject as deleteProjectApi, getProjects } from '../../../services/crmApi'
import ProjectCRMEditor from '../components/ProjectCRMEditor'
import LeadSourceConnector from '../components/LeadSourceConnector'

const emptyForm = {
  name: '',
  location: '',
  type: '',
  description: '',
  propertyOptions: ['Residential Plot', 'Commercial Plot', 'Apartment', 'Villa', 'Shop / Office'],
}

const defaultPropertyOptions = ['Residential Plot', 'Commercial Plot', 'Apartment', 'Villa', 'Shop / Office']

function ProjectsPage({ onProjectsChanged }) {
  const [projects, setProjects] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingProjectId, setDeletingProjectId] = useState(null)
  const [error, setError] = useState('')
  const [createdLink, setCreatedLink] = useState('')
  const [editingProject, setEditingProject] = useState(null)
  const [connectingProject, setConnectingProject] = useState(null)

  useEffect(() => {
    getProjects()
      .then((data) => setProjects(data.projects))
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false))
  }, [])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    if (form.propertyOptions.length === 0) {
      setError('Select at least one property option for the public CRM form')
      return
    }
    setSaving(true)
    try {
      const data = await createProject(form)
      setProjects((current) => [...current, data.project])
      onProjectsChanged?.()
      setCreatedLink(`${window.location.origin}/crm-form/${data.project.slug}`)
      setForm(emptyForm)
      setShowForm(false)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const toggleFormOption = (option) => {
    setForm((current) => ({
      ...current,
      propertyOptions: current.propertyOptions.includes(option)
        ? current.propertyOptions.filter((item) => item !== option)
        : [...current.propertyOptions, option],
    }))
  }

  const copyLink = async (slug) => {
    await navigator.clipboard.writeText(`${window.location.origin}/crm-form/${slug}`)
    setCreatedLink(`${window.location.origin}/crm-form/${slug}`)
  }

  const handleProjectUpdated = (updatedProject) => {
    setProjects((current) => current.map((project) => project.id === updatedProject.id ? updatedProject : project))
    setCreatedLink(`${window.location.origin}/crm-form/${updatedProject.slug}`)
    onProjectsChanged?.()
  }

  const handleDeleteProject = async (projectId) => {
    if (!window.confirm('Are you sure you want to delete this project? This cannot be undone.')) return
    setError('')
    setDeletingProjectId(projectId)

    try {
      await deleteProjectApi(projectId)
      setProjects((current) => current.filter((project) => project.id !== projectId))
      onProjectsChanged?.()
      if (editingProject?.id === projectId) setEditingProject(null)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setDeletingProjectId(null)
    }
  }

  return (
    <section>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-stone-950">Projects</h2>
          <p className="mt-1 text-sm text-stone-500">Add projects and automatically generate a public CRM inquiry form.</p>
        </div>
        <button onClick={() => setShowForm((current) => !current)} className="rounded-xl bg-stone-950 px-5 py-3 text-sm font-bold text-white transition hover:bg-amber-500 hover:text-stone-950">
          {showForm ? 'Close form' : '+ Add Project'}
        </button>
      </div>

      {error && <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {createdLink && (
        <div className="mt-5 flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0"><p className="text-xs font-bold text-emerald-800">CRM form link ready</p><p className="mt-1 truncate text-sm text-emerald-700">{createdLink}</p></div>
          <a href={createdLink} target="_blank" rel="noreferrer" className="text-sm font-bold text-emerald-800">Open form →</a>
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="mt-6 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="grid gap-5 sm:grid-cols-2">
            {[
              ['name', 'Project name', 'e.g. Serene Tower'],
              ['location', 'Location', 'e.g. DHA Multan'],
              ['type', 'Project type', 'e.g. Commercial'],
            ].map(([field, label, placeholder]) => (
              <label key={field} className="text-sm font-semibold text-stone-700">
                {label}
                <input value={form[field]} onChange={(event) => setForm((current) => ({ ...current, [field]: event.target.value }))} required className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10" placeholder={placeholder} />
              </label>
            ))}
            <label className="text-sm font-semibold text-stone-700 sm:col-span-2">
              Description
              <textarea value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} rows="3" className="mt-2 w-full resize-none rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10" placeholder="Short project details..." />
            </label>
            <div className="sm:col-span-2">
              <p className="text-sm font-semibold text-stone-700">CRM property options</p>
              <p className="mt-1 text-xs text-stone-400">Choose what visitors can select on this project&apos;s public form.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {defaultPropertyOptions.map((option) => {
                  const selected = form.propertyOptions.includes(option)
                  return (
                    <button
                      className={`rounded-full border px-3 py-2 text-xs font-bold transition ${selected ? 'border-amber-400 bg-amber-100 text-amber-900' : 'border-stone-200 text-stone-500'}`}
                      key={option}
                      onClick={() => toggleFormOption(option)}
                      type="button"
                    >
                      {selected ? '✓ ' : '+ '}{option}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
          <button disabled={saving} className="mt-5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 px-6 py-3 text-sm font-bold text-stone-950 disabled:opacity-60">
            {saving ? 'Creating...' : 'Create project & CRM form'}
          </button>
        </form>
      )}

      {loading ? (
        <p className="mt-8 text-sm text-stone-500">Loading projects...</p>
      ) : (
        <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project, index) => (
            <article key={project.id} className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
              <div className="relative h-24 bg-gradient-to-br from-stone-950 via-stone-800 to-amber-700 p-4 text-white">
                <span className="rounded-full bg-amber-400 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-stone-950">Active</span>
                <span className="absolute bottom-2 right-4 text-5xl font-black text-white/10">0{index + 1}</span>
                <button aria-label={`Delete ${project.name}`} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-lg bg-white/10 text-white transition hover:bg-rose-500 disabled:opacity-50" disabled={deletingProjectId === project.id} onClick={() => handleDeleteProject(project.id)} title="Delete project" type="button">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2m-9 0 1 15h8l1-15M10 10v7m4-7v7" /></svg>
                </button>
              </div>
              <div className="p-4">
                <h3 className="text-lg font-bold text-stone-950">{project.name}</h3>
                <p className="mt-1 text-xs font-medium text-amber-700">{project.type} · {project.location}</p>
                <p className="mt-3 min-h-10 text-xs leading-5 text-stone-500">{project.description || 'Project details can be added later.'}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(project.propertyOptions?.length ? project.propertyOptions : defaultPropertyOptions).map((option) => (
                    <span className="rounded-full bg-stone-100 px-2 py-1 text-[9px] font-bold text-stone-600" key={option}>{option}</span>
                  ))}
                </div>
                <div className="mt-4 flex gap-2 border-t border-stone-100 pt-3">
                  <a href={`/crm-form/${project.slug}`} target="_blank" rel="noreferrer" className="flex-1 rounded-lg bg-stone-950 px-3 py-2.5 text-center text-xs font-bold text-white">Open CRM Form</a>
                  <button onClick={() => copyLink(project.slug)} className="rounded-lg border border-stone-200 px-3 py-2.5 text-xs font-bold text-stone-700 hover:border-amber-400">Copy link</button>
                </div>
                <button className="mr-2 mt-2 rounded-lg bg-amber-100 px-3 py-2.5 text-xs font-bold text-amber-900 transition hover:bg-amber-400" onClick={() => setEditingProject(project)} type="button">Edit CRM</button>
                <button className="mt-2 rounded-lg bg-emerald-100 px-3 py-2.5 text-xs font-bold text-emerald-900 transition hover:bg-emerald-200" onClick={() => setConnectingProject(project)} type="button">Connect Source</button>
                <button
                  className="hidden"
                  onClick={() => handleDeleteProject(project.id)}
                  type="button"
                  disabled={deletingProjectId === project.id}
                >
                  {deletingProjectId === project.id ? 'Deleting…' : 'Delete project'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      <ProjectCRMEditor project={editingProject} onClose={() => setEditingProject(null)} onUpdated={handleProjectUpdated} />
      <LeadSourceConnector onClose={() => setConnectingProject(null)} project={connectingProject} />
    </section>
  )
}

export default ProjectsPage
