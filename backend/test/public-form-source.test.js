const test = require('node:test')
const assert = require('node:assert/strict')
const { publicFormSource } = require('../src/modules/leads/lead.controller')

test('landing page leads are labelled by the ad that brought them', () => {
  assert.equal(publicFormSource({ utm_source: 'facebook' }), 'Facebook Ads Funnel')
  assert.equal(publicFormSource({ utm_source: 'ig' }), 'Facebook Ads Funnel')
  assert.equal(publicFormSource({ fbclid: 'abc' }), 'Facebook Ads Funnel')
  assert.equal(publicFormSource({ gclid: 'x' }), 'Google Ads Funnel')
  assert.equal(publicFormSource({ utm_source: 'newsletter' }), 'Landing Page (newsletter)')
  assert.equal(publicFormSource({ utm_source: '<b>x</b>' }), 'Landing Page (bxb)')
  assert.equal(publicFormSource({}), 'Public CRM Form')
})
