'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  buildRedaction,
  detectEntities,
  FILTER_CATEGORIES,
  mergeEntities,
  VALID_CATEGORIES,
  type Category,
  type Entity,
  type RedactionStyle,
} from '@/lib/redact'
import { extractTextFromFile } from '@/lib/extract-text'
import { SAMPLE_FILE_NAME, SAMPLE_TEXT } from '@/lib/sample'
import { ActionBar } from './action-bar'
import { AppHeader } from './app-header'
import { AuditFooter, type AiScanStatus } from './audit-footer'
import { ControlStrip } from './control-strip'
import { OutputPane } from './output-pane'
import { SourcePane } from './source-pane'

const MAX_FILE_BYTES = 10 * 1024 * 1024
const SAMPLE_KEYWORDS = ['NVX-20931', 'Type 2 diabetes']
const AI_SCAN_DEBOUNCE_MS = 500

function sanitizeAiEntities(raw: unknown, text: string): Entity[] {
  if (!Array.isArray(raw)) return []
  const valid: Entity[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const e = item as Partial<Entity>
    if (
      typeof e.start !== 'number' ||
      typeof e.end !== 'number' ||
      typeof e.value !== 'string' ||
      typeof e.category !== 'string' ||
      !Number.isInteger(e.start) ||
      !Number.isInteger(e.end) ||
      e.start < 0 ||
      e.end <= e.start ||
      e.end > text.length ||
      !VALID_CATEGORIES.has(e.category as Category)
    ) {
      continue
    }
    const slice = text.slice(e.start, e.end)
    if (slice !== e.value) continue
    valid.push({
      id: `${e.category}-${e.start}-${e.end}`,
      start: e.start,
      end: e.end,
      value: slice,
      category: e.category as Category,
      source: 'context',
    })
  }
  return valid
}

interface AiScanResult {
  text: string
  entities: Entity[]
}

