# WhatsApp tutor (WAHA + Chatwoot + n8n)

Students ask the Ustaad AI tutor questions on WhatsApp and get answers grounded in their teacher's own past papers
and notes, with citations, exactly like the web tutor. Every chat also lands in a **Chatwoot** shared inbox, where an
admin or teacher can read along and take over from the bot.

All of it is free: WAHA Core, Chatwoot Community Edition and n8n are open source and run in Docker on the laptop.
(Chatwoot Cloud's free "Hacker" plan lists only the live-chat channel; the WAHA bridge needs an API inbox, so we
self-host. To use a hosted Chatwoot later, point `CHATWOOT_INTERNAL_URL` and the WAHA app's `url` at it.)

## How a message flows

```mermaid
sequenceDiagram
    participant S as Student (WhatsApp)
    participant W as WAHA
    participant C as Chatwoot (API inbox)
    participant N as n8n "WhatsApp tutor"
    participant A as Ustaad API
    S->>W: "What is a deadlock?"
    W->>C: WAHA Chatwoot app creates the message
    C->>N: Agent bot webhook (message_created)
    N->>A: POST /internal/whatsapp/inbound
    A-->>N: { reply, handoff }
    N->>C: Post reply as the bot (+ open conversation if handoff)
    C->>W: Inbox webhook
    W->>S: Reply on WhatsApp
```

- **Bot or human?** Chatwoot conversations with the agent bot start as `pending`; n8n only answers `pending` ones.
  When the student types *human* (or the tutor fails or isn't configured), n8n marks the conversation `open` and it shows
  up for staff in Chatwoot. Once staff resolve it, the student's next message starts a new pending conversation
  and the bot answers again.
- **Who is this?** A student links their number once: Dashboard → **Connect WhatsApp** shows a 6-digit code
  (single use, 10 minutes) and a `wa.me` link that opens WhatsApp with `LINK 123456` typed in. 5 wrong codes lock the
  number for 30 minutes. One number per account.
- **Which course?** `courses` lists the student's enrolled courses, and `course 2` switches. If they ask before
  picking a course, the bot remembers the question and answers it right after the pick. With one course it's picked
  automatically.
- **Commands:** `help`, `courses`, `course N`, `mode explain|solve|quiz|exam`, `new`, `human`, `unlink`, `more`.
- The answers are saved as normal tutor threads (`channel: 'whatsapp'`), so they count toward the daily tutor quota
  (`TUTOR_DAILY_MESSAGES`) and appear in the student's chat history. Replies are converted to WhatsApp formatting and
  kept short; quiz mode writes the questions inline (no widget on WhatsApp).
- The API never talks to WAHA or Chatwoot: n8n holds the Chatwoot bot token. The API endpoint is guarded by
  `INTERNAL_API_KEY` like the other `/internal/*` routes.

## Set up (one command)

Needs Docker running and the API's `.env`. Use a **spare SIM**, not your personal number: WAHA drives WhatsApp
Web, which WhatsApp doesn't officially support, so the number can be banned.

```bash
pnpm whatsapp:setup
```

It fills missing secrets in `.env`, starts the `whatsapp` compose profile (Chatwoot + Postgres + Redis + WAHA, ~1.5 GB
RAM), bootstraps the Chatwoot account and admin, creates the API inbox **WhatsApp (WAHA)** and the agent bot
**Ustaad Tutor** (→ `http://n8n:5678/webhook/ustaad-whatsapp`), creates the WAHA session plus WAHA's built-in Chatwoot
app, and imports + publishes the n8n workflow `ustaad-whatsapp.json`. Re-running is safe.

Then:

1. Open the WAHA dashboard at <http://localhost:3012/dashboard> (user `admin`, password `WAHA_DASHBOARD_PASSWORD` in
   `.env`; on first visit add server `http://localhost:3012` with API key `WAHA_API_KEY`).
2. Session **default** → QR. On the bot phone, go to WhatsApp → Linked devices → Link a device, and scan.
3. Run `pnpm whatsapp:setup` again. It saves the number as `WHATSAPP_BOT_NUMBER` (or set it yourself, digits only).
4. Restart the API (`pnpm dev`). The dashboard now shows **Tutor on WhatsApp → Connect WhatsApp**.

Chatwoot: <http://localhost:3011>, admin `CHATWOOT_ADMIN_EMAIL` / `CHATWOOT_ADMIN_PASSWORD` from `.env`. Add teachers as
agents under Settings → Agents so they can take over chats.

| Port | Service |
|---|---|
| 3011 | Chatwoot |
| 3012 | WAHA (dashboard + API) |
| 5678 | n8n |

Override with `CHATWOOT_PORT` / `WAHA_PORT`. On Apple Silicon the script sets `WAHA_IMAGE=devlikeapro/waha:arm`.

## Demo without a phone

Fake an incoming WhatsApp message through Chatwoot's public API inbox. It goes through the same agent bot → n8n →
API path:

```bash
CW=http://localhost:3011; ID=$(grep ^CHATWOOT_INBOX_IDENTIFIER= .env | cut -d= -f2)
SRC=$(curl -s -H 'content-type: application/json' -d '{"name":"Demo","phone_number":"+923001234567"}' \
  $CW/public/api/v1/inboxes/$ID/contacts | jq -r .source_id)
CONV=$(curl -s -X POST $CW/public/api/v1/inboxes/$ID/contacts/$SRC/conversations | jq -r .id)
curl -s -H 'content-type: application/json' -d '{"content":"hello"}' \
  $CW/public/api/v1/inboxes/$ID/contacts/$SRC/conversations/$CONV/messages
```

Open the conversation in Chatwoot and watch the bot reply (send `LINK <code>` with a code from the dashboard to link).

## Troubleshooting

- **No reply in Chatwoot:** n8n → Executions for *Ustaad · WhatsApp tutor*. Check that the API is running on the host
  (n8n calls `USTAAD_API_URL`, default `http://host.docker.internal:4000`) and that `INTERNAL_API_KEY` matches.
- **"Hostname has no public ip addresses"** in Chatwoot logs: `SAFE_FETCH_ALLOW_PRIVATE_NETWORK=true` must be set on
  Chatwoot (it is, in `docker-compose.yml`).
- **Reply shows in Chatwoot but not on WhatsApp:** the WAHA session isn't `WORKING` (scan the QR again) or the inbox
  webhook doesn't point at WAHA (re-run `pnpm whatsapp:setup`). WAHA's jobs dashboard: <http://localhost:3012/jobs>.
- **Bot never answers again after a handoff:** resolve the conversation in Chatwoot; the next message starts a
  pending one.
- Stop the stack with `docker compose --profile whatsapp stop` (data is kept in Docker volumes).

## Hosting

Chatwoot needs ~1.5 GB RAM (Rails + Sidekiq + Postgres + Redis), more than any free cloud tier gives, so the stack
runs on the laptop. For a demo from anywhere, expose only what's needed with a free Cloudflare quick tunnel
(`cloudflared tunnel --url http://localhost:3011` for the Chatwoot inbox). WhatsApp itself needs no public URL:
WAHA connects outward to WhatsApp.
