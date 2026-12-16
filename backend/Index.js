require('dotenv').config()

const express = require('express')
const mongoose = require('mongoose')
const path = require('path')
const cors = require('cors')
const cookieParser = require('cookie-parser')
const authRoutes = require('./src/modules/auth/auth.routes')
const projectRoutes = require('./src/modules/projects/project.routes')
const leadRoutes = require('./src/modules/leads/lead.routes')
const userRoutes = require('./src/modules/users/user.routes')
const assistantRoutes = require('./src/modules/assistant/assistant.routes')
const settingRoutes = require('./src/modules/settings/setting.routes')
const integrationRoutes = require('./src/modules/integrations/integration.routes')
const securityRoutes = require('./src/modules/security/security.routes')
const notificationRoutes = require('./src/modules/notifications/notification.routes')
const { startFollowUpWorker } = require('./src/modules/notifications/followUp.worker')
const { startMetaRetryWorker } = require('./src/modules/integrations/meta.controller')
const { ensureAdminExists } = require('./src/modules/auth/admin.store')
const { connectDatabase } = require('./src/config/database')
const { migrateLegacyData } = require('./src/config/migrateLegacyData')
const { renameBrandToNgc, giveStaleLockGrace } = require('./src/config/renameBrand')
const { getLastPhoneRepairReport, repairMissingLeadPhones } = require('./src/modules/leads/lead.phone')
const { validateEnvironment } = require('./src/config/validateEnvironment')
const { requestLogger, securityHeaders } = require('./src/middleware/security')

const app = express()
const PORT = Number(process.env.PORT) || 5000

app.disable('x-powered-by')
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1)
const allowedFrontendOrigins = new Set([
  ...(process.env.FRONTEND_URL || 'http://localhost:5173').split(',').map((origin) => origin.trim()).filter(Boolean),
  'http://localhost:5173',
  'http://127.0.0.1:5173',
])

app.use(securityHeaders)
app.use(requestLogger)
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedFrontendOrigins.has(origin)) return callback(null, true)
    return callback(new Error('Frontend origin is not allowed'))
  },
  credentials: true,
}))
app.use(express.json({ limit: '750kb', verify: (request, _response, buffer) => { request.rawBody = buffer } }))
app.use(express.urlencoded({ extended: true, limit: '50kb' }))
app.use(cookieParser())

app.get('/api/health', async (request, response) => {
  const databaseConnected = mongoose.connection.readyState === 1
  if (databaseConnected && request.query?.repair === '1') {
    await repairMissingLeadPhones()
  }
  response.status(databaseConnected ? 200 : 503).json({
    success: databaseConnected,
    service: 'crm-api',
    database: databaseConnected ? 'connected' : 'disconnected',
    phoneRepair: getLastPhoneRepairReport(),
    timestamp: new Date().toISOString(),
  })
})

app.use('/api', (_request, response, next) => { response.set('Cache-Control', 'no-store'); next() })

app.use('/api/auth', authRoutes)
app.use('/api/projects', projectRoutes)
app.use('/api/leads', leadRoutes)
app.use('/api/users', userRoutes)
app.use('/api/assistant', assistantRoutes)
app.use('/api/settings', settingRoutes)
app.use('/api/integrations', integrationRoutes)
app.use('/api/security', securityRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/leads/stream', (request, response) => {
  response.redirect(307, '/api/notifications/stream')
})

app.use('/api', (_request, response) => {
  response.status(404).json({
    success: false,
    message: 'API route not found',
  })
})

if (process.env.NODE_ENV === 'production') {
  const frontendDirectory = path.join(__dirname, '..', 'frontend', 'dist')
  app.use(express.static(frontendDirectory, {
    maxAge: '1d',
    etag: true,
    setHeaders(response, filePath) {
      if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
        response.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
      }
    },
  }))
  app.get('/{*path}', (_request, response) => {
    response.set('Cache-Control', 'no-cache, no-store, must-revalidate')
    response.sendFile(path.join(frontendDirectory, 'index.html'))
  })
}

app.use((error, request, response, _next) => {
  console.error(error)
  const status = error.status || (error.name === 'ValidationError' ? 400 : 500)
  response.status(status).json({
    success: false,
    message: status === 500 ? 'Internal server error' : error.message,
    requestId: request.id,
  })
})

async function startServer() {
  validateEnvironment()
  await connectDatabase()
  await migrateLegacyData()
  await renameBrandToNgc()
  await giveStaleLockGrace()
  await repairMissingLeadPhones()
  await ensureAdminExists()
  const stopMetaRetryWorker = startMetaRetryWorker()
  const stopFollowUpWorker = startFollowUpWorker()
  const server = app.listen(PORT, () => {
    console.log(`CRM backend running at http://localhost:${PORT}`)
  })
  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down`)
    stopMetaRetryWorker()
    stopFollowUpWorker()
    server.close(async () => {
      await mongoose.disconnect()
      process.exit(0)
    })
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

startServer().catch((error) => {
  console.error('Unable to start CRM backend:', error)
  process.exit(1)
})
