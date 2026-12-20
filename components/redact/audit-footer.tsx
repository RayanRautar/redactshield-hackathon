import { AlertTriangle, Cloud, Gauge, Loader2, ShieldCheck, WifiOff } from 'lucide-react'

export type AiScanStatus = 'local' | 'scanning' | 'active' | 'fallback'

interface AuditFooterProps {
  masked: number
  detected: number
  ms: number
  characters: number
  aiStatus?: AiScanStatus
  aiFallbackReason?: string | null
  transmittedBytes?: number
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 bytes'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function fallbackLabel(reason?: string | null): string {
  if (reason === 'missing_api_key') return 'Local fallback (no API key)'
  if (reason === 'timeout') return 'Local fallback (timeout)'
  if (reason === 'payload_too_large') return 'Local fallback (doc too large)'
  return 'Local fallback (offline)'
}

export function AuditFooter({
  masked,
  detected,
  ms,
  characters,
  aiStatus = 'local',
  aiFallbackReason = null,
  transmittedBytes = 0,
}: AuditFooterProps) {
  const isExternalAi = aiStatus === 'active'
  const isScanning = aiStatus === 'scanning'
  const isFallback = aiStatus === 'fallback'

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
            {isScanning ? (
              <>
                <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
                <dt className="text-muted-foreground">Mode</dt>
                <dd className="font-mono tabular-nums text-primary">AI scanning…</dd>
              </>
            ) : isExternalAi ? (
              <>
                <Cloud className="size-3.5 text-cat-email" aria-hidden="true" />
                <dt className="text-muted-foreground">Transmitted</dt>
                <dd className="font-mono tabular-nums text-cat-email">
                  {formatBytes(transmittedBytes)} · External AI (no storage)
                </dd>
              </>
            ) : isFallback ? (
              <>
                <WifiOff className="size-3.5 text-cat-name" aria-hidden="true" />
                <dt className="text-muted-foreground">Transmitted</dt>
                <dd className="font-mono tabular-nums text-cat-name">
                  {formatBytes(transmittedBytes)} · {fallbackLabel(aiFallbackReason)}
                </dd>
              </>
            ) : (
              <>
                <WifiOff className="size-3.5 text-primary" aria-hidden="true" />
                <dt className="text-muted-foreground">Transmitted</dt>
                <dd className="font-mono tabular-nums text-foreground">0 bytes · Local only</dd>
              </>
            )}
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
