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

function recordAppVersion(userId, header) {
  const sent = String(header || '').trim()
  const version = scriptPattern.test(sent) ? sent.match(scriptPattern)[0] : sent === 'dev' ? 'dev' : 'old'
  const previous = lastWrites.get(String(userId))
  const now = Date.now()
  if (previous && previous.version === version && now - previous.at < WRITE_EVERY) return
  lastWrites.set(String(userId), { version, at: now })
  User.updateOne({ _id: userId }, { $set: { appVersion: version, appSeenAt: new Date(now) } }, { timestamps: false })
    .catch((error) => console.error('App version record failed:', error.message))
}

module.exports = { currentAppVersion, recordAppVersion }
