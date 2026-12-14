const fs = require('fs')
const path = require('path')
const User = require('../models/User.model')

// Which app build each assistant is running. The browser sends the name of its
// main script (it changes on every deploy); a signed-in request without it comes
// from a build older than this tracking, so it is recorded as "old".

const scriptPattern = /\/assets\/index-[\w-]+\.js/
let deployedVersion
const lastWrites = new Map()
const WRITE_EVERY = 2 * 60 * 1000

function currentAppVersion() {
  if (deployedVersion !== undefined) return deployedVersion
  try {
    const html = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'frontend', 'dist', 'index.html'), 'utf8')
    deployedVersion = html.match(scriptPattern)?.[0] || ''
  } catch {
    deployedVersion = ''
  }
  return deployedVersion
}

function readVersion(header) {
  const sent = String(header || '').trim()
  return scriptPattern.test(sent) ? sent.match(scriptPattern)[0] : sent === 'dev' ? 'dev' : 'old'
}

// An outdated tab gets no data, so it shows no new leads until it is reloaded.
// Builds from before version tracking ("old") cannot reload themselves: they are
// refused at once. Newer builds reload on their own within a minute, so they get
// a grace period after a deploy and someone typing a note does not lose it.
const serverStartedAt = Date.now()
const UPDATE_GRACE = 20 * 60 * 1000

function isOutdatedVersion(header, { latest = currentAppVersion(), now = Date.now(), startedAt = serverStartedAt } = {}) {
  const version = readVersion(header)
  if (!latest || version === 'dev' || version === latest) return false
  if (version === 'old') return true
  return now - startedAt > UPDATE_GRACE
}

function recordAppVersion(userId, header) {
  const version = readVersion(header)
  const previous = lastWrites.get(String(userId))
  const now = Date.now()
  if (previous && previous.version === version && now - previous.at < WRITE_EVERY) return
  lastWrites.set(String(userId), { version, at: now })
  User.updateOne({ _id: userId }, { $set: { appVersion: version, appSeenAt: new Date(now) } }, { timestamps: false })
    .catch((error) => console.error('App version record failed:', error.message))
}

module.exports = { currentAppVersion, recordAppVersion, isOutdatedVersion }
