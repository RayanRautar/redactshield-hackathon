export type Category =
  | 'name'
  | 'demographic'
  | 'email'
  | 'phone'
  | 'govId'
  | 'upi'
  | 'address'
  | 'dob'
  | 'medical'
  | 'custom'

export type RedactionStyle = 'block' | 'label' | 'synthetic'

export interface Entity {
  id: string
  start: number
  end: number
  value: string
  category: Category
  source: 'structured' | 'label-paired' | 'context' | 'keyword'
  confidence: number
}

export const CATEGORY_META: Record<
  Category,
  { label: string; tag: string; color: string }
> = {
  name: { label: 'Names', tag: 'NAME', color: 'var(--cat-name)' },
  demographic: { label: 'Demographics', tag: 'DEMOGRAPHIC', color: 'var(--cat-demographic)' },
  email: { label: 'Emails', tag: 'EMAIL', color: 'var(--cat-email)' },
  phone: { label: 'Phones', tag: 'PHONE', color: 'var(--cat-phone)' },
  govId: { label: 'Gov IDs', tag: 'GOV-ID', color: 'var(--cat-gov)' },
  upi: { label: 'UPI / Financial', tag: 'FINANCIAL', color: 'var(--cat-upi)' },
  address: { label: 'Addresses', tag: 'ADDRESS', color: 'var(--cat-address)' },
  dob: { label: 'DOB / Dates', tag: 'DOB', color: 'var(--cat-dob)' },
  medical: { label: 'Medical / Secrets', tag: 'MEDICAL', color: 'var(--cat-medical)' },
  custom: { label: 'Custom', tag: 'KEYWORD', color: 'var(--cat-custom)' },
}

export const FILTER_CATEGORIES: Category[] = [
  'name',
  'demographic',
  'email',
  'phone',
  'govId',
  'upi',
  'address',
  'dob',
  'medical',
]

export const VALID_CATEGORIES: ReadonlySet<Category> = new Set([
  'name',
  'demographic',
  'email',
  'phone',
  'govId',
  'upi',
  'address',
  'dob',
  'medical',
  'custom',
])

const PRIORITY: Record<Category, number> = {
  custom: 10,
  govId: 9,
  email: 8,
  upi: 7,
  dob: 6,
  phone: 5,
  address: 4,
  medical: 3,
  demographic: 2,
  name: 1,
}

interface NormalizedText {
  text: string
  originalStarts: number[]
  originalEnds: number[]
}

export interface CompactMappedText {
  compact: string
  indexMap: number[]
}

export function compactMap(raw: string): CompactMappedText {
  let compact = ''
  const indexMap: number[] = []
  for (let index = 0; index < raw.length; index++) {
    if (/\s/u.test(raw[index])) continue
    compact += raw[index]
    indexMap.push(index)
  }
  return { compact, indexMap }
}

export function normalizeStructuredSlots(value: string): string {
  return value
    .toUpperCase()
    .replace(/[‐‑‒–—]/gu, '-')
    .replace(/[O]/gu, '0')
    .replace(/[IL|]/gu, '1')
    .replace(/S/gu, '5')
    .replace(/B/gu, '8')
    .replace(/[\s-]+/gu, '')
}

const FORM_LABEL_WORDS = String.raw`(?:NAME|FULL|PUPIL|CANDIDATE|APPLICANT|EMPLOYEE|COMPLAINANT|WITNESS|PATIENT|DOCTOR|PHYSICIAN|MOTHER|FATHER|PARENT|GUARDIAN|SPOUSE|HUSBAND|WIFE|SIGNATORY|CONTACT|PERSON|DOB|DATE|BIRTH|ADMISSION|LEAVING|ISSUED|DATED|RELIGION|CASTE|COMMUNITY|CATEGORY|NATIONALITY|TONGUE|GENDER|SEX|MARITAL|STATUS|BLOOD|GROUP|ETHNICITY|RACE|ADDRESS|RESIDENCE|VILLAGE|TOWN|CITY|WARD|TALUKA|TEHSIL|DIST|DISTRICT|STATE|COUNTRY|STREET|ROAD|MARG|SCHOOL|COLLEGE|REGISTER|ROLL|STUDENT|INDEX|SEAT|ENROLLMENT|EMP|PATIENT|ACCOUNT|BANK|PHONE|MOBILE|EMAIL|MEDICAL|DIAGNOSIS|IMPRESSION|CONDITION|SYMPTOM|COMPLAINT|MEDICATION|PRESCRIPTION|ALLERGY|LAB|TEST|RESULT|PROCEDURE|TREATMENT|PLAN|PASSWORD|PASSCODE|TOKEN|SECRET|API|KEY|OTP|NO|NUMBER|ID|CODE|OF|THE|IN|FOR|AND|OR)`

