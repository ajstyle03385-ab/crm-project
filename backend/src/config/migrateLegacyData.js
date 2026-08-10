const fs = require('fs/promises')
const path = require('path')
const Lead = require('../models/Lead.model')
const Project = require('../models/Project.model')
const User = require('../models/User.model')

const dataDirectory = path.join(__dirname, '..', '..', 'data')

async function readJson(filename, fallback) {
  try {
    return JSON.parse(await fs.readFile(path.join(dataDirectory, filename), 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return fallback
    throw error
  }
}

async function migrateProjects() {
  const projects = await readJson('projects.json', [])
  for (const project of projects) {
    await Project.updateOne(
      { slug: project.slug },
      {
        $setOnInsert: {
          name: project.name,
          slug: project.slug,
          location: project.location,
          type: project.type,
          description: project.description || '',
          status: project.status || 'active',
        },
      },
      { upsert: true },
    )
  }
}

async function migrateAdmin() {
  const admin = await readJson('admin.json', null)
  if (!admin?.username || !admin?.passwordHash) return

  await User.updateOne(
    { username: admin.username.toLowerCase() },
    {
      $setOnInsert: {
        name: admin.name || 'Main Admin',
        username: admin.username.toLowerCase(),
        passwordHash: admin.passwordHash,
        role: admin.role || 'admin',
        isActive: true,
        tokenVersion: admin.tokenVersion || 1,
      },
    },
    { upsert: true },
  )
}

async function migrateLeads() {
  const leads = await readJson('leads.json', [])
  for (const legacyLead of leads) {
    const project = await Project.findOne({ slug: legacyLead.projectSlug })
    if (!project) continue

    const existing = await Lead.exists({
      name: legacyLead.name,
      phone: legacyLead.phone,
      projectSlug: legacyLead.projectSlug,
      createdAt: legacyLead.createdAt,
    })
    if (existing) continue

    await Lead.create({
      name: legacyLead.name,
      phone: legacyLead.phone,
      email: legacyLead.email || '',
      projectId: project._id,
      projectName: project.name,
      projectSlug: project.slug,
      budget: legacyLead.budget || '',
      propertyType: legacyLead.propertyType || '',
      message: legacyLead.message || '',
      source: legacyLead.source || 'CRM Form',
      status: legacyLead.status || 'New',
      assignedTo: null,
      createdAt: legacyLead.createdAt || new Date(),
      updatedAt: legacyLead.updatedAt || legacyLead.createdAt || new Date(),
    })
  }
}

async function migrateLegacyData() {
  if (process.env.MIGRATE_LEGACY_DATA !== 'true') {
    console.log('Legacy JSON migration skipped')
    return
  }
  await migrateProjects()
  await migrateAdmin()
  await migrateLeads()
  console.log('Legacy JSON data checked and migrated to MongoDB')
}

module.exports = { migrateLegacyData }
