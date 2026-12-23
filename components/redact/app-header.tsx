import { HardDrive, ShieldCheck, Sparkles } from 'lucide-react'

interface AppHeaderProps {
  viewMode: 'documents' | 'image-redaction'
  onViewModeChange: (value: 'documents' | 'image-redaction') => void
  contextScan: boolean
  onContextScanChange: (value: boolean) => void
}

function getToggleSubtitle(contextScan: boolean): string {
  return contextScan ? 'Expanded local rules · 0 bytes uploaded' : 'Pattern rules only · Local'
}

export function AppHeader({
  viewMode,
  onViewModeChange,
  contextScan,
  onContextScanChange,
}: AppHeaderProps) {
  return (
    <header className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 pt-5 pb-2 md:px-8">
      <div className="flex flex-wrap items-center gap-3.5">
        <div className="brutal-pill flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <ShieldCheck className="size-6 stroke-[2.4]" aria-hidden="true" />
        </div>
        <div className="flex flex-col">
          <div className="flex items-center gap-2.5">
            <span className="text-2xl font-extrabold tracking-tight text-foreground">
              RedactShield
            </span>
            <span
              className="inline-flex items-center gap-1.5 rounded-full border-2 border-foreground bg-[#bbf7d0] px-3 py-0.5 text-xs font-bold text-foreground"
            >
              <HardDrive className="size-3.5" aria-hidden="true" />
              100% In-Browser · Zero Storage
            </span>
          </div>
          <p className="mt-0.5 text-xs font-medium text-muted-foreground">
            {viewMode === 'documents'
              ? 'Drop up to 20 PDFs, images, or text files, choose what disappears, and export a clean copy.'
              : 'Redact sensitive details in images with local PaddleOCR — no uploads or API key.'}
          </p>
        </div>
      </div>

      <nav
        aria-label="Main sections"
        className="brutal-card flex items-center gap-1.5 rounded-full bg-card p-1.5"
      >
        <button
          type="button"
          aria-current={viewMode === 'documents' ? 'page' : undefined}
          onClick={() => onViewModeChange('documents')}
          className={`brutal-pill rounded-full px-3.5 py-2 text-xs font-extrabold ${
            viewMode === 'documents' ? 'bg-primary text-foreground' : 'bg-card text-foreground'
          }`}
        >
          Documents
        </button>
        <button
          type="button"
          aria-current={viewMode === 'image-redaction' ? 'page' : undefined}
          onClick={() => onViewModeChange('image-redaction')}
          className={`brutal-pill rounded-full px-3.5 py-2 text-xs font-extrabold ${
            viewMode === 'image-redaction' ? 'bg-primary text-foreground' : 'bg-card text-foreground'
          }`}
        >
          Image Redaction
        </button>
      </nav>

      {viewMode === 'documents' && (
        <div className="brutal-card flex items-center gap-3 rounded-2xl bg-card px-4 py-2.5">
          <label htmlFor="context-scan" className="flex cursor-pointer flex-col items-end">
            <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-foreground">
              <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
              Local Context Scan
            </span>
            <span className="text-[11px] font-medium text-muted-foreground">
              {getToggleSubtitle(contextScan)}
            </span>
          </label>
          <button
            id="context-scan"
            type="button"
            role="switch"
            aria-checked={contextScan}
            onClick={() => onContextScanChange(!contextScan)}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-foreground transition-colors ${
              contextScan ? 'bg-primary' : 'bg-muted'
            }`}
          >
            <span
              className={`inline-block size-5 rounded-full border-2 border-foreground bg-card transition-transform ${
                contextScan ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      )}
    </header>
  )
}
