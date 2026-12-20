import { Cloud, HardDrive, Loader2, ShieldCheck, Sparkles } from 'lucide-react'
import type { AiScanStatus } from './audit-footer'

interface AppHeaderProps {
  contextScan: boolean
  onContextScanChange: (value: boolean) => void
  aiStatus?: AiScanStatus
  aiFallbackReason?: string | null
  aiModel?: string | null
}

function getToggleSubtitle(
  contextScan: boolean,
  aiStatus: AiScanStatus,
  aiFallbackReason: string | null,
  aiModel: string | null,
): string {
  if (!contextScan) return 'Pattern rules only · Local'
  if (aiStatus === 'scanning') return 'Scanning with Gemini…'
  if (aiStatus === 'active') return aiModel ? `${aiModel} active` : 'Gemini scan active'
  if (aiStatus === 'fallback') {
    if (aiFallbackReason === 'missing_api_key') return 'Local fallback · API key missing'
    if (aiFallbackReason === 'timeout') return 'Local fallback · Timed out'
    if (aiFallbackReason === 'payload_too_large') return 'Local fallback · Too large'
    return 'Local fallback · AI unavailable'
  }
  return 'Enabled (waiting for text)'
}

export function AppHeader({
  contextScan,
  onContextScanChange,
  aiStatus = 'local',
  aiFallbackReason = null,
  aiModel = null,
}: AppHeaderProps) {
  const isExternalAi = contextScan && (aiStatus === 'active' || aiStatus === 'scanning')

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
              className={`inline-flex items-center gap-1.5 rounded-full border-2 border-foreground px-3 py-0.5 text-xs font-bold ${
                isExternalAi ? 'bg-[#bae6fd] text-foreground' : 'bg-[#bbf7d0] text-foreground'
              }`}
            >
              {isExternalAi ? (
                <>
                  <Cloud className="size-3.5" aria-hidden="true" />
                  External AI · Zero Storage
                </>
              ) : (
                <>
                  <HardDrive className="size-3.5" aria-hidden="true" />
                  100% In-Browser · Zero Storage
                </>
              )}
            </span>
          </div>
          <p className="mt-0.5 text-xs font-medium text-muted-foreground">
            Drop in a PDF or text file, choose what disappears, and export clean copy in one click.
          </p>
        </div>
      </div>

      <div className="brutal-card flex items-center gap-3 rounded-2xl bg-card px-4 py-2.5">
        <label htmlFor="context-scan" className="flex cursor-pointer flex-col items-end">
          <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-foreground">
            {aiStatus === 'scanning' ? (
              <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
            ) : (
              <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
            )}
            AI Context Scan
          </span>
          <span className="text-[11px] font-medium text-muted-foreground">
            {getToggleSubtitle(contextScan, aiStatus, aiFallbackReason, aiModel)}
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
    </header>
  )
}
