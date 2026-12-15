/**
 * Smoke test UI sans dépendance : Chrome/Edge headless + protocole DevTools.
 * Prérequis : backend sur http://localhost:4100 et frontend sur http://localhost:5173,
 * base seedée (npm run db:seed).
 *
 * Usage : node scripts/ui-smoke.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FRONTEND = process.env.UI_FRONTEND || 'http://localhost:5173';
const API = process.env.UI_API || 'http://localhost:4100';
const DEBUG_PORT = Number(process.env.CDP_PORT || 9333);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('Chrome ou Edge introuvable');
  return found;
}

async function login(email, password) {
  const response = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Connexion API impossible');
  return data.token;
}

async function apiFetch(pathname, token) {
  const response = await fetch(`${API}${pathname}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `API ${pathname} : ${response.status}`);
  return data;
}

async function main() {
  const managerToken = await login('gerant@ndop.local', 'Gerant1234!');
  const cashierToken = await login('caisse@ndop.local', 'Caisse1234!');
  const adminToken = await login('admin@ndop.local', 'Admin1234!');
  const tables = await apiFetch('/api/tables', managerToken);
  if (!tables.length) throw new Error('Aucune table : lancez npm run db:seed');
  const firstTable = tables[0];
  const qr = await apiFetch(`/api/tables/${firstTable.id}/qr`, managerToken);
  const token = qr.qrData.split('/menu/')[1];

  const browser = findBrowser();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ndop-ui-smoke-'));
  const proc = spawn(
    browser,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-allow-origins=*',
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profileDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  const results = [];
  const check = (name, ok, detail = '') => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  };

  try {
    let version;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      try {
        version = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then((r) => r.json());
        if (version) break;
      } catch {
        await sleep(250);
      }
    }
    if (!version) throw new Error('Chrome headless ne répond pas');

    const targetResponse = await fetch(
      `http://127.0.0.1:${DEBUG_PORT}/json/new?${encodeURIComponent('about:blank')}`,
      { method: 'PUT' }
    );
    const target = await targetResponse.json();
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });

    let messageId = 0;
    const pending = new Map();
    const runtimeErrors = [];
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const entry = pending.get(message.id);
        if (!entry) return;
        pending.delete(message.id);
        if (message.error) entry.reject(new Error(message.error.message));
        else entry.resolve(message.result);
        return;
      }
      if (message.method === 'Runtime.exceptionThrown') {
        runtimeErrors.push(message.params.exceptionDetails?.text || 'exception');
      }
      if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        runtimeErrors.push(
          message.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ')
        );
      }
      if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
        runtimeErrors.push(message.params.entry.text);
      }
    });
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = (messageId += 1);
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Log.enable');

    const evaluate = async (expression, awaitPromise = false) => {
      const result = await send('Runtime.evaluate', {
        expression,
        awaitPromise,
        returnByValue: true,
      });
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception?.description || 'Erreur JS');
      }
      return result.result?.value;
    };

    const bodyText = () => evaluate('document.body.innerText');
    const navigate = async (url, waitMs = 1200) => {
      await send('Page.navigate', { url });
      await sleep(waitMs);
    };
    const waitFor = async (predicate, timeoutMs = 9000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const text = await bodyText();
        if (predicate(text || '')) return text;
        await sleep(200);
      }
      return bodyText();
    };
    const clickByText = async (text) =>
      evaluate(`(() => {
        const el = [...document.querySelectorAll('button, a')].find((node) => (node.textContent || '').includes(${JSON.stringify(text)}) && !node.disabled);
        if (!el) return false;
        el.click();
        return true;
      })()`);

    // 1) Accueil
    await navigate(`${FRONTEND}/`, 1000);
    await evaluate('localStorage.clear()');
    let text = await waitFor((value) => value.includes('Le goût du'));
    check('Landing Ndop rendue', text.includes('Ndop Table') && text.includes('Le goût du'));

    // 2) Menu public
    await navigate(`${FRONTEND}/menu/${token}`, 1000);
    text = await waitFor(
      (value) => value.includes('Ndop & Saveurs') && value.toLowerCase().includes('la carte')
    );
    check(
      'Menu client résolu par QR',
      text.includes('Table') && text.toLowerCase().includes('la carte'),
      firstTable.number ? `table ${firstTable.number}` : ''
    );

    // 3) Ajout au panier + checkout caisse
    const added = await evaluate(`(() => {
      const button = [...document.querySelectorAll('button')].find((node) =>
        (node.getAttribute('aria-label') || '').startsWith('Ajouter ') && !node.disabled
      );
      if (!button) return null;
      button.click();
      return button.getAttribute('aria-label');
    })()`);
    check('Ajout d’un plat au panier', Boolean(added), added || 'bouton introuvable');
    await sleep(500);
    text = await bodyText();
    check('Barre panier affichée', text.includes('Voir le panier'));
    await clickByText('Voir le panier');
    text = await waitFor((value) => value.includes('Votre commande') && value.includes('Paiement'));
    check('Page panier ouverte', text.includes('Récapitulatif'));
    await clickByText('Enregistrer et payer à la caisse');
    text = await waitFor((value) => value.includes('Votre commande est enregistrée'));
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const pathname = await evaluate('window.location.pathname');
      if (pathname.startsWith('/order/')) break;
      await sleep(200);
    }
    const trackingToken = await evaluate('window.location.pathname.split("/order/")[1]');
    if (!trackingToken) {
      console.log('DEBUG url =', await evaluate('window.location.href'));
      console.log('DEBUG texte =', (await bodyText()).slice(0, 400).replace(/\n/g, ' | '));
    }
    const trackingText = await bodyText();
    if (!/CMD-\d{6}/.test(trackingText)) {
      console.log('DEBUG suivi =', trackingText.slice(0, 800).replace(/\n/g, ' | '));
    }
    check(
      'Commande caisse créée et page de suivi affichée',
      Boolean(trackingToken) && /CMD-\d{6}/.test(trackingText),
      trackingToken || ''
    );

    // 4) Confirmation caisse via API puis mise à jour du suivi
    const publicOrder = await apiFetch(`/api/public/order/${trackingToken}`);
    const pendingOrders = await apiFetch('/api/cashier/pending', cashierToken);
    const toConfirm = pendingOrders.find((order) => order.id === publicOrder.order.id);
    check('Commande visible en caisse', Boolean(toConfirm));
    if (toConfirm) {
      const response = await fetch(`${API}/api/cashier/orders/${toConfirm.id}/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cashierToken}`,
        },
        body: JSON.stringify({ method: 'especes', reference: 'SMOKE' }),
      });
      check('Confirmation caisse API', response.ok);
    }
    text = await waitFor((value) => value.includes('Paiement confirmé'), 12000);
    check('Suivi passe à « payé »', text.includes('Paiement confirmé'));

    // 5) Pages personnel (gérant)
    await evaluate(`(async () => {
      localStorage.setItem('token', ${JSON.stringify(managerToken)});
      return true;
    })()`, true);
    await navigate(`${FRONTEND}/staff`, 1000);
    text = await waitFor((value) => value.includes('Bonjour,'));
    check('Espace personnel gérant', text.includes('Écran cuisine') && text.includes('Rapports'));

    const routes = [
      ['/staff/kitchen', 'Écran cuisine'],
      ['/staff/cashier', 'Caisse'],
      ['/staff/menu', 'Menu'],
      ['/staff/tables', 'Tables & QR'],
      ['/staff/reports', 'Rapports'],
      ['/staff/appearance', 'Apparence'],
      ['/staff/staff', 'Équipe'],
    ];
    for (const [route, expected] of routes) {
      await navigate(`${FRONTEND}${route}`, 900);
      text = await waitFor((value) => value.includes(expected), 8000);
      check(`Page ${route}`, text.includes(expected));
    }

    // 5b) Temps réel cuisine : une commande confirmée apparaît sans rechargement
    await navigate(`${FRONTEND}/staff/kitchen`, 1200);
    await waitFor((value) => value.includes('Écran cuisine'));
    await sleep(1200);
    const publicMenu = await apiFetch(`/api/public/table/${token}`);
    const realtimeProduct = publicMenu.categories
      .flatMap((category) => category.products)
      .find((item) => item.available);
    if (!realtimeProduct) throw new Error('Aucun plat disponible pour le test temps réel');
    const realtimeOrderResponse = await fetch(`${API}/api/public/table/${token}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paymentMethod: 'caisse',
        items: [{ productId: realtimeProduct.id, quantity: 1 }],
      }),
    });
    const realtimeOrder = await realtimeOrderResponse.json();
    const realtimePending = await apiFetch('/api/cashier/pending', cashierToken);
    const realtimeTarget = realtimePending.find((order) => order.id === realtimeOrder.order?.id);
    if (realtimeTarget) {
      await fetch(`${API}/api/cashier/orders/${realtimeTarget.id}/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cashierToken}`,
        },
        body: JSON.stringify({ method: 'especes', reference: 'SMOKE-RT' }),
      });
    }
    text = await waitFor(
      (value) => realtimeOrder.order && value.includes(realtimeOrder.order.number),
      10000
    );
    check(
      'Notification temps réel cuisine',
      Boolean(realtimeOrder.order) && text.includes(realtimeOrder.order.number),
      realtimeOrder.order?.number || ''
    );

    // 6) Administration plateforme
    await evaluate(`(async () => {
      localStorage.setItem('token', ${JSON.stringify(adminToken)});
      return true;
    })()`, true);
    await navigate(`${FRONTEND}/admin`, 900);
    text = await waitFor((value) => value.includes('Administration plateforme'));
    check('Administration plateforme', text.includes('Nouvel espace restaurant'));

    const unexpected = runtimeErrors.filter(
      (message) => !/favicon|fonts\.goog|ERR_INTERNET_DISCONNECTED/i.test(message)
    );
    check(
      'Aucune erreur console bloquante',
      unexpected.length === 0,
      unexpected.slice(0, 3).join(' | ')
    );

    socket.close();
  } finally {
    proc.kill();
  }

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} vérifications réussies`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error('Smoke test interrompu :', err.message);
  process.exit(1);
});
