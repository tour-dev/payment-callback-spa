# Payment Callback SPA
A tiny Node.js + vanilla JS single-page app to handle payment return/callbacks and a server-to-server webhook. 
It normalizes common payment status parameters and redirects users to in-app “pages” for success, cancel, or failed results. 
The webhook logs every incoming request to both the terminal and a JSONL log file.

## Features 
- Callback endpoint (/payment/callback) → redirects users to /#/success, /#/cancel, or /#/failed
- Webhook endpoint (/payment/webhook) → logs raw request to logs/webhook.log and console
- SPA (client-side routes) for success / cancel / failed views
- Express 5 compatible catch-all route for SPA
- Optional state/CSRF check via EXPECTED_STATE
- Minimal footprint and easy to host anywhere

## Tech Stack
- Node.js + Express (server)
- Vanilla JS, HTML, CSS (client)
- No database required

## Getting Started 
### Prerequisites
- Node.js 18+ (tested on Node 22)
- npm or pnpm/yarn

### Instal
```
# clone your repo, then:
npm install
cp .env.example .env   # optional, then edit as needed
```

### Run
```
npm start
# App is available at http://localhost:3000
```

### Project Structure
```
payment-callback-spa/
├── package.json
├── server.js
├── .env.example
└── public/
    ├── index.html
    ├── app.js
    └── styles.css
```

### Environment Variables
```
| Key              | Default | Description                                              |
| ---------------- | ------- | -------------------------------------------------------- |
| `PORT`           | `3000`  | Port to bind the HTTP server                             |
| `EXPECTED_STATE` | *unset* | Optional anti-CSRF “state” value for `/payment/callback` |
| `LOG_DIR`        | `logs`  | Directory where webhook logs are written (`webhook.log`) |
```

## How It Works
### Return/Callback Flow (Front-Channel)
Payment gateways typically redirect the user’s browser back to your site with query parameters indicating the outcome. 
This app exposes `GET /payment/callback` to normalize various provider fields and then redirects the user to one of the SPA routes:
- `/#/success?tx=...&ref=...&gw=...&rawStatus=...`
- `/#/cancel?tx=...&ref=...`
- `/#/failed?reason=...&tx=...&ref=...&rawStatus=...`

**Status normalization:** the server maps common status names (case-insensitive):
- Success → `success`, `approved`, `paid`, `completed`, `ok`, or numeric `0`
- Cancel → `cancel`, `cancelled`, `canceled`
- Failed → `fail`, `failed`, `error`, `declined`
- Anything else defaults to failed

**Optional state check:** if you start checkout with a `?state=YOUR_VALUE `and set `EXPECTED_STATE=YOUR_VALUE` in `.env`, the server will verify the value on return. Mismatch → failed page with `reason=state_mismatch`.

### Webhook Flow (Server-to-Server)
Gateways often send webhooks to notify your backend about payment events (independent of the user’s browser). This app exposes `POST /payment/webhook`:
- Uses `express.raw({ type: '*/*' })` to preserve the exact raw body for signature verification
- Logs:
  - Console: pretty JSON output
  - File: `logs/webhook.log` (one JSON object per line)
- Responds quickly with `200` to avoid gateway retries (you can change this behavior)

### Endpoints
**`GET /payment/callback`**

**Purpose:** handle the user’s return from the payment gateway and redirect within the SPA.

**Query parameters (best-effort):**
```
| Param (any one of)                                              | Mapped to                         | Notes                   |
| --------------------------------------------------------------- | --------------------------------- | ----------------------- |
| `transaction_id`, `transactionId`, `tx`, `reference`, `orderId` | `tx` (transaction ID)             | Used for display in SPA |
| `reference`, `order_reference`, `orderId`, `merchantRef`        | `ref` (merchant reference)        | Used for display in SPA |
| `gateway`, `provider`, `pg`                                     | `gw` (gateway identifier)         | Optional                |
| `status`, `payment_status`, `result`, `outcome`, `code`         | `rawStatus`                       | Used for normalization  |
| `state`                                                         | compared against `EXPECTED_STATE` | Optional anti-CSRF      |
```

**Behavior**
- Normalizes `rawStatus` → `success` / `cancel` / `failed`
- Redirects to:
  - `/#/success?...`
  - `/#/cancel?...`
  - `/#/failed?...`

**Examples:**
```
/payment/callback?status=success&transaction_id=TX123&reference=INV-99

/payment/callback?payment_status=cancelled&transactionId=TX124&reference=INV-100

/payment/callback?result=declined&tx=TX125&reference=INV-101
```

**`POST /payment/webhook`**

**Purpose:** receive server-to-server notifications and log them.

**Headers:** Any (e.g., `X-Signature`, `Content-Type`, etc.)

**Body:** Any; raw body is captured as text. JSON bodies are attempted to be parsed for convenience.

**Response:**
```json
HTTP/1.1 200 OK
{ "received": true }
```

**Log entry structure (JSONL):**
```json
{
  "ts": "2025-10-23T08:30:00.000Z",
  "method": "POST",
  "path": "/payment/webhook",
  "ip": "::1",
  "query": {},
  "headers": { "...": "..." },
  "bodyRaw": "{... raw text ...}",
  "bodyParsed": { "... parsed JSON if possible ..." }
}
```     
**File:** logs/webhook.log

**Examples:**
```json
# JSON
curl -i -X POST http://localhost:3000/payment/webhook \
  -H "Content-Type: application/json" \
  -H "X-Signature: test-signature" \
  --data '{"event":"payment.paid","id":"evt_123","amount":600}'

# Form
curl -i -X POST http://localhost:3000/payment/webhook \
  -H "Content-Type: application/x-www-form-urlencoded" \
  --data "status=success&transaction_id=TX123&reference=INV-42"
```

### SPA Routes
- `/#/success?tx=...&ref=...&gw=...&rawStatus=...`
- `/#/cancel?tx=...&ref=...`
- `/#/failed?reason=...&tx=...&ref=...&rawStatus=...`
- `/#/ (landing)`

These are client-side hash routes rendered by `public/app.js`.

## Security Notes
- **State/CSRF:** Set `EXPECTED_STATE` and include a matching state when you initiate checkout.
- **Webhook signature:** The webhook preserves the raw request body so you can verify signatures (e.g., HMAC). Add your verification logic inside `/payment/webhook` before logging/responding.
- **HTTPS:** Use HTTPS in production (behind a reverse proxy like Nginx, Caddy, or a PaaS).
- **Retries:** Many gateways retry webhooks on non-2xx. This app returns `200` by default even on internal log errors; adjust to your needs.

## Troubleshooting
- Express 5 catch-all error (`Missing parameter name at index 1: *`): this project uses an Express-5-compatible regex fallback:
```js
// SPA fallback (excludes /payment/callback and /payment/webhook)
app.get(/^\/(?!payment\/(callback|webhook)).*/, (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
```
- No logs written: ensure the `LOG_DIR` exists or that the process has permission to create it (the app tries to create it automatically).
- Webhook JSON parsing: Non-JSON bodies will keep `bodyParsed = null`—that’s expected. Use `bodyRaw` for signature verification or manual parsing.

## Deployment
- Docker / container: expose `PORT`, mount a volume for `logs/` if you need persistence.
- Reverse proxy: forward `/` and `/payment/*` to this app; terminate TLS at the proxy.
- Process manager: use `pm2`, `forever`, or `systemd` for restarts.

## License
MIT

## Roadmap (Optional)
- Signature verification helpers (HMAC)
- Rotating logs (e.g., `pino` or `winston` with daily rotation)
- Health/metrics endpoint and basic auth for ops