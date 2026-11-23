# Manual tests: AI Teacher live lessons

Automated tests cover the API (token + dispatch config, quotas, enrollment, avatar status, consent, withdraw, agent
events) and the agent's pure logic (prompt builder, metadata). Real-time audio/video needs a human. Run these before a
demo with **all keys set** (LiveKit, LemonSlice, Cartesia, an LLM key, Cloudinary).

Setup: `pnpm dev` (web + api) and, in another terminal, `cd apps/agent && lk agent dev` (or `npm run dev`).
The API must be reachable from the agent (`USTAAD_API_URL`); for LiveKit Cloud-hosted agents use a tunnel or the deployed API.

| # | Steps | Expected |
|---|---|---|
| 1 | Admin → Admin → Teachers → Sir Rana Ajmal → **AI avatar**. Upload a front-facing photo, record 20–30 s reading the script, tick consent, Save | Status goes to **Ready**; voice says "cloned". **Test voice** plays ~5 s in the cloned voice |
| 2 | Try saving without ticking consent | Button disabled; API also refuses (`consent_required`) |
| 3 | Student → Web Technologies → **Live Lesson** → topic "REST APIs", 5 min → Start | Lesson page asks for the microphone with an explanation |
| 4 | Allow mic | Within a few seconds the avatar video appears (made from the photo) and greets the student by name in the cloned voice; badge reads "AI-generated lesson · not a recording of Sir Rana Ajmal"; timer counts down |
| 5 | Wait for part 1 | A **Board** card appears (title + ≤5 points); **Transcript** tab shows live captions for both sides |
| 6 | Interrupt mid-sentence: "Sir, can you repeat that with an example?" | Teacher stops, answers with an example, continues |
| 7 | Ask something not in the notes | Teacher says it isn't in Sir's notes / searches material, answers briefly |
| 8 | Let it reach the quiz | **Quiz** tab shows 2–3 questions; teacher asks them orally; score appears |
| 9 | Lesson ends (or press **End lesson**) | Summary card with summary, board, quiz score and next-topic buttons; lesson listed in **My lessons** with transcript |
| 10 | Reconnect: start a lesson, reload the page mid-lesson | Re-joins the same room; teacher still present (re-dispatched if needed) |
| 11 | Deny the microphone | "Join with typing only" works; typed questions reach the teacher |
| 12a | With `ANAM_API_KEY` + `FISH_API_KEY` (free setup) and `LESSON_MAX_MINUTES=3`: steps 1–9 | Anam avatar from the photo, Fish Audio cloned voice; lesson wraps up within 3 minutes |
| 12 | Remove `ANAM_API_KEY`/`LEMONSLICE_API_KEY`, restart agent + API, start a lesson | **voice_only**: teacher photo in a circle with an audio-reactive ring; same flow |
| 13 | Remove `FISH_API_KEY`/`CARTESIA_API_KEY` from the agent | Lesson uses a stock voice (agent log: "TTS: LiveKit Inference stock voice") |
| 14 | Admin → teacher avatar → **Withdraw** | Photo/voice/voice-copy deleted (Cartesia voice gone); student's Start lesson → "This teacher has withdrawn permission for AI lessons." |
| 15 | Admin → Usage → tick "Allow voice-only lessons…" | Withdrawn teacher's lessons now run voice-only with a stock voice and no face |
| 16 | Start two lessons in two tabs | Second is refused: "You already have a lesson in progress" |
| 17 | Stay silent for 60 s | Lesson ends automatically (idle); minutes stop |
| 18 | Agent alone: `lk agent dev`, open the Agent Console link, dispatch with metadata `{"lessonId":"<id of a starting lesson>","topic":"REST APIs"}` | Agent fetches context and teaches without the web app |
