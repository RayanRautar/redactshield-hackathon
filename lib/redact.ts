export type Category = 'name' | 'email' | 'phone' | 'govId' | 'address' | 'custom'

export type RedactionStyle = 'block' | 'label' | 'synthetic'

export interface Entity {
  id: string
  start: number
  end: number
  value: string
  category: Category
  source: 'pattern' | 'context' | 'keyword'
}

export const CATEGORY_META: Record<
  Category,
  { label: string; tag: string; color: string }
> = {
  name: { label: 'Names', tag: 'NAME', color: 'var(--cat-name)' },
  email: { label: 'Emails', tag: 'EMAIL', color: 'var(--cat-email)' },
  phone: { label: 'Phone Numbers', tag: 'PHONE', color: 'var(--cat-phone)' },
  govId: { label: 'Gov IDs', tag: 'GOV-ID', color: 'var(--cat-gov)' },
  address: { label: 'Addresses', tag: 'ADDRESS', color: 'var(--cat-address)' },
  custom: { label: 'Custom', tag: 'KEYWORD', color: 'var(--cat-custom)' },
}

export const FILTER_CATEGORIES: Category[] = ['name', 'email', 'phone', 'govId', 'address']

export const VALID_CATEGORIES: ReadonlySet<Category> = new Set([
  'name',
  'email',
  'phone',
  'govId',
  'address',
  'custom',
])

const PRIORITY: Record<Category, number> = {
  custom: 6,
  email: 5,
  govId: 4,
  phone: 3,
  address: 2,
  name: 1,
}

const NAME_TOKEN = String.raw`[A-Z][a-z]*(?:['’\-][A-Z][a-z]+)?`
const FULL_NAME = String.raw`${NAME_TOKEN}(?:[ \t]+${NAME_TOKEN}){1,2}`
const NAME_1_TO_3 = String.raw`${NAME_TOKEN}(?:[ \t]+${NAME_TOKEN}){0,2}`

const caseless = (word: string) =>
  word
    .split(' ')
    .map((w) => `[${w[0].toUpperCase()}${w[0].toLowerCase()}]${w.slice(1)}`)
    .join('[ \\t]+')

interface Rule {
  category: Category
  regex: RegExp
  group?: number
  source: Entity['source']
}

const BASE_RULES: Rule[] = [
  {
    category: 'email',
    regex: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    source: 'pattern',
  },
  // Aadhaar (12 digits, first digit 2-9)
  { category: 'govId', regex: /\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b/g, source: 'pattern' },
  // Indian PAN
  { category: 'govId', regex: /\b[A-Z]{5}\d{4}[A-Z]\b/g, source: 'pattern' },
  // Passport (letter + 7 digits)
  { category: 'govId', regex: /\b[A-Z]\d{7}\b/g, source: 'pattern' },
  // US SSN
  { category: 'govId', regex: /\b\d{3}-\d{2}-\d{4}\b/g, source: 'pattern' },
  // UK National Insurance
  { category: 'govId', regex: /\b[A-Z]{2}[ ]?\d{2}[ ]?\d{2}[ ]?\d{2}[ ]?[A-D]\b/g, source: 'pattern' },
  // International phone with country code
  {
    category: 'phone',
    regex: /\+\d{1,3}[ -]?(?:\(\d{1,4}\)[ -]?)?\d{2,5}(?:[ -]?\d{2,5}){1,3}/g,
    source: 'pattern',
  },
  // Indian mobile without code
  { category: 'phone', regex: /\b[6-9]\d{4}[ -]?\d{5}\b/g, source: 'pattern' },
  // US local
  { category: 'phone', regex: /\(\d{3}\)[ ]?\d{3}-\d{4}/g, source: 'pattern' },
  // Labelled address lines
  {
    category: 'address',
    regex: /(?:Residential|Permanent|Home|Mailing|Current)?[ \t]*Address[ \t]*:[ \t]*([^\n]+)/g,
    group: 1,
    source: 'pattern',
  },
  // Street addresses with optional city / postal code
  {
    category: 'address',
    regex: new RegExp(
      String.raw`\b\d{1,5}[A-Z]?[ \t]+(?:[A-Z][a-z]+[ \t]+){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Marg|Nagar|Boulevard|Blvd|Drive|Way|Place)\b(?:,[ \t]*[A-Z][A-Za-z]+(?:[ \t]+[A-Z][A-Za-z]+)*)*(?:,?[ \t]*(?:[A-Z]{2}[ \t]+\d{5}|\d{5,6}|[A-Z]{1,2}\d[A-Z\d]?[ \t]+\d[A-Z]{2}))?`,
      'g',
    ),
    source: 'pattern',
  },
  // Honorific + name
  {
    category: 'name',
    regex: new RegExp(String.raw`\b(?:Mr|Mrs|Ms|Miss|Dr|Prof|Shri|Smt)\.?[ \t]+(${NAME_1_TO_3})`, 'g'),
    group: 1,
    source: 'pattern',
  },
  // Labelled name fields
  {
    category: 'name',
    regex: new RegExp(
      String.raw`(?:${['Employee Name', 'Patient Name', 'Full Name', 'Name', 'Prepared by', 'Reported by', 'Contact Person', 'Candidate'].map(caseless).join('|')})[ \t]*:[ \t]*(${FULL_NAME})`,
      'g',
    ),
    group: 1,
    source: 'pattern',
  },
]