export function isLikelyFormLabel(value: string, compact = value.replace(/\s+/gu, '')): boolean {
  const normalized = value.trim().toUpperCase()
  if (!normalized) return true
  if (/^\d{1,3}(?:[.)-]\s*|\s+)/u.test(normalized)) return true
  if (/:$|^[#:=|.,\s_-]+$/u.test(normalized)) return true
  if (/^(?:LEAVING CERTIFICATE|MEDICAL REPORT|INVOICE|BOARD|MEDIUM|PROGRESS|CONDUCT|REMARKS|STANDARD|CLASS|DIVISION|RESULT)$/u.test(normalized)) return true
  const words = normalized.replace(/[.:#=|()[\]{}'"-]/gu, ' ').trim().split(/\s+/u)
  return words.length > 0 && words.every((word) => new RegExp(`^${FORM_LABEL_WORDS}$`, 'u').test(word)) &&
    (!compact || compact.toUpperCase().replace(/[^A-Z]/gu, '').length > 0)
}

export function trimFieldValueRange(
  value: string,
  start = 0,
  end = value.length,
): { start: number; end: number } | null {
  let left = Math.max(0, start)
  let right = Math.min(value.length, end)
  const trimChars = /[\s:;#=|,.\[\]{}()'"`]/u
  while (left < right && trimChars.test(value[left])) left++
  while (right > left && trimChars.test(value[right - 1])) right--
  const leadingLabels = new RegExp(`^(?:${FORM_LABEL_WORDS})(?:\\s+${FORM_LABEL_WORDS}){0,5}\\s*[:#=|.-]?\\s+`, 'iu')
  const trailingLabels = new RegExp(`\\s+(?:${FORM_LABEL_WORDS})(?:\\s+${FORM_LABEL_WORDS}){0,3}\\s*[:#=|.-]?$`, 'iu')
  let candidate = value.slice(left, right)
  const leading = candidate.match(leadingLabels)
  if (leading) left += leading[0].length
  candidate = value.slice(left, right)
  const trailing = candidate.match(trailingLabels)
  if (trailing) right = left + (trailing.index ?? candidate.length)
  const result = value.slice(left, right).trim()
  if (!result || isLikelyFormLabel(result)) return null
  if (/^(?:[-_.\/\s]+|N\/?A|NIL|NONE|BLANK)$/iu.test(result)) return null
  return { start: left, end: right }
}

function normalizeDetectionText(source: string): NormalizedText {
  let text = ''
  const originalStarts: number[] = []
  const originalEnds: number[] = []
  let index = 0
  while (index < source.length) {
    if (/\s/.test(source[index])) {
      const start = index
      let hasLineBreak = false
      while (index < source.length && /\s/.test(source[index])) {
        if (source[index] === '\n' || source[index] === '\r') hasLineBreak = true
        index++
      }
      text += hasLineBreak ? '\n' : ' '
      originalStarts.push(start)
      originalEnds.push(index)
      continue
    }
    text += source[index]
    originalStarts.push(index)
    originalEnds.push(index + 1)
    index++
  }
  text = text
    .replace(/\bN0(?=[\s.:#-])/gi, 'NO')
    .replace(/\b1D(?=[\s.:#-])/gi, 'ID')
    .replace(/\bUD1SE\b/gi, 'UDISE')
    .replace(/\bR0LL\b/gi, 'ROLL')
  return { text, originalStarts, originalEnds }
}

const NAME_PART = String.raw`(?!(?:DOB|Date|Age|Gender|Address|Of|The|And|At|From|For|In|On|By|Email|Phone|Mobile|Department|Aadhaar|PAN|Passport|State|City|District|Taluka|Ward|PIN|UDISE|Roll|Student|Mother|Father|Full|Name)\b)\p{L}[\p{L}'’\-]*(?![ \t]*:)`
const PERSON_NAME = String.raw`${NAME_PART}(?:[ \t]+${NAME_PART}){0,5}`
const LABELLED_NAME = String.raw`(?:Name\s+of\s+(?:the\s+)?Pupil(?:\s+in\s+full)?|Candidate['’]s?\s+(?:Full\s+)?Name|Mother['’]s?\s+Name|Father['’]s?\s+Name|Parent['’]s?\s+Name|Guardian['’]s?\s+Name|Spouse|Husband|Wife|Signatory|Witness|Patient\s+Name|Employee\s+Name|Student\s+Name|Full\s+Name|Name|Prepared\s+by|Reported\s+by|Contact\s+Person|Attending\s+Physician|Doctor|Applicant|Complainant|Candidate|Employee|Patient)`
const ADDRESS_FIELDS = String.raw`(?:Place\s+of\s+(?:Birth|Origin)|Last\s+School(?:\s*\/\s*Junior\s+College)?\s+attended|Employer|Institution|Ward|Taluka|Tehsil|Dist(?:rict)?|State|Country|Street|Road|Village|Town|City|PIN\s+Code|Pincode|Postal\s*Code)`
const MONTH_PATTERN = String.raw`(?:JAN(?:UARY)?|FEB(?:RUARY)?|MAR(?:CH)?|APR(?:IL)?|MAY|JUN(?:E)?|JUL(?:Y)?|AUG(?:UST)?|SEP(?:TEMBER)?|OCT(?:OBER)?|NOV(?:EMBER)?|DEC(?:EMBER)?)`
const YEAR_WORDS = String.raw`(?:ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN|ELEVEN|TWELVE|THIRTEEN|FOURTEEN|FIFTEEN|SIXTEEN|SEVENTEEN|EIGHTEEN|NINETEEN|TWENTY|THIRTY|FORTY|FIFTY|SIXTY|SEVENTY|EIGHTY|NINETY|HUNDRED|THOUSAND|AND)`

interface Rule {
  category: Category
  regex: RegExp
  group?: number
  minValueLength?: number
  source: Entity['source'] | 'pattern'
}

const BASE_RULES: Rule[] = [
  {
    category: 'email',
    regex: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/giu,
    source: 'pattern',
  },
  {
    category: 'email',
    regex: /[A-Za-z0-9._%+-]+\s*@\s*[A-Za-z0-9.-]+\s*\.\s*[A-Za-z]{2,}/giu,
    source: 'pattern',
  },
  { category: 'govId', regex: /\b[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]\b/giu, source: 'pattern' },
  { category: 'govId', regex: /\b[A-Z]{3}\d{7}\b/giu, source: 'pattern' },
  { category: 'govId', regex: /\b[A-Z]\d{7}\b/giu, source: 'pattern' },
  { category: 'govId', regex: /\b\d{2}BH\d{4}[A-Z]{1,2}\b/giu, source: 'pattern' },
  { category: 'govId', regex: /\b[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{4}\b/giu, source: 'pattern' },
  { category: 'govId', regex: /\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]\b/giu, source: 'pattern' },
  { category: 'upi', regex: /\b[A-Z]{4}0[A-Z\d]{6}\b/giu, source: 'pattern' },
  { category: 'govId', regex: /\bUDYAM-[A-Z]{2}-\d{2}-\d{7}\b/giu, source: 'pattern' },
  { category: 'govId', regex: /\b[A-Z]{4}\d{5}[A-Z]\b/giu, source: 'pattern' },
  { category: 'govId', regex: /\b[A-Z]{3}\d{7,8}\b/giu, source: 'pattern' },
  { category: 'govId', regex: /\b\d{3}-\d{2}-\d{4}\b/gu, source: 'pattern' },
  { category: 'govId', regex: /\b[A-Z]{2}[ ]?\d{2}[ ]?\d{2}[ ]?\d{2}[ ]?[A-D]\b/giu, source: 'pattern' },
  { category: 'upi', regex: /\b[A-Z0-9._-]{2,64}@[A-Z][A-Z0-9-]{1,31}\b(?!\.[A-Z]{2,})/giu, source: 'pattern' },
  {
    category: 'govId',
    regex: /(?:Permanent\s+Account\s+Number|PAN)(?:\s*(?:No|Number|Card))?\.?\s*[:#-]?\s*([A-Z0-9]{5}[0-9OIl]{4}[A-Z0-9])\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'govId',
    regex: /(?:Voter\s*ID|EPIC)(?:\s*(?:No|Number))?\.?\s*[:#-]?\s*([A-Z0-9]{3}[0-9OIl]{7})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'govId',
    regex: /(?:Passport)(?:\s*(?:No|Number))?\.?\s*[:#-]?\s*([A-Z][0-9OIl]{7})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'govId',
    regex: /(?:GSTIN|GST\s*(?:No|Number))\.?\s*[:#-]?\s*([0-9OIl]{2}[A-Z0-9]{5}[0-9OIl]{4}[A-Z0-9][A-Z0-9]Z[A-Z0-9])\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'upi',
    regex: /(?:IFSC)(?:\s*(?:Code|No))?\.?\s*[:#-]?\s*([A-Z0-9]{4}[0O][A-Z0-9]{6})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'govId',
      regex: /(?:UDISE(?:\s*(?:No|Number|Code))?|APAAR(?:\s*(?:ID|No|Number))?|ABHA(?:\s*(?:ID|No|Number))?|National\s*ID(?:\s*(?:No|Number))?|General\s+Register(?:\s*(?:No|Number))?|G\.?\s*R\.?\s*(?:No|Number)|GR\s*(?:No|Number)|Student\s*ID(?:\s*(?:No|Number))?|Roll\s*(?:No|Number)|[LI1]\.?\s*C\.?\s*(?:No|Number)|T\.?\s*C\.?\s*(?:No|Number)|Index\s*(?:No|Number)|Seat\s*(?:No|Number)|PRN|Enrollment\s*(?:No|Number)|Employee\s+Code|Emp(?:loyee)?\s*ID|Patient\s*ID|MRN|UHID|OPD|IPD\s*(?:No|Number)|Case\s*(?:\/|or)\s*Ref(?:erence)?\s*(?:No|Number))\.?\s*[:#-]?\s*([A-Z0-9OIl/-]{2,32})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'upi',
    regex: /(?:UPI(?:\s*(?:ID|Handle))?)\s*[:#-]?\s*([A-Z0-9._-]{2,64}@[A-Z0-9.-]{2,32})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'govId',
    regex: /(?:Aadhaar|Aadhar|UID(?:AI)?|Unique\s+Identification(?:\s+Number)?)(?:\s*(?:Card\s*)?(?:No|Number|ID)\.?)?(?:\s*\(Aadha?r\s+Card\s+No\.?\))?\.?\s*[:#-]?\s*([0-9OIl]{4}(?:[ -]?[0-9OIl]{4}){2})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'govId',
    regex: /(?:Virtual\s*ID|VID)\s*(?:No|Number)?\.?\s*[:#-]?\s*(\d{16})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'govId',
    regex: /(?:TAN)\s*(?:No|Number)?\.?\s*[:#-]?\s*([A-Z]{4}\d{5}[A-Z])\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'govId',
    regex: /(?:CIN)\s*(?:No|Number)?\.?\s*[:#-]?\s*([A-Z]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'govId',
    regex: /(?:DIN)\s*(?:No|Number)?\.?\s*[:#-]?\s*(\d{8})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'govId',
    regex: /(?:Driving\s*Licence|Driving\s*License|DL)\s*(?:No|Number)?\.?\s*[:#-]?\s*([A-Z]{2}\d{2}\s?\d{4}\s?\d{7,11})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'govId',
    regex: /(?:Passport(?:\s+Seva\s+File)?|File\s*No)\s*(?:No|Number)?\.?\s*[:#-]?\s*([A-Z0-9/-]{6,20})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'address',
    regex: new RegExp(String.raw`\b(?:PIN(?:\s*Code)?|Pincode|Postal\s*Code)\s*[:#-]?\s*([1-9]\d{5})\b`, 'giu'),
    group: 1,
    source: 'pattern',
  },
  {
    category: 'address',
    regex: /\b(?:[A-Z][A-Z .'-]{2,35}(?:City|Road|Rd|Marg|Nagar|Lane|Sector|Colony|Flat|Bldg|Building|Ward|Taluka|District|State)[A-Z .,'-]{0,60})\b([1-9]\d{2}\s?\d{3})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'phone',
    regex: /(?<!\d)(?:\+91[ -]?|0[ -]?)?[6-9]\d{4}[ -]?\d{5}(?!\d)/gu,
    source: 'pattern',
  },
  {
    category: 'phone',
    regex: /(?:Landline|Telephone|Phone|Contact|Mobile)(?:\s*(?:No|Number))?\.?\s*[:#-]?\s*(\+?[\d][\d ()/-]{5,18}\d)\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'phone',
    regex: /\+\d{1,3}[ -]?(?:\(\d{1,4}\)[ -]?)?\d{2,5}(?:[ -]?\d{2,5}){1,3}/gu,
    source: 'pattern',
  },
  { category: 'phone', regex: /\(\d{3}\)[ ]?\d{3}-\d{4}/gu, source: 'pattern' },
  {
    category: 'address',
    regex: /(?:Residential|Permanent|Home|Mailing|Current)?\s*Address\s*[:#-]\s*([^\n;]+)/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'address',
    regex: new RegExp(
      String.raw`\b\d{1,5}[A-Z]?[ \t]+(?:[A-Z][\p{L}]+[ \t]+){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Marg|Nagar|Boulevard|Blvd|Drive|Way|Place)\b(?:,[ \t]*[A-Z][\p{L}]+(?:[ \t]+[A-Z][\p{L}]+)*)*(?:,?[ \t]*(?:[A-Z]{2}[ \t]+\d{5}|\d{5,6}|[A-Z]{1,2}\d[A-Z\d]?[ \t]+\d[A-Z]{2}))?`,
      'giu',
    ),
    source: 'pattern',
  },
  {
    category: 'name',
    regex: new RegExp(String.raw`\b(?:Mr|Mrs|Ms|Miss|Dr|Prof|Shri|Smt)\.?\s+(${PERSON_NAME})`, 'giu'),
    group: 1,
    source: 'pattern',
  },
  {
    category: 'name',
    regex: new RegExp(String.raw`\b${LABELLED_NAME}\s*[:#-]?\s*(${PERSON_NAME})`, 'giu'),
    group: 1,
    source: 'pattern',
  },
  {
    category: 'demographic',
    regex: /\b(?:Religion|Caste|Sub[- ]?caste|Community|Category|Nationality|Mother\s+Tongue|Gender|Sex|Marital\s+Status|Blood\s+Group|Race|Ethnicity)\s*[:#-]?\s*([\p{L}][\p{L}'’+-]*(?:[ \t]+[\p{L}][\p{L}'’+-]*){0,2})/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'dob',
    regex: /\b(?:DOB|D\.O\.B\.?|Date\s+of\s+Birth|Date\s+of\s+Admission|Admission\s+Date|Date\s+of\s+Leaving|Date\s+of\s+Leaving\s+School|Invoice\s+Date|Due\s+Date|Transaction\s+Date|Dated|Issued|Report\s+Date|Discharge\s+Date)\s*(?:is\s*)?[:#-]?\s*((?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4})|(?:\d{4}[./-]\d{1,2}[./-]\d{1,2})|(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4})|(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?[,]?\s+\d{4})|(?:\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4})|(?:[A-Z-]+(?:\s+[A-Z-]+){1,9}\s+(?:THOUSAND|HUNDRED|MILLION)\b[A-Z -]*))/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'dob',
    regex: /\b(?:0?[1-9]|[12]\d|3[01])[./-](?:0?[1-9]|1[0-2])[./-](?:19\d{2}|20\d{2}|2100)\b|\b(?:19\d{2}|20\d{2}|2100)[./-](?:0?[1-9]|1[0-2])[./-](?:0?[1-9]|[12]\d|3[01])\b|\b(?:0?[1-9]|[12]\d|3[01])\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(?:19\d{2}|20\d{2}|2100)\b/giu,
    source: 'pattern',
  },
  {
    category: 'dob',
    regex: new RegExp(String.raw`\b${MONTH_PATTERN}\s+(?:19\d{2}|20\d{2}|2100|${YEAR_WORDS}(?:[ -]+${YEAR_WORDS}){0,6})\b`, 'giu'),
    source: 'pattern',
  },
  {
    category: 'dob',
    regex: /\b(?:FOURTEENTH|ELEVENTH|TWENTIETH|THIRTIETH|FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINTH|TENTH|TWELFTH|THIRTEENTH|FIFTEENTH|SIXTEENTH|SEVENTEENTH|EIGHTEENTH|NINETEENTH|TWENTY[- ]FIRST|TWENTY[- ]SECOND|TWENTY[- ]THIRD|TWENTY[- ]FOURTH|TWENTY[- ]FIFTH|TWENTY[- ]SIXTH|TWENTY[- ]SEVENTH|TWENTY[- ]EIGHTH|TWENTY[- ]NINTH)\s+(?:JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER)\s+(?:ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN|ELEVEN|TWELVE|THIRTEEN|FOURTEEN|FIFTEEN|SIXTEEN|SEVENTEEN|EIGHTEEN|NINETEEN|TWENTY|THIRTY|FORTY|FIFTY|SIXTY|SEVENTY|EIGHTY|NINETY|TWO\s+THOUSAND|NINETEEN\s+HUNDRED|TWO\s+THOUSAND)\b(?:[ -]+[A-Z]+\b){0,4}/giu,
    source: 'pattern',
  },
  {
    category: 'address',
    regex: new RegExp(
      String.raw`\b${ADDRESS_FIELDS}\s*(?:No\.?)?\s*[:#-]\s*([^\n;]+?)(?=\s+${ADDRESS_FIELDS}\s*(?:No\.?)?\s*[:#-]|\n|;|$)`,
      'giu',
    ),
    group: 1,
    minValueLength: 1,
    source: 'pattern',
  },
  {
    category: 'upi',
    regex: /\b(?:Bank\s+Account|Account\s+(?:No|Number)|A\/C\s*(?:No|Number))\s*[:#-]?\s*(\d{9,18})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'upi',
    regex: /\b(?:MICR)\s*(?:Code|No|Number)?\s*[:#-]?\s*(\d{9})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'upi',
    regex: /\b(?:RTGS|NEFT)\s*(?:UTR|Reference|Ref)?\s*[:#-]?\s*([A-Z0-9]{16,22})\b/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'medical',
    regex: /\b(?:Diagnosis|Impression|Condition|Symptom|Complaint|Prescription|Medication|Allergy|Lab\s+Result|Test\s+Result|Procedure|Treatment\s+Plan|HIV|Diabetes|Password|Passcode|OTP|Secret|Token|API\s+Key)\s*[:#-]?\s*([^\n;]{2,80}?)(?=;|\n|\s+(?:\d{1,2}\.|Diagnosis|Impression|Condition|Symptom|Complaint|Prescription|Medication|Allergy|Lab\s+Result|Test\s+Result|Procedure|Treatment\s+Plan|Password|Passcode|OTP|Secret|Token|API\s+Key)\b|$)/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'address',
    regex: /\b(?:Last\s+School(?:\s*\/\s*Junior\s+College)?\s+attended)\s*[:#-]?\s*([^\n;]{2,100}?)(?=\s+\d{1,2}\.|$)/giu,
    group: 1,
    source: 'pattern',
  },
  {
    category: 'dob',
    regex: /\b(?:DOB|D\.O\.B\.?|Date\s+of\s+Birth)\s*(?:is\s*)?[:#-]?\s*((?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4})|(?:\d{4}[./-]\d{1,2}[./-]\d{1,2})|(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4})|(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?[,]?\s+\d{4}))/giu,
    group: 1,
    source: 'pattern',
  },
]

const CONTEXT_RULES: Rule[] = [
  {
    category: 'name',
    regex: new RegExp(
      String.raw`(?:manager|approved\s+by|coverage\s+by|reference|referred\s+by|spoke\s+with|signed\s+by|escalated\s+to|reviewed\s+by|colleague|supervisor|witness)[,:]?\s+(${PERSON_NAME})`,
      'giu',
    ),
    group: 1,
    source: 'context',
  },
]

function runRule(text: string, rule: Rule, out: Entity[]) {
  rule.regex.lastIndex = 0
  for (const match of text.matchAll(rule.regex)) {
    const full = match[0]
    const value = rule.group ? match[rule.group] : full
    if (!value || match.index === undefined) continue
    const offset = rule.group ? full.lastIndexOf(value) : 0
    const start = match.index + offset
    const trimmed = value.replace(/[\s.,;]+$/, '')
    if (trimmed.length < (rule.minValueLength ?? 2)) continue
    if (rule.category === 'dob' && !isPlausibleDateCandidate(trimmed)) continue
    if (isLikelyFormLabel(trimmed)) continue
    out.push({
      id: '',
      start,
      end: start + trimmed.length,
      value: trimmed,
      category: rule.category,
      source: rule.source === 'pattern'
        ? rule.group ? 'label-paired' : 'structured'
        : rule.source,
      confidence: rule.source === 'context'
        ? 0.74
        : rule.source === 'pattern' && rule.group
          ? 0.94
          : rule.category === 'dob' || rule.category === 'address'
            ? 0.68
            : 0.86,
    })
  }
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const MONTH_NAMES = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
]
const ORDINAL_DAYS: Record<string, number> = {
  FIRST: 1, SECOND: 2, THIRD: 3, FOURTH: 4, FIFTH: 5, SIXTH: 6, SEVENTH: 7,
  EIGHTH: 8, NINTH: 9, TENTH: 10, ELEVENTH: 11, TWELFTH: 12, THIRTEENTH: 13,
  FOURTEENTH: 14, FIFTEENTH: 15, SIXTEENTH: 16, SEVENTEENTH: 17,
  EIGHTEENTH: 18, NINETEENTH: 19, TWENTIETH: 20, THIRTIETH: 30,
  ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, SIX: 6, SEVEN: 7, EIGHT: 8, NINE: 9,
  TEN: 10, ELEVEN: 11, TWELVE: 12, THIRTEEN: 13, FOURTEEN: 14, FIFTEEN: 15, SIXTEEN: 16,
  SEVENTEEN: 17, EIGHTEEN: 18, NINETEEN: 19, TWENTY: 20, THIRTY: 30,
  'TWENTY FIRST': 21, 'TWENTY SECOND': 22, 'TWENTY THIRD': 23,
  'TWENTY FOURTH': 24, 'TWENTY FIFTH': 25, 'TWENTY SIXTH': 26,
  'TWENTY SEVENTH': 27, 'TWENTY EIGHTH': 28, 'TWENTY NINTH': 29,
  'TWENTY ONE': 21, 'TWENTY TWO': 22, 'TWENTY THREE': 23, 'TWENTY FOUR': 24,
  'TWENTY FIVE': 25, 'TWENTY SIX': 26, 'TWENTY SEVEN': 27, 'TWENTY EIGHT': 28,
  'TWENTY NINE': 29, 'THIRTY ONE': 31,
}
function isValidCalendarDate(day: number, month: number, year?: number): boolean {
  if (!Number.isInteger(day) || day < 1 || day > 31 || !Number.isInteger(month) || month < 1 || month > 12) return false
  if (year === undefined) return true
  if (year < 1900 || year > 2100) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function isPlausibleDateCandidate(value: string): boolean {
  const text = value.toUpperCase().replace(/\s+/gu, ' ').trim()
  const numeric = text.match(/\b(\d{1,4})\s*([./-])\s*(\d{1,2})\s*\2\s*(\d{1,4})\b/u)
  if (numeric) {
    const first = Number(numeric[1])
    const second = Number(numeric[3])
    const third = Number(numeric[4])
    const yearFirst = numeric[1].length === 4
    return yearFirst
      ? isValidCalendarDate(third, second, first)
      : isValidCalendarDate(first, second, third < 100 ? 2000 + third : third)
  }

  const monthMatch = new RegExp(`\\b${MONTH_PATTERN}\\b`, 'u').exec(text)
  const yearNumber = /\b(?:19\d{2}|20\d{2}|2100)\b/u.exec(text)
  const spelledYear = new RegExp(`\\b${YEAR_WORDS}(?:[ -]+${YEAR_WORDS}){0,5}\\s+(?:THOUSAND|HUNDRED)\\b|\\bTWO\\s+THOUSAND(?:[ -]+${YEAR_WORDS}){0,4}`, 'u').test(text)
  if (monthMatch) {
    const month = MONTH_NAMES.findIndex((name) =>
      name.startsWith(monthMatch[0]) || monthMatch[0].startsWith(name.slice(0, 3)),
    ) + 1
    const beforeMonth = text.slice(0, monthMatch.index)
    const afterMonth = text.slice(monthMatch.index + monthMatch[0].length)
    const dayWord = Object.entries(ORDINAL_DAYS)
      .sort((a, b) => b[0].length - a[0].length)
      .find(([word]) => new RegExp(`\\b${escapeRegex(word)}\\b`, 'u').test(beforeMonth))
    const numericDay = beforeMonth.match(/\b(3[01]|[12]\d|0?[1-9])(?:ST|ND|RD|TH)?\s*$/u)
      ?? afterMonth.match(/^\s*(3[01]|[12]\d|0?[1-9])(?:ST|ND|RD|TH)?\b/u)
    const afterDayWord = Object.entries(ORDINAL_DAYS)
      .sort((a, b) => b[0].length - a[0].length)
      .find(([word]) => new RegExp(`^\\s*${escapeRegex(word)}\\b`, 'u').test(afterMonth))
    const day = dayWord?.[1]
      ? ORDINAL_DAYS[dayWord[0]]
      : numericDay
        ? Number(numericDay[1])
        : afterDayWord
          ? ORDINAL_DAYS[afterDayWord[0]]
          : undefined
    if (day !== undefined && !isValidCalendarDate(day, month, yearNumber ? Number(yearNumber[0]) : undefined)) return false
    return Boolean(day !== undefined || yearNumber || spelledYear)
  }

  return spelledYear
}

const NAME_STOPWORDS = new Set([
  'The', 'Her', 'His', 'She', 'They', 'This', 'Date', 'Ref', 'Dob', 'Age',
  'Of', 'And', 'At', 'From', 'For', 'In', 'On', 'By', 'Mother', 'Father',
  'Caste', 'Student', 'Patient',
])

const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
]
const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
]

export function isValidAadhaarVerhoeff(value: string): boolean {
  const digits = value.replace(/\D/g, '')
  if (!/^[2-9]\d{11}$/.test(digits)) return false
  let checksum = 0
  for (let index = 0; index < digits.length; index++) {
    const digit = Number(digits[digits.length - index - 1])
    checksum = VERHOEFF_D[checksum][VERHOEFF_P[index % 8][digit]]
  }
  return checksum === 0
}

function addGenericAadhaarMatches(text: string, out: Entity[]) {
  const regex = /(^|[^A-Z0-9])([2-9]\d{3}(?:[ -]?\d{4}){2})(?![A-Z0-9])/giu
  for (const match of text.matchAll(regex)) {
    const value = match[2]
    if (!value || match.index === undefined) continue
    const start = match.index + match[0].lastIndexOf(value)
    const hasAadhaarLabel = /\b(?:Aadhaar|Aadhar|UID(?:AI)?)\b/i.test(text.slice(Math.max(0, start - 48), start))
    if (!hasAadhaarLabel && !isValidAadhaarVerhoeff(value)) continue
    out.push({
      id: '',
      start,
      end: start + value.length,
      value,
      category: 'govId',
      source: 'structured',
      confidence: hasAadhaarLabel ? 0.99 : 0.92,
    })
  }
}

function addCompactAadhaarMatches(text: string, out: Entity[]) {
  const mapped = compactMap(text)
  const regex = /[0-9OIl|SB-]{12,14}/giu
  for (const match of mapped.compact.matchAll(regex)) {
    if (match.index === undefined) continue
    const digits = normalizeStructuredSlots(match[0])
    if (!/^[2-9]\d{11}$/u.test(digits)) continue
    const start = mapped.indexMap[match.index]
    const end = mapped.indexMap[match.index + match[0].length - 1] + 1
    if (start === undefined || !Number.isFinite(end)) continue
    const value = text.slice(start, end)
    const labeled = /\b(?:AADHA?R|UID(?:AI)?)\b/iu.test(text.slice(Math.max(0, start - 60), start))
    if (!labeled && !isValidAadhaarVerhoeff(digits)) continue
    out.push({
      id: '',
      start,
      end,
      value,
      category: 'govId',
      source: 'structured',
      confidence: labeled ? 0.99 : 0.95,
    })
  }
}

const DEMOGRAPHIC_VALUES = String.raw`(?:HINDU|MUSLIM|CHRISTIAN|SIKH|BUDDHIST|JAIN|PARSI|ZOROASTRIAN|JEWISH|INDIAN|MARATHI|HINDI|TAMIL|TELUGU|KANNADA|MALAYALAM|GUJARATI|BENGALI|PUNJABI|URDU|KONKANI|ODIA|ASSAMESE|SINDHI|SC|ST|OBC|NT|VJ|SBC|EWS)`
const DEMOGRAPHIC_CONTEXT = /\b(?:patient|student|applicant|employee|person|pupil|candidate|individual|personal|demographic|religion|caste|community|category|nationality|language|mother tongue|gender|sex|marital|blood group|ethnicity|race)\b/iu
const INSTITUTIONAL_CONTEXT = /\b(?:trust|calendar|organization|organisation|corporate|board|medium|school|college|university|company|department|invoice|registered office)\b/iu

function addDemographicFallbacks(text: string, out: Entity[]) {
  const regex = new RegExp(`\\b${DEMOGRAPHIC_VALUES}\\b`, 'giu')
  for (const match of text.matchAll(regex)) {
    if (match.index === undefined) continue
    const start = match.index
    const value = match[0]
    const lineStart = text.lastIndexOf('\n', start - 1) + 1
    const lineEndIndex = text.indexOf('\n', start + value.length)
    const lineEnd = lineEndIndex < 0 ? text.length : lineEndIndex
    const line = text.slice(lineStart, lineEnd).trim()
    const before = text.slice(Math.max(0, start - 120), start)
    const after = text.slice(start + value.length, Math.min(text.length, start + value.length + 80))
    const isIsolatedValue = line.toUpperCase() === value.toUpperCase()
    const nearPersonalContext = DEMOGRAPHIC_CONTEXT.test(`${before} ${after}`) && !INSTITUTIONAL_CONTEXT.test(`${before} ${after}`)
    if (!isIsolatedValue && !nearPersonalContext) continue
    out.push({
      id: '',
      start,
      end: start + value.length,
      value,
      category: 'demographic',
      source: 'context',
      confidence: isIsolatedValue ? 0.78 : 0.68,
    })
  }
}

function isValidLuhn(value: string): boolean {
  const digits = value.replace(/\D/g, '')
  if (digits.length < 13 || digits.length > 19) return false
  let sum = 0
  let double = false
  for (let index = digits.length - 1; index >= 0; index--) {
    let digit = Number(digits[index])
    if (double) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
    double = !double
  }
  return sum % 10 === 0
}

function addLuhnCardMatches(text: string, out: Entity[]) {
  const regex = /\b(?:Credit\s+Card|Debit\s+Card|Card)(?:\s*(?:No|Number))?\.?\s*[:#-]?\s*(\d(?:[ -]?\d){12,18})\b/giu
  for (const match of text.matchAll(regex)) {
    const value = match[1]
    if (!value || match.index === undefined || !isValidLuhn(value)) continue
    const start = match.index + match[0].lastIndexOf(value)
    out.push({
      id: '',
      start,
      end: start + value.length,
      value,
      category: 'upi',
      source: 'structured',
      confidence: 0.99,
    })
  }
}

function resolveOverlaps(candidates: Entity[]): Entity[] {
  const score = (entity: Entity) => {
    const confidence = entity.confidence ?? 0.65
    const sourceSpecificity = entity.source === 'structured'
      ? 1.25
      : entity.source === 'label-paired'
        ? 1.12
        : entity.source === 'keyword'
          ? 1.08
          : 0.82
    const categorySpecificity = ['govId', 'email', 'upi', 'phone'].includes(entity.category)
      ? 1.16
      : ['dob', 'address'].includes(entity.category)
        ? 0.78
        : 1
    return confidence * sourceSpecificity * categorySpecificity
  }
  const sorted = [...candidates].sort(
    (a, b) =>
      score(b) - score(a) ||
      PRIORITY[b.category] - PRIORITY[a.category] ||
      b.end - b.start - (a.end - a.start) ||
      a.start - b.start,
  )
  const accepted: Entity[] = []
  for (const c of sorted) {
    if (accepted.some((a) => c.start < a.end && a.start < c.end)) continue
    accepted.push(c)
  }
  return accepted
    .sort((a, b) => a.start - b.start)
    .map((e) => ({
      ...e,
      confidence: e.confidence ?? 0.65,
      id: `${e.category}-${e.start}-${e.end}`,
    }))
}

export function detectEntities(
  text: string,
  options: { contextScan: boolean; keywords: string[] },
): Entity[] {
  if (!text) return []
  const normalized = normalizeDetectionText(text)
  const candidates: Entity[] = []
  for (const rule of BASE_RULES) runRule(normalized.text, rule, candidates)
  addGenericAadhaarMatches(normalized.text, candidates)
  addCompactAadhaarMatches(normalized.text, candidates)
  addLuhnCardMatches(normalized.text, candidates)
  addDemographicFallbacks(normalized.text, candidates)

  for (const keyword of options.keywords) {
    const normalizedKeyword = normalizeDetectionText(keyword).text.trim()
    if (!normalizedKeyword) continue
    const regex = new RegExp(`\\b${escapeRegex(normalizedKeyword).replace(/ /g, '\\s+')}\\b`, 'giu')
    for (const m of normalized.text.matchAll(regex)) {
      if (m.index === undefined) continue
      candidates.push({
        id: '',
        start: m.index,
        end: m.index + m[0].length,
        value: m[0],
        category: 'custom',
        source: 'keyword',
        confidence: 1,
      })
    }
  }

  if (options.contextScan) {
    for (const rule of CONTEXT_RULES) runRule(normalized.text, rule, candidates)

    // Propagate known name tokens to standalone mentions ("Priya has requested…")
    const tokens = new Set<string>()
    for (const c of candidates) {
      if (c.category !== 'name') continue
      for (const t of c.value.split(/[ \t]+/)) {
        if (t.length >= 3 && !NAME_STOPWORDS.has(`${t[0].toUpperCase()}${t.slice(1)}`)) tokens.add(t)
      }
    }
    for (const token of tokens) {
      const regex = new RegExp(`\\b${escapeRegex(token)}\\b`, 'g')
      for (const m of normalized.text.matchAll(regex)) {
        if (m.index === undefined) continue
        candidates.push({
          id: '',
          start: m.index,
          end: m.index + token.length,
          value: token,
          category: 'name',
          source: 'context',
          confidence: 0.72,
        })
      }
    }
  }

  return resolveOverlaps(candidates).map((entity) => {
    const start = normalized.originalStarts[entity.start] ?? text.length
    const end = normalized.originalEnds[entity.end - 1] ?? start
    return {
      ...entity,
      id: `${entity.category}-${start}-${end}`,
      start,
      end,
      value: text.slice(start, end),
    }
  })
}

export function mergeEntities(localEntities: Entity[], extraEntities: Entity[]): Entity[] {
  return resolveOverlaps([...localEntities, ...extraEntities])
}

const SYNTHETIC_NAMES = [
  'Alex Morgan',
  'Jordan Patel',
  'Sam Fernandes',
  'Taylor Chen',
  'Riya Kapoor',
  'Casey Nair',
  'Morgan Bose',
  'Jamie Rao',
  'Avery Singh',
  'Robin Das',
]
const SYNTHETIC_ADDRESSES = [
  '100 Placeholder Avenue, Sample City 000001',
  '42 Example Road, Testville 000002',
  '7 Fictional Lane, Mockpur 000003',
  '19 Demo Street, Nulltown 000004',
]

function syntheticFor(entity: Entity, index: number): string {
  const n = index + 1
  switch (entity.category) {
    case 'name': {
      const wordCount = entity.value.split(/\s+/).length
      const fake = SYNTHETIC_NAMES[index % SYNTHETIC_NAMES.length]
      return wordCount === 1 ? fake.split(' ')[0] : fake
    }
    case 'email':
      return `user${n}@example.org`
    case 'phone':
      return entity.value.startsWith('+')
        ? `+00 00000 ${String(10000 + n).slice(-5)}`
        : `00000 ${String(10000 + n).slice(-5)}`
    case 'govId':
      return entity.value.replace(/[A-Z]/g, 'X').replace(/\d/g, '0')
    case 'upi':
      return `user${n}@example`
    case 'address':
      return SYNTHETIC_ADDRESSES[index % SYNTHETIC_ADDRESSES.length]
    case 'dob':
      return '01/01/2000'
    case 'demographic':
      return '[REDACTED]'
    case 'medical':
      return '[REDACTED]'
    case 'custom':
      return `[TERM-${n}]`
  }
}

export interface OutputSegment {
  text: string
  entity?: Entity
}

export function buildRedaction(
  text: string,
  entities: Entity[],
  style: RedactionStyle,
): { segments: OutputSegment[]; clean: string } {
  const syntheticMap = new Map<string, string>()
  const counters: Partial<Record<Category, number>> = {}

  const replace = (entity: Entity) => {
    if (style === 'block') return '█'.repeat(Math.max(4, Math.min(entity.value.length, 18)))
    if (style === 'label') return `[REDACTED:${CATEGORY_META[entity.category].tag}]`

    // Keep first-name mentions consistent with their full-name replacement
    const key = `${entity.category}:${entity.value.toLowerCase()}`
    const existing = syntheticMap.get(key)
    if (existing) return existing
    if (entity.category === 'name' && !entity.value.includes(' ')) {
      for (const [k, v] of syntheticMap) {
        if (k.startsWith('name:') && k.slice(5).split(' ').includes(entity.value.toLowerCase())) {
          const short = v.split(' ')[0]
          syntheticMap.set(key, short)
          return short
        }
      }
    }
    const idx = counters[entity.category] ?? 0
    counters[entity.category] = idx + 1
    const value = syntheticFor(entity, idx)
    syntheticMap.set(key, value)
    return value
  }

  const segments: OutputSegment[] = []
  let cursor = 0
  for (const entity of entities) {
    if (entity.start > cursor) segments.push({ text: text.slice(cursor, entity.start) })
    segments.push({ text: replace(entity), entity })
    cursor = entity.end
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) })

  return { segments, clean: segments.map((s) => s.text).join('') }
}
