import type { PaddleOcrService as PaddleOcrServiceType } from 'ppu-paddle-ocr/web'

export interface OcrBox {
  start: number
  end: number
  page: number
  x: number
  y: number
  width: number
  height: number
  granularity?: 'word' | 'line'
}

export interface PixelOcrBox {
  start: number
  end: number
  page: number
  x: number
  y: number
  width: number
  height: number
  granularity?: 'word' | 'line'
}

export interface PixelOcrRegion {
  page: number
  x: number
  y: number
  width: number
  height: number
}

export interface CategorizedPixelRegion {
  page?: number
  x: number
  y: number
  width: number
  height: number
  category: string
  confidence?: number
}

export function deduplicatePixelRegions<T extends CategorizedPixelRegion>(
  regions: readonly T[],
): T[] {
  const deduplicated: T[] = []
  for (const region of regions) {
    const duplicateIndex = deduplicated.findIndex((other) => {
      if (other.category !== region.category || other.page !== region.page) return false
      const minHeight = Math.max(1, Math.min(other.height, region.height))
      const overlapY = Math.max(
        0,
        Math.min(other.y + other.height, region.y + region.height) - Math.max(other.y, region.y),
      )
      const sameRow = Math.abs(
        other.y + other.height / 2 - (region.y + region.height / 2),
      ) <= 0.6 * minHeight || overlapY / minHeight >= 0.4
      if (!sameRow) return false
      const overlapX = Math.max(
        0,
        Math.min(other.x + other.width, region.x + region.width) - Math.max(other.x, region.x),
      )
      const intersection = overlapX * overlapY
      const union = other.width * other.height + region.width * region.height - intersection
      return union > 0 && intersection / union > 0.6
    })
    if (duplicateIndex < 0) {
      deduplicated.push(region)
    } else if ((region.confidence ?? 0) > (deduplicated[duplicateIndex].confidence ?? 0)) {
      deduplicated[duplicateIndex] = region
    }
  }
  return deduplicated
}

export function getEntityPixelRegions(
  text: string,
  boxes: readonly PixelOcrBox[],
  entity: { start: number; end: number },
): PixelOcrRegion[] {
  const matching = boxes.filter((box) =>
    box.start < entity.end && entity.start < box.end,
  )
  const pages = [...new Set(matching.map((box) => box.page))]
  return pages.flatMap((page) => {
    const pageBoxes = matching.filter((box) => box.page === page)
    const lineBoxes = pageBoxes.filter((box) =>
      box.granularity === 'line' ||
      (box.granularity !== 'word' && text.slice(box.start, box.end).includes(' ')),
    )
    const wordBoxes = pageBoxes.filter((box) => !lineBoxes.includes(box))
    const relevant = wordBoxes.length ? wordBoxes : lineBoxes
    if (!relevant.length) return []
    const regions = relevant.flatMap((box) => {
      const lineLength = Math.max(1, box.end - box.start)
      const matchStart = Math.max(0, entity.start - box.start)
      const matchEnd = Math.min(lineLength, entity.end - box.start)
      if (matchEnd <= matchStart) return []
      const isLine = box.granularity === 'line' || lineBoxes.includes(box)
      const x = isLine ? box.x + box.width * matchStart / lineLength : box.x
      const width = isLine ? box.width * (matchEnd - matchStart) / lineLength : box.width
      return [{
        x,
        y: box.y,
        right: x + width,
        bottom: box.y + box.height,
      }]
    })
    if (!regions.length) return []
    const x = Math.min(...regions.map((region) => region.x))
    const y = Math.min(...regions.map((region) => region.y))
    const right = Math.max(...regions.map((region) => region.right))
    const bottom = Math.max(...regions.map((region) => region.bottom))
    return right > x && bottom > y
      ? [{ page, x, y, width: right - x, height: bottom - y }]
      : []
  })
}

export interface OcrPageResult {
  text: string
  confidence: number
  boxes: OcrBox[]
  pixelBoxes?: PixelOcrBox[]
}

export interface OcrAdapter {
  recognize(
    images: Array<{ page: number; dataUrl: string }>,
    onModelLoading?: () => void,
  ): Promise<OcrPageResult[]>
}

export interface ExtractedDocument {
  text: string
  confidence: number | null
  boxes: OcrBox[]
  pixelBoxes?: PixelOcrBox[]
  scanned: boolean
}

declare global {
  interface Window {
    redactShieldOcrAdapter?: OcrAdapter
  }
}

let registeredAdapter: OcrAdapter | null = null

