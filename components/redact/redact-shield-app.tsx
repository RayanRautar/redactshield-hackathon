'use client'

import { useMemo, useRef, useState } from 'react'
import {
  buildRedaction,
  FILTER_CATEGORIES,
  type Category,
  type Entity,
  type RedactionStyle,
} from '@/lib/redact'
import { extractTextFromFile, type ExtractedDocument } from '@/lib/extract-text'
import { createMasterAuditPdf, createRedactedPdfBlob, downloadBlob } from '@/lib/pdf-export'
import { SAMPLE_FILE_NAME, SAMPLE_TEXT } from '@/lib/sample'
import { ActionBar, type UploadQueueItem } from './action-bar'
import { AppHeader } from './app-header'
import { AuditFooter } from './audit-footer'
import { ControlStrip } from './control-strip'
import { OutputPane } from './output-pane'
import { SourcePane } from './source-pane'
import { ImageRedactionView } from './image-redaction-view'
import { detectEntitiesWithSpatialBoxes } from '@/lib/spatial-pii'

const MAX_FILE_BYTES = 10 * 1024 * 1024
const MAX_FILES = 20
const ALLOWED_FILE = /\.(pdf|txt|png|jpe?g|webp)$/i
const SAMPLE_KEYWORDS = ['NVX-20931', 'Type 2 diabetes']

interface BatchDocument {
  id: string
  file: File
  status: 'processing' | 'ready' | 'error'
  document: ExtractedDocument | null
  error: string | null
}

interface BatchInputError {
  file: string
  warning: string
}

