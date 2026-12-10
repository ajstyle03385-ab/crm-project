const crypto = require('crypto')
const { sendPushToRole, sendPushToUser } = require('./webPush.service')

const sseClients = new Map()

function addSseClient({ role, userId, tokenVersion, response }) {
  const clientId = crypto.randomUUID()
  const client = { id: clientId, role, userId: String(userId || ''), tokenVersion, response }
  sseClients.set(clientId, client)

  response.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  })

  response.write(`event: connected\ndata: ${JSON.stringify({ clientId, status: 'connected' })}\n\n`)

  const keepAliveTimer = setInterval(() => {
    try {
      response.write(': keep-alive\n\n')
    } catch {
      clearInterval(keepAliveTimer)
      sseClients.delete(clientId)
    }
  }, 25000)

  response.on('close', () => {
    clearInterval(keepAliveTimer)
    sseClients.delete(clientId)
  })

  return clientId
}

function broadcastSse(filterFn, eventData) {
  const dataString = `event: notification\ndata: ${JSON.stringify(eventData)}\n\n`
  for (const client of sseClients.values()) {
    try {
      if (filterFn(client)) {
        client.response.write(dataString)
      }
    } catch {
      sseClients.delete(client.id)
    }
  }
}

async function broadcastLeadEvent({ eventType, lead, assignedTo }) {
  if (!lead) return

  const clientName = lead.name || 'Anonymous Client'
  const projectName = lead.projectName || 'General Inquiry'
  const contactInfo = lead.phone ? ` · 📞 ${lead.phone}` : (lead.email ? ` · ✉️ ${lead.email}` : '')
  const leadMsg = lead.message ? `\n💬 ${lead.message}` : ''

  const icon = '/nawaz-logo.png'
  const badge = '/nawaz-logo.png'

  if (eventType === 'new_lead') {
    // 1. Admin notification
    const adminPayload = {
      type: 'new_lead',
      title: `🔥 New Lead: ${clientName}`,
      body: `Project: ${projectName}${contactInfo}${leadMsg}`,
      lead,
      url: '/leads',
      tag: `new-lead-${lead.id || lead._id}`,
      icon,
      badge,
      timestamp: Date.now(),
    }
    // Real-time SSE to open Admin tabs
    broadcastSse((c) => ['admin', 'super_admin'].includes(c.role), adminPayload)
    // Background Web Push to remembered Admin devices (even when tab closed/logged out!)
    void sendPushToRole(['admin', 'super_admin'], adminPayload)

    // 2. Assistant notification if assigned
    const effectiveAssistantId = String(assignedTo || lead.assignedTo || '')
    if (effectiveAssistantId) {
      const assistantPayload = {
        type: 'new_lead',
        title: `🔥 New Lead Assigned: ${clientName}`,
        body: `Project: ${projectName}${contactInfo}${leadMsg}`,
        lead,
        url: '/assistant',
        tag: `new-lead-${lead.id || lead._id}`,
        icon,
        badge,
        timestamp: Date.now(),
      }
      broadcastSse((c) => c.role === 'assistant' && c.userId === effectiveAssistantId, assistantPayload)
      void sendPushToUser(effectiveAssistantId, assistantPayload)
    }
  } else if (eventType === 'lead_assigned') {
    const effectiveAssistantId = String(assignedTo || lead.assignedTo || '')
    if (effectiveAssistantId) {
      const assistantPayload = {
        type: 'lead_assigned',
        title: `📋 Lead Assigned: ${clientName}`,
        body: `Project: ${projectName}${contactInfo}${leadMsg}`,
        lead,
        url: '/assistant',
        tag: `assigned-lead-${lead.id || lead._id}`,
        icon,
        badge,
        timestamp: Date.now(),
      }
      broadcastSse((c) => c.role === 'assistant' && c.userId === effectiveAssistantId, assistantPayload)
      void sendPushToUser(effectiveAssistantId, assistantPayload)
    }
  } else if (eventType === 'follow_up_due') {
    const adminPayload = {
      type: 'follow_up_due',
      title: `⏰ Follow-up Due: ${clientName}`,
      body: `Project: ${projectName}${contactInfo}${lead.followUpNote ? `\n📝 Note: ${lead.followUpNote}` : ''}`,
      lead,
      url: '/follow-ups',
      tag: `follow-up-due-${lead.id || lead._id}`,
      icon,
      badge,
      timestamp: Date.now(),
    }
    broadcastSse((c) => ['admin', 'super_admin'].includes(c.role), adminPayload)
    void sendPushToRole(['admin', 'super_admin'], adminPayload)

    const effectiveAssistantId = String(lead.assignedTo || '')
    if (effectiveAssistantId) {
      const assistantPayload = {
        ...adminPayload,
        url: '/assistant',
      }
      broadcastSse((c) => c.role === 'assistant' && c.userId === effectiveAssistantId, assistantPayload)
      void sendPushToUser(effectiveAssistantId, assistantPayload)
    }
  } else if (eventType === 'follow_up_overdue') {
    const adminPayload = {
      type: 'follow_up_overdue',
      title: `⚠️ Follow-up Overdue: ${clientName}`,
      body: `OVERDUE! Project: ${projectName}${contactInfo}${lead.followUpNote ? `\n📝 Note: ${lead.followUpNote}` : ''}`,
      lead,
      url: '/follow-ups',
      tag: `follow-up-overdue-${lead.id || lead._id}`,
      icon,
      badge,
      timestamp: Date.now(),
    }
    broadcastSse((c) => ['admin', 'super_admin'].includes(c.role), adminPayload)
    void sendPushToRole(['admin', 'super_admin'], adminPayload)

    const effectiveAssistantId = String(lead.assignedTo || '')
    if (effectiveAssistantId) {
      const assistantPayload = {
        ...adminPayload,
        url: '/assistant',
      }
      broadcastSse((c) => c.role === 'assistant' && c.userId === effectiveAssistantId, assistantPayload)
      void sendPushToUser(effectiveAssistantId, assistantPayload)
    }
  }
}

// Tells every open tab of this user whose login is older than `tokenVersion` (or every tab, when the
// account was deleted) that its session ended, so it signs out at once instead of on its next request.
function revokeUserSessions(userId, tokenVersion) {
  const id = String(userId || '')
  if (!id) return 0
  let revoked = 0
  for (const client of sseClients.values()) {
    if (client.userId !== id || (tokenVersion !== undefined && client.tokenVersion === tokenVersion)) continue
    try {
      client.response.write(`event: session-revoked\ndata: ${JSON.stringify({ reason: 'credentials-changed' })}\n\n`)
      client.response.end()
    } catch { /* connection already gone */ }
    sseClients.delete(client.id)
    revoked += 1
  }
  return revoked
}

module.exports = {
  addSseClient,
  revokeUserSessions,
  broadcastLeadEvent,
  broadcastSse,
}
