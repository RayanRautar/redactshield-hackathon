import type { Entity } from '@/lib/redact'
import type { OcrBox } from '@/lib/extract-text'

export interface VisualPdfOptions {
  sourceFile?: File
  boxes?: OcrBox[]
  entities?: Entity[]
}

export async function createRasterOnlyPdfBlob(pages: HTMLCanvasElement[]): Promise<Blob> {
  if (!pages.length) throw new Error('No rendered pages are available for export')
  const { jsPDF } = await import('jspdf')
  const pageWidth = 210
  const firstHeight = pageWidth * pages[0].height / pages[0].width
  const doc = new jsPDF({
    orientation: firstHeight > pageWidth ? 'portrait' : 'landscape',
    unit: 'mm',
    format: [pageWidth, firstHeight],
  })
  pages.forEach((page, index) => {
    const pageHeight = pageWidth * page.height / page.width
    if (index > 0) {
      doc.addPage([pageWidth, pageHeight], pageHeight > pageWidth ? 'portrait' : 'landscape')
    }
    doc.addImage(page.toDataURL('image/png'), 'PNG', 0, 0, pageWidth, pageHeight)
  })
  return doc.output('blob')
}

async function sourcePages(file: File): Promise<string[]> {
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name)) {
    const imageData = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onerror = () => reject(new Error('Could not read source image'))
      reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read source image'))
      reader.readAsDataURL(file)
    })
    const image = await loadImage(imageData)
    const canvas = window.document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not prepare source image')
    context.drawImage(image, 0, 0)
    return [canvas.toDataURL('image/png')]
  }

  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  const document = await task.promise
  const pages: string[] = []
  try {
    for (let index = 1; index <= document.numPages; index++) {
      const page = await document.getPage(index)
      const viewport = page.getViewport({ scale: 1.5 })
      const canvas = window.document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Could not render source PDF')
      await page.render({ canvas, canvasContext: context, viewport }).promise
      pages.push(canvas.toDataURL('image/png'))
      canvas.width = 0
      canvas.height = 0
    }
  } finally {
    await task.destroy()
  }
  return pages
}

async function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Could not prepare visual redaction'))
    image.src = dataUrl
  })
}

export async function createRedactedPdfBlob(
  text: string,
  fileName: string,
  options: VisualPdfOptions = {},
): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const visualPages = options.sourceFile && options.boxes?.length
    ? await sourcePages(options.sourceFile)
    : []
  if (visualPages.length) {
    const first = await loadImage(visualPages[0])
    const width = 210
    const height = width * first.height / first.width
    const doc = new jsPDF({ orientation: height > width ? 'portrait' : 'landscape', unit: 'mm', format: [width, height] })
    for (let index = 0; index < visualPages.length; index++) {
      const image = await loadImage(visualPages[index])
      const pageHeight = width * image.height / image.width
        const canvas = window.document.createElement('canvas')
        canvas.width = image.naturalWidth
        canvas.height = image.naturalHeight
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Could not create redacted visual page')
        context.drawImage(image, 0, 0)
        context.fillStyle = '#000000'
        for (const box of options.boxes ?? []) {
          if (box.page !== index + 1 || !options.entities?.some((entity) => box.start < entity.end && entity.start < box.end)) continue
          context.fillRect(
            Math.round(box.x / 1000 * canvas.width),
            Math.round(box.y / 1000 * canvas.height),
            Math.max(1, Math.ceil(box.width / 1000 * canvas.width)),
            Math.max(1, Math.ceil(box.height / 1000 * canvas.height)),
          )
        }
      if (index > 0) doc.addPage([width, pageHeight], pageHeight > width ? 'portrait' : 'landscape')
        doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, width, pageHeight)
        canvas.width = 0
        canvas.height = 0
    }
    return doc.output('blob')
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const margin = 16
  const width = doc.internal.pageSize.getWidth() - margin * 2
  const lines = doc.splitTextToSize(text || '(No extractable text)', width) as string[]
  doc.setFont('courier', 'normal')
  doc.setFontSize(9)
  let y = 18
  for (const line of lines) {
    if (y > doc.internal.pageSize.getHeight() - 16) {
      doc.addPage()
      y = 18
    }
    doc.text(line, margin, y)
    y += 4.5
  }
  return doc.output('blob')
}

export async function createMasterAuditPdf(
  totalFiles: number,
  completedFiles: number,
  failedFiles: number,
): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.text('RedactShield — Master Privacy Audit', 18, 24)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  doc.text(`Generated: ${new Date().toISOString()}`, 18, 34)
  doc.text(`Files received: ${totalFiles}`, 18, 46)
  doc.text(`Files redacted: ${completedFiles}`, 18, 54)
  doc.text(`Files requiring review: ${failedFiles}`, 18, 62)
  doc.text('All processing was performed in this browser unless an explicitly requested external AI scan was used.', 18, 76, { maxWidth: 170 })
  doc.text('Review every output before sharing. Automated detection may miss sensitive content.', 18, 90, { maxWidth: 170 })
  return doc.output('blob')
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  URL.revokeObjectURL(url)
}
