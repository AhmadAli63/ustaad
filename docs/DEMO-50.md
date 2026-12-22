# 3-minute demo: the 50% milestone (Phases 0–2)

**Before class:** `docker compose up -d mongodb && pnpm setup:indexes && pnpm seed && pnpm dev`.
With a `GOOGLE_GENERATIVE_AI_API_KEY` (Gemini LLM + embeddings) in `.env`, run `pnpm seed --reingest` once so the sample
material gets embeddings and AI topics. Without keys, everything still works with keyword search (the UI says so).

All sample papers are **synthetic** and labelled "Sample (synthetic)".

| Time | Do | Say |
|---|---|---|
| 0:00 | Open `http://localhost:4000/api/health` | “Monorepo: Next.js + Express + MongoDB Atlas Local. Health shows the DB and both search indexes (vector + full-text) are READY, and which AI services are configured.” |
| 0:20 | `/login` → `student@demo.local` / `Password123!` | “Students sign up with a university email, verify a 6-digit code, then onboard: university → department → degree → semester → courses → teacher per course.” |
| 0:40 | Dashboard → **Web Technologies (Sir Rana Ajmal)** → Materials | “Each course hub is scoped to *that teacher’s* material: past papers, quizzes, notes by year and exam type.” Click *Sample Final 2025* to preview. |
| 1:00 | **Upload** → pick a PDF or a phone photo of a paper → Web Technologies, Past paper, Midterm, 2024 | “Uploads go through the ingestion pipeline: text extraction (PDF, OCR for photos via a vision model, DOCX, PPTX), AI classification, per-question splitting with marks and topics, embeddings, and a duplicate check.” Status moves *AI processing → Awaiting moderator*. |
| 1:30 | Log in as `moderator@demo.local` → **Moderation** | “Moderators see the AI’s reading: classification, conflicts with what the uploader chose, duplicate warnings, extracted text. Approve → uploader gets +10 reputation and it’s live.” |
| 2:00 | Back as the student → **Search** tab, type `deadlock questions from finals` (or global **Search** with all courses) | “Hybrid search = vector search + keyword search merged with Reciprocal Rank Fusion. The query parser turned ‘finals’ into a filter. The top hit talks about processes holding resources and waiting in a circle — it never says ‘deadlock’.” |
| 2:20 | Click **Similar questions** on a hit | “Vector similarity across years: ‘This topic appeared in N of the last M finals.’” |
| 2:40 | **Exam Prep** tab | “Topic frequency from this teacher’s past papers, with a suggested revision order. Next phases: AI tutor with citations, live AI Teacher lessons with the teacher’s consented avatar and voice, and n8n study-plan automation.” |

**If something is missing:** no LLM key → photos can’t be OCR’d (the upload shows a clear message); no embedding key →
search is keyword-only (yellow banner). Both are shown in `/api/health`.
