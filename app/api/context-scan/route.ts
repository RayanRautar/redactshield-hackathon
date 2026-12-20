import { GoogleGenAI, Type, type Schema } from '@google/genai'
import { NextResponse } from 'next/server'
import {
  detectEntities,
  VALID_CATEGORIES,
  type Category,
  type Entity,
} from '@/lib/redact'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PRIMARY_MODEL = 'gemini-2.5-flash'
const COMPAT_FALLBACK_MODEL = 'gemini-3.5-flash-lite'
const MAX_TEXT_LENGTH = 200_000
const SCAN_TIMEOUT_MS = 20_000

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
}

interface RawModelEntity {
  value?: unknown
  category?: unknown
}

interface SpanRange {
  start: number
  end: number
}

const RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    entities: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          value: {
            type: Type.STRING,
            description:
              'Exact verbatim substring from the input text representing a sensitive contextual entity.',
          },
          category: {
            type: Type.STRING,
            enum: ['name', 'email', 'phone', 'govId', 'address', 'custom'],
            description:
              'Matching entity category: name, email, phone, govId, address, or custom (for medical conditions, salaries/compensation, confidential project names, employee/case IDs, or implicit identifiers).',
          },
        },
        required: ['value', 'category'],
      },
    },
  },
  required: ['entities'],
}

const SYSTEM_INSTRUCTION = [
  'You are a privacy redaction engine. Identify ONLY contextual sensitive entities in the provided document that standard regex rules typically miss.',
  'Focus on:',
  '- Medical conditions, diagnoses, treatments, medications, disabilities, or health status (category: "custom")',
  '- Salaries, bonuses, bank/account details, compensation figures, or confidential financials (category: "custom")',
  '- Confidential project codenames, internal reference/employee/case IDs, or trade secrets (category: "custom")',
  '- Implicit identifiers (e.g., exact sensitive workplace/hospital names tied to a person, unusual identifying roles, family relations naming people, unlabelled person names not preceded by honorifics or "Name:")',
  '- Any unlabelled person names (category: "name"), contact emails ("email"), phone numbers ("phone"), government IDs ("govId"), or physical addresses ("address") that pattern rules may miss.',
  'Rules:',
  '- Return exact verbatim substrings copied directly from the input text.',
  '- Do NOT paraphrase, alter casing, trim internal punctuation, or invent text.',
  '- Do NOT include generic document headings, common labels (like "Employee Name", "Department", "Date"), or broad multi-sentence paragraphs.',
  '- Keep spans tight and minimal (just the sensitive phrase itself).',
  '- Return an empty array if nothing contextual is found.',
].join('\n')

function isWordChar(ch: string | undefined): boolean {
  if (!ch) return false
  return /[A-Za-z0-9]/.test(ch)
}

function overlapsAny(start: number, end: number, ranges: SpanRange[]): boolean {
  return ranges.some((r) => start < r.end && r.start < end)
}

function normalizeRanges(raw: unknown, textLength: number): SpanRange[] {
  if (!Array.isArray(raw)) return []
  const ranges: SpanRange[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const start = (item as { start?: unknown }).start
    const end = (item as { end?: unknown }).end
    if (
      typeof start === 'number' &&
      typeof end === 'number' &&
      Number.isInteger(start) &&
      Number.isInteger(end) &&
      start >= 0 &&
      end > start &&
      end <= textLength
    ) {
      ranges.push({ start, end })
    }
  }
  return ranges
}

