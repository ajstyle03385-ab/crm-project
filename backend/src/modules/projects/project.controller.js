const Project = require('../../models/Project.model')
const MetaConnection = require('../../models/MetaConnection.model')
const MetaPageOwnership = require('../../models/MetaPageOwnership.model')
const MetaReconciliationJob = require('../../models/MetaReconciliationJob.model')
const crypto = require('crypto')
const { readProjects } = require('./project.store')

function createSlug(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function readPropertyOptions(value) {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map((item) => String(item).trim()).filter(Boolean))].slice(0, 20)
}

async function resolvePublicApiUrl(request) {
  const configuredBaseUrl = String(process.env.PUBLIC_API_URL || '').replace(/\/$/, '')
  if (configuredBaseUrl) return configuredBaseUrl
  const requestBaseUrl = `${request.protocol}://${request.get('host')}`
  if (!/localhost|127\.0\.0\.1/.test(request.get('host'))) return requestBaseUrl
  try {
    const ngrokResponse = await fetch('http://127.0.0.1:4040/api/tunnels')
    const ngrokData = await ngrokResponse.json()
    const publicTunnel = ngrokData.tunnels?.find((tunnel) => tunnel.proto === 'https')
    if (publicTunnel?.public_url) return publicTunnel.public_url.replace(/\/$/, '')
  } catch {
    // The local CRM still works when ngrok is not running.
  }
  return requestBaseUrl
}

async function listProjects(_request, response, next) {
  try {
    const projects = await readProjects()
    response.json({ success: true, projects })
  } catch (error) {
    next(error)
  }
}

async function getProject(request, response, next) {
  try {
    const project = await Project.findOne({ slug: request.params.slug, status: 'active' })
    if (!project) {
      return response.status(404).json({ success: false, message: 'Project not found' })
    }
    return response.json({ success: true, project })
  } catch (error) {
    return next(error)
  }
}

async function getProjectIntegration(request, response, next) {
  try {
    await Project.updateOne(
      { _id: request.params.id, $or: [{ integrationToken: { $exists: false } }, { integrationToken: null }, { integrationToken: '' }] },
      { $set: { integrationToken: crypto.randomBytes(24).toString('hex') } },
    )
    const project = await Project.findById(request.params.id).select('+integrationToken')
    if (!project) return response.status(404).json({ success: false, message: 'Project not found' })
    const apiBaseUrl = await resolvePublicApiUrl(request)
    return response.json({
      success: true,
      integration: {
        projectId: project.id,
        projectName: project.name,
        webhookUrl: `${apiBaseUrl}/api/integrations/leads/${project.integrationToken}`,
        requiredFields: ['name', 'email', 'phone'],
      },
    })
  } catch (error) {
    return next(error)
  }
}

async function createProject(request, response, next) {
  try {
    const name = String(request.body.name || '').trim()
    const location = String(request.body.location || '').trim()
    const type = String(request.body.type || '').trim()
    const description = String(request.body.description || '').trim()
    const propertyOptions = readPropertyOptions(request.body.propertyOptions)

    if (!name || !location || !type) {
      return response.status(400).json({
        success: false,
        message: 'Project name, location and type are required',
      })
    }
    if (propertyOptions.length === 0) {
      return response.status(400).json({
        success: false,
        message: 'Select at least one CRM property option',
      })
    }

    const baseSlug = createSlug(name)
    let slug = baseSlug
    let suffix = 2
    while (await Project.exists({ slug })) {
      slug = `${baseSlug}-${suffix}`
      suffix += 1
    }

    const project = await Project.create({
      name,
      slug,
      location,
      type,
      description,
      propertyOptions,
      status: 'active',
    })
    return response.status(201).json({ success: true, project })
  } catch (error) {
    return next(error)
  }
}

async function updateProject(request, response, next) {
  try {
    const name = String(request.body.name || '').trim()
    const location = String(request.body.location || '').trim()
    const type = String(request.body.type || '').trim()
    const description = String(request.body.description || '').trim()
    const propertyOptions = readPropertyOptions(request.body.propertyOptions)
    const status = request.body.status === 'inactive' ? 'inactive' : 'active'

    if (!name || !location || !type) {
      return response.status(400).json({
        success: false,
        message: 'Project name, location and category are required',
      })
    }
    if (propertyOptions.length === 0) {
      return response.status(400).json({
        success: false,
        message: 'Select at least one CRM property option',
      })
    }

    const project = await Project.findByIdAndUpdate(
      request.params.id,
      { name, location, type, description, propertyOptions, status },
      { returnDocument: 'after', runValidators: true },
    )
    if (!project) {
      return response.status(404).json({ success: false, message: 'Project not found' })
    }
    return response.json({
      success: true,
      message: 'Project CRM updated successfully',
      project,
    })
  } catch (error) {
    return next(error)
  }
}

async function deleteProject(request, response, next) {
  try {
    if (await MetaConnection.exists({ projectId: request.params.id })) {
      return response.status(409).json({ success: false, message: 'Disconnect every Facebook Page from this project before deleting it.' })
    }
    const project = await Project.findByIdAndDelete(request.params.id)
    if (!project) {
      return response.status(404).json({ success: false, message: 'Project not found' })
    }
    await Promise.all([
      MetaPageOwnership.deleteMany({ projectId: project._id }),
      MetaReconciliationJob.deleteMany({ projectId: project._id }),
    ])
    return response.json({ success: true, message: 'Project deleted successfully' })
  } catch (error) {
    return next(error)
  }
}

module.exports = { createProject, getProject, getProjectIntegration, listProjects, updateProject, deleteProject }