export function RedactShieldApp() {
  const [text, setText] = useState(SAMPLE_TEXT)
  const [fileName, setFileName] = useState<string | null>(SAMPLE_FILE_NAME)
  const [contextScan, setContextScan] = useState(false)
  const [enabled, setEnabled] = useState<Set<Category>>(() => new Set(FILTER_CATEGORIES))
  const [style, setStyle] = useState<RedactionStyle>('label')
  const [keywords, setKeywords] = useState<string[]>(SAMPLE_KEYWORDS)
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set())
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [aiScanResult, setAiScanResult] = useState<AiScanResult | null>(null)
  const [aiStatus, setAiStatus] = useState<AiScanStatus>('local')
  const [aiFallbackReason, setAiFallbackReason] = useState<string | null>(null)
  const [aiModel, setAiModel] = useState<string | null>(null)
  const [transmittedBytes, setTransmittedBytes] = useState(0)
  const prevContextScanRef = useRef(contextScan)

  const localEntities = useMemo(
    () => detectEntities(text, { contextScan, keywords }),
    [text, contextScan, keywords],
  )

  const localRangesRef = useRef<{ start: number; end: number }[]>([])
  localRangesRef.current = localEntities.map((e) => ({ start: e.start, end: e.end }))

  useEffect(() => {
    const justEnabled = contextScan && !prevContextScanRef.current
    prevContextScanRef.current = contextScan

    if (!contextScan || !text.trim()) {
      setAiScanResult(null)
      setAiStatus('local')
      setAiFallbackReason(null)
      setAiModel(null)
      setTransmittedBytes(0)
      return
    }

    const controller = new AbortController()
    const delay = justEnabled ? 0 : AI_SCAN_DEBOUNCE_MS
    setAiStatus('scanning')
    setAiFallbackReason(null)

    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/context-scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            existingRanges: localRangesRef.current,
          }),
          signal: controller.signal,
        })

        let data: { entities?: unknown; fallback?: boolean; reason?: string; model?: string } = {}
        try {
          data = (await res.json()) as {
            entities?: unknown
            fallback?: boolean
            reason?: string
            model?: string
          }
        } catch {
          // Non-JSON response triggers fallback below
        }

        if (controller.signal.aborted) return

        if (!res.ok || data.fallback) {
          setAiScanResult(null)
          setAiStatus('fallback')
          setAiFallbackReason(typeof data.reason === 'string' ? data.reason : 'offline')
          setAiModel(null)
          setTransmittedBytes(0)
          return
        }

        const sanitized = sanitizeAiEntities(data.entities, text)
        setAiScanResult({ text, entities: sanitized })
        setAiStatus('active')
        setAiFallbackReason(null)
        setAiModel(typeof data.model === 'string' ? data.model : null)
        setTransmittedBytes(new TextEncoder().encode(text).byteLength)
      } catch (err) {
        if (controller.signal.aborted) return
        if (err instanceof Error && err.name === 'AbortError') return
        setAiScanResult(null)
        setAiStatus('fallback')
        setAiFallbackReason('offline')
        setAiModel(null)
        setTransmittedBytes(0)
      }
    }, delay)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [contextScan, text])

  const result = useMemo(() => {
    const t0 = performance.now()
    const aiEntities =
      contextScan && aiScanResult && aiScanResult.text === text ? aiScanResult.entities : []
    const entities = mergeEntities(localEntities, aiEntities)
    const active = entities.filter(
      (e) => (e.category === 'custom' || enabled.has(e.category)) && !excluded.has(e.id),
    )
    const { segments, clean } = buildRedaction(text, active, style)
    const ms = performance.now() - t0

    const counts = { name: 0, email: 0, phone: 0, govId: 0, address: 0, custom: 0 } as Record<
      Category,
      number
    >
    for (const e of entities) counts[e.category]++
    return { entities, active, segments, clean, ms, counts }
  }, [text, contextScan, localEntities, aiScanResult, enabled, excluded, style])

  const loadText = (value: string, name: string | null) => {
    setText(value)
    setFileName(name)
    setExcluded(new Set())
    setEditing(false)
    setError(null)
  }

  const handleFile = async (file: File) => {
    const lower = file.name.toLowerCase()
    if (!lower.endsWith('.txt') && !lower.endsWith('.pdf')) {
      setError('Unsupported file type — use .txt or .pdf')
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('File exceeds the 10 MB local processing limit')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const extracted = await extractTextFromFile(file)
      if (!extracted.trim()) {
        setError('No selectable text found (scanned PDFs need OCR)')
      } else {
        loadText(extracted.replace(/\r\n/g, '\n'), file.name)
        setKeywords([])
      }
    } catch {
      setError('Could not read this file locally')
    } finally {
      setLoading(false)
    }
  }

  const clearSession = () => {
    setText('')
    setFileName(null)
    setKeywords([])
    setExcluded(new Set())
    setEditing(false)
    setError(null)
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader
        contextScan={contextScan}
        onContextScanChange={setContextScan}
        aiStatus={aiStatus}
        aiFallbackReason={aiFallbackReason}
        aiModel={aiModel}
      />

      <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-6 px-4 py-4 md:px-8 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-4">
          <ActionBar
            fileName={fileName}
            loading={loading}
            error={error}
            onLoadSample={() => {
              loadText(SAMPLE_TEXT, SAMPLE_FILE_NAME)
              setKeywords(SAMPLE_KEYWORDS)
            }}
            onFile={handleFile}
            onClear={clearSession}
          />
          <ControlStrip
            counts={result.counts}
            enabled={enabled}
            onToggleCategory={(category) =>
              setEnabled((prev) => {
                const next = new Set(prev)
                if (next.has(category)) next.delete(category)
                else next.add(category)
                return next
              })
            }
            style={style}
            onStyleChange={setStyle}
            keywords={keywords}
            onAddKeyword={(k) =>
              setKeywords((prev) =>
                prev.some((p) => p.toLowerCase() === k.toLowerCase()) ? prev : [...prev, k],
              )
            }
            onRemoveKeyword={(k) => setKeywords((prev) => prev.filter((p) => p !== k))}
          />
        </div>

        <div className="sky-dotted-panel flex flex-col gap-4 rounded-2xl p-4 md:p-5 lg:col-span-8">
          <div className="grid flex-1 grid-cols-1 gap-4 xl:grid-cols-2">
            <SourcePane
              text={text}
              entities={result.entities}
              enabled={enabled}
              excluded={excluded}
              editing={editing}
              aiScanning={aiStatus === 'scanning'}
              onEditingChange={setEditing}
              onTextChange={(value) => {
                setText(value)
                setExcluded(new Set())
              }}
              onToggleEntity={(id) =>
                setExcluded((prev) => {
                  const next = new Set(prev)
                  if (next.has(id)) next.delete(id)
                  else next.add(id)
                  return next
                })
              }
              onLoadSample={() => {
                loadText(SAMPLE_TEXT, SAMPLE_FILE_NAME)
                setKeywords(SAMPLE_KEYWORDS)
              }}
            />
            <OutputPane
              segments={result.segments}
              clean={result.clean}
              fileName={fileName}
              aiActive={aiStatus === 'active'}
              transmittedBytes={transmittedBytes}
            />
          </div>
        </div>
      </main>

      <AuditFooter
        masked={result.active.length}
        detected={result.entities.length}
        ms={result.ms}
        characters={text.length}
        aiStatus={aiStatus}
        aiFallbackReason={aiFallbackReason}
        transmittedBytes={transmittedBytes}
      />
    </div>
  )
}

