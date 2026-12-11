const Project = require('../../models/Project.model')
const Lead = require('../../models/Lead.model')
const Setting = require('../../models/Setting.model')
const { notifyNewLead } = require('../leads/lead.notification')

async function projectAccessFilter(assistantId) {
  const exclusive = await Project.exists({ status: 'active', leadAssignmentMode: 'selected', leadTeamReceivesOtherLeads: false, leadAssigneeIds: assistantId })
  const selected = { leadAssignmentMode: 'selected', leadAssigneeIds: assistantId }
  return { status: 'active', ...(exclusive ? selected : { $or: [selected, { leadAssignmentMode: { $ne: 'selected' } }] }) }
}

async function listLeadProjects(request, response, next) {
  try {
    const projects = await Project.find(await projectAccessFilter(request.assistant.id)).select('name slug').sort({ name: 1, _id: 1 })
    return response.json({ success: true, projects: projects.map((project) => ({ id: project.id, name: project.name, slug: project.slug })) })
  } catch (error) { return next(error) }
}

async function createAssistantLead(request, response, next) {
  try {
    const body = request.body || {}
    const field = (key) => typeof body[key] === 'string' ? body[key].trim() : ''
    const name = field('name')
    const phone = field('phone')
    const email = field('email').toLowerCase()
    const projectSlug = field('projectSlug')
    if (!name || !phone || !projectSlug) return response.status(400).json({ success: false, message: 'Client name, phone and project are required' })
    if (!/^[+0-9()\-\s]{7,20}$/.test(phone)) return response.status(400).json({ success: false, message: 'Please enter a valid phone number' })
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return response.status(400).json({ success: false, message: 'Please enter a valid email address' })
    const project = await Project.findOne({ ...await projectAccessFilter(request.assistant.id), slug: projectSlug })
    if (!project) return response.status(403).json({ success: false, message: 'This project is not available to your account. Ask your admin to check your project team.' })
    const settings = await Setting.findOne({ key: 'crm' })
    // Manual assistant leads belong to their creator and do not consume an
    // automatic assignment turn. Never accept ownership or status from the body.
    const lead = await Lead.create({
      name, phone, email,
      projectId: project._id, projectName: project.name, projectSlug: project.slug,
      budget: field('budget'), propertyType: field('propertyType'), message: field('message'),
      source: 'Assistant Manual', status: 'New', task: settings?.defaultTask || 'Contact Lead',
      assignedTo: request.assistant.id,
      assignedAt: new Date(),
    })
    void notifyNewLead({ lead, assistantId: request.assistant.id, settings }).catch((error) => console.error('Assistant manual lead notification failed:', error.message))
    return response.status(201).json({ success: true, message: 'Lead added and assigned to you', lead })
  } catch (error) { return next(error) }
}

module.exports = { listLeadProjects, createAssistantLead }