function locateEntities(
  text: string,
  rawEntities: RawModelEntity[],
  occupied: SpanRange[],
): Entity[] {
  const candidates: Entity[] = []
  const seenValues = new Set<string>()

  for (const item of rawEntities) {
    if (typeof item.value !== 'string' || typeof item.category !== 'string') continue
    const value = item.value.trim()
    const category = item.category as Category
    if (value.length < 2 || value.length > 200) continue
    if (!VALID_CATEGORIES.has(category)) continue

    const dedupeKey = `${category}:${value}`
    if (seenValues.has(dedupeKey)) continue
    seenValues.add(dedupeKey)

    const enforceBoundaries = value.length <= 4 || /^[A-Za-z0-9_-]+$/.test(value)
    let searchFrom = 0
    while (searchFrom < text.length) {
      const idx = text.indexOf(value, searchFrom)
      if (idx === -1) break
      const end = idx + value.length
      searchFrom = idx + Math.max(1, value.length)

      if (enforceBoundaries) {
        if (isWordChar(text[idx - 1]) || isWordChar(text[end])) continue
      }

      if (overlapsAny(idx, end, occupied)) continue

      candidates.push({
        id: `${category}-${idx}-${end}`,
        start: idx,
        end,
        value: text.slice(idx, end),
        category,
        source: 'context',
      })
    }
  }

  // Resolve overlaps among AI-returned spans (longest match first)
  candidates.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start)
  const accepted: Entity[] = []
  for (const c of candidates) {
    if (accepted.some((a) => c.start < a.end && a.start < c.end)) continue
    accepted.push(c)
  }

  return accepted.sort((a, b) => a.start - b.start)
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) {
    return NextResponse.json(
      { entities: [], fallback: true, reason: 'missing_api_key' },
      { status: 503, headers: NO_STORE_HEADERS },
    )
  }

  let body: { text?: unknown; existingRanges?: unknown }
  try {
    body = (await request.json()) as { text?: unknown; existingRanges?: unknown }
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body', fallback: true, reason: 'invalid_request' },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  if (typeof body.text !== 'string') {
    return NextResponse.json(
      { error: 'Request must include a text string', fallback: true, reason: 'invalid_request' },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  const text = body.text
  if (!text.trim()) {
    return NextResponse.json(
      { entities: [], fallback: false, model: PRIMARY_MODEL },
      { status: 200, headers: NO_STORE_HEADERS },
    )
  }

  if (text.length > MAX_TEXT_LENGTH) {
    return NextResponse.json(
      { error: 'Text exceeds context scan size limit', fallback: true, reason: 'payload_too_large' },
      { status: 413, headers: NO_STORE_HEADERS },
    )
  }

  // Filter out spans already caught by local regex rules and caller-provided ranges
  const regexRanges: SpanRange[] = detectEntities(text, {
    contextScan: false,
    keywords: [],
  }).map((e) => ({ start: e.start, end: e.end }))
  const occupied = [...regexRanges, ...normalizeRanges(body.existingRanges, text.length)]

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), SCAN_TIMEOUT_MS)

  try {
    const ai = new GoogleGenAI({ apiKey })
    const configuredModel = process.env.GEMINI_MODEL?.trim() || PRIMARY_MODEL
    const requestConfig = {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
      temperature: 0,
      abortSignal: controller.signal,
    }
    const prompt = `Analyze this text for missed contextual sensitive entities:\n\n${text}`

    let usedModel = configuredModel
    let response
    try {
      response = await ai.models.generateContent({
        model: usedModel,
        contents: prompt,
        config: requestConfig,
      })
    } catch (firstErr) {
      const status = (firstErr as { status?: unknown } | null)?.status
      if (status === 404 && usedModel !== COMPAT_FALLBACK_MODEL) {
        usedModel = COMPAT_FALLBACK_MODEL
        response = await ai.models.generateContent({
          model: usedModel,
          contents: prompt,
          config: requestConfig,
        })
      } else {
        throw firstErr
      }
    }

    const rawText = response.text?.trim()
    if (!rawText) {
      return NextResponse.json(
        { entities: [], fallback: false, model: usedModel },
        { status: 200, headers: NO_STORE_HEADERS },
      )
    }

    let parsed: { entities?: unknown }
    try {
      parsed = JSON.parse(rawText) as { entities?: unknown }
    } catch {
      return NextResponse.json(
        { entities: [], fallback: true, reason: 'invalid_model_output' },
        { status: 502, headers: NO_STORE_HEADERS },
      )
    }

    const rawEntities = Array.isArray(parsed.entities)
      ? (parsed.entities as RawModelEntity[])
      : []

    const entities = locateEntities(text, rawEntities, occupied)

    return NextResponse.json(
      { entities, fallback: false, model: usedModel },
      { status: 200, headers: NO_STORE_HEADERS },
    )
  } catch (err) {
    // Deliberately never log request text, entity values, or error payloads containing input
    const isAbort = err instanceof Error && err.name === 'AbortError'
    return NextResponse.json(
      {
        entities: [],
        fallback: true,
        reason: isAbort ? 'timeout' : 'upstream_error',
      },
      { status: 502, headers: NO_STORE_HEADERS },
    )
  } finally {
    clearTimeout(timeoutId)
  }
}
