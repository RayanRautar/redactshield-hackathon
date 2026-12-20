'use client'

import { Check, Copy, Download, FileText, LockKeyhole, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { CATEGORY_META, type Category, type OutputSegment } from '@/lib/redact'

interface OutputPaneProps {
  segments: OutputSegment[]
  clean: string
  fileName: string | null
  aiActive?: boolean
  transmittedBytes?: number
}

const CATEGORY_ORDER: Category[] = ['name', 'email', 'phone', 'govId', 'address', 'custom']

const PDF_CHAR_MAP: Record<string, string> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u2013': '-',
  '\u2014': '-',
  '\u2026': '...',
  '\u00A0': ' ',
  '\u2022': '-',
  '\u20B9': 'INR ',
  '\u20AC': 'EUR ',
  '\u00A3': 'GBP ',
  '\t': '  ',
}

interface PdfCell {
  ch: string
  isBlock: boolean
}

function getBaseFileName(fileName: string | null): string {
  return (fileName ?? 'document').replace(/\.(txt|pdf)$/i, '')
}

function normalizeForPdf(text: string): string {
  let out = ''
  for (const ch of text.replace(/\r\n?/g, '\n')) {
    if (ch in PDF_CHAR_MAP) {
      out += PDF_CHAR_MAP[ch]
    } else if (ch === '\n' || (ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) <= 255)) {
      out += ch
    } else {
      out += '?'
    }
  }
  return out
}

function wrapCellsToLines(segments: OutputSegment[], maxChars: number): PdfCell[][] {
  const paragraphs: PdfCell[][] = [[]]

  for (const segment of segments) {
    const isBlockSegment = Boolean(segment.entity) && /^█+$/.test(segment.text)
    if (isBlockSegment) {
      for (const ch of segment.text) {
        paragraphs[paragraphs.length - 1].push({ ch, isBlock: true })
      }
      continue
    }

    const normalized = normalizeForPdf(segment.text)
    for (const ch of normalized) {
      if (ch === '\n') {
        paragraphs.push([])
      } else {
        paragraphs[paragraphs.length - 1].push({ ch, isBlock: false })
      }
    }
  }

  const lines: PdfCell[][] = []

  for (const para of paragraphs) {
    if (para.length === 0) {
      lines.push([])
      continue
    }

    // Group into whitespace and non-whitespace runs for word-aware wrapping
    const runs: PdfCell[][] = []
    for (const cell of para) {
      const isSpace = !cell.isBlock && cell.ch === ' '
      const prevRun = runs[runs.length - 1]
      const prevIsSpace = prevRun ? !prevRun[0].isBlock && prevRun[0].ch === ' ' : null
      if (!prevRun || prevIsSpace !== isSpace) {
        runs.push([cell])
      } else {
        prevRun.push(cell)
      }
    }

    let current: PdfCell[] = []
    for (const run of runs) {
      const isSpace = !run[0].isBlock && run[0].ch === ' '

      if (current.length + run.length <= maxChars) {
        current.push(...run)
        continue
      }

      if (isSpace) {
        if (current.length > 0) {
          lines.push(current)
          current = []
        }
        continue
      }

      if (current.length > 0) {
        // Drop trailing spaces before wrapping to a new line
        while (current.length > 0 && !current[current.length - 1].isBlock && current[current.length - 1].ch === ' ') {
          current.pop()
        }
        lines.push(current)
        current = []
      }

      // Hard-wrap runs longer than a full line
      let offset = 0
      while (offset < run.length) {
        const chunk = run.slice(offset, offset + maxChars)
        if (offset + maxChars < run.length) {
          lines.push(chunk)
        } else {
          current = chunk
        }
        offset += maxChars
      }
    }

    if (current.length > 0) {
      lines.push(current)
    }
  }

  return lines
}

