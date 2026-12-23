import { AlertTriangle, Gauge, ShieldCheck, WifiOff } from 'lucide-react'

interface AuditFooterProps {
  masked: number
  detected: number
  ms: number
  characters: number
}

export function AuditFooter({
  masked,
  detected,
  ms,
  characters,
}: AuditFooterProps) {
  return (
    <footer className="z-10 md:sticky md:bottom-0 border-t border-border bg-card/95 backdrop-blur">
      <div className="flex flex-col gap-2 px-4 py-2.5 md:flex-row md:items-center md:justify-between md:px-6">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
        <span className="font-semibold uppercase tracking-wider text-primary">Privacy Audit</span>
        <dl className="flex flex-wrap items-center gap-x-5 gap-y-1" aria-label="Privacy audit">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
            <dt className="text-muted-foreground">Entities masked</dt>
            <dd className="font-mono font-semibold tabular-nums text-foreground">
              {masked}
              <span className="text-muted-foreground">/{detected}</span>
            </dd>
          </div>
          <div className="flex items-center gap-1.5">
            <Gauge className="size-3.5 text-primary" aria-hidden="true" />
            <dt className="text-muted-foreground">Processing</dt>
            <dd suppressHydrationWarning className="font-mono font-semibold tabular-nums text-foreground">{ms.toFixed(2)} ms</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <dt className="text-muted-foreground">Scanned</dt>
            <dd className="font-mono tabular-nums text-foreground">{characters.toLocaleString()} chars</dd>
          </div>
          <div className="flex items-center gap-1.5" aria-live="polite">
            <WifiOff className="size-3.5 text-primary" aria-hidden="true" />
            <dt className="text-muted-foreground">Transmitted</dt>
            <dd className="font-mono tabular-nums text-foreground">0 bytes · Local only</dd>
          </div>
        </dl>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <AlertTriangle className="size-3.5 shrink-0 text-cat-name" aria-hidden="true" />
          Automated privacy assistant — verify output before external sharing.
        </p>
      </div>
    </footer>
  )
}
