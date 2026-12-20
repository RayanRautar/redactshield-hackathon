'use client'

import { FileText, Loader2, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'

interface ActionBarProps {
  fileName: string | null
  loading: boolean
  error: string | null
  onLoadSample: () => void
  onFile: (file: File) => void
  onClear: () => void
}

export function ActionBar({ fileName, loading, error, onLoadSample, onFile, onClear }: ActionBarProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  return (
    <section
      aria-label="Document actions"
      className="flex flex-col gap-3 border-b border-border px-4 py-3 md:flex-row md:items-stretch md:px-6"
    >
      <button
        type="button"
        onClick={onLoadSample}
        className="flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <FileText className="size-4" aria-hidden="true" />
        Load Sample Medical/HR Text
      </button>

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
        className={`flex flex-1 cursor-pointer items-center gap-3 rounded-md border border-dashed px-4 py-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
          dragging ? 'border-primary bg-primary/10' : 'border-input bg-muted hover:border-primary/60'
        }`}
      >
        {loading ? (
          <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
        ) : (
          <Upload className="size-4 shrink-0 text-primary" aria-hidden="true" />
        )}
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">
            {loading ? 'Extracting text locally…' : fileName ? fileName : 'Drop a file or click to browse'}
          </span>
          <span className={`truncate text-xs ${error ? 'text-destructive' : 'text-muted-foreground'}`}>
            {error ?? 'Supports .txt and .pdf — parsed in-browser, never uploaded'}
          </span>
        </span>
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

      <button
        type="button"
        onClick={onClear}
        className="flex items-center justify-center gap-2 rounded-md border border-destructive/50 px-4 py-2.5 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destructive"
      >
        <Trash2 className="size-4" aria-hidden="true" />
        Clear Session (Wipe Memory)
      </button>
    </section>
  )
}