const CONTEXT_RULES: Rule[] = [
  {
    category: 'name',
    regex: new RegExp(
      String.raw`(?:${['manager', 'approved by', 'coverage by', 'reference', 'referred by', 'spoke with', 'signed by', 'escalated to', 'reviewed by', 'colleague', 'supervisor', 'witness'].map(caseless).join('|')})[,:]?[ \t]+(${FULL_NAME})`,
      'g',
    ),
    group: 1,
    source: 'context',
  },
]

function runRule(text: string, rule: Rule, out: Entity[]) {
  rule.regex.lastIndex = 0
  for (const match of text.matchAll(rule.regex)) {
    const full = match[0]
    const value = rule.group ? match[rule.group] : full
    if (!value || match.index === undefined) continue
    const offset = rule.group ? full.indexOf(value) : 0
    const start = match.index + offset
    const trimmed = value.replace(/[\s.,;]+$/, '')
    if (trimmed.length < 2) continue
    out.push({
      id: '',
      start,
      end: start + trimmed.length,
      value: trimmed,
      category: rule.category,
      source: rule.source,
    })
  }
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const NAME_STOPWORDS = new Set(['The', 'Her', 'His', 'She', 'They', 'This', 'Date', 'Ref'])

function resolveOverlaps(candidates: Entity[]): Entity[] {
  const sorted = [...candidates].sort(
    (a, b) =>
      PRIORITY[b.category] - PRIORITY[a.category] ||
      b.end - b.start - (a.end - a.start) ||
      a.start - b.start,
  )
  const accepted: Entity[] = []
  for (const c of sorted) {
    if (accepted.some((a) => c.start < a.end && a.start < c.end)) continue
    accepted.push(c)
  }
  return accepted
    .sort((a, b) => a.start - b.start)
    .map((e) => ({ ...e, id: `${e.category}-${e.start}-${e.end}` }))
}

export function detectEntities(
  text: string,
  options: { contextScan: boolean; keywords: string[] },
): Entity[] {
  if (!text) return []
  const candidates: Entity[] = []
  for (const rule of BASE_RULES) runRule(text, rule, candidates)

  for (const keyword of options.keywords) {
    const regex = new RegExp(`\\b${escapeRegex(keyword)}\\b`, 'gi')
    for (const m of text.matchAll(regex)) {
      if (m.index === undefined) continue
      candidates.push({
        id: '',
        start: m.index,
        end: m.index + m[0].length,
        value: m[0],
        category: 'custom',
        source: 'keyword',
      })
    }
  }

  if (options.contextScan) {
    for (const rule of CONTEXT_RULES) runRule(text, rule, candidates)

    // Propagate known name tokens to standalone mentions ("Priya has requested…")
    const tokens = new Set<string>()
    for (const c of candidates) {
      if (c.category !== 'name') continue
      for (const t of c.value.split(/[ \t]+/)) {
        if (t.length >= 3 && !NAME_STOPWORDS.has(t)) tokens.add(t)
      }
    }
    for (const token of tokens) {
      const regex = new RegExp(`\\b${escapeRegex(token)}\\b`, 'g')
      for (const m of text.matchAll(regex)) {
        if (m.index === undefined) continue
        candidates.push({
          id: '',
          start: m.index,
          end: m.index + token.length,
          value: token,
          category: 'name',
          source: 'context',
        })
      }
    }
  }

  return resolveOverlaps(candidates)
}

export function mergeEntities(localEntities: Entity[], extraEntities: Entity[]): Entity[] {
  if (extraEntities.length === 0) return localEntities
  const accepted: Entity[] = [...localEntities]
  const sortedExtra = [...extraEntities].sort(
    (a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start,
  )
  for (const c of sortedExtra) {
    if (c.end <= c.start) continue
    if (accepted.some((a) => c.start < a.end && a.start < c.end)) continue
    accepted.push(c)
  }
  return accepted
    .sort((a, b) => a.start - b.start)
    .map((e) => ({ ...e, id: `${e.category}-${e.start}-${e.end}` }))
}

const SYNTHETIC_NAMES = [
  'Alex Morgan',
  'Jordan Patel',
  'Sam Fernandes',
  'Taylor Chen',
  'Riya Kapoor',
  'Casey Nair',
  'Morgan Bose',
  'Jamie Rao',
  'Avery Singh',
  'Robin Das',
]
const SYNTHETIC_ADDRESSES = [
  '100 Placeholder Avenue, Sample City 000001',
  '42 Example Road, Testville 000002',
  '7 Fictional Lane, Mockpur 000003',
  '19 Demo Street, Nulltown 000004',
]

function syntheticFor(entity: Entity, index: number): string {
  const n = index + 1
  switch (entity.category) {
    case 'name': {
      const wordCount = entity.value.split(/\s+/).length
      const fake = SYNTHETIC_NAMES[index % SYNTHETIC_NAMES.length]
      return wordCount === 1 ? fake.split(' ')[0] : fake
    }
    case 'email':
      return `user${n}@example.org`
    case 'phone':
      return entity.value.startsWith('+')
        ? `+00 00000 ${String(10000 + n).slice(-5)}`
        : `00000 ${String(10000 + n).slice(-5)}`
    case 'govId':
      return entity.value.replace(/[A-Z]/g, 'X').replace(/\d/g, '0')
    case 'address':
      return SYNTHETIC_ADDRESSES[index % SYNTHETIC_ADDRESSES.length]
    case 'custom':
      return `[TERM-${n}]`
  }
}

export interface OutputSegment {
  text: string
  entity?: Entity
}

export function buildRedaction(
  text: string,
  entities: Entity[],
  style: RedactionStyle,
): { segments: OutputSegment[]; clean: string } {
  const syntheticMap = new Map<string, string>()
  const counters: Partial<Record<Category, number>> = {}

  const replace = (entity: Entity) => {
    if (style === 'block') return '█'.repeat(Math.max(4, Math.min(entity.value.length, 18)))
    if (style === 'label') return `[REDACTED:${CATEGORY_META[entity.category].tag}]`

    // Keep first-name mentions consistent with their full-name replacement
    const key = `${entity.category}:${entity.value.toLowerCase()}`
    const existing = syntheticMap.get(key)
    if (existing) return existing
    if (entity.category === 'name' && !entity.value.includes(' ')) {
      for (const [k, v] of syntheticMap) {
        if (k.startsWith('name:') && k.slice(5).split(' ').includes(entity.value.toLowerCase())) {
          const short = v.split(' ')[0]
          syntheticMap.set(key, short)
          return short
        }
      }
    }
    const idx = counters[entity.category] ?? 0
    counters[entity.category] = idx + 1
    const value = syntheticFor(entity, idx)
    syntheticMap.set(key, value)
    return value
  }

  const segments: OutputSegment[] = []
  let cursor = 0
  for (const entity of entities) {
    if (entity.start > cursor) segments.push({ text: text.slice(cursor, entity.start) })
    segments.push({ text: replace(entity), entity })
    cursor = entity.end
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) })

  return { segments, clean: segments.map((s) => s.text).join('') }
}