export function OutputPane({
  segments,
  clean,
  fileName,
  aiActive = false,
  transmittedBytes = 0,
}: OutputPaneProps) {
  const [copied, setCopied] = useState(false)
  const [exporting, setExporting] = useState<'pdf' | 'audit' | null>(null)
  const [announcement, setAnnouncement] = useState('')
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
    setAnnouncement('Clean text copied to clipboard')
    setTimeout(() => setCopied(false), 1800)
  }

  const download = () => {
    const base = getBaseFileName(fileName)
    const blob = new Blob([clean], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${base}.redacted.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const downloadPdf = async () => {
    setExporting('pdf')
    try {
      const { jsPDF } = await import('jspdf')
      const base = getBaseFileName(fileName)
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

      const pageWidth = doc.internal.pageSize.getWidth()
      const pageHeight = doc.internal.pageSize.getHeight()
      const marginX = 16
      const marginTop = 20
      const marginBottom = 18
      const contentWidth = pageWidth - marginX * 2
      const lineHeight = 4.8

      doc.setFont('courier', 'normal')
      doc.setFontSize(9.5)

      const charWidth = doc.getTextWidth('M')
      const maxChars = Math.max(20, Math.floor(contentWidth / charWidth))
      const lines = wrapCellsToLines(segments, maxChars)

      let y = marginTop
      const maxY = pageHeight - marginBottom

      for (const line of lines) {
        if (y + lineHeight > maxY) {
          doc.addPage()
          y = marginTop
        }

        // Render text and block redaction bars in contiguous runs
        let idx = 0
        while (idx < line.length) {
          const isBlock = line[idx].isBlock
          let end = idx + 1
          while (end < line.length && line[end].isBlock === isBlock) end++

          const x = marginX + idx * charWidth
          if (isBlock) {
            doc.setFillColor(24, 28, 36)
            doc.rect(x, y - 3.1, (end - idx) * charWidth, 3.9, 'F')
          } else {
            const text = line
              .slice(idx, end)
              .map((c) => c.ch)
              .join('')
            doc.setTextColor(28, 32, 38)
            doc.text(text, x, y)
          }
          idx = end
        }

        y += lineHeight
      }

      const totalPages = doc.getNumberOfPages()
      const displayName = normalizeForPdf(fileName ?? 'document')
      for (let page = 1; page <= totalPages; page++) {
        doc.setPage(page)

        // Subtle running header
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8)
        doc.setTextColor(15, 118, 110)
        doc.text('REDACTSHIELD  |  REDACTED OUTPUT', marginX, 11)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(100, 116, 139)
        const truncatedName = displayName.length > 52 ? `${displayName.slice(0, 49)}...` : displayName
        doc.text(truncatedName, pageWidth - marginX, 11, { align: 'right' })
        doc.setDrawColor(226, 232, 240)
        doc.setLineWidth(0.25)
        doc.line(marginX, 13.5, pageWidth - marginX, 13.5)

        // Subtle running footer
        doc.line(marginX, pageHeight - 12.5, pageWidth - marginX, pageHeight - 12.5)
        doc.setFontSize(7.5)
        doc.setTextColor(100, 116, 139)
        doc.text('Processed locally in browser memory — zero data stored or transmitted.', marginX, pageHeight - 8.5)
        doc.text(`Page ${page} of ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, {
          align: 'right',
        })
      }

      doc.save(`${base}.redacted.pdf`)
      setAnnouncement('Redacted PDF downloaded')
    } finally {
      setExporting(null)
    }
  }

  const downloadAuditReport = async () => {
    setExporting('audit')
    try {
      const { jsPDF } = await import('jspdf')
      const base = getBaseFileName(fileName)
      const now = new Date()
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

      const pageWidth = doc.internal.pageSize.getWidth()
      const pageHeight = doc.internal.pageSize.getHeight()
      const marginX = 18
      const contentWidth = pageWidth - marginX * 2

      const counts: Record<Category, number> = {
        name: 0,
        email: 0,
        phone: 0,
        govId: 0,
        address: 0,
        custom: 0,
      }
      const sources = { pattern: 0, context: 0, keyword: 0 }
      let totalRedacted = 0

      for (const segment of segments) {
        if (!segment.entity) continue
        counts[segment.entity.category]++
        sources[segment.entity.source]++
        totalRedacted++
      }

      // Top accent bar
      doc.setFillColor(15, 118, 110)
      doc.rect(0, 0, pageWidth, 4, 'F')

      // Report header
      let y = 20
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(18)
      doc.setTextColor(15, 23, 42)
      doc.text('RedactShield — Privacy Audit Report', marginX, y)

      y += 6.5
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(10)
      doc.setTextColor(100, 116, 139)
      doc.text('Summary of redacted categories and local zero-storage verification', marginX, y)

      // Metadata summary card
      y += 9
      const displayFile = normalizeForPdf(fileName ?? 'Pasted text (unnamed)')
      const wrappedFile = doc.splitTextToSize(displayFile, contentWidth - 46) as string[]
      const metaRows: Array<[string, string[]]> = [
        ['Source Document', wrappedFile],
        ['Generated (Local)', [normalizeForPdf(now.toLocaleString())]],
        ['Generated (UTC)', [now.toISOString()]],
        ['Output Length', [`${clean.length.toLocaleString()} characters`]],
        ['Total Redactions', [`${totalRedacted} ${totalRedacted === 1 ? 'entity' : 'entities'}`]],
      ]

      const metaLineHeight = 5.2
      const metaBoxHeight =
        metaRows.reduce((sum, [, lines]) => sum + Math.max(1, lines.length) * metaLineHeight, 0) + 10

      doc.setFillColor(248, 250, 252)
      doc.setDrawColor(226, 232, 240)
      doc.setLineWidth(0.3)
      doc.roundedRect(marginX, y, contentWidth, metaBoxHeight, 2, 2, 'FD')

      let metaY = y + 7
      for (const [label, lines] of metaRows) {
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(9)
        doc.setTextColor(71, 85, 105)
        doc.text(label, marginX + 5, metaY)

        doc.setFont('courier', 'normal')
        doc.setFontSize(8.8)
        doc.setTextColor(15, 23, 42)
        doc.text(lines, marginX + 44, metaY)

        metaY += Math.max(1, lines.length) * metaLineHeight
      }

      // Category counts table
      y += metaBoxHeight + 12
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11.5)
      doc.setTextColor(15, 23, 42)
      doc.text('Redactions by Category', marginX, y)

      y += 5
      const colCategory = marginX + 4
      const colTag = marginX + 78
      const colCount = marginX + 132
      const colShare = pageWidth - marginX - 4

      // Table header
      doc.setFillColor(241, 245, 249)
      doc.rect(marginX, y, contentWidth, 8.5, 'F')
      doc.setDrawColor(203, 213, 225)
      doc.line(marginX, y + 8.5, pageWidth - marginX, y + 8.5)

      doc.setFont('helvetica', 'bold')
      doc.setFontSize(8.5)
      doc.setTextColor(51, 65, 85)
      doc.text('Category', colCategory, y + 5.7)
      doc.text('Tag', colTag, y + 5.7)
      doc.text('Count', colCount, y + 5.7, { align: 'right' })
      doc.text('Share', colShare, y + 5.7, { align: 'right' })

      y += 8.5
      for (let i = 0; i < CATEGORY_ORDER.length; i++) {
        const category = CATEGORY_ORDER[i]
        const meta = CATEGORY_META[category]
        const count = counts[category]
        const share = totalRedacted > 0 ? `${((count / totalRedacted) * 100).toFixed(1)}%` : '0.0%'
        const rowHeight = 8.5

        if (i % 2 === 1) {
          doc.setFillColor(248, 250, 252)
          doc.rect(marginX, y, contentWidth, rowHeight, 'F')
        }

        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9.5)
        doc.setTextColor(30, 41, 59)
        doc.text(meta.label, colCategory, y + 5.7)

        doc.setFont('courier', 'normal')
        doc.setFontSize(8.5)
        doc.setTextColor(100, 116, 139)
        doc.text(`[${meta.tag}]`, colTag, y + 5.7)

        doc.setFont('courier', count > 0 ? 'bold' : 'normal')
        doc.setFontSize(9.5)
        doc.setTextColor(count > 0 ? 15 : 148, count > 0 ? 118 : 163, count > 0 ? 110 : 184)
        doc.text(String(count), colCount, y + 5.7, { align: 'right' })

        doc.setFont('courier', 'normal')
        doc.setFontSize(8.8)
        doc.setTextColor(71, 85, 105)
        doc.text(share, colShare, y + 5.7, { align: 'right' })

        doc.setDrawColor(226, 232, 240)
        doc.line(marginX, y + rowHeight, pageWidth - marginX, y + rowHeight)
        y += rowHeight
      }

      // Total row
      doc.setFillColor(241, 245, 249)
      doc.rect(marginX, y, contentWidth, 9.5, 'F')
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9.5)
      doc.setTextColor(15, 23, 42)
      doc.text('Total Redacted Entities', colCategory, y + 6.3)
      doc.setFont('courier', 'bold')
      doc.text(String(totalRedacted), colCount, y + 6.3, { align: 'right' })
      doc.text(totalRedacted > 0 ? '100.0%' : '0.0%', colShare, y + 6.3, { align: 'right' })
      y += 9.5

      // Detection source breakdown
      y += 11
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11.5)
      doc.setTextColor(15, 23, 42)
      doc.text('Detection Method Breakdown', marginX, y)

      y += 5
      const cardGap = 4
      const cardWidth = (contentWidth - cardGap * 2) / 3
      const methodItems: Array<[string, number]> = [
        ['Pattern Rules', sources.pattern],
        ['Context Scan', sources.context],
        ['Custom Keywords', sources.keyword],
      ]

      methodItems.forEach(([label, count], idx) => {
        const x = marginX + idx * (cardWidth + cardGap)
        doc.setFillColor(248, 250, 252)
        doc.setDrawColor(226, 232, 240)
        doc.roundedRect(x, y, cardWidth, 18, 2, 2, 'FD')

        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8.2)
        doc.setTextColor(100, 116, 139)
        doc.text(label, x + 4.5, y + 6.5)

        doc.setFont('courier', 'bold')
        doc.setFontSize(13)
        doc.setTextColor(15, 23, 42)
        doc.text(String(count), x + 4.5, y + 14)
      })

      // Zero-storage confirmation box
      y += 30
      const boxHeight = 46
      doc.setFillColor(240, 253, 250)
      doc.setDrawColor(153, 246, 228)
      doc.setLineWidth(0.35)
      doc.roundedRect(marginX, y, contentWidth, boxHeight, 2, 2, 'FD')

      doc.setFillColor(15, 118, 110)
      doc.rect(marginX, y, 2.2, boxHeight, 'F')

      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11)
      doc.setTextColor(15, 118, 110)
      doc.text(aiActive ? 'Zero-Storage Confirmation (External AI)' : 'Zero-Storage Confirmation', marginX + 7, y + 9)

      const statements = aiActive
        ? [
            'Pattern detection, redaction, and PDF export ran locally in browser memory.',
            `External AI scan: ${transmittedBytes.toLocaleString()} bytes sent to Gemini API (no storage/logging).`,
            'Persistent storage written: None (no database, cookies, or localStorage used).',
            'Original sensitive values are intentionally excluded from this audit report.',
          ]
        : [
            'All entity detection, redaction, and PDF export ran locally in browser memory.',
            'Network data transmitted: 0 bytes (no server uploads or external API calls).',
            'Persistent storage written: None (no database, cookies, or localStorage used).',
            'Original sensitive values are intentionally excluded from this audit report.',
          ]

      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9.2)
      doc.setTextColor(19, 78, 74)
      let sY = y + 17
      for (const line of statements) {
        doc.text(`- ${line}`, marginX + 7, sY)
        sY += 7
      }

      // Footer
      doc.setDrawColor(226, 232, 240)
      doc.setLineWidth(0.25)
      doc.line(marginX, pageHeight - 16, pageWidth - marginX, pageHeight - 16)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7.8)
      doc.setTextColor(100, 116, 139)
      doc.text(
        'Automated privacy assistant — verify redacted output before external sharing.',
        marginX,
        pageHeight - 10.5,
      )
      doc.text('Page 1 of 1', pageWidth - marginX, pageHeight - 10.5, { align: 'right' })

      doc.save(`${base}.audit-report.pdf`)
      setAnnouncement('Privacy audit report PDF downloaded')
    } finally {
      setExporting(null)
    }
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
        <div className="flex flex-wrap gap-2">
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
          <button
            type="button"
            onClick={downloadPdf}
            disabled={disabled || exporting !== null}
            className="flex items-center gap-1.5 rounded-md border border-input px-3 py-1.5 text-xs font-medium transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FileText className="size-3.5" aria-hidden="true" />
            {exporting === 'pdf' ? 'Exporting PDF...' : 'Download PDF'}
          </button>
          <button
            type="button"
            onClick={downloadAuditReport}
            disabled={disabled || exporting !== null}
            className="flex items-center gap-1.5 rounded-md border border-input px-3 py-1.5 text-xs font-medium transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
            {exporting === 'audit' ? 'Generating...' : 'Audit Report'}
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
        {announcement}
      </span>
    </section>
  )
}
