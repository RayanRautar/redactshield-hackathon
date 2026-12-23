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
  { value: 'label', label: '[REDACTED]' },
  { value: 'synthetic', label: 'Synthetic' },
]

const CHIP_BG: Record<Category, string> = {
  name: 'bg-[#fef08a]',
  demographic: 'bg-[#c7d2fe]',
  email: 'bg-[#fecaca]',
  phone: 'bg-[#bfdbfe]',
  govId: 'bg-[#bbf7d0]',
  upi: 'bg-[#fed7aa]',
  address: 'bg-[#e9d5ff]',
  dob: 'bg-[#fbcfe8]',
  medical: 'bg-[#fda4af]',
  custom: 'bg-[#fed7aa]',
}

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
      aria-label="Step 2: Redaction rules"
      className="brutal-card flex flex-col gap-4 rounded-2xl bg-card p-5"
    >
      <div className="flex items-center gap-2.5">
        <span className="inline-flex h-7 items-center justify-center rounded-lg border-2 border-foreground bg-[#facc15] px-2.5 font-mono text-xs font-extrabold text-foreground">
          02
        </span>
        <h2 className="text-base font-extrabold tracking-tight text-foreground">
          What should disappear
        </h2>
      </div>

      <form
        className="flex items-center gap-2"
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
            if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) {
              e.preventDefault()
            }
          }}
          placeholder="A name, phrase, or number…"
          className="h-10 w-full min-w-0 rounded-xl border-2 border-foreground bg-card px-3.5 text-sm font-medium placeholder:text-muted-foreground focus-visible:bg-[#fefce8] focus-visible:outline-none"
        />
        <button
          type="submit"
          className="brutal-pill flex h-10 shrink-0 items-center gap-1 rounded-xl bg-foreground px-3.5 text-xs font-extrabold text-card hover:bg-primary hover:text-foreground"
        >
          <Plus className="size-4" aria-hidden="true" />
          Add
        </button>
      </form>

      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium text-muted-foreground">
          Toggle automatic privacy categories below:
        </p>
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
                className={`brutal-pill flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold text-foreground ${
                  on ? CHIP_BG[category] : 'bg-muted opacity-55 line-through'
                }`}
              >
                <span>{meta.label}</span>
                <span className="rounded-full border border-foreground bg-card px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums no-underline">
                  {counts[category]}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {keywords.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Custom Keywords ({counts.custom} matches)
          </span>
          <ul className="flex flex-wrap gap-1.5" aria-label="Custom keywords">
            {keywords.map((k) => (
              <KeywordChip key={k} keyword={k} onRemove={onRemoveKeyword} />
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-1.5 border-t-2 border-dashed border-foreground/20 pt-3">
        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          Replacement Style
        </span>
        <div
          role="radiogroup"
          aria-label="Redaction style"
          className="grid grid-cols-3 gap-1.5"
        >
          {STYLES.map((s) => (
            <button
              key={s.value}
              type="button"
              role="radio"
              aria-checked={style === s.value}
              onClick={() => onStyleChange(s.value)}
              className={`brutal-pill rounded-lg px-2 py-1.5 font-mono text-xs font-bold ${
                style === s.value ? 'bg-foreground text-card' : 'bg-card text-foreground'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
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
    <li className="brutal-pill flex items-center gap-1 rounded-full bg-[#fed7aa] py-0.5 pl-2.5 pr-1 font-mono text-xs font-bold text-foreground">
      {keyword}
      <button
        type="button"
        onClick={() => onRemove(keyword)}
        aria-label={`Remove keyword ${keyword}`}
        className="rounded-full p-0.5 hover:bg-foreground/15"
      >
        <X className="size-3" aria-hidden="true" />
      </button>
    </li>
  )
}
