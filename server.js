import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config();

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

// ✅ Express 5-safe catch-all for SPA (exclude callback)
app.get(/^\/(?!payment\/callback).*/, (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`✅ Payment Callback SPA running on http://localhost:${PORT}`);
});
