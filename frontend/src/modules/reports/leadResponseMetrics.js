import { isPipelineLead, isScheduledLead } from '../leads/workflow.js'

export function formatResponseDuration(minutes) {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes) || minutes < 0) {
    return 'No response'
  }
  if (minutes < 1) return '< 1 min'
  const totalMinutes = Math.max(1, Math.round(minutes))
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const mins = totalMinutes % 60

  if (typeof Intl !== 'undefined' && typeof Intl.DurationFormat === 'function') {
    const duration = {}
    if (days > 0) duration.days = days
    if (hours > 0) duration.hours = hours
    if (days === 0 && mins > 0) duration.minutes = mins
    if (!days && !hours && !mins) duration.minutes = 1
    return new Intl.DurationFormat('en', { style: 'short' }).format(duration)
  }

  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
  return `${mins}m`
}

export function getFirstResponseInfo(lead) {
  if (!lead || typeof lead !== 'object') return { firstResponseAt: null, responderName: '' }
  const createdTime = new Date(lead.createdAt).getTime()
  const history = Array.isArray(lead.interactionHistory) ? lead.interactionHistory : []

  const validActivities = history
    .map((entry) => ({
      time: new Date(entry.contactedAt).getTime(),
      date: new Date(entry.contactedAt),
      responderName: entry.updatedByName || '',
      updatedById: entry.updatedById ? String(entry.updatedById) : '',
    }))
    .filter((item) => Number.isFinite(item.time))
    .sort((first, second) => first.time - second.time)

  if (validActivities.length > 0) {
    const assignedId = lead.assignedTo ? String(lead.assignedTo) : ''
    const byAssignee = assignedId ? validActivities.find((item) => item.updatedById === assignedId) : null
    const chosen = byAssignee || validActivities[0]
    return { firstResponseAt: chosen.date, responderName: chosen.responderName }
  }

  if (lead.lastContactAt && Number.isFinite(new Date(lead.lastContactAt).getTime())) {
    return { firstResponseAt: new Date(lead.lastContactAt), responderName: '' }
  }

  const taskEntries = Array.isArray(lead.taskHistory) ? lead.taskHistory : []
  const validTasks = taskEntries
    .map((entry) => ({ time: new Date(entry.updatedAt).getTime(), date: new Date(entry.updatedAt), responderName: entry.updatedByName || '' }))
    .filter((item) => Number.isFinite(item.time))
    .sort((first, second) => first.time - second.time)

  if (validTasks.length > 0) {
    return { firstResponseAt: validTasks[0].date, responderName: validTasks[0].responderName }
  }

  if (lead.taskUpdatedAt && Number.isFinite(new Date(lead.taskUpdatedAt).getTime())) {
    return { firstResponseAt: new Date(lead.taskUpdatedAt), responderName: '' }
  }

  if (lead.status && lead.status !== 'New' && lead.updatedAt && Number.isFinite(new Date(lead.updatedAt).getTime())) {
    const updatedTime = new Date(lead.updatedAt).getTime()
    if (!Number.isFinite(createdTime) || updatedTime >= createdTime) {
      return { firstResponseAt: new Date(lead.updatedAt), responderName: '' }
    }
  }

  return { firstResponseAt: null, responderName: '' }
}

