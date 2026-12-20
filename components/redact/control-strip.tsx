'use client'

import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import {
  CATEGORY_META,
  FILTER_CATEGORIES,
  type Category,
  type RedactionStyle,
} from '@/lib/redact'

const STYLES: { value: RedactionStyle; label: string }[] = [
  { value: 'block', label: 'Block [████]' },
  { value: 'label', label: 'Label [REDACTED]' },
  { value: 'synthetic', label: 'Synthetic Mask' },
]

interface ControlStripProps {
  counts: Record<Category, number>
  enabled: Set<Category>
  onToggleCategory: (category: Category) => void
  style: RedactionStyle
  onStyleChange: (style: RedactionStyle) => void
  keywords: string[]
  onAddKeyword: (keyword: string) => void
  onRemoveKeyword: (keyword: string) => void
}

export function ControlStrip({
  counts,
  enabled,
  onToggleCategory,
  style,
  onStyleChange,
  keywords,
  onAddKeyword,
  onRemoveKeyword,
}: ControlStripProps) {
  const [draft, setDraft] = useState('')

  const submit = () => {
    const value = draft.trim()
    if (!value) return
    onAddKeyword(value)
    setDraft('')
  }

  return (
    <section
      aria-label="Redaction controls"
      className="flex flex-col gap-3 border-b border-border bg-card px-4 py-3 md:px-6"
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Entity categories">
        {FILTER_CATEGORIES.map((category) => {
          const meta = CATEGORY_META[category]
          const on = enabled.has(category)
          return (
            <button
              key={category}
              type="button"
              aria-pressed={on}
              onClick={() => onToggleCategory(category)}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                on ? 'border-input bg-secondary text-foreground' : 'border-border text-muted-foreground line-through'
              }`}
            >
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: on ? meta.color : 'var(--muted-foreground)' }}
                aria-hidden="true"
              />
              {meta.label}
              <span
                className="rounded-full bg-background px-1.5 py-0.5 font-mono text-[11px] tabular-nums no-underline"
                style={{ color: on ? meta.color : undefined }}
              >
                {counts[category]}
              </span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div
          role="radiogroup"
          aria-label="Redaction style"
          className="flex rounded-md border border-input bg-background p-0.5"
        >
          {STYLES.map((s) => (
            <button
              key={s.value}
              type="button"
              role="radio"
              aria-checked={style === s.value}
              onClick={() => onStyleChange(s.value)}
              className={`flex-1 whitespace-nowrap rounded px-2 py-1.5 sm:px-3 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-ring sm:text-xs ${
                style === s.value
                  ? 'bg-primary font-semibold text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <label htmlFor="custom-keyword" className="sr-only">
            Custom keyword
          </label>
          <input
            id="custom-keyword"
            value={draft}
            maxLength={80}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault()
            }}
            placeholder="Custom keyword…"
            className="h-8 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none md:w-44"
          />
          <button
            type="submit"
            className="flex h-8 items-center gap-1 rounded-md bg-secondary px-3 text-sm font-medium transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Plus className="size-4" aria-hidden="true" />
            Add
          </button>
        </form>
      </div>
      </div>

      {keywords.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Custom keywords</span>
          <ul className="flex flex-wrap gap-1.5" aria-label="Custom keywords">
            {keywords.map((k) => (
              <KeywordChip key={k} keyword={k} count={counts.custom} onRemove={onRemoveKeyword} />
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

export function KeywordChip({
  keyword,
  onRemove,
}: {
  keyword: string
  count?: number
  onRemove: (k: string) => void
}) {
  return (
    <li className="flex items-center gap-1 rounded-full border border-cat-custom/40 bg-cat-custom/10 py-0.5 pl-2.5 pr-1 font-mono text-xs text-cat-custom">
      {keyword}
      <button
        type="button"
        onClick={() => onRemove(keyword)}
        aria-label={`Remove keyword ${keyword}`}
        className="rounded-full p-0.5 hover:bg-cat-custom/20"
      >
        <X className="size-3" aria-hidden="true" />
      </button>
    </li>
  )
}