export function registerOcrAdapter(adapter: OcrAdapter | null): void {
  registeredAdapter = adapter
}

interface PaddleRecognitionLine {
  text: string
  confidence: number
  box: { x: number; y: number; width: number; height: number }
}

let paddleOcrPromise: Promise<PaddleOcrServiceType> | null = null

async function getPaddleOcr(onModelLoading?: () => void): Promise<PaddleOcrServiceType> {
  if (!paddleOcrPromise) {
    onModelLoading?.()
    paddleOcrPromise = (async () => {
      const [{ PaddleOcrService }, ort] = await Promise.all([
        import('ppu-paddle-ocr/web'),
        import('onnxruntime-web'),
      ])
      ort.env.wasm.wasmPaths = {
        mjs: '/ocr/ort-wasm-simd-threaded.mjs',
        wasm: '/ocr/ort-wasm-simd-threaded.wasm',
      }
      ort.env.wasm.numThreads = 1
      const ocr = new PaddleOcrService({
        model: {
          detection: '/ocr/ch_PP-OCRv4_det_infer.onnx',
          recognition: '/ocr/ch_PP-OCRv4_rec_infer.onnx',
          charactersDictionary: '/ocr/ppocr_keys_v1.txt',
        },
        processing: { engine: 'canvas-native' },
        session: { executionProviders: ['wasm'] },
      })
      await ocr.initialize()
      return ocr
    })().catch((error: unknown) => {
      paddleOcrPromise = null
      throw error
    })
  }
  return paddleOcrPromise
}

async function getImageData(dataUrl: string): Promise<ImageData> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) {
        reject(new Error('Could not prepare image for local OCR'))
        return
      }
      context.drawImage(image, 0, 0)
      resolve(context.getImageData(0, 0, canvas.width, canvas.height))
    }
    image.onerror = () => reject(new Error('Could not read OCR image dimensions'))
    image.src = dataUrl
  })
}

async function recognizeWithPaddle(
  images: Array<{ page: number; dataUrl: string }>,
  onModelLoading?: () => void,
): Promise<OcrPageResult[]> {
  const ocr = await getPaddleOcr(onModelLoading)
  const results: OcrPageResult[] = []
  for (const image of images) {
    const pixels = await getImageData(image.dataUrl)
    const canvas = document.createElement('canvas')
    canvas.width = pixels.width
    canvas.height = pixels.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not prepare image for local OCR')
    context.putImageData(pixels, 0, 0)
    const output = await ocr.recognize(canvas, { flatten: false })
    if (!('lines' in output)) throw new Error('Local OCR returned an unsupported result')
    let text = ''
    const boxes: OcrBox[] = []
    const pixelBoxes: PixelOcrBox[] = []
    for (const line of output.lines) {
      const words = line.filter((item) => item.text.trim())
      if (!words.length) continue
      if (text) text += '\n'
      for (const [index, word] of words.entries()) {
        if (index > 0) text += ' '
        const value = word.text.trim()
        const start = text.length
        text += value
        const end = text.length
        const { x, y, width, height } = word.box
        if (![x, y, width, height].every(Number.isFinite)) continue
        const x0 = Math.max(0, Math.floor(x))
        const y0 = Math.max(0, Math.floor(y))
        const x1 = Math.min(pixels.width, Math.ceil(x + width))
        const y1 = Math.min(pixels.height, Math.ceil(y + height))
        if (x1 <= x0 || y1 <= y0) continue
        pixelBoxes.push({
          start,
          end,
          page: image.page,
          x: x0,
          y: y0,
          width: x1 - x0,
          height: y1 - y0,
          granularity: value.includes(' ') ? 'line' : 'word',
        })
        boxes.push({
          start,
          end,
          page: image.page,
          x: x0 / pixels.width * 1000,
          y: y0 / pixels.height * 1000,
          width: (x1 - x0) / pixels.width * 1000,
          height: (y1 - y0) / pixels.height * 1000,
          granularity: value.includes(' ') ? 'line' : 'word',
        })
      }
    }
    results.push({
      text,
      confidence: output.confidence,
      boxes,
      pixelBoxes,
    })
  }
  return results
}

function getOcrAdapter(): OcrAdapter | null {
  if (registeredAdapter) return registeredAdapter
  if (typeof window === 'undefined') return null
  return window.redactShieldOcrAdapter ?? { recognize: recognizeWithPaddle }
}

