const el = (tag, attrs = {}, children = []) => {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.substring(2).toLowerCase(), v);
    } else {
      node.setAttribute(k, v);
    }
  });
  (Array.isArray(children) ? children : [children]).forEach((child) => {
    if (child == null) return;
    if (typeof child === 'string') node.appendChild(document.createTextNode(child));
    else node.appendChild(child);
  });
  return node;
};

function parseHash() {
  // e.g. "#/success?tx=123&ref=INV-1"
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [path = '', query = ''] = raw.split('?');
  const params = new URLSearchParams(query || '');
  return { path: `/${path}`, params };
}

function renderSuccess(params) {
  return el('section', { class: 'card success' }, [
    el('h2', {}, 'Payment Successful 🎉'),
    el('p', {}, 'Thank you — your payment has been processed.'),
    el('dl', { class: 'kv' }, [
      el('dt', {}, 'Transaction ID'),
      el('dd', {}, params.get('tx') || '—'),
      el('dt', {}, 'Reference'),
      el('dd', {}, params.get('ref') || '—'),
      el('dt', {}, 'Gateway'),
      el('dd', {}, params.get('gw') || '—'),
      el('dt', {}, 'Raw Status'),
      el('dd', {}, params.get('rawStatus') || '—')
    ]),
    el('a', { class: 'btn', href: '/' }, 'Back to Home')
  ]);
}

function renderCancel(params) {
  return el('section', { class: 'card warn' }, [
    el('h2', {}, 'Payment Cancelled'),
    el('p', {}, 'You cancelled the payment. No charges were made.'),
    el('dl', { class: 'kv' }, [
      el('dt', {}, 'Transaction ID'),
      el('dd', {}, params.get('tx') || '—'),
      el('dt', {}, 'Reference'),
      el('dd', {}, params.get('ref') || '—')
    ]),
    el('a', { class: 'btn', href: '/' }, 'Try Again')
  ]);
}

function renderFailed(params) {
  return el('section', { class: 'card error' }, [
    el('h2', {}, 'Payment Failed'),
    el('p', {}, 'Something went wrong processing your payment.'),
    el('dl', { class: 'kv' }, [
      el('dt', {}, 'Reason'),
      el('dd', {}, params.get('reason') || 'Unknown'),
      el('dt', {}, 'Transaction ID'),
      el('dd', {}, params.get('tx') || '—'),
      el('dt', {}, 'Reference'),
      el('dd', {}, params.get('ref') || '—'),
      el('dt', {}, 'Raw Status'),
      el('dd', {}, params.get('rawStatus') || '—')
    ]),
    el('a', { class: 'btn', href: '/' }, 'Try Again')
  ]);
}

function renderNotFound() {
  return el('section', { class: 'card' }, [
    el('h2', {}, 'Welcome'),
    el('p', {}, 'This is a tiny SPA for handling payment redirects.'),
    el('p', {}, 'Use your gateway to redirect back to /payment/callback.'),
  ]);
}

function route() {
  const { path, params } = parseHash();
  const app = document.getElementById('app');

  let view;
  switch (path) {
    case '/success':
      view = renderSuccess(params);
      break;
    case '/cancel':
      view = renderCancel(params);
      break;
    case '/failed':
      view = renderFailed(params);
      break;
    default:
      view = renderNotFound();
  }

  app.replaceChildren(view);
}

window.addEventListener('hashchange', route);
window.addEventListener('DOMContentLoaded', route);
