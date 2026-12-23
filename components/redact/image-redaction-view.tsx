'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, ImagePlus, Loader2, Plus, Redo2, ScanLine, ShieldCheck, Trash2, Undo2, X } from 'lucide-react'
import { FILTER_CATEGORIES, type Category, type Entity } from '@/lib/redact'
import { deduplicatePixelRegions, extractTextFromFile, getEntityPixelRegions, type ExtractedDocument, type PixelOcrBox } from '@/lib/extract-text'
import { createRasterOnlyPdfBlob, downloadBlob } from '@/lib/pdf-export'
import { detectEntitiesWithSpatialBoxes } from '@/lib/spatial-pii'

const MAX_IMAGES = 20
const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const IMAGE_FILE = /\.(png|jpe?g|webp)$/i

const CATEGORY_COLORS: Record<Category, string> = {
  name: 'bg-[#fef08a]',
  demographic: 'bg-[#c7d2fe]',
  email: 'bg-[#fecaca]',
  phone: 'bg-[#bfdbfe]',
  govId: 'bg-[#bbf7d0]',
  upi: 'bg-[#fed7aa]',
  address: 'bg-[#e9d5ff]',
  dob: 'bg-[#fbcfe8]',
  medical: 'bg-[#fda4af]',
  custom: 'bg-[#fed7aa]',
}

const CATEGORY_LABELS: Record<Category, string> = {
  name: 'Names',
  demographic: 'Demographics',
  email: 'Emails',
  phone: 'Phones',
  govId: 'Gov IDs',
  upi: 'UPI / Financial',
  address: 'Addresses',
  dob: 'DOB / Dates',
  medical: 'Medical / Secrets',
  custom: 'Custom',
}

interface RedactionBox {
  id: string
  x: number
  y: number
  width: number
  height: number
  source: 'auto' | 'manual'
  category?: Category
  confidence?: number
}

interface LocalImage {
  id: string
  file: File
  url: string
  status: 'pending' | 'loading' | 'ready' | 'error'
  statusText: string
  error: string | null
  document: ExtractedDocument | null
  manualBoxes: RedactionBox[]
  dismissedAutoBoxes: string[]
  dismissedEntityIds: string[]
  undoStack: BoxSnapshot[]
  redoStack: BoxSnapshot[]
}

interface BoxSnapshot {
  manualBoxes: RedactionBox[]
  dismissedAutoBoxes: string[]
  dismissedEntityIds: string[]
}

function safeFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*]/g, '_')
}

function snapshotBoxes(image: LocalImage): BoxSnapshot {
  return {
    manualBoxes: [...image.manualBoxes],
    dismissedAutoBoxes: [...image.dismissedAutoBoxes],
    dismissedEntityIds: [...image.dismissedEntityIds],
  }
}

function recordBoxEdit(
  image: LocalImage,
  changes: Partial<BoxSnapshot>,
): LocalImage {
  return {
    ...image,
    ...changes,
    undoStack: [...image.undoStack, snapshotBoxes(image)],
    redoStack: [],
  }
}

function boxesForEntities(
  document: ExtractedDocument | null,
  entities: Entity[],
  width: number,
  height: number,
  dismissed: string[],
): RedactionBox[] {
  if (!document) return []
  const boxes: PixelOcrBox[] = document.pixelBoxes?.length
    ? document.pixelBoxes
    : document.boxes.map((box) => ({
      ...box,
      x: box.x / 1000 * width,
      y: box.y / 1000 * height,
      width: box.width / 1000 * width,
      height: box.height / 1000 * height,
    }))
  const generated = entities.flatMap((entity) => {
    const [region] = getEntityPixelRegions(document.text, boxes, entity)
    if (!region) return []
    const id = `auto-${entity.id}`
    if (dismissed.includes(id)) return []
    const x = Math.max(0, Math.floor(region.x) - 3)
    const y = Math.max(0, Math.floor(region.y) - 3)
    const right = Math.min(width, Math.ceil(region.x + region.width) + 3)
    const bottom = Math.min(height, Math.ceil(region.y + region.height) + 3)
    return [{
      id,
      x,
      y,
      width: Math.max(1, right - x),
      height: Math.max(1, bottom - y),
      source: 'auto' as const,
      category: entity.category,
      confidence: entity.confidence,
    }]
  })
  return deduplicatePixelRegions(generated)
}

