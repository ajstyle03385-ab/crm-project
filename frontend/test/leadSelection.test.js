import test from 'node:test'
import assert from 'node:assert/strict'
import { leadSelectionPage } from '../src/modules/leads/leadSelection.js'
import { filterExportLeads } from '../src/modules/leads/leadExport.js'

test('ten leads per page; select all is scoped to current page and resets with filters or arrivals', () => {
  const leads = Array.from({ length: 23 }, (_, id) => ({ id: String(id) }))
  const position = { key: 'all', page: 2 }
  const empty = { key: '', ids: [] }
  const result = leadSelectionPage(leads, 'all', position, empty)
  assert.equal(result.pages, 3)
  assert.deepEqual(result.pageLeads.map((lead) => lead.id), leads.slice(10, 20).map((lead) => lead.id))
  const selection = { key: result.selectionKey, ids: result.pageLeads.map((lead) => lead.id) }
  assert.equal(leadSelectionPage(leads, 'all', position, selection).selectedLeads.length, 10)
  assert.equal(leadSelectionPage(leads, 'all', { ...position, page: 3 }, selection).selectedLeads.length, 0)
  assert.equal(leadSelectionPage(leads, 'filtered', position, selection).page, 1)
  assert.equal(leadSelectionPage(leads, 'filtered', position, selection).selectedLeads.length, 0)
  assert.equal(leadSelectionPage([{ id: 'new' }, ...leads], 'all', position, selection).selectedLeads.length, 0)
  assert.equal(leadSelectionPage(leads.slice(0, 3), 'all', position, selection).page, 1)
  assert.equal(leadSelectionPage([], 'all', position, selection).selectedLeads.length, 0)
  assert.equal(leadSelectionPage(leads, 'all', position, { key: result.selectionKey, ids: ['10', '12'] }).selectedLeads.length, 2)
  const serverPage = leadSelectionPage(leads.slice(10, 20), 'all', null, selection, { page: 2, pages: 3 })
  assert.equal(serverPage.pageLeads.length, 10, 'a server page must not be sliced a second time')
  assert.equal(serverPage.selectedLeads.length, 10)
})

test('assistant date filters distinguish received, activity and scheduled follow-up dates', () => {
  const leads = [{ id: 'one', createdAt: '2026-09-01T20:00:00Z', updatedAt: '2026-09-20T20:00:00Z', followUpAt: '2026-09-28T20:00:00Z' }]
  const range = { from: '2026-09-29', to: '2026-09-29' }
  assert.equal(filterExportLeads(leads, range, 'Asia/Karachi', 'followUpAt').length, 1)
  assert.equal(filterExportLeads(leads, range, 'Asia/Karachi', 'createdAt').length, 0)
  assert.equal(filterExportLeads(leads, { from: '2026-09-21', to: '2026-09-21' }, 'Asia/Karachi', 'updatedAt').length, 1)
})
