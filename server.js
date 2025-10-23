import express from 'express';
import path from 'node:path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import fsp from 'node:fs/promises';


dotenv.config();

const LOG_DIR = process.env.LOG_DIR || 'logs';
const WEBHOOK_LOG = path.join(LOG_DIR, 'webhook.log');

if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}


const app = express();
const PORT = process.env.PORT || 3000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Serve static SPA
app.use(express.static(path.join(__dirname, 'public')));

// Simple health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

/**
 * Payment callback endpoint (front-channel redirect handler).
 * Typical gateways will redirect a user’s browser back to this URL with query params.
 * We normalize common status fields and redirect to a client-side route.
 *
 * Supported status aliases (case-insensitive):
 * - success: success, approved, paid, completed, ok
 * - cancel: cancel, cancelled, canceled
 * - failed: fail, failed, error, declined
 */
app.get('/payment/callback', (req, res) => {
  const q = req.query;

  const txId = q.transaction_id || q.transactionId || q.tx || q.reference || q.orderId || '';
  const reference = q.reference || q.order_reference || q.orderId || q.merchantRef || '';
  const gateway = q.gateway || q.provider || q.pg || '';

  const state = q.state || '';
  const expectedState = process.env.EXPECTED_STATE || null;
  if (expectedState && state && state !== expectedState) {
    return res.redirect(`/#/failed?reason=state_mismatch`);
  }

  const rawStatus = (q.status || q.payment_status || q.result || q.outcome || q.code || '')
    .toString()
    .toLowerCase();

  let route = 'failed';
  if (['success', 'approved', 'paid', 'completed', 'ok'].includes(rawStatus)) route = 'success';
  else if (['cancel', 'cancelled', 'canceled'].includes(rawStatus)) route = 'cancel';
  else if (['fail', 'failed', 'error', 'declined'].includes(rawStatus)) route = 'failed';
  else if (rawStatus === '0') route = 'success';

  const params = new URLSearchParams({
    tx: String(txId || ''),
    ref: String(reference || ''),
    gw: String(gateway || ''),
    rawStatus: String(rawStatus || '')
  });

  return res.redirect(`/#/${route}?${params.toString()}`);
});

/**
 * Webhook endpoint
 * - Uses express.raw so we keep the exact body (critical for signature verification).
 * - Logs to console and to logs/webhook.log (JSON lines).
 * - Accepts any content-type.
 */
app.post(
  '/payment/webhook',
  express.raw({ type: '*/*' }),
  async (req, res) => {
    try {
      const rawBody =
        Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';

      // Try to parse JSON for convenience (optional, best-effort)
      let parsedBody = null;
      try {
        parsedBody = JSON.parse(rawBody);
      } catch (_) {
        // not JSON; leave parsedBody as null
      }

      const entry = {
        ts: new Date().toISOString(),
        method: req.method,
        path: req.originalUrl,
        ip: req.ip,
        query: req.query,
        headers: req.headers,
        bodyRaw: rawBody,
        bodyParsed: parsedBody
      };

      // Log to terminal (pretty)
      console.log('🔔 Webhook received');
      console.log(JSON.stringify(entry, null, 2));

      // Append to file as JSONL
      await fsp.appendFile(WEBHOOK_LOG, JSON.stringify(entry) + '\n', 'utf8');

      // Respond OK quickly so gateways don't retry
      res.status(200).json({ received: true });
    } catch (err) {
      console.error('Webhook handler error:', err);
      // still respond 200 for idempotent gateway behavior; change to 400/500 if you want retries
      res.status(200).json({ received: false, error: 'log_failed' });
    }
  }
);


// ✅ Express 5-safe catch-all for SPA (exclude callback)
app.get(/^\/(?!payment\/callback).*/, (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`✅ Payment Callback SPA running on http://localhost:${PORT}`);
});