export function ImageRedactionView() {
  const [images, setImages] = useState<LocalImage[]>([])
  const imagesRef = useRef<LocalImage[]>([])
  const [activeImageId, setActiveImageId] = useState<string | null>(null)
  const [enabled, setEnabled] = useState<Set<Category>>(() => new Set(FILTER_CATEGORIES))
  const [keywords, setKeywords] = useState<string[]>([])
  const [keywordDraft, setKeywordDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null)
  const [sourceCanvas, setSourceCanvas] = useState<HTMLCanvasElement | null>(null)
  const [draft, setDraft] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dragStartRef = useRef<{ x: number; y: number } | null>(null)
  const manualIdRef = useRef(0)
  const urlsRef = useRef(new Set<string>())

  const activeImage = images.find((image) => image.id === activeImageId) ?? null
  const entities = useMemo(
    () => detectEntitiesWithSpatialBoxes(
      activeImage?.document?.text ?? '',
      activeImage?.document?.pixelBoxes ?? [],
      { contextScan: false, keywords },
    ),
    [activeImage?.document, keywords],
  )
  const activeEntities = useMemo(
    () => entities.filter((entity) =>
      (enabled.has(entity.category) || entity.category === 'custom') &&
      !activeImage?.dismissedEntityIds.includes(entity.id),
    ),
    [activeImage?.dismissedEntityIds, entities, enabled],
  )
  const automaticBoxes = useMemo(
    () => boxesForEntities(
      activeImage?.document ?? null,
      activeEntities,
      sourceCanvas?.width ?? 0,
      sourceCanvas?.height ?? 0,
      activeImage?.dismissedAutoBoxes ?? [],
    ),
    [activeImage, activeEntities, sourceCanvas],
  )
  const visibleBoxes = useMemo(
    () => [...automaticBoxes, ...(activeImage?.manualBoxes ?? [])],
    [automaticBoxes, activeImage?.manualBoxes],
  )

  const updateImage = useCallback((id: string, update: (image: LocalImage) => LocalImage) => {
    setImages((previous) => {
      const next = previous.map((image) => image.id === id ? update(image) : image)
      imagesRef.current = next
      return next
    })
  }, [])

  const processImage = useCallback(async (image: LocalImage) => {
    updateImage(image.id, (current) => ({
      ...current,
      status: 'loading',
      statusText: 'Preparing image locally...',
      error: null,
    }))
    try {
      const document = await extractTextFromFile(image.file, () => {
        updateImage(image.id, (current) => ({
          ...current,
          status: 'loading',
          statusText: 'Loading local OCR model...',
        }))
      })
      updateImage(image.id, (current) => ({
        ...current,
        status: 'ready',
        statusText: 'Local OCR complete',
        document,
        dismissedAutoBoxes: [],
      }))
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Local OCR could not read this image'
      updateImage(image.id, (current) => ({
        ...current,
        status: 'error',
        statusText: 'Local OCR unavailable',
        error: message,
      }))
    }
  }, [updateImage])

  useEffect(() => () => {
    for (const url of urlsRef.current) URL.revokeObjectURL(url)
  }, [])

  useEffect(() => {
    setSourceCanvas(null)
    if (!activeImage) return
    let cancelled = false
    const image = new Image()
    image.onload = () => {
      if (cancelled) return
      const original = document.createElement('canvas')
      original.width = image.naturalWidth
      original.height = image.naturalHeight
      const context = original.getContext('2d')
      if (!context) {
        setError('Could not display this image in the local canvas')
        return
      }
      context.drawImage(image, 0, 0)
      setSourceCanvas(original)
    }
    image.onerror = () => {
      if (!cancelled) setError('Could not display this image in the local canvas')
    }
    image.src = activeImage.url
    return () => {
      cancelled = true
    }
  }, [activeImage?.url])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !sourceCanvas) return
    canvas.width = sourceCanvas.width
    canvas.height = sourceCanvas.height
    const context = canvas.getContext('2d')
    if (!context) return
    context.drawImage(sourceCanvas, 0, 0)
    context.fillStyle = '#000000'
    for (const box of visibleBoxes) {
      context.fillRect(
        Math.round(box.x),
        Math.round(box.y),
        Math.max(1, Math.ceil(box.width)),
        Math.max(1, Math.ceil(box.height)),
      )
    }
    if (draft) {
      context.fillRect(
        Math.round(draft.x),
        Math.round(draft.y),
        Math.max(1, Math.ceil(draft.width)),
        Math.max(1, Math.ceil(draft.height)),
      )
    }
  }, [draft, sourceCanvas, visibleBoxes])

  const processFiles = (files: File[]) => {
    setError(null)
    const current = imagesRef.current
    const known = new Set(current.map((image) => `${image.file.name.toLowerCase()}:${image.file.size}`))
    const additions: LocalImage[] = []
    const warnings: string[] = []
    for (const file of files) {
      if (!IMAGE_FILE.test(file.name)) {
        warnings.push(`${file.name}: choose PNG, JPG, JPEG, or WEBP`)
        continue
      }
      if (file.size > MAX_IMAGE_BYTES) {
        warnings.push(`${file.name}: image exceeds the 10 MB local limit`)
        continue
      }
      const key = `${file.name.toLowerCase()}:${file.size}`
      if (known.has(key)) continue
      if (current.length + additions.length >= MAX_IMAGES) {
        warnings.push(`${file.name}: maximum ${MAX_IMAGES} images`)
        continue
      }
      known.add(key)
      const url = URL.createObjectURL(file)
      urlsRef.current.add(url)
      additions.push({
        id: `${key}:${crypto.randomUUID()}`,
        file,
        url,
        status: 'pending',
        statusText: 'Queued for local OCR',
        error: null,
        document: null,
        manualBoxes: [],
        dismissedAutoBoxes: [],
        dismissedEntityIds: [],
        undoStack: [],
        redoStack: [],
      })
    }
    if (warnings.length) setError(warnings.join('. '))
    if (!additions.length) return
    const next = [...current, ...additions]
    imagesRef.current = next
    setImages(next)
    if (!activeImageId) setActiveImageId(additions[0].id)
    void (async () => {
      for (const image of additions) await processImage(image)
    })()
  }

  const pointerPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget
    const bounds = canvas.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(canvas.width, (event.clientX - bounds.left) * canvas.width / bounds.width)),
      y: Math.max(0, Math.min(canvas.height, (event.clientY - bounds.top) * canvas.height / bounds.height)),
    }
  }

  const pointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeImage) return
    const point = pointerPoint(event)
    const hit = [...visibleBoxes].reverse().find((box) =>
      point.x >= box.x && point.x <= box.x + box.width &&
      point.y >= box.y && point.y <= box.y + box.height,
    )
    if (hit) {
      if (hit.source === 'manual') {
        updateImage(activeImage.id, (image) =>
          recordBoxEdit(image, {
            manualBoxes: image.manualBoxes.filter((box) => box.id !== hit.id),
          }),
        )
      } else {
        updateImage(activeImage.id, (image) =>
          recordBoxEdit(image, {
            dismissedAutoBoxes: [...image.dismissedAutoBoxes, hit.id],
            dismissedEntityIds: [...new Set([...image.dismissedEntityIds, hit.id.slice('auto-'.length)])],
          }),
        )
      }
      return
    }
    const start = point
    dragStartRef.current = start
    event.currentTarget.setPointerCapture(event.pointerId)
    setDraft({ x: start.x, y: start.y, width: 0, height: 0 })
  }

  const pointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const start = dragStartRef.current
    if (!start) return
    const point = pointerPoint(event)
    setDraft({
      x: Math.min(start.x, point.x),
      y: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    })
  }

  const pointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const start = dragStartRef.current
    if (!start || !activeImage) return
    const point = pointerPoint(event)
    const width = Math.abs(point.x - start.x)
    const height = Math.abs(point.y - start.y)
    if (width >= 2 && height >= 2) {
      manualIdRef.current += 1
      updateImage(activeImage.id, (image) =>
        recordBoxEdit(image, {
          manualBoxes: [...image.manualBoxes, {
          id: `manual-${manualIdRef.current}`,
          x: Math.min(start.x, point.x),
          y: Math.min(start.y, point.y),
          width,
          height,
          source: 'manual',
          }],
        }),
      )
    }
    dragStartRef.current = null
    setDraft(null)
  }

  const clearBoxes = () => {
    if (!activeImage) return
    updateImage(activeImage.id, (image) =>
      recordBoxEdit(image, {
        dismissedAutoBoxes: [
        ...new Set([...image.dismissedAutoBoxes, ...automaticBoxes.map((box) => box.id)]),
        ],
        manualBoxes: [],
        dismissedEntityIds: [...new Set([
          ...image.dismissedEntityIds,
          ...activeEntities.map((entity) => entity.id),
        ])],
      }),
    )
  }

  const undo = () => {
    if (!activeImage || !activeImage.undoStack.length) return
    updateImage(activeImage.id, (image) => {
      const previous = image.undoStack[image.undoStack.length - 1]
      return {
        ...image,
        ...previous,
        undoStack: image.undoStack.slice(0, -1),
        redoStack: [...image.redoStack, snapshotBoxes(image)],
      }
    })
  }

  const redo = () => {
    if (!activeImage || !activeImage.redoStack.length) return
    updateImage(activeImage.id, (image) => {
      const next = image.redoStack[image.redoStack.length - 1]
      return {
        ...image,
        ...next,
        undoStack: [...image.undoStack, snapshotBoxes(image)],
        redoStack: image.redoStack.slice(0, -1),
      }
    })
  }

  const toggleEntity = (entity: Entity) => {
    if (!activeImage) return
    updateImage(activeImage.id, (image) =>
      recordBoxEdit(image, {
        dismissedEntityIds: image.dismissedEntityIds.includes(entity.id)
          ? image.dismissedEntityIds.filter((id) => id !== entity.id)
          : [...image.dismissedEntityIds, entity.id],
        dismissedAutoBoxes: image.dismissedEntityIds.includes(entity.id)
          ? image.dismissedAutoBoxes.filter((id) => id !== `auto-${entity.id}`)
          : [...new Set([...image.dismissedAutoBoxes, `auto-${entity.id}`])],
      }),
    )
  }

  const addKeyword = () => {
    const keyword = keywordDraft.trim()
    if (!keyword) return
    setKeywords((previous) =>
      previous.some((value) => value.toLowerCase() === keyword.toLowerCase())
        ? previous
        : [...previous, keyword],
    )
    setKeywordDraft('')
  }

  const burnImage = (): HTMLCanvasElement => {
    if (!sourceCanvas) throw new Error('Image preview is not ready')
    const canvas = document.createElement('canvas')
    canvas.width = sourceCanvas.width
    canvas.height = sourceCanvas.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not prepare the redacted image')
    context.drawImage(sourceCanvas, 0, 0)
    context.fillStyle = '#000000'
    for (const box of visibleBoxes) {
      context.fillRect(
        Math.round(box.x),
        Math.round(box.y),
        Math.max(1, Math.ceil(box.width)),
        Math.max(1, Math.ceil(box.height)),
      )
    }
    return canvas
  }

  const downloadPng = async () => {
    if (!activeImage) return
    setExporting('png')
    setError(null)
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        burnImage().toBlob(
          (value) => value ? resolve(value) : reject(new Error('Could not encode the redacted PNG')),
          'image/png',
        )
      })
      downloadBlob(blob, `${safeFileName(activeImage.file.name)}.redacted.png`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not export the redacted PNG')
    } finally {
      setExporting(null)
    }
  }

  const downloadPdf = async () => {
    if (!activeImage) return
    setExporting('pdf')
    setError(null)
    try {
      const blob = await createRasterOnlyPdfBlob([burnImage()])
      downloadBlob(blob, `${safeFileName(activeImage.file.name)}.redacted.pdf`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not export the redacted PDF')
    } finally {
      setExporting(null)
    }
  }

  const reScan = () => {
    if (activeImage) void processImage(activeImage)
  }

  const ocrStatus = activeImage?.status === 'loading'
    ? activeImage.statusText
    : activeImage?.status === 'error'
      ? activeImage.statusText
      : activeImage?.status === 'ready'
        ? activeImage.statusText
        : 'Choose an image to scan locally'

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-4 px-4 py-4 md:px-8">
      <section
        aria-label="Image upload"
        className={`brutal-card relative flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-dashed bg-card px-5 py-4 text-center transition-colors ${
          dragging ? 'bg-[#fef3c7]' : 'hover:bg-[#fffdf8]'
        }`}
        onDragEnter={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          processFiles(Array.from(event.dataTransfer.files))
        }}
      >
        <input
          aria-label="Upload images for local redaction"
          type="file"
          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
          multiple
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onChange={(event) => {
            processFiles(Array.from(event.currentTarget.files ?? []))
            event.currentTarget.value = ''
          }}
        />
        <span className="flex items-center gap-2 text-sm font-extrabold">
          <ImagePlus className="size-5" aria-hidden="true" />
          Drop images or click to choose
        </span>
        <span className="text-xs font-medium text-muted-foreground">
          PNG · JPG · JPEG · WEBP · up to {MAX_IMAGES} images · scanned in your browser
        </span>
      </section>

      <section aria-label="Image redaction tools" className="brutal-card flex flex-col gap-3 rounded-2xl bg-card p-4">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Sensitive categories">
          {FILTER_CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              aria-pressed={enabled.has(category)}
              onClick={() => setEnabled((previous) => {
                const next = new Set(previous)
                if (next.has(category)) next.delete(category)
                else next.add(category)
                return next
              })}
              className={`brutal-pill rounded-full px-3 py-1.5 text-xs font-extrabold ${
                enabled.has(category) ? CATEGORY_COLORS[category] : 'bg-muted opacity-55 line-through'
              }`}
            >
              {CATEGORY_LABELS[category]}
            </button>
          ))}
        </div>

        {entities.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Detected entity redaction toggles">
            {entities.map((entity) => {
              const included = !activeImage?.dismissedEntityIds.includes(entity.id)
              return (
                <button
                  key={entity.id}
                  type="button"
                  aria-pressed={included}
                  title={entity.value}
                  onClick={() => toggleEntity(entity)}
                  className={`brutal-pill max-w-full truncate rounded-full px-3 py-1 text-xs font-bold ${
                    included ? CATEGORY_COLORS[entity.category] : 'bg-muted opacity-55 line-through'
                  }`}
                >
                  {CATEGORY_LABELS[entity.category]}: {entity.value}
                </button>
              )
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <form
            className="flex min-w-[240px] flex-1 items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              addKeyword()
            }}
          >
            <label htmlFor="image-redaction-keyword" className="sr-only">Custom keyword</label>
            <input
              id="image-redaction-keyword"
              value={keywordDraft}
              maxLength={80}
              onChange={(event) => setKeywordDraft(event.target.value)}
              placeholder="Custom keyword"
              className="h-10 min-w-0 flex-1 rounded-xl border-2 border-foreground bg-card px-3 text-sm font-medium"
            />
            <button type="submit" className="brutal-pill flex h-10 items-center gap-1 rounded-xl bg-foreground px-3 text-xs font-extrabold text-card hover:bg-primary hover:text-foreground">
              <Plus className="size-4" aria-hidden="true" />
              Add
            </button>
          </form>
          <button
            type="button"
            onClick={reScan}
            disabled={!activeImage || activeImage.status === 'loading'}
            className="brutal-pill inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#fef3c7] px-3 text-xs font-extrabold disabled:opacity-50"
          >
            {activeImage?.status === 'loading'
              ? <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              : <ScanLine className="size-4" aria-hidden="true" />}
            Re-scan Local OCR
          </button>
          <button
            type="button"
            onClick={undo}
            disabled={!activeImage?.undoStack.length}
            className="brutal-pill inline-flex h-10 items-center gap-1.5 rounded-xl bg-card px-3 text-xs font-extrabold disabled:opacity-50"
          >
            <Undo2 className="size-4" aria-hidden="true" />
            Undo
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!activeImage?.redoStack.length}
            className="brutal-pill inline-flex h-10 items-center gap-1.5 rounded-xl bg-card px-3 text-xs font-extrabold disabled:opacity-50"
          >
            <Redo2 className="size-4" aria-hidden="true" />
            Redo
          </button>
          <button
            type="button"
            onClick={clearBoxes}
            disabled={!visibleBoxes.length}
            className="brutal-pill inline-flex h-10 items-center gap-1.5 rounded-xl bg-card px-3 text-xs font-extrabold disabled:opacity-50"
          >
            <Trash2 className="size-4" aria-hidden="true" />
            Clear Boxes
          </button>
          <button
            type="button"
            onClick={() => { void downloadPng() }}
            disabled={!sourceCanvas || exporting !== null}
            className="brutal-pill inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-extrabold disabled:opacity-50"
          >
            <Download className="size-4" aria-hidden="true" />
            {exporting === 'png' ? 'Preparing PNG...' : 'Download Redacted PNG'}
          </button>
          <button
            type="button"
            onClick={() => { void downloadPdf() }}
            disabled={!sourceCanvas || exporting !== null}
            className="brutal-pill inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#bbf7d0] px-3 text-xs font-extrabold disabled:opacity-50"
          >
            <Download className="size-4" aria-hidden="true" />
            {exporting === 'pdf' ? 'Preparing PDF...' : 'Download PDF'}
          </button>
        </div>

        {keywords.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Custom keywords">
            {keywords.map((keyword) => (
              <li key={keyword} className="brutal-pill flex items-center gap-1 rounded-full bg-[#fed7aa] py-0.5 pl-2.5 pr-1 font-mono text-xs font-bold">
                {keyword}
                <button
                  type="button"
                  onClick={() => setKeywords((previous) => previous.filter((value) => value !== keyword))}
                  aria-label={`Remove keyword ${keyword}`}
                  className="rounded-full p-0.5 hover:bg-foreground/15"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div
        role="status"
        className="brutal-pill flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-[#e0f2fe] px-3 py-2 text-xs font-bold"
      >
        <span>{entities.length} sensitive {entities.length === 1 ? 'item' : 'items'}</span>
        <span>{visibleBoxes.length} black {visibleBoxes.length === 1 ? 'box' : 'boxes'}</span>
        <span className="inline-flex items-center gap-1.5">
          {activeImage?.status === 'loading' && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
          {ocrStatus}
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5">
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          0 bytes uploaded · Local only
        </span>
      </div>

      {error && <p role="alert" className="rounded-lg border-2 border-foreground bg-[#fee2e2] px-3 py-2 text-sm font-bold">{error}</p>}
      {activeImage?.status === 'error' && (
        <p role="alert" className="rounded-lg border-2 border-foreground bg-[#fef3c7] px-3 py-2 text-sm font-bold">
          {activeImage.error}
        </p>
      )}
      {activeImage?.status === 'ready' && entities.length === 0 && (
        <p className="rounded-lg border-2 border-foreground bg-[#fef3c7] px-3 py-2 text-sm font-bold">
          0 sensitive items detected locally — drag boxes on the image to redact manually.
        </p>
      )}

      <section aria-label="Protected image" className="brutal-card flex min-h-[300px] flex-1 items-center justify-center overflow-auto rounded-2xl bg-white p-3 md:min-h-[420px] md:p-5">
        {sourceCanvas ? (
          <canvas
            ref={canvasRef}
            aria-label={`Image preview for ${activeImage?.file.name ?? 'uploaded image'} with solid black redaction boxes`}
            className="block max-h-[70vh] w-full touch-none object-contain"
            onPointerDown={pointerDown}
            onPointerMove={pointerMove}
            onPointerUp={pointerUp}
            onPointerCancel={pointerUp}
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-center text-muted-foreground">
            <ImagePlus className="size-10" aria-hidden="true" />
            <p className="text-sm font-bold">Your original image will appear here</p>
            <p className="text-xs">Local OCR and black-box redaction stay in this browser.</p>
          </div>
        )}
      </section>
      {sourceCanvas && (
        <p className="text-center text-xs font-medium text-muted-foreground">
          Auto-detection covers text fields only — drag black boxes over photos, signatures, and stamps. Click a box to remove it.
        </p>
      )}

      {images.length > 0 && (
        <div className="flex gap-3 overflow-x-auto pb-2" aria-label="Uploaded image thumbnails">
          {images.map((image) => (
            <button
              key={image.id}
              type="button"
              aria-pressed={activeImageId === image.id}
              onClick={() => setActiveImageId(image.id)}
              className={`brutal-pill flex w-28 shrink-0 flex-col gap-1.5 rounded-xl p-1.5 text-left ${
                activeImageId === image.id ? 'bg-primary' : 'bg-card'
              }`}
            >
              <img src={image.url} alt="" className="h-16 w-full rounded-md border border-foreground/30 object-cover" />
              <span className="w-full truncate px-0.5 text-[10px] font-bold">{image.file.name}</span>
              <span className="px-0.5 text-[10px] font-medium">{image.statusText}</span>
            </button>
          ))}
        </div>
      )}
    </main>
  )
}
