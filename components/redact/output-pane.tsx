'use client'

import { Check, Copy, Download, LockKeyhole } from 'lucide-react'
import { useState } from 'react'
import { CATEGORY_META, type OutputSegment } from '@/lib/redact'

interface OutputPaneProps {
  segments: OutputSegment[]
  clean: string
  fileName: string | null
}

export function OutputPane({ segments, clean, fileName }: OutputPaneProps) {
  const [copied, setCopied] = useState(false)
  const disabled = clean.length === 0

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(clean)
    } catch {
      const el = document.createElement('textarea')
      el.value = clean
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      el.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const download = () => {
    const base = (fileName ?? 'document').replace(/\.(txt|pdf)$/i, '')
    const blob = new Blob([clean], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${base}.redacted.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section
      aria-labelledby="output-title"
      className="flex min-h-0 flex-col rounded-lg border border-primary/30 bg-card"
    >
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
        <h2 id="output-title" className="flex items-center gap-2 text-sm font-semibold">
          <LockKeyhole className="size-4 text-primary" aria-hidden="true" />
          Protected Output
        </h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={copy}
            disabled={disabled}
            className="flex items-center gap-1.5 rounded-md border border-input px-3 py-1.5 text-xs font-medium transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40"
          >
            {copied ? (
              <Check className="size-3.5 text-primary" aria-hidden="true" />
            ) : (
              <Copy className="size-3.5" aria-hidden="true" />
            )}
            {copied ? 'Copied' : 'Copy Clean Text'}
          </button>
          <button
            type="button"
            onClick={download}
            disabled={disabled}
            className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="size-3.5" aria-hidden="true" />
            Download Redacted File
          </button>
        </div>
      </div>

      {disabled ? (
        <div className="flex flex-1 items-center justify-center p-10 text-center">
          <p className="max-w-xs text-pretty text-sm leading-relaxed text-muted-foreground">
            The sanitized document will render here in real time as entities are detected.
          </p>
        </div>
      ) : (
        <div
          aria-live="polite"
          className="min-h-[420px] flex-1 overflow-auto whitespace-pre-wrap break-words p-4 font-mono text-sm leading-relaxed text-foreground/90 lg:max-h-[calc(100vh-22rem)]"
        >
          {segments.map((s, i) =>
            s.entity ? (
              <mark
                key={i}
                title={CATEGORY_META[s.entity.category].tag}
                className="rounded-sm bg-primary/15 px-0.5 text-primary"
              >
                {s.text}
              </mark>
            ) : (
              <span key={i}>{s.text}</span>
            ),
          )}
        </div>
      )}
      <span className="sr-only" aria-live="polite">
        {copied ? 'Clean text copied to clipboard' : ''}
      </span>
    </section>
  )
}