export function evaluateLeadResponse(lead, now = new Date()) {
  const receivedAt = new Date(lead.createdAt)
  const receivedMs = receivedAt.getTime()
  const nowMs = now.getTime()
  const { firstResponseAt, responderName } = getFirstResponseInfo(lead)
  const hasResponded = Boolean(firstResponseAt) || Boolean(lead.status && lead.status !== 'New')
  const updatesCount = Array.isArray(lead.interactionHistory) ? lead.interactionHistory.length : 0
  const lastActivity = Array.isArray(lead.interactionHistory) && lead.interactionHistory.length > 0
    ? lead.interactionHistory[lead.interactionHistory.length - 1]
    : null
  const lastNote = lead.lastContactNote || lastActivity?.note || lead.followUpNote || ''
  const scheduled = isScheduledLead(lead)
  const isOverdue = scheduled && new Date(lead.followUpAt) < now

  let responseMinutes = null
  let waitingMinutes = null
  let category = 'waiting'
  let speedLabel = 'Waiting Response'
  let badgeText = 'Waiting'
  let tone = 'amber'

  if (hasResponded) {
    const effectiveResponseAt = firstResponseAt || (lead.updatedAt ? new Date(lead.updatedAt) : receivedAt)
    const diffMs = Number.isFinite(receivedMs) ? Math.max(0, effectiveResponseAt.getTime() - receivedMs) : 0
    responseMinutes = Math.round(diffMs / 60000)
    const durationText = formatResponseDuration(responseMinutes)

    if (responseMinutes <= 30) {
      category = 'fast'
      speedLabel = 'Fast (Jaldi)'
      badgeText = `Fast (Jaldi) · ${durationText}`
      tone = 'emerald'
    } else if (responseMinutes <= 120) {
      category = 'on_time'
      speedLabel = 'On Time'
      badgeText = `On Time · ${durationText}`
      tone = 'blue'
    } else {
      category = 'late'
      speedLabel = 'Late'
      badgeText = `Late · ${durationText}`
      tone = 'rose'
    }
  } else {
    const waitMs = Number.isFinite(receivedMs) ? Math.max(0, nowMs - receivedMs) : 0
    waitingMinutes = Math.round(waitMs / 60000)
    const waitText = formatResponseDuration(waitingMinutes)
    if (waitingMinutes > 120) {
      category = 'unresponded_late'
      speedLabel = 'No Response (Late)'
      badgeText = `Late · Waiting ${waitText}`
      tone = 'rose'
    } else {
      category = 'waiting'
      speedLabel = 'Waiting Response'
      badgeText = `Waiting · ${waitText}`
      tone = 'amber'
    }
  }

  let workStatus
  if (lead.status === 'Sale Closed') {
    workStatus = {
      label: 'Sale Closed',
      tone: 'emerald',
      detail: `${lead.saleProperty || 'Property'}${lead.saleAmount ? ` · ${lead.saleAmount}` : ''}`,
    }
  } else if (['Lost', 'Closed'].includes(lead.status)) {
    workStatus = {
      label: lead.status,
      tone: 'stone',
      detail: lead.closeReason || lastNote || 'Lead marked closed/lost',
    }
  } else if (!hasResponded) {
    workStatus = {
      label: 'Untouched (New)',
      tone: 'rose',
      detail: `Task: ${lead.task || 'Contact Lead'} · No call or update recorded yet`,
    }
  } else if (isOverdue) {
    workStatus = {
      label: 'Follow-up Overdue',
      tone: 'rose',
      detail: `Due ${new Date(lead.followUpAt).toLocaleString()} · ${updatesCount} update(s)`,
    }
  } else if (scheduled) {
    workStatus = {
      label: 'Follow-up Scheduled',
      tone: 'blue',
      detail: `Next: ${new Date(lead.followUpAt).toLocaleString()} · ${updatesCount} update(s)`,
    }
  } else if (['Qualified', 'Negotiation'].includes(lead.status)) {
    workStatus = {
      label: `Strong (${lead.status})`,
      tone: 'emerald',
      detail: `${updatesCount} update(s) · Task: ${lead.task || 'Contact Lead'}`,
    }
  } else if (['No Answer', 'Call Disconnected'].includes(lead.status)) {
    workStatus = {
      label: `Call Attempted (${lead.status})`,
      tone: 'amber',
      detail: `${updatesCount} attempt(s) · Task: ${lead.task || 'Call Back'}`,
    }
  } else {
    workStatus = {
      label: `Active (${lead.status})`,
      tone: 'blue',
      detail: `${updatesCount} update(s) · Task: ${lead.task || 'Contact Lead'}`,
    }
  }

  return {
    leadId: lead.id,
    hasResponded,
    firstResponseAt,
    responderName,
    responseMinutes,
    waitingMinutes,
    category,
    speedLabel,
    badgeText,
    tone,
    updatesCount,
    lastNote,
    isOverdue,
    scheduled,
    workStatus,
  }
}

