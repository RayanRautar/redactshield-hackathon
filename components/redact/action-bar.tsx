'use client'

import { Download, FileText, Loader2, Sparkles, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'

export interface UploadQueueItem {
  id: string
  name: string
  status: 'processing' | 'ready' | 'error'
  warning: string | null
  selected?: boolean
  onSelect?: () => void
  onDownload?: () => void
}

interface ActionBarProps {
  fileName: string | null
  loading: boolean
  error: string | null
  queue: UploadQueueItem[]
  batchDownloading: boolean
  onLoadSample: () => void
  onFile: (files: File[]) => void
  onClear: () => void
  onDownloadAll: () => void
}

export function ActionBar({
  fileName,
  loading,
  error,
  queue,
  batchDownloading,
  onLoadSample,
  onFile,
  onClear,
  onDownloadAll,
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
            Drop your files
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
        aria-label="Upload up to 20 PDF, text, or image documents"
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
          const files = Array.from(e.dataTransfer.files)
          if (files.length) onFile(files)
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
          {loading ? 'Reading files locally…' : 'Drop files or click to choose'}
        </p>
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-foreground px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-card">
            PDF
          </span>
          <span className="rounded bg-foreground px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-card">
            TXT
          </span>
          <span className="rounded bg-foreground px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-card">
            PNG · JPG · WEBP
          </span>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".txt,.pdf,.png,.jpg,.jpeg,.webp,text/plain,application/pdf,image/png,image/jpeg,image/webp"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            if (files.length) onFile(files)
            e.target.value = ''
          }}
        />
      </div>

      {queue.length > 0 && (
        <div className="rounded-xl border-2 border-foreground bg-[#f7f3ea] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-extrabold uppercase tracking-wide text-foreground">
              Batch · {queue.length} files
            </p>
            <button
              type="button"
              onClick={onDownloadAll}
              disabled={batchDownloading || queue.some((item) => item.status === 'processing')}
              className="brutal-pill inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground disabled:opacity-50"
            >
              {batchDownloading ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
              Download All (ZIP)
            </button>
          </div>
          <ul className="max-h-40 space-y-1 overflow-auto">
            {queue.map((item) => (
              <li key={item.id} className="flex min-w-0 items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={item.onSelect}
                  aria-pressed={item.selected}
                  className={`min-w-0 flex-1 truncate text-left font-medium text-foreground hover:underline ${item.selected ? 'font-extrabold underline' : ''}`}
                >
                  {item.name}
                </button>
                <span className={`shrink-0 rounded px-1.5 py-0.5 font-bold ${
                  item.status === 'ready' ? 'bg-[#bbf7d0]' : item.status === 'error' ? 'bg-[#fee2e2]' : 'bg-[#fef3c7]'
                }`}>
                  {item.status === 'ready' ? 'Ready' : item.status === 'error' ? 'Needs review' : 'Reading'}
                </span>
                {item.warning && (
                  <span className="max-w-28 shrink-0 truncate rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900" title={item.warning}>
                    {item.warning}
                  </span>
                )}
                {item.status === 'ready' && item.onDownload && (
                  <button
                    type="button"
                    onClick={item.onDownload}
                    aria-label={`Download redacted PDF for ${item.name}`}
                    className="rounded p-1 text-foreground hover:bg-white"
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex items-center gap-1.5 text-xs">
        <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className={`truncate font-medium ${error ? 'font-bold text-destructive' : 'text-muted-foreground'}`}>
          {error ?? (fileName ? `Loaded: ${fileName}` : queue.length ? `${queue.length} files in the batch queue` : 'No file yet — parsed locally in browser')}
        </span>
      </div>

    </section>
  )
}
