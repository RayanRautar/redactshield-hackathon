import {
  detectEntities,
  isLikelyFormLabel,
  mergeEntities,
  isPlausibleDateCandidate,
  trimFieldValueRange,
  type Category,
  type Entity,
} from './redact.ts'
import type { PixelOcrBox } from './extract-text.ts'

interface SpatialBox extends PixelOcrBox {
  text: string
}

interface NormalizedText {
  text: string
  starts: number[]
  ends: number[]
}

interface FieldLabel {
  category: Category
  start: number
  end: number
  text: string
}

interface VisualRow {
  page: number
  boxes: SpatialBox[]
  y: number
  bottom: number
  height: number
}

interface NormalizedRow extends NormalizedText {
  boxIndices: number[]
  localStarts: number[]
}

const FIELD_LABELS: Array<{ category: Category; pattern: string }> = [
  {
    category: 'name',
    pattern: String.raw`(?:NAME\s+OF\s+(?:THE\s+)?PUPIL(?:\s+IN\s+FULL)?|CANDIDATE['’]?S?\s+(?:FULL\s+)?NAME|(?:MOTHER|FATHER|PARENT)['’]?S?\s+NAME|(?:GUARDIAN|SPOUSE|HUSBAND|WIFE|SIGNATORY|WITNESS)(?:['’]?S?\s+NAME)?|PATIENT\s+NAME|EMPLOYEE\s+NAME|STUDENT\s+NAME|FULL\s+NAME|ATTENDING\s+PHYSICIAN|CONTACT\s+PERSON|COMPLAINANT|APPLICANT|DOCTOR|DR\.?|NAME)`,
  },
  {
    category: 'demographic',
    pattern: String.raw`(?:MOTHER\s+TONGUE|SUB[- ]?CASTE|MARITAL\s+STATUS|BLOOD\s+GROUP|NATIONALITY|RELIGION|COMMUNITY|CATEGORY|GENDER|ETHNICITY|RACE|SEX|CASTE)`,
  },
  {
    category: 'govId',
    pattern: String.raw`(?:UID(?:AI)?(?:\s*(?:NO|NUMBER|ID)\.?)?(?:\s*\(AADHA?R\s+CARD\s+NO\.?)?|AADHA?R(?:\s+CARD)?(?:\s*(?:NO|NUMBER|ID))?|UNIQUE\s+IDENTIFICATION(?:\s+NUMBER)?|VIRTUAL\s*ID|VID|PERMANENT\s+ACCOUNT\s+NUMBER|PAN(?:\s*(?:NO|NUMBER|CARD))?|VOTER\s*ID|EPIC|PASSPORT(?:\s+SEVA\s+FILE(?:\s+NO)?)?|GSTIN|GST\s*(?:NO|NUMBER)|TAN(?:\s*(?:NO|NUMBER))?|CIN(?:\s*(?:NO|NUMBER))?|DIN(?:\s*(?:NO|NUMBER))?|UDYAM(?:\s*(?:NO|NUMBER))?|DRIVING\s+LICEN[CS]E|DL\s*(?:NO|NUMBER)|VEHICLE\s+REG(?:ISTRATION)?|UDISE(?:\s*(?:NO|NUMBER|CODE))?|APAAR(?:\s*(?:ID|NO|NUMBER))?|ABHA(?:\s*(?:ID|NO|NUMBER))?|NATIONAL\s*ID(?:\s*(?:NO|NUMBER))?|GENERAL\s+REGISTER(?:\s*(?:NO|NUMBER))?|G\.?\s*R\.?\s*(?:NO|NUMBER)|GR\s*(?:NO|NUMBER)|STUDENT\s*ID(?:\s*(?:NO|NUMBER))?|ROLL\s*(?:NO|NUMBER)|[L1I]\.?\s*C\.?\s*(?:NO|NUMBER)|T\.?\s*C\.?\s*(?:NO|NUMBER)|INDEX\s*(?:NO|NUMBER)|SEAT\s*(?:NO|NUMBER)|PRN|ENROLLMENT\s*(?:NO|NUMBER)|EMPLOYEE\s+CODE|EMP(?:LOYEE)?\s*ID|PATIENT\s*ID|MRN|UHID|OPD|IPD\s*(?:NO|NUMBER)|CASE\s*(?:\/|OR)\s*REF(?:ERENCE)?\s*(?:NO|NUMBER))`,
  },
  {
    category: 'upi',
    pattern: String.raw`(?:UPI(?:\s*(?:ID|HANDLE))?|VPA|IFSC(?:\s*(?:CODE|NO))?|MICR(?:\s*(?:CODE|NO|NUMBER))?|RTGS(?:\s*(?:UTR|REFERENCE|REF))?|NEFT(?:\s*(?:UTR|REFERENCE|REF))?|BANK\s+ACCOUNT(?:\s*(?:NO|NUMBER))?|ACCOUNT\s+(?:NO|NUMBER)|A\/C\s*(?:NO|NUMBER)|CREDIT\s+CARD|DEBIT\s+CARD|CARD(?:\s*(?:NO|NUMBER))?)`,
  },
  {
    category: 'phone',
    pattern: String.raw`(?:MOBILE(?:\s*(?:NO|NUMBER))?|PHONE(?:\s*(?:NO|NUMBER))?|CONTACT(?:\s*(?:NO|NUMBER))?|TELEPHONE(?:\s*(?:NO|NUMBER))?|LANDLINE)`,
  },
  {
    category: 'email',
    pattern: String.raw`(?:E[- ]?MAIL(?:\s*(?:ID|ADDRESS))?)`,
  },
  {
    category: 'address',
    pattern: String.raw`(?:PLACE\s+OF\s+(?:BIRTH|ORIGIN)(?:\s*\([^)]{0,40})?|LAST\s+SCHOOL(?:\s*\/\s*JUNIOR\s+COLLEGE)?\s+ATTENDED|EMPLOYER|INSTITUTION|VILLAGE|TOWN|CITY|TALUKA|TEHSIL|DIST(?:RICT)?|STATE|COUNTRY|WARD|ADDRESS|RESIDENCE|PIN\s+CODE|PINCODE|POSTAL\s*CODE|STREET|ROAD|MARG|NAGAR|LANE|SECTOR|COLONY|FLAT|BLDG|BUILDING)`,
  },
  {
    category: 'dob',
    pattern: String.raw`(?:DATE\s+OF\s+BIRTH(?:\s*\(IN\s+WORDS)?|DOB|D\.O\.B\.?|DATE\s+OF\s+ADMISSION|ADMISSION\s+DATE|DATE\s+OF\s+LEAVING|DATE\s+OF\s+LEAVING\s+SCHOOL|INVOICE\s+DATE|DUE\s+DATE|TRANSACTION\s+DATE|DATED|ISSUED|REPORT\s+DATE|DISCHARGE\s+DATE)`,
  },
  {
    category: 'medical',
    pattern: String.raw`(?:LAB\s+RESULT|TEST\s+RESULT|API\s+KEY|TREATMENT\s+PLAN|PRESCRIPTION|MEDICATION|DIAGNOSIS|IMPRESSION|CONDITION|SYMPTOM|COMPLAINT|PROCEDURE|ALLERGY|DIABETES|PASSCODE|PASSWORD|SECRET|TOKEN|HIV|OTP|PIN)`,
  },
]

