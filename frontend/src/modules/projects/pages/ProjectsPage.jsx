import { useEffect, useState } from 'react'
import { createProject, deleteProject as deleteProjectApi, getProjectAdStatus, getProjects } from '../../../services/crmApi'
import ProjectCRMEditor from '../components/ProjectCRMEditor'
import LeadSourceConnector from '../components/LeadSourceConnector'
import ProjectArtwork from '../components/ProjectArtwork'
import MetaAdStatus from '../components/MetaAdStatus'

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
  const [adStatus, setAdStatus] = useState(null)

  useEffect(() => {
    getProjects()
      .then((data) => setProjects(data.projects))
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    let cancelled = false
    const load = () => getProjectAdStatus()
      .then((data) => { if (!cancelled) setAdStatus(Object.fromEntries(data.projects.map((item) => [item.projectId, item]))) })
      .catch(() => { if (!cancelled) setAdStatus((current) => current || {}) })
    load()
    const timer = setInterval(load, 5 * 60 * 1000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [])

  const adCounts = adStatus ? Object.values(adStatus).reduce((counts, item) => ({ ...counts, [item.state]: (counts[item.state] || 0) + 1 }), {}) : null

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
    <section className="project-workspace">
      <div className="project-page-heading">
        <div>
          <p className="crm-eyebrow">YOUR PROPERTY WORKSPACE</p>
          <h2>Your portfolio, connected.</h2>
          <p className="project-page-description">Manage your properties, capture inquiries and connect every lead source.</p>
        </div>
        <button onClick={() => setShowForm((current) => !current)} className="crm-button-primary">
          {showForm ? 'Close form' : '+ Add Project'}
        </button>
      </div>

      {!loading && <div className="project-overview" aria-label="Portfolio overview">
        <div><span className="project-metric-icon" aria-hidden="true">◈</span><div><span className="project-metric-value">{projects.length}</span><span className="project-metric-label">Total projects</span></div></div>
        <div><span className="project-metric-dot" aria-hidden="true" /><div><span className="project-metric-value">{projects.filter((project) => project.status === 'active').length}</span><span className="project-metric-label">Active projects</span></div></div>
        {adCounts && <div><span className="project-metric-dot is-meta" aria-hidden="true" /><div><span className="project-metric-value">{adCounts.running || 0}</span><span className="project-metric-label">Meta ads running{adCounts.stopped ? ` · ${adCounts.stopped} likely stopped` : ''}{adCounts.slow ? ` · ${adCounts.slow} slow` : ''}</span></div></div>}
        <p>Each project has its own inquiry form and lead connections.</p>
      </div>}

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
          <button disabled={saving} className="crm-button-primary mt-5 disabled:opacity-60">
            {saving ? 'Creating...' : 'Create project & CRM form'}
          </button>
        </form>
      )}

      {loading ? (
        <p className="mt-8 text-sm text-stone-500">Loading projects...</p>
      ) : (
        <div className={`project-grid ${projects.length === 1 ? 'project-grid-single' : ''}`}>
          {projects.map((project, index) => (
            <article key={project.id} className="project-card">
              <div className="project-card-cover">
                <div className="project-cover-top"><span className="project-cover-label">PROPERTY COLLECTION</span><span className="project-cover-number">{String(index + 1).padStart(2, '0')}</span></div>
                <ProjectArtwork />
                <div className="project-cover-bottom"><span>{project.type || 'Real estate'}</span><span>PROJECT</span></div>
              </div>
              <div className="project-card-body">
                <div className="project-card-topline">
                  <span className={`project-status ${project.status === 'active' ? 'is-active' : ''}`}><i />{project.status === 'active' ? 'Active project' : 'Inactive project'}</span>
                  <button aria-label={`Delete ${project.name}`} className="project-delete" disabled={deletingProjectId === project.id} onClick={() => handleDeleteProject(project.id)} title="Delete project" type="button"><svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m-9 0 1 15h8l1-15M10 10v7m4-7v7" /></svg></button>
                </div>
                <h3 className="project-card-title">{project.name}</h3>
                <p className="mt-1 text-xs font-medium text-amber-700">{project.type} · {project.location}</p>
                <MetaAdStatus loading={!adStatus} status={adStatus?.[project.id]} />
                {project.description && <p className="project-card-description">{project.description}</p>}
                <div className="project-property-tags">
                  {(project.propertyOptions?.length ? project.propertyOptions : defaultPropertyOptions).map((option) => (
                    <span key={option}>{option}</span>
                  ))}
                </div>
                <div className="project-card-actions">
                  <a href={`/crm-form/${project.slug}`} target="_blank" rel="noreferrer" className="crm-button-primary">Open inquiry form <span aria-hidden="true">↗</span></a>
                  <button onClick={() => copyLink(project.slug)} className="crm-button-secondary">Copy link</button>
                </div>
                <div className="project-card-tools">
                  <button onClick={() => setEditingProject(project)} type="button"><svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24" aria-hidden="true"><path d="m16 3 5 5L8 21H3v-5L16 3ZM13 6l5 5" /></svg>Edit form</button>
                  <button onClick={() => setConnectingProject(project)} type="button"><svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24" aria-hidden="true"><path d="m10 13 4-4m-6 7-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m2 1 2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0" /></svg>Connect source <span aria-hidden="true">→</span></button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {!loading && projects.length === 0 && <div className="project-empty"><h3>Your next project starts here.</h3><p>Add a property to create its inquiry form and start collecting leads.</p><button className="crm-button-primary" onClick={() => setShowForm(true)} type="button">+ Add your first project</button></div>}
      <ProjectCRMEditor project={editingProject} onClose={() => setEditingProject(null)} onUpdated={handleProjectUpdated} />
      <LeadSourceConnector onClose={() => setConnectingProject(null)} project={connectingProject} />
    </section>
  )
}

export default ProjectsPage
