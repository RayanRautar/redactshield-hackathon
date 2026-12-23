import assert from 'node:assert/strict'
import test from 'node:test'
import { compactMap, detectEntities, normalizeStructuredSlots } from '../lib/redact.ts'
import { detectEntitiesWithSpatialBoxes } from '../lib/spatial-pii.ts'

const detect = (text) => detectEntities(text, { contextScan: false, keywords: [] })
const valuesFor = (entities, category) => entities
  .filter((entity) => entity.category === category)
  .map((entity) => entity.value)

test('HR complaint detects role-linked names and contact details', () => {
  const text = 'I am reporting harassment by Mr. Arjun Mehta. Contact: arjun.mehta @ example . org, +91 9876543210.'
  const entities = detect(text)
  assert.ok(valuesFor(entities, 'name').some((value) => value.includes('Arjun Mehta')))
  assert.ok(valuesFor(entities, 'email').some((value) => value.replace(/\s+/gu, '') === 'arjun.mehta@example.org'))
  assert.ok(valuesFor(entities, 'phone').some((value) => value.includes('9876543210')))
})

test('medical report detects patient identity, numeric and spelled dates, and clinical content', () => {
  const text = 'Patient Name: HANISHA\nDOB: 14/09/2008\nDate of Admission: ELEVEN JULY TWO THOUSAND TWENTY FOUR\nDiagnosis: Type 2 diabetes\nABHA ID: 12345678901234'
  const entities = detect(text)
  assert.ok(valuesFor(entities, 'name').includes('HANISHA'))
  assert.ok(valuesFor(entities, 'dob').includes('14/09/2008'))
  assert.ok(valuesFor(entities, 'dob').some((value) => value.includes('ELEVEN JULY TWO THOUSAND TWENTY FOUR')))
  assert.ok(valuesFor(entities, 'medical').some((value) => value.includes('Type 2 diabetes')))
  assert.ok(valuesFor(entities, 'govId').includes('12345678901234'))
  assert.ok(!valuesFor(detect('DOB: 31/02/2025'), 'dob').length)
})

test('business invoice detects financial identifiers and rejects invalid dates', () => {
  const text = 'GSTIN: 27AAPFU0939F1ZV\nIFSC: HDFC0001234\nBank Account No: 123456789012\nInvoice Date: 31/02/2025'
  const entities = detect(text)
  assert.ok(valuesFor(entities, 'govId').includes('27AAPFU0939F1ZV'))
  assert.ok(valuesFor(entities, 'upi').includes('HDFC0001234'))
  assert.ok(valuesFor(entities, 'upi').includes('123456789012'))
  assert.ok(!valuesFor(entities, 'dob').some((value) => value.includes('31/02/2025')))
})

test('spatial form pairs OCR-split labels and values without redacting headers', () => {
  const text = 'LEAVING CERTIFICATE\nBOARD\n1. Full Name RAYAN MALIK 2. Religion MUSLIM\nDate of Birth 14/09/2008'
  const chunks = [
    ['LEAVING CERTIFICATE', 0, 10, 0, 150],
    ['BOARD', 20, 10, 0, 60],
    ['1. Full Name', 40, 10, 0, 100],
    ['RAYAN MALIK', 40, 110, 0, 90],
    ['2. Religion', 40, 220, 0, 80],
    ['MUSLIM', 40, 310, 0, 55],
    ['Date of Birth', 60, 10, 0, 100],
    ['14/09/2008', 60, 120, 0, 90],
  ]
  let cursor = 0
  const pixelBoxes = chunks.map(([value, y, x, _unused, width]) => {
    const start = text.indexOf(value, cursor)
    assert.notEqual(start, -1)
    cursor = start + value.length
    return { start, end: cursor, page: 1, x, y, width, height: 10, granularity: 'word' }
  })
  const entities = detectEntitiesWithSpatialBoxes(text, pixelBoxes, { contextScan: false, keywords: [] })
  assert.ok(entities.some((entity) => entity.category === 'name' && entity.value === 'RAYAN MALIK'))
  assert.ok(entities.some((entity) => entity.category === 'demographic' && entity.value === 'MUSLIM'))
  assert.ok(entities.some((entity) => entity.category === 'dob' && entity.value === '14/09/2008'))
  assert.ok(!entities.some((entity) => entity.value.includes('LEAVING CERTIFICATE') || entity.value === 'BOARD'))

  const mapped = compactMap('A \nB')
  assert.equal(mapped.compact, 'AB')
  assert.deepEqual(mapped.indexMap, [0, 3])
  assert.equal(normalizeStructuredSlots('OIl-SB'), '01158')
})
