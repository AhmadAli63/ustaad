# 5-minute class demo

**Prep (before class):** all keys in `.env` and `apps/agent/.env.local`; `docker compose up -d`; `pnpm setup:indexes`;
`pnpm seed --reingest`; n8n workflows imported and published (README); `pnpm dev`; `cd apps/agent && lk agent dev`.
Set up Sir Rana Ajmal's avatar (Admin → Teachers → AI avatar) with a consented photo + 25 s voice sample.
Open tabs: the app (logged in as `student@demo.local`), n8n at `:5678` → Executions.

Sample papers are **synthetic** and labelled so.

| Time | Show | Say |
|---|---|---|
| 0:00 | Dashboard | "Ahmad picked his university, degree, semester and the teacher for each course at signup. Today's study sessions come from an AI plan." |
| 0:30 | Web Technologies → Materials | "Every course hub is *that teacher's* papers and notes, uploaded by students, read by AI, approved by moderators." |
| 0:50 | **Search** tab: `deadlock questions from finals` (global Search) or `token authentication cookie` | "Hybrid semantic + keyword search with rank fusion. It understood 'finals' as a filter and finds questions that never use my words." → **Similar questions**: "appeared in N of the last M finals." |
| 1:30 | **Tutor** → Explain: "explain JWT vs sessions" | "Streaming answer grounded in Sir's own material: click a citation chip to see the exact question." Switch to **Quiz me**: "Quiz me on REST" → answer, submit → score saved. |
| 2:20 | **Live Lesson** → topic "REST APIs", 5 min → Start | "This is the professor's requirement: a live AI version of Sir Rana Ajmal, made with his consent from one photo and a 25-second voice sample." Avatar greets Ahmad, board cards appear. **Interrupt**: "Sir, can you give an example?" Point at the AI-generated badge and the live transcript. |
| 3:40 | End lesson → summary card → My lessons | "Summary, board, oral quiz score and next topics are saved." |
| 4:10 | **Study plan** → Regenerate | "The plan workflow weights goals, exam proximity and weak quiz scores, then AI picks topics and resources." |
| 4:35 | n8n → Executions (show Ustaad · Study plan just ran), Admin → Workflow runs | "n8n triggers the ingestion, plan, nightly ranking and weekly report workflows; each run is logged. Without n8n, the API runs them with cron." |
| 4:55 | — | "All four AI features, consent-first and labelled." |

**Fallbacks if something breaks live:** no LemonSlice → the lesson runs voice-only with Sir's photo; LiveKit down →
show `My lessons` from a rehearsal; LLM down → search still works (keyword) and the UI explains what is missing.
