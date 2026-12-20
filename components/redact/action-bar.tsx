'use client'

import { FileText, Loader2, Sparkles, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'

interface ActionBarProps {
  fileName: string | null
  loading: boolean
  error: string | null
  onLoadSample: () => void
  onFile: (file: File) => void
  onClear: () => void
}

export function ActionBar({
  fileName,
  loading,
  error,
  onLoadSample,
  onFile,
  onClear,
}: ActionBarProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  return (
    <section
      aria-label="Step 1: Document input"
      className="brutal-card flex flex-col gap-3.5 rounded-2xl bg-card p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 items-center justify-center rounded-lg border-2 border-foreground bg-primary px-2.5 font-mono text-xs font-extrabold text-foreground">
            01
          </span>
          <h2 className="text-base font-extrabold tracking-tight text-foreground">
            Drop your file
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onLoadSample}
            className="brutal-pill inline-flex items-center gap-1.5 rounded-full bg-[#fef3c7] px-3 py-1 text-xs font-bold text-foreground"
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            Sample
          </button>
          <button
            type="button"
            onClick={onClear}
            title="Clear session and wipe memory"
            className="brutal-pill inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-bold text-foreground hover:bg-[#fee2e2]"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Clear
          </button>
        </div>
      </div>

      <div
        role="button"
        tabIndex={0}
        aria-label="Upload a .txt or .pdf document"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            inputRef.current?.click()
          }
        }}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          const file = e.dataTransfer.files[0]
          if (file) onFile(file)
        }}
        className={`flex min-h-[136px] cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
          dragging
            ? 'border-foreground bg-[#fecdd3]/60'
            : 'border-primary bg-[#fff1f2]/70 hover:bg-[#ffe4e6]/80'
        }`}
      >
        {loading ? (
          <Loader2 className="size-6 animate-spin text-foreground" aria-hidden="true" />
        ) : (
          <Upload className="size-6 text-foreground" aria-hidden="true" />
        )}
        <p className="text-sm font-extrabold text-foreground">
          {loading ? 'Extracting text locally…' : 'Drop a file or click to choose'}
        </p>
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-foreground px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-card">
            PDF
          </span>
          <span className="rounded bg-foreground px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-card">
            TXT
          </span>
          <span className="rounded bg-foreground px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-card">
            PASTE
          </span>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".txt,.pdf,text/plain,application/pdf"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) onFile(file)
            e.target.value = ''
          }}
        />
      </div>

      <div className="flex items-center gap-1.5 text-xs">
        <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className={`truncate font-medium ${error ? 'font-bold text-destructive' : 'text-muted-foreground'}`}>
          {error ?? (fileName ? `Loaded: ${fileName}` : 'No file yet — parsed locally in browser')}
        </span>
      </div>
    </section>
  )
}