export function buildAssistantResponseAndWork(assistant, filteredLeads, statuses, now = new Date()) {
  const assignedLeads = filteredLeads.filter((lead) => lead.assignedTo === assistant.id)
  const evaluations = assignedLeads.map((lead) => evaluateLeadResponse(lead, now))

  const statusCounts = statuses.reduce((counts, status) => {
    counts[status] = assignedLeads.filter((lead) => lead.status === status).length
    return counts
  }, {})

  const updatesCount = filteredLeads.reduce((sum, lead) => {
    const history = Array.isArray(lead.interactionHistory) ? lead.interactionHistory : []
    const byThisAssistant = history.filter(
      (activity) =>
        (activity.updatedById && String(activity.updatedById) === String(assistant.id))
        || (!activity.updatedById && activity.updatedByName === assistant.name)
        || (lead.assignedTo === assistant.id && activity.updatedByName === assistant.name),
    ).length
    return sum + byThisAssistant
  }, 0)

  const total = assignedLeads.length
  const responded = evaluations.filter((item) => item.hasResponded).length
  const untouched = total - responded
  const responseRate = total > 0 ? Math.round((responded / total) * 100) : 0

  const fast = evaluations.filter((item) => item.category === 'fast').length
  const onTime = evaluations.filter((item) => item.category === 'on_time').length
  const lateResponded = evaluations.filter((item) => item.category === 'late').length
  const unrespondedLate = evaluations.filter((item) => item.category === 'unresponded_late').length
  const waiting = evaluations.filter((item) => item.category === 'waiting').length
  const lateTotal = lateResponded + unrespondedLate

  const scoredLeadsCount = fast + onTime + lateResponded + unrespondedLate
  const responseScore = scoredLeadsCount > 0
    ? Math.round(((fast * 100) + (onTime * 75) + (lateResponded * 35)) / scoredLeadsCount)
    : 0

  const responseTimes = evaluations
    .filter((item) => item.hasResponded && Number.isFinite(item.responseMinutes))
    .map((item) => item.responseMinutes)

  const avgResponseMinutes = responseTimes.length
    ? Math.round(responseTimes.reduce((sum, value) => sum + value, 0) / responseTimes.length)
    : null
  const fastestMinutes = responseTimes.length ? Math.min(...responseTimes) : null
  const slowestMinutes = responseTimes.length ? Math.max(...responseTimes) : null
  const avgResponseText = avgResponseMinutes !== null ? formatResponseDuration(avgResponseMinutes) : 'No response yet'

  let responseVerdict
  if (total === 0) {
    responseVerdict = { label: 'No Leads', tone: 'stone', detail: '0%' }
  } else if (responded === 0) {
    responseVerdict = unrespondedLate > 0
      ? { label: 'Late', tone: 'rose', detail: '0%' }
      : { label: 'Pending', tone: 'amber', detail: '0%' }
  } else if (responseScore >= 75 && (avgResponseMinutes === null || avgResponseMinutes <= 30)) {
    responseVerdict = { label: 'Fast (Jaldi)', tone: 'emerald', detail: `${responseScore}%` }
  } else if (responseScore >= 50) {
    responseVerdict = { label: 'On Time', tone: 'blue', detail: `${responseScore}%` }
  } else {
    responseVerdict = { label: 'Late', tone: 'rose', detail: `${responseScore}%` }
  }

  const followUps = assignedLeads.filter(isScheduledLead).length
  const overdue = assignedLeads.filter((lead) => isScheduledLead(lead) && new Date(lead.followUpAt) < now).length
  const pipeline = assignedLeads.filter(isPipelineLead).length
  const closed = statusCounts['Sale Closed'] || 0
  const closeRate = total > 0 ? Math.round((closed / total) * 100) : 0
  const progressed = (statusCounts.Contacted || 0) + (statusCounts['Follow-up'] || 0) + (statusCounts.Qualified || 0) + (statusCounts.Negotiation || 0) + closed
  const overallScore = total > 0 ? Math.round((responseScore + responseRate) / 2) : 0

  let workVerdict
  if (total === 0) {
    workVerdict = {
      label: 'No Leads',
      tone: 'stone',
      summary: '0%',
    }
  } else if (responseRate >= 80 && overdue === 0) {
    workVerdict = {
      label: 'Excellent Work',
      tone: 'emerald',
      summary: `${responseRate}% worked`,
    }
  } else if (responseRate >= 60) {
    workVerdict = {
      label: 'Good',
      tone: 'blue',
      summary: `${responseRate}% worked`,
    }
  } else if (responseRate >= 40) {
    workVerdict = {
      label: 'Average',
      tone: 'amber',
      summary: `${responseRate}% worked`,
    }
  } else {
    workVerdict = {
      label: 'Slow',
      tone: 'rose',
      summary: `${responseRate}% worked`,
    }
  }

  return {
    id: assistant.id,
    name: assistant.name,
    username: assistant.username,
    active: assistant.isActive,
    lastActivityAt: assistant.lastActivityAt,
    total,
    responded,
    untouched,
    responseRate,
    responseScore,
    overallScore,
    fast,
    onTime,
    lateResponded,
    unrespondedLate,
    waiting,
    lateTotal,
    avgResponseMinutes,
    fastestMinutes,
    slowestMinutes,
    avgResponseText,
    responseVerdict,
    workVerdict,
    updatesCount,
    followUps,
    overdue,
    pipeline,
    progressed,
    closed,
    closeRate,
    progress: statuses.filter((status) => statusCounts[status] > 0).map((status) => `${status}: ${statusCounts[status]}`).join(' · ') || 'No assigned leads',
  }
}
