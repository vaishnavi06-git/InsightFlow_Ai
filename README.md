# InsightFlow AI

A Node.js/Express application that extracts insights from documents and dashboard screenshots across multiple domains — business, education, health, legal, academic, and more. Supports grounded chat with conversation history and downloadable PDF reports.

## Features

- **Multi-format extraction:** PDF, DOCX, TXT documents + PNG/JPG dashboard OCR (Tesseract.js)
- **11 document types:** Business Report, Financial Report, Academic Content, Research Paper, Resume, Legal Contract, Meeting Notes, Invoice, Medical Report, Project Documentation, General Text
- **Domain-aware dashboards:** Business, Education, Medical, and General dashboard detection
- **Dual analysis engine:** Gemini API (optional) with robust local rule-based fallback
- **Rich outputs:** Executive summaries, key findings, entities, keywords, KPIs, trends, risks, recommendations
- **Grounded chat:** Ask questions about uploaded content with conversation history preserved in SQLite
- **PDF reports:** Combine document + dashboard insights into a downloadable report
- **Optional Google OAuth:** Sign in with Google (configure in `.env`)

## Supported domains

| Domain | Document examples | Dashboard examples |
|--------|------------------|-------------------|
| Business | Quarterly reports, KPI summaries | Revenue, churn, sales dashboards |
| Finance | Balance sheets, income statements | Financial metric dashboards |
| Education | Syllabi, lecture notes, assignments | Student performance, attendance |
| Health | Medical reports, lab results | Patient metrics, clinical dashboards |
| Legal | Contracts, agreements | — |
| Academic | Research papers, study guides | — |
| HR | Resumes, meeting notes | — |

## Run locally

```bash
npm install
copy .env.example .env    # Windows
# cp .env.example .env    # macOS/Linux
npm start
```

Open [http://localhost:3000](http://localhost:3000).

### Environment variables

```env
PORT=3000
SESSION_SECRET=replace-with-a-long-random-string
GEMINI_API_KEY=your_key_here          # optional — enables richer AI analysis & chat
GEMINI_MODEL=gemini-2.0-flash
MAX_FILE_SIZE_MB=10

# Optional Google OAuth
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=http://localhost:3000/auth/google/callback
```

Without a Gemini key, the app works fully with local rule-based extraction and chat.

## Project structure

```text
src/
  server.js              # Express routes, session, uploads, chat, reports
  db.js                  # SQLite persistence (uploads, chats, reports)
  services/
    ai.js                # Document classification, analysis, chat answers
    extractors.js        # PDF, DOCX, TXT, image OCR
    report.js            # PDF report generation
views/                   # EJS templates
public/css/              # Styles
storage/
  uploads/               # Uploaded files (gitignored)
  reports/               # Generated PDFs (gitignored)
  app.db                 # SQLite database (gitignored)
```

## Push to GitHub

1. Create a new repository on GitHub (do not initialize with README if pushing existing code).

2. From the project folder:

```bash
git init
git add .
git commit -m "Initial commit: InsightFlow AI document intelligence app"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

3. **Important:** Never commit `.env` — it is already in `.gitignore`. Only share `.env.example`.

## Usage flow

1. Upload a **document** (PDF/DOCX/TXT) or **dashboard screenshot** (PNG/JPG)
2. Review the **analysis results** — summary, findings, domain-specific details
3. Open **Ask Your Data** to chat about the content (history persists until cleared)
4. Build a **PDF report** combining document + dashboard insights

## Tech stack

- Node.js 18+, Express 4, EJS
- SQLite (better-sqlite3)
- pdf-parse, mammoth, tesseract.js, pdfkit
- Optional: Google Gemini API, Google OAuth

## License

MIT
