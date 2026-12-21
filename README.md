# RedactShield — Intelligent Document Redaction & Privacy Protection Tool

**Event:** INNOVI 48-Hour Hackathon (22nd December 2026)  
**Institution:** SIES (Nerul) College of Arts, Science and Commerce — Department of Information Technology  
**Selected Problem Statement:** Problem Statement 5 — Intelligent Document Redaction and Privacy Protection Tool  
**Team Name:** `[Your Registered Team Name]`  
**Team Members:** Rayan Rautar (Team Leader), `[Member 2]`, `[Member 3]`, `[Member 4]`  
**Live Deployment:** [https://vercel.app](https://vercel.app)

---

## 1. Solution Description

**RedactShield** is a local-first web application that helps students, faculty, HR teams, and professionals detect, review, and redact sensitive personal identifiable information (PII) from documents before sharing them externally.

### Key Architectural Highlights
* **100% Zero-Storage Local Mode (Default):** All text parsing, Regex/NER detection, and PDF generation run directly inside the user's browser memory (`0 bytes transmitted`, no database, no server storage).
* **Granular Human-in-the-Loop Review:** Users can inspect color-coded highlights, toggle entire PII categories, click individual entities to un-redact specific words, and define custom redaction keywords.
* **Multiple Masking & Export Formats:** Supports `Block [████]`, `[REDACTED:CATEGORY]`, and `Synthetic Mask` replacements, exporting sanitized `.pdf` documents (using solid vector rectangles so underlying text cannot be copied), `.txt` files, and a downloadable **Privacy Audit Report PDF**.
* **Opt-In Stateless AI Context Scan:** Users can optionally enable an AI Context Scan (`/api/context-scan` powered by Gemini) to catch subtle contextual leaks—such as salaries, medical diagnoses, and internal project codenames—with `Cache-Control: no-store` headers and automatic offline fallback.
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
- [x] `.txt` and `.pdf` file upload (client-side `pdfjs-dist`) and `.pdf` / `.txt` export (`jsPDF`)
- [x] Multiple replacement formats (`Block [████]`, `[REDACTED:TYPE]`, `Synthetic Mask`)
- [x] Downloadable **Privacy Audit & Redaction Summary Report** (`.pdf`)
- [x] Opt-in contextual PII detection via stateless Gemini API with offline fallback

---

## 3. Technology Stack

* **Frontend:** Next.js 16 (App Router), React, TypeScript, Tailwind CSS, Lucide Icons
* **Client-Side Document Processing:** `pdfjs-dist` (local PDF text extraction), `jsPDF` (vector black-bar PDF & Audit Report generation)
* **Backend / API:** Next.js Stateless API Route (`Node.js` runtime with `no-store` cache headers)
* **Optional AI Context Engine:** Google Gemini API (`gemini-2.5-flash-lite` via `@google/genai` SDK)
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
3. *(Optional)* **Enable AI Context Scan:**  
   Create a `.env.local` file in the project root and add a free Google AI Studio API key (the app works completely offline in Local Mode if omitted):
   ```env
   GEMINI_API_KEY=your_google_ai_studio_api_key
   ```
4. **Start the development server:**
   ```bash
   npm run dev
   ```
5. Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 5. AI Tools Disclosure

In compliance with the INNOVI 48-Hour Hackathon guidelines, the following AI tools were used during development:
* **v0 by Vercel:** Initial Next.js & Tailwind CSS UI component scaffolding.
* **Google Gemini / Google AI Studio:** Contextual entity detection model (`gemini-2.5-flash-lite`) for the opt-in AI Context Scan feature, plus architectural planning and documentation drafting.
* **Google Antigravity:** Assisted with `jsPDF` vector redaction export logic and `/api/context-scan` TypeScript route implementation.
* **Gamma:** Initial layout generation for the project presentation slides.

*All system architecture decisions, Indian PII regex patterns, overlap-filtering rules, zero-storage safeguards, and end-to-end testing were reviewed, integrated, and verified by the team.*
