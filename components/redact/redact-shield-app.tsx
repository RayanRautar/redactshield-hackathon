'use client'

import { useMemo, useState } from 'react'
import {
  buildRedaction,
  detectEntities,
  FILTER_CATEGORIES,
  type Category,
  type RedactionStyle,
} from '@/lib/redact'
import { extractTextFromFile } from '@/lib/extract-text'
import { SAMPLE_FILE_NAME, SAMPLE_TEXT } from '@/lib/sample'
import { ActionBar } from './action-bar'
import { AppHeader } from './app-header'
import { AuditFooter } from './audit-footer'
import { ControlStrip } from './control-strip'
import { OutputPane } from './output-pane'
import { SourcePane } from './source-pane'

const MAX_FILE_BYTES = 10 * 1024 * 1024
const SAMPLE_KEYWORDS = ['NVX-20931', 'Type 2 diabetes']

export function RedactShieldApp() {
  const [text, setText] = useState(SAMPLE_TEXT)
  const [fileName, setFileName] = useState<string | null>(SAMPLE_FILE_NAME)
  const [contextScan, setContextScan] = useState(true)
  const [enabled, setEnabled] = useState<Set<Category>>(() => new Set(FILTER_CATEGORIES))
  const [style, setStyle] = useState<RedactionStyle>('label')
  const [keywords, setKeywords] = useState<string[]>(SAMPLE_KEYWORDS)
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set())
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const result = useMemo(() => {
    const t0 = performance.now()
    const entities = detectEntities(text, { contextScan, keywords })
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
  }, [text, contextScan, keywords, enabled, excluded, style])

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
      <AppHeader contextScan={contextScan} onContextScanChange={setContextScan} />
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

      <main className="grid flex-1 grid-cols-1 gap-4 p-4 md:p-6 lg:grid-cols-2">
        <SourcePane
          text={text}
          entities={result.entities}
          enabled={enabled}
          excluded={excluded}
          editing={editing}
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
        <OutputPane segments={result.segments} clean={result.clean} fileName={fileName} />
      </main>

      <AuditFooter
        masked={result.active.length}
        detected={result.entities.length}
        ms={result.ms}
        characters={text.length}
      />
    </div>
  )
}
