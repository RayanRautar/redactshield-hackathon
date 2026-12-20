import { HardDrive, ShieldCheck, Sparkles } from 'lucide-react'

interface AppHeaderProps {
  contextScan: boolean
  onContextScanChange: (value: boolean) => void
}

export function AppHeader({ contextScan, onContextScanChange }: AppHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border px-4 py-3 md:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <ShieldCheck className="size-5" aria-hidden="true" />
        </div>
        <div className="flex flex-col">
          <span className="text-base font-semibold leading-tight tracking-tight">RedactShield</span>
          <span className="text-xs text-muted-foreground">Intelligent Document Redaction</span>
        </div>
        <span className="flex items-center gap-1.5 sm:ml-2 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
          <span className="relative flex size-2" aria-hidden="true">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-primary" />
          </span>
          <HardDrive className="size-3.5" aria-hidden="true" />
          Zero-Storage Local Mode
        </span>
      </div>

      <div className="flex items-center gap-3">
        <label htmlFor="context-scan" className="flex cursor-pointer flex-col items-end">
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <Sparkles className="size-4 text-primary" aria-hidden="true" />
            AI Context Scan
            <span className="text-muted-foreground">(Optional)</span>
          </span>
          <span className="text-xs text-muted-foreground">
            {contextScan ? 'Contextual name inference on-device' : 'Pattern rules only'}
          </span>
        </label>
        <button
          id="context-scan"
          type="button"
          role="switch"
          aria-checked={contextScan}
          onClick={() => onContextScanChange(!contextScan)}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
            contextScan ? 'border-primary bg-primary' : 'border-input bg-secondary'
          }`}
        >
          <span
            className={`inline-block size-4 rounded-full bg-foreground transition-transform ${
              contextScan ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>
    </header>
  )
}
