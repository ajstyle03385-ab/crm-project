import sbdCommercialAvenue from './sbdCommercialAvenue.js'
import sbdVillas from './sbdVillas.js'

// Every project with a designed ad landing page. A project is matched by its name or link (slug).
export const projectFunnels = [sbdCommercialAvenue, sbdVillas]
export const findProjectFunnel = (project) => projectFunnels.find((funnel) => funnel.matches(project)) || null
