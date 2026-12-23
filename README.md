# RedactShield — Intelligent Document Redaction & Privacy Protection Tool

**Event:** INNOVI 48-Hour Hackathon (22nd December 2026)  
**Institution:** SIES (Nerul) College of Arts, Science and Commerce — Department of Information Technology  
**Selected Problem Statement:** Problem Statement 5 — Intelligent Document Redaction and Privacy Protection Tool  
**Team Name:** `[Your Registered Team Name]`  
**Team Members:** Rayan Rautar (Team Leader), `[Member 2]`, `[Member 3]`, `[Member 4]`  
**Live Deployment:** [https://redactshield.vercel.app/)

---

## 1. Solution Description

**RedactShield** is a local-first web application that helps students, faculty, HR teams, and professionals detect, review, and redact sensitive personal identifiable information (PII) from documents before sharing them externally.

### Key Architectural Highlights
* **100% Zero-Storage Local Mode (Default):** All text parsing, Regex/NER detection, and PDF generation run directly inside the user's browser memory (`0 bytes transmitted`, no database, no server storage).
* **Granular Human-in-the-Loop Review:** Users can inspect color-coded highlights, toggle entire PII categories, click individual entities to un-redact specific words, and define custom redaction keywords.
* **Multiple Masking & Export Formats:** Supports `Block [████]`, `[REDACTED:CATEGORY]`, and `Synthetic Mask` replacements, exporting sanitized `.pdf` documents (using solid vector rectangles so underlying text cannot be copied), `.txt` files, and a downloadable **Privacy Audit Report PDF**.
* **Single- and Multi-File Intake:** Handles up to 20 PDF, TXT, PNG, JPG/JPEG, or WEBP files in one upload. Batch jobs produce per-file redacted PDFs and a ZIP containing a master audit report and batch error details.
* **Local OCR & Image Redaction:** Digital PDF text is extracted locally first. Scanned pages and images use an original-image canvas preview with local OCR and manual black boxes; PNG/PDF exports burn the boxes into pixels.
* **Offline Context Detection:** Expanded local rules detect contextual names and sensitive fields without sending documents to an API or requiring an API key.
* **Ethical Decision-Support Disclaimer:** Explicitly informs users that automated detection assists human review and does not guarantee complete anonymization or legal compliance.

---

## 2. Features Implemented

### Mandatory Requirements (Core Scope)
- [x] Paste or enter document text directly in the editor
- [x] Display entered document content with live entity highlighting
- [x] Detect email addresses and phone numbers via Regular Expressions
- [x] Highlight detected items inline with category color coding
- [x] Display live entity counts per category
- [x] Allow granular selection (category toggles + single-entity click to exclude)
- [x] Replace selected items with `[REDACTED]` labels
- [x] Display modified text in real time with one-click Copy and Download

### Optional Enhancements Implemented
- [x] Named-Entity Recognition (NER) for person names
- [x] Detection of physical addresses and Indian/global government IDs (Aadhaar, PAN, Passport)
- [x] User-defined custom keywords for redaction
- [x] Up to 20 `.txt`, `.pdf`, `.png`, `.jpg`, `.jpeg`, or `.webp` files via one upload surface; batch ZIP export includes redacted PDFs, a master audit PDF, and `batch-errors.json`
- [x] Digital PDF text extraction first and modular local OCR adapter support for scanned documents and images
- [x] OCR box-based and manually drawn visual redaction on scanned pages, with burned PNG/PDF exports and no hidden text layer
- [x] Multiple replacement formats (`Block [████]`, `[REDACTED:TYPE]`, `Synthetic Mask`)
- [x] Downloadable **Privacy Audit & Redaction Summary Report** (`.pdf`)
- [x] Expanded local-context PII detection with no external scan

---

## 3. Technology Stack

* **Frontend:** Next.js 16 (App Router), React, TypeScript, Tailwind CSS, Lucide Icons
* **Client-Side Document Processing:** `pdfjs-dist` (local PDF text extraction/rendering), modular browser OCR adapter, `jsPDF` (vector/visual redaction & audit PDFs), `jszip` (batch archives)
* **Processing:** Browser-only local OCR, detection, and export; no application API routes or external scan services
* **Database:** None (Intentional zero-persistence RAM-only session architecture)
* **Deployment:** Vercel

---

## 4. Instructions to Run Locally

### Prerequisites
* Node.js 20+ and npm installed

### Setup Steps
1. **Clone the repository:**
   ```bash
   git clone https://github.com
   cd redactshield-hackathon
   ```
2. **Install dependencies:**
   ```bash
   npm install
   ```
3. **Start the development server:**
   ```bash
   npm run dev
   ```
4. Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 5. AI Tools Disclosure

In compliance with the INNOVI 48-Hour Hackathon guidelines, the following AI tools were used during development:
* **v0 by Vercel:** Initial Next.js & Tailwind CSS UI component scaffolding.
* **Google Gemini / Google AI Studio:** Used during development for architectural planning and documentation drafting; not used by the running application.
* **Google Antigravity:** Assisted with `jsPDF` vector redaction export logic and earlier project implementation.
* **Gamma:** Initial layout generation for the project presentation slides.

*All system architecture decisions, Indian PII regex patterns, overlap-filtering rules, zero-storage safeguards, and end-to-end testing were reviewed, integrated, and verified by the team.*