function normalizeVisualRow(boxes: SpatialBox[]): NormalizedRow {
  let normalized = ''
  const starts: number[] = []
  const ends: number[] = []
  const boxIndices: number[] = []
  const localStarts: number[] = []
  const append = (char: string, globalStart: number, globalEnd: number, boxIndex: number, localStart: number) => {
    if (/\s/.test(char)) {
      if (normalized.endsWith(' ')) {
        ends[ends.length - 1] = Math.max(ends[ends.length - 1], globalEnd)
        return
      }
      normalized += ' '
      starts.push(globalStart)
      ends.push(globalEnd)
      boxIndices.push(boxIndex)
      localStarts.push(localStart)
      return
    }
    for (const upper of char.toUpperCase()) {
      normalized += upper
      starts.push(globalStart)
      ends.push(globalEnd)
      boxIndices.push(boxIndex)
      localStarts.push(localStart)
    }
  }

  for (const [boxIndex, box] of boxes.entries()) {
    if (boxIndex > 0 && normalized && !normalized.endsWith(' ')) {
      const previous = boxes[boxIndex - 1]
      append(' ', previous.end, Math.max(previous.end, Math.min(box.start, previous.end + 1)), boxIndex, 0)
    }
    for (let localStart = 0; localStart < box.text.length; localStart++) {
      append(box.text[localStart], box.start + localStart, box.start + localStart + 1, boxIndex, localStart)
    }
  }
  normalized = normalized
    .replace(/\bN0(?=[\s.:#-])/g, 'NO')
    .replace(/\b1D(?=[\s.:#-])/g, 'ID')
    .replace(/\bUD1SE\b/g, 'UDISE')
    .replace(/\bR0LL\b/g, 'ROLL')
  return { text: normalized, starts, ends, boxIndices, localStarts }
}

function labelsForRow(normalized: NormalizedRow): FieldLabel[] {
  const matches: FieldLabel[] = []
  for (const definition of FIELD_LABELS) {
    const regex = new RegExp(`\\b${definition.pattern}\\b`, 'gu')
    for (const match of normalized.text.matchAll(regex)) {
      if (match.index === undefined) continue
      matches.push({
        category: definition.category,
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
      })
    }
  }
  const ordered = matches
    .sort((a, b) => a.start - b.start || b.end - a.end)
    .filter((match, index, all) =>
      !all.slice(0, index).some((prior) => match.start < prior.end && prior.start < match.end),
    )
  return ordered.filter((match, index) => {
    const microAddressLabel = /^(?:VILLAGE|CITY|TALUKA|TEHSIL|DIST|DISTRICT|STATE|COUNTRY|WARD)$/u.test(match.text)
    if (!microAddressLabel || /[:\[]/.test(normalized.text.slice(match.end, match.end + 2))) return true
    const nextLabel = ordered[index + 1]?.start ?? normalized.text.length
    const boundary = Math.min(
      nextLabel,
      nextStopLabel(normalized.text, match.end),
      numberedBoundary(normalized.text, match.end),
    )
    const value = trimCandidate(normalized, match.end, boundary)
    return Boolean(value && normalized.text.slice(value.start, value.end).length > 1)
  })
}

function hasBoundaryLabel(normalized: NormalizedRow): boolean {
  if (labelsForRow(normalized).length) return true
  return /\b(?:BOARD|MEDIUM|PROGRESS|CONDUCT|REMARKS|STANDARD|CLASS|DIVISION|RESULT|LEAVING\s+CERTIFICATE)\b/u.test(normalized.text)
}

function nextStopLabel(text: string, start: number): number {
  const stopLabels = /\b(?:BOARD|MEDIUM|PROGRESS|CONDUCT|REMARKS|STANDARD|CLASS|DIVISION|RESULT|LEAVING\s+CERTIFICATE)\b/gu
  stopLabels.lastIndex = start
  return stopLabels.exec(text)?.index ?? text.length
}

function numberedBoundary(text: string, start: number): number {
  const prefix = /(?:^|\s)\d{1,2}\s*\./gu
  prefix.lastIndex = start
  const match = prefix.exec(text)
  if (!match || match.index === undefined) return text.length
  return match.index + (match[0].startsWith(' ') ? 1 : 0)
}

function trimCandidate(
  normalized: NormalizedText,
  start: number,
  end: number,
): { start: number; end: number } | null {
  return trimFieldValueRange(normalized.text, start, end)
}

function makeRowEntity(
  documentText: string,
  normalized: NormalizedRow,
  range: { start: number; end: number },
  category: Category,
): Entity | null {
  const start = Math.max(0, Math.min(documentText.length, normalized.starts[range.start] ?? documentText.length))
  const end = Math.max(start, Math.min(documentText.length, normalized.ends[range.end - 1] ?? start))
  const value = documentText.slice(start, end).trim()
  if (!value || isLikelyFormLabel(value) || (category === 'dob' && !isPlausibleDateCandidate(value))) return null
  return {
    id: `${category}-${start}-${end}`,
    start,
    end,
    value,
    category,
    source: 'label-paired',
    confidence: 0.95,
  }
}

function groupRows(boxes: SpatialBox[]): VisualRow[] {
  const ordered = [...boxes].sort((a, b) => a.page - b.page || a.y + a.height / 2 - (b.y + b.height / 2) || a.x - b.x)
  const rows: VisualRow[] = []
  for (const box of ordered) {
    let target: VisualRow | undefined
    for (const row of rows) {
      if (row.page !== box.page) continue
      const overlaps = row.boxes.some((other) => {
        const overlap = Math.max(0, Math.min(other.y + other.height, box.y + box.height) - Math.max(other.y, box.y))
        const minHeight = Math.max(1, Math.min(other.height, box.height))
        const centerDistance = Math.abs(other.y + other.height / 2 - (box.y + box.height / 2))
        return centerDistance <= 0.6 * minHeight || overlap / minHeight >= 0.4
      })
      if (overlaps) {
        target = row
        break
      }
    }
    if (!target) {
      target = { page: box.page, boxes: [], y: box.y, bottom: box.y + box.height, height: box.height }
      rows.push(target)
    }
    target.boxes.push(box)
    target.y = Math.min(target.y, box.y)
    target.bottom = Math.max(target.bottom, box.y + box.height)
    target.height = Math.max(target.height, box.height)
  }
  return rows
    .map((row) => ({ ...row, boxes: row.boxes.sort((a, b) => a.x - b.x) }))
    .sort((a, b) => a.page - b.page || a.y - b.y)
}

function hasNumberedPrefix(text: string): boolean {
  return /(?:^|\s)\d{1,2}\s*\./u.test(text)
}

function addEntity(entities: Entity[], entity: Entity | null) {
  if (!entity || entities.some((other) =>
    other.category === entity.category && other.start === entity.start && other.end === entity.end,
  )) return
  entities.push(entity)
}

function median(values: number[]): number {
  if (!values.length) return 1
  const ordered = [...values].sort((a, b) => a - b)
  return ordered[Math.floor(ordered.length / 2)]
}

function continueWrappedValue(
  documentText: string,
  rows: VisualRow[],
  rowIndex: number,
  anchorX: number,
  medianHeight: number,
  category: Category,
  entities: Entity[],
) {
  if (!['name', 'address', 'dob', 'medical'].includes(category)) return
  const origin = rows[rowIndex]
  let previousBottom = origin.bottom
  for (let index = rowIndex + 1; index < rows.length; index++) {
    const row = rows[index]
    if (row.page !== origin.page) break
    if (row.y - previousBottom > medianHeight * 1.8) break
    const normalizedRow = normalizeVisualRow(row.boxes)
    if (hasBoundaryLabel(normalizedRow) || row.boxes.some((box) => hasNumberedPrefix(box.text))) break
    const candidates = row.boxes.filter((box) =>
      box.x + box.width >= anchorX - medianHeight * 0.6 &&
      box.x >= anchorX - medianHeight * 0.6,
    )
    if (!candidates.length) break
    const normalized = normalizeVisualRow(candidates)
    const range = trimCandidate(normalized, 0, normalized.text.length)
    if (!range) break
    addEntity(entities, makeRowEntity(documentText, normalized, range, category))
    previousBottom = row.bottom
  }
}

export function detectSpatialEntities(
  text: string,
  pixelBoxes: readonly PixelOcrBox[],
): Entity[] {
  if (!text || !pixelBoxes.length) return []
  const boxes: SpatialBox[] = pixelBoxes
    .filter((box) => box.end > box.start && box.width > 0 && box.height > 0)
    .map((box) => ({
      ...box,
      text: text.slice(box.start, box.end),
    }))
    .filter((box) => box.text.trim().length > 0)
  const rows = groupRows(boxes)
  const entities: Entity[] = []
  const medianHeight = median(boxes.map((box) => box.height))

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex]
    const normalizedRow = normalizeVisualRow(row.boxes)
    const rowLabels = labelsForRow(normalizedRow)

    for (let labelIndex = 0; labelIndex < rowLabels.length; labelIndex++) {
      const label = rowLabels[labelIndex]
      const nextLabelStart = rowLabels[labelIndex + 1]?.start ?? normalizedRow.text.length
      const boundary = Math.min(
        nextLabelStart,
        nextStopLabel(normalizedRow.text, label.end),
        numberedBoundary(normalizedRow.text, label.end),
      )
      const valueRange = trimCandidate(normalizedRow, label.end, boundary)

      if (valueRange) {
        addEntity(entities, makeRowEntity(text, normalizedRow, valueRange, label.category))
        const box = row.boxes[normalizedRow.boxIndices[valueRange.start]]
        const localStart = normalizedRow.localStarts[valueRange.start]
        const anchorX = box
          ? box.x + box.width * localStart / Math.max(1, box.text.length)
          : row.boxes[0]?.x ?? 0
        continueWrappedValue(text, rows, rowIndex, anchorX, medianHeight, label.category, entities)
        continue
      }

      const lastLabelIndex = Math.max(0, label.end - 1)
      const labelBox = row.boxes[normalizedRow.boxIndices[lastLabelIndex]]
      const labelLocalEnd = normalizedRow.localStarts[lastLabelIndex] + 1
      const anchorX = labelBox
        ? labelBox.x + labelBox.width * labelLocalEnd / Math.max(1, labelBox.text.length)
        : row.boxes[0]?.x ?? 0
      continueWrappedValue(text, rows, rowIndex, anchorX, medianHeight, label.category, entities)
    }
  }

  return mergeEntities([], entities)
}

export function detectEntitiesWithSpatialBoxes(
  text: string,
  pixelBoxes: readonly PixelOcrBox[],
  options: { contextScan: boolean; keywords: string[] },
): Entity[] {
  const spatialEntities = detectSpatialEntities(text, pixelBoxes)
  return mergeEntities(spatialEntities, detectEntities(text, options))
}