export function RedactShieldApp() {
  const [viewMode, setViewMode] = useState<'documents' | 'image-redaction'>('documents')
  const [text, setText] = useState(SAMPLE_TEXT)
  const [fileName, setFileName] = useState<string | null>(SAMPLE_FILE_NAME)
  const [contextScan, setContextScan] = useState(false)
  const [enabled, setEnabled] = useState<Set<Category>>(() => new Set(FILTER_CATEGORIES))
  const [style, setStyle] = useState<RedactionStyle>('label')
  const [keywords, setKeywords] = useState<string[]>(SAMPLE_KEYWORDS)
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set())
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [batchDownloading, setBatchDownloading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sourceFile, setSourceFile] = useState<File | null>(null)
  const [extractedDocument, setExtractedDocument] = useState<ExtractedDocument | null>(null)
  const [batch, setBatch] = useState<BatchDocument[]>([])
  const [batchInputErrors, setBatchInputErrors] = useState<BatchInputError[]>([])
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null)
  const selectedBatchIdRef = useRef<string | null>(null)

  const localEntities = useMemo(
    () => detectEntitiesWithSpatialBoxes(
      text,
      extractedDocument?.text === text ? extractedDocument.pixelBoxes ?? [] : [],
      { contextScan, keywords },
    ),
    [text, contextScan, keywords, extractedDocument],
  )

  const result = useMemo(() => {
    const t0 = performance.now()
    const entities = localEntities
    const active = entities.filter(
      (e) => (e.category === 'custom' || enabled.has(e.category)) && !excluded.has(e.id),
    )
    const { segments, clean } = buildRedaction(text, active, style)
    const ms = performance.now() - t0

    const counts = {
      name: 0,
      demographic: 0,
      email: 0,
      phone: 0,
      govId: 0,
      upi: 0,
      address: 0,
      dob: 0,
      medical: 0,
      custom: 0,
    } satisfies Record<Category, number>
    for (const e of entities) counts[e.category]++
    return { entities, active, segments, clean, ms, counts }
  }, [text, localEntities, enabled, excluded, style])

  const batchResults = useMemo(
    () => batch.map((item) => {
      if (!item.document?.text) return { ...item, entities: [] as Entity[], active: [] as Entity[], clean: '' }
      const entities = detectEntitiesWithSpatialBoxes(
        item.document.text,
        item.document.pixelBoxes ?? [],
        { contextScan: false, keywords },
      )
      const active = entities.filter((entity) => entity.category === 'custom' || enabled.has(entity.category))
      return { ...item, entities, active, clean: buildRedaction(item.document.text, active, style).clean }
    }),
    [batch, enabled, keywords, style],
  )

  const loadText = (value: string, name: string | null) => {
    setText(value)
    setFileName(name)
    setExcluded(new Set())
    setEditing(false)
    setError(null)
  }

  const selectBatchDocument = (item: BatchDocument) => {
    selectedBatchIdRef.current = item.id
    setSelectedBatchId(item.id)
    setSourceFile(item.file)
    setExtractedDocument(item.document ?? {
      text: '',
      confidence: null,
      boxes: [],
      scanned: /\.(pdf|png|jpe?g|webp)$/i.test(item.file.name),
    })
    loadText(item.document?.text ?? '', item.file.name)
    setKeywords([])
  }

  const validateFile = (file: File): string | null => {
    if (!ALLOWED_FILE.test(file.name)) return 'Unsupported file type'
    if (file.size > MAX_FILE_BYTES) return 'File exceeds the 10 MB local processing limit'
    return null
  }

  const readSingleFile = async (file: File) => {
    const invalidReason = validateFile(file)
    if (invalidReason) {
      setError(invalidReason)
      return
    }
    setLoading(true)
    setError(null)
    setSourceFile(file)
    setExtractedDocument(/\.(pdf|png|jpe?g|webp)$/i.test(file.name)
      ? { text: '', confidence: null, boxes: [], scanned: true }
      : null)
    selectedBatchIdRef.current = null
    setSelectedBatchId(null)
    setBatch([])
    setBatchInputErrors([])
    loadText('', file.name)
    setKeywords([])
    try {
      const extracted = await extractTextFromFile(file)
      setExtractedDocument(extracted)
      loadText(extracted.text.replace(/\r\n/g, '\n'), file.name)
      setKeywords([])
    } catch {
      if (/\.(pdf|png|jpe?g|webp)$/i.test(file.name)) {
        setExtractedDocument({ text: '', confidence: null, boxes: [], scanned: true })
      }
      setError('Could not read this file locally')
    } finally {
      setLoading(false)
    }
  }

  const handleFiles = async (files: File[]) => {
    const unique = new Map<string, File>()
    for (const file of files) {
      const key = `${file.name.toLowerCase()}:${file.size}`
      if (!unique.has(key)) unique.set(key, file)
    }
    const allUnique = Array.from(unique.values())
    const selected = allUnique.slice(0, MAX_FILES)
    const limitWarning = allUnique.length > MAX_FILES
    if (limitWarning) {
      setBatchInputErrors((previous) => [
        ...previous,
        ...allUnique.slice(MAX_FILES).map((file) => ({ file: file.name, warning: 'Maximum 20 files per batch' })),
      ])
    }
    if (selected.length === 1) {
      await readSingleFile(selected[0])
      return
    }
    const accepted = selected.filter((file) => !validateFile(file))
    const rejected = selected.length - accepted.length
    if (rejected) {
      setBatchInputErrors((previous) => [
        ...previous,
        ...selected.filter((file) => validateFile(file)).map((file) => ({
          file: file.name,
          warning: validateFile(file) ?? 'Unsupported file',
        })),
      ])
    }
    if (!accepted.length) {
      setError('Choose PDF, text, PNG, JPG, JPEG, or WEBP files up to 10 MB each')
      return
    }
    if (accepted.length === 1) {
      await readSingleFile(accepted[0])
      return
    }
    const existing = new Set(batch.map((item) => `${item.file.name.toLowerCase()}:${item.file.size}`))
    const newFiles = accepted.filter((file) => !existing.has(`${file.name.toLowerCase()}:${file.size}`))
    const additions = newFiles.slice(0, Math.max(0, MAX_FILES - batch.length))
    if (newFiles.length > additions.length) {
      setBatchInputErrors((previous) => [
        ...previous,
        ...newFiles.slice(additions.length).map((file) => ({ file: file.name, warning: 'Maximum 20 files per batch' })),
      ])
      setError('Only 20 files can be added to one batch')
    }
    if (!additions.length) {
      setError('Those files are already in the queue')
      return
    }
    const uploadWarnings: string[] = []
    if (rejected) uploadWarnings.push(`${rejected} unsupported or oversized file(s) skipped`)
    if (limitWarning) uploadWarnings.push('Only the first 20 files are included')
    setError(uploadWarnings.length ? uploadWarnings.join('. ') : null)
    if (!selectedBatchIdRef.current) {
      const visualCandidate = additions.find((file) => /\.(pdf|png|jpe?g|webp)$/i.test(file.name))
      if (visualCandidate) {
        const id = `${visualCandidate.name}:${visualCandidate.size}`
        selectedBatchIdRef.current = id
        setSelectedBatchId(id)
        setSourceFile(visualCandidate)
        setExtractedDocument({ text: '', confidence: null, boxes: [], scanned: true })
        setFileName(visualCandidate.name)
      } else {
        setSourceFile(null)
        setExtractedDocument(null)
        setFileName(null)
      }
      setText('')
      setKeywords([])
      setExcluded(new Set())
      setEditing(false)
    }
    const pending: BatchDocument[] = additions.map((file) => ({
      id: `${file.name}:${file.size}`,
      file,
      status: 'processing',
      document: null,
      error: null,
    }))
    setBatch((previous) => [...previous, ...pending].slice(0, MAX_FILES))
    for (const item of pending) {
      try {
        const document = await extractTextFromFile(item.file)
        setBatch((previous) => previous.map((entry) => entry.id !== item.id ? entry : {
          ...entry,
          document,
          status: document.text.trim() ? 'ready' : 'error',
          error: document.text.trim() ? null : 'No local text found',
        }))
        if (selectedBatchIdRef.current === item.id) {
          setExtractedDocument(document)
          loadText(document.text, item.file.name)
          setKeywords([])
        }
      } catch {
        setBatch((previous) => previous.map((entry) => entry.id !== item.id ? entry : {
          ...entry,
          status: 'error',
          error: 'Could not read locally',
        }))
      }
    }
  }

  const downloadBatchPdf = async (item: (typeof batchResults)[number]) => {
    if (item.status !== 'ready' || !item.document) return
    try {
      const safeName = item.file.name.replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*]/g, '_')
      const blob = await createRedactedPdfBlob(item.clean, safeName, {
        sourceFile: item.file,
        boxes: item.document.boxes,
        entities: item.active,
      })
      downloadBlob(blob, `${safeName}.redacted.pdf`)
    } catch (err) {
      setError(err instanceof Error ? `Could not export ${item.file.name}: ${err.message}` : `Could not export ${item.file.name}`)
    }
  }

  const downloadAll = async () => {
    setBatchDownloading(true)
    try {
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()
      const ready = batchResults.filter((item) => item.status === 'ready' && item.document)
      const errors = [
        ...batchInputErrors,
        ...batchResults
          .filter((item) => item.status !== 'ready')
          .map((item) => ({ file: item.file.name, status: item.status, warning: item.error })),
      ]
      for (const [index, item] of ready.entries()) {
        const safeName = item.file.name.replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*]/g, '_')
        const blob = await createRedactedPdfBlob(item.clean, safeName, {
          sourceFile: item.file,
          boxes: item.document?.boxes,
          entities: item.active,
        })
        zip.file(`redacted/${String(index + 1).padStart(2, '0')}-${safeName}.redacted.pdf`, blob)
      }
      zip.file(
        'Master-Privacy-Audit-Report.pdf',
        await createMasterAuditPdf(batch.length, ready.length, errors.length),
      )
      zip.file('batch-errors.json', JSON.stringify(errors, null, 2))
      const blob = await zip.generateAsync({ type: 'blob' })
      downloadBlob(blob, 'redactshield-batch.zip')
    } catch (err) {
      setError(err instanceof Error ? `Could not create ZIP: ${err.message}` : 'Could not create ZIP')
    } finally {
      setBatchDownloading(false)
    }
  }

  const clearSession = () => {
    setText('')
    setFileName(null)
    setKeywords([])
    setExcluded(new Set())
    setEditing(false)
    setError(null)
    setSourceFile(null)
    setExtractedDocument(null)
    setBatch([])
    setBatchInputErrors([])
    selectedBatchIdRef.current = null
    setSelectedBatchId(null)
  }

  const loadSample = () => {
    loadText(SAMPLE_TEXT, SAMPLE_FILE_NAME)
    setKeywords(SAMPLE_KEYWORDS)
    setSourceFile(null)
    setExtractedDocument(null)
    setBatch([])
    setBatchInputErrors([])
    selectedBatchIdRef.current = null
    setSelectedBatchId(null)
  }

  const queue: UploadQueueItem[] = batchResults.map((item) => ({
    id: item.id,
    name: item.file.name,
    status: item.status,
    selected: item.id === selectedBatchId,
    warning: item.error ?? (item.document?.scanned
      ? item.document.confidence !== null && item.document.confidence < 0.65 ? 'Low OCR confidence' : 'Check for missed areas'
      : 'Review output'),
    onSelect: () => selectBatchDocument(item),
    onDownload: item.status === 'ready' ? () => { void downloadBatchPdf(item) } : undefined,
  }))
  const ocrWarning = extractedDocument?.scanned
    ? extractedDocument.confidence !== null && extractedDocument.confidence < 0.65
      ? 'Text reading was uncertain. Some sensitive details may have been missed.'
      : 'Some parts may have been missed. Review every page before sharing.'
    : null
  const emptyOcrNote = extractedDocument?.scanned && result.entities.length === 0
    ? '0 sensitive items detected locally — review the image and add manual redaction boxes.'
    : null
  const ocrIndicator = extractedDocument?.scanned
      ? extractedDocument.confidence === null
        ? 'No local OCR engine available · 0 bytes sent'
        : 'Local OCR · 0 bytes sent'
      : null
  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        contextScan={contextScan}
        onContextScanChange={setContextScan}
      />

      <div className={viewMode === 'documents' ? 'flex flex-1 flex-col' : 'hidden'}>
        <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-6 px-4 py-4 md:px-8 lg:grid-cols-12">
          <div className="flex flex-col gap-5 lg:col-span-4">
            <ActionBar
              fileName={fileName}
              loading={loading}
              error={error}
              queue={queue}
              batchDownloading={batchDownloading}
              onLoadSample={loadSample}
              onFile={(files) => { void handleFiles(files) }}
              onClear={clearSession}
              onDownloadAll={() => { void downloadAll() }}
            />
            <ControlStrip
              counts={result.counts}
              enabled={enabled}
              onToggleCategory={(category) =>
                setEnabled((prev) => {
                  const next = new Set(prev)
                  if (next.has(category)) next.delete(category)
                  else next.add(category)
                  return next
                })
              }
              style={style}
              onStyleChange={setStyle}
              keywords={keywords}
              onAddKeyword={(k) =>
                setKeywords((prev) =>
                  prev.some((p) => p.toLowerCase() === k.toLowerCase()) ? prev : [...prev, k],
                )
              }
              onRemoveKeyword={(k) => setKeywords((prev) => prev.filter((p) => p !== k))}
            />
          </div>

          <div className="sky-dotted-panel flex flex-col gap-4 rounded-2xl p-4 md:p-5 lg:col-span-8">
            <div className="grid flex-1 grid-cols-1 gap-4 xl:grid-cols-2">
              <SourcePane
                text={text}
                entities={result.entities}
                enabled={enabled}
                excluded={excluded}
                editing={editing}
                aiScanning={false}
                ocrWarning={ocrWarning}
                ocrIndicator={ocrIndicator}
                emptyOcrNote={emptyOcrNote}
                onEditingChange={setEditing}
                onTextChange={(value) => {
                  setText(value)
                  setExcluded(new Set())
                }}
                onToggleEntity={(id) =>
                  setExcluded((prev) => {
                    const next = new Set(prev)
                    if (next.has(id)) next.delete(id)
                    else next.add(id)
                    return next
                  })
                }
                onLoadSample={loadSample}
              />
              <OutputPane
                segments={result.segments}
                clean={result.clean}
                fileName={fileName}
                sourceFile={sourceFile}
                visualBoxes={extractedDocument?.boxes}
                visualEntities={result.active}
                visualText={extractedDocument?.text}
                ocrWarning={ocrWarning}
                visualPreview={Boolean(sourceFile && extractedDocument?.scanned)}
              />
            </div>
          </div>
        </main>

        <AuditFooter
          masked={result.active.length}
          detected={result.entities.length}
          ms={result.ms}
          characters={text.length}
        />
      </div>

      <div className={viewMode === 'image-redaction' ? 'flex flex-1 flex-col' : 'hidden'}>
        <ImageRedactionView />
      </div>
    </div>
  )
}

