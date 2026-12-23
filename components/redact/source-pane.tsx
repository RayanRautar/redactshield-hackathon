'use client'

import { FileSearch, Loader2, PencilLine, ScanEye } from 'lucide-react'
import { CATEGORY_META, type Category, type Entity } from '@/lib/redact'

interface SourcePaneProps {
  text: string
  entities: Entity[]
  enabled: Set<Category>
  excluded: Set<string>
  editing: boolean
  aiScanning?: boolean
  ocrWarning?: string | null
  ocrIndicator?: string | null
  emptyOcrNote?: string | null
  onEditingChange: (value: boolean) => void
  onTextChange: (value: string) => void
  onToggleEntity: (id: string) => void
  onLoadSample: () => void
}

export function SourcePane({
  text,
  entities,
  enabled,
  excluded,
  editing,
  aiScanning = false,
  ocrWarning = null,
  ocrIndicator = null,
  emptyOcrNote = null,
  onEditingChange,
  onTextChange,
  onToggleEntity,
  onLoadSample,
}: SourcePaneProps) {
  const pieces: React.ReactNode[] = []
  let cursor = 0
  for (const entity of entities) {
    if (entity.start > cursor) pieces.push(text.slice(cursor, entity.start))
    const meta = CATEGORY_META[entity.category]
    const active = enabled.has(entity.category) || entity.category === 'custom'
    const isExcluded = excluded.has(entity.id)
    if (!active) {
      pieces.push(<span key={entity.id}>{entity.value}</span>)
    } else {
      pieces.push(
        <span
          key={entity.id}
          role="button"
          tabIndex={0}
          onClick={() => onToggleEntity(entity.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onToggleEntity(entity.id)
            }
          }}
          aria-pressed={!isExcluded}
          aria-label={`${meta.tag}: ${entity.value}. ${isExcluded ? 'Kept visible — click to redact' : 'Will be redacted — click to keep visible'}`}
          title={`${meta.tag}${entity.source === 'context' ? ' · context scan' : ''} — click to ${isExcluded ? 'redact' : 'keep'}`}
          className={`cursor-pointer rounded-sm px-0.5 transition-opacity [box-decoration-break:clone] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring ${
            isExcluded ? 'line-through opacity-50' : 'hover:opacity-80'
          }`}
          style={{
            backgroundColor: isExcluded ? 'transparent' : `color-mix(in oklab, ${meta.color} 18%, transparent)`,
            boxShadow: `inset 0 -2px 0 ${meta.color}`,
            outline: entity.source === 'context' && !isExcluded ? `1px dashed ${meta.color}` : undefined,
          }}
        >
          {entity.value}
        </span>,
      )
    }
    cursor = entity.end
  }
  if (cursor < text.length) pieces.push(text.slice(cursor))

  return (
    <section aria-labelledby="source-title" className="flex min-h-0 flex-col rounded-lg border border-border bg-card">
      <div className="flex min-h-14 items-center justify-between gap-2 border-b border-border px-4 py-2">
        <div className="flex items-center gap-2.5">
          <h2 id="source-title" className="flex items-center gap-2 text-sm font-semibold">
            <ScanEye className="size-4 text-primary" aria-hidden="true" />
            Detected Sensitive Entities
          </h2>
          {aiScanning && (
            <span
              className="flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary"
              role="status"
              aria-live="polite"
            >
              <Loader2 className="size-3 animate-spin" aria-hidden="true" />
              AI scanning…
            </span>
          )}
        </div>
        {text && (
          <button
            type="button"
            onClick={() => onEditingChange(!editing)}
            aria-pressed={editing}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <PencilLine className="size-3.5" aria-hidden="true" />
            {editing ? 'Done editing' : 'Edit source'}
          </button>
        )}
      </div>

      {!text && !editing ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center">
          <FileSearch className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className={`max-w-xs text-pretty text-sm leading-relaxed ${emptyOcrNote ? 'font-semibold text-amber-900' : 'text-muted-foreground'}`}>
            {emptyOcrNote ?? 'Session memory is empty. Load the sample, drop a file, or paste text to begin scanning.'}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onLoadSample}
              className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Load sample
            </button>
            <button
              type="button"
              onClick={() => onEditingChange(true)}
              className="rounded-md border border-input px-3 py-1.5 text-sm hover:bg-secondary"
            >
              Paste text
            </button>
          </div>
        </div>
      ) : null}

      {editing ? (
        <>
          <label htmlFor="source-text" className="sr-only">
            Source document text
          </label>
          <textarea
            id="source-text"
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            autoFocus
            spellCheck={false}
            placeholder="Paste sensitive text here…"
            className="min-h-[420px] flex-1 resize-none bg-transparent p-4 font-mono text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-none"
          />
        </>
      ) : text ? (
        <div className="min-h-[420px] flex-1 overflow-auto whitespace-pre-wrap break-words p-4 font-mono text-sm leading-relaxed text-foreground/90 lg:max-h-[calc(100vh-22rem)]">
          {pieces}
        </div>
      ) : null}

      {text && !editing && (
        <div className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
          <p>Click any highlight to keep it visible. Dashed outlines mark expanded local-context findings.</p>
          {ocrIndicator && <p className="mt-1 font-medium">{ocrIndicator}</p>}
          {ocrWarning && <p className="mt-1 font-semibold text-amber-800">{ocrWarning}</p>}
        </div>
      )}
    </section>
  )
}