async function imageDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read image locally'))
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Could not read image locally'))
        return
      }
      resolve(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

async function renderPdfPages(file: File): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  const doc = await task.promise
  const images: string[] = []
  try {
    for (let index = 1; index <= doc.numPages; index++) {
      const page = await doc.getPage(index)
      const viewport = page.getViewport({ scale: 1.5 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Could not render this PDF locally')
      await page.render({ canvas, canvasContext: context, viewport }).promise
      images.push(canvas.toDataURL('image/png'))
      canvas.width = 0
      canvas.height = 0
    }
  } finally {
    await task.destroy()
  }
  return images
}

export async function renderVisualPages(file: File): Promise<HTMLCanvasElement[]> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  if (!isPdf) {
    const imageUrl = URL.createObjectURL(file)
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image()
        element.onload = () => resolve(element)
        element.onerror = () => reject(new Error('Could not render source image'))
        element.src = imageUrl
      })
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Could not render source image')
      context.drawImage(image, 0, 0)
      return [canvas]
    } finally {
      URL.revokeObjectURL(imageUrl)
    }
  }

  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  const doc = await task.promise
  const pages: HTMLCanvasElement[] = []
  try {
    for (let index = 1; index <= doc.numPages; index++) {
      const page = await doc.getPage(index)
      const viewport = page.getViewport({ scale: 1.5 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Could not render source PDF')
      await page.render({ canvas, canvasContext: context, viewport }).promise
      pages.push(canvas)
    }
  } finally {
    await task.destroy()
  }
  return pages
}

function textFromPdfItems(items: unknown[]): string {
  let line = ''
  const lines: string[] = []
  for (const item of items) {
    if (!item || typeof item !== 'object' || !('str' in item)) continue
    const textItem = item as { str: string; hasEOL?: boolean }
    line += textItem.str
    if (textItem.hasEOL) {
      lines.push(line)
      line = ''
    }
  }
  if (line) lines.push(line)
  return lines.join('\n')
}

function joinOcrPages(results: OcrPageResult[]): ExtractedDocument {
  let text = ''
  const boxes: OcrBox[] = []
  const pixelBoxes: PixelOcrBox[] = []
  const confidences: number[] = []
  for (const result of results) {
    if (text) text += '\n\n'
    const pageOffset = text.length
    text += result.text
    boxes.push(...result.boxes.map((box) => ({ ...box, start: box.start + pageOffset, end: box.end + pageOffset })))
    pixelBoxes.push(...(result.pixelBoxes ?? []).map((box) => ({
      ...box,
      start: box.start + pageOffset,
      end: box.end + pageOffset,
    })))
    if (Number.isFinite(result.confidence)) confidences.push(result.confidence)
  }
  return {
    text,
    confidence: confidences.length ? confidences.reduce((sum, value) => sum + value, 0) / confidences.length : null,
    boxes,
    pixelBoxes,
    scanned: true,
  }
}

export async function extractTextFromFile(
  file: File,
  onModelLoading?: () => void,
): Promise<ExtractedDocument> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name)
  if (!isPdf && !isImage) {
    return { text: await file.text(), confidence: null, boxes: [], scanned: false }
  }

  let digitalPages: string[] = []
  if (isPdf) {
    const pdfjs = await import('pdfjs-dist')
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
    const doc = await task.promise
    try {
      for (let index = 1; index <= doc.numPages; index++) {
        const page = await doc.getPage(index)
        const content = await page.getTextContent()
        digitalPages.push(textFromPdfItems(content.items))
      }
    } finally {
      await task.destroy()
    }
    if (digitalPages.every((page) => page.trim())) {
      return { text: digitalPages.join('\n\n'), confidence: null, boxes: [], scanned: false }
    }
  }

  const adapter = getOcrAdapter()
  if (!adapter) {
    return {
      text: digitalPages.join('\n\n'),
      confidence: null,
      boxes: [],
      scanned: true,
    }
  }
  const images = isPdf ? await renderPdfPages(file) : [await imageDataUrl(file)]
  const results = await adapter.recognize(
    images.map((dataUrl, index) => ({ page: index + 1, dataUrl })),
    onModelLoading,
  )
  if (!results.length) {
    return {
      text: digitalPages.join('\n\n'),
      confidence: null,
      boxes: [],
      scanned: true,
    }
  }

  const recognized = joinOcrPages(results)
  if (digitalPages.length) {
    const pages = [...digitalPages]
    for (const result of results) pages[result.boxes[0]?.page ? result.boxes[0].page - 1 : 0] = result.text
    return { ...recognized, text: pages.join('\n\n'), scanned: true }
  }
  return recognized
}

