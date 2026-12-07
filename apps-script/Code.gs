/**
 * Fratelli Barbería · Gift Cards
 * Backend en Google Apps Script, conectado a una hoja de Google Sheets.
 *
 * Instalación: ver GIFTCARDS-SETUP.md en la raíz del repositorio.
 *
 * El PIN del staff NO va en este archivo (el repositorio es público).
 * Se configura desde la hoja: menú "Gift Cards" > "Cambiar PIN del staff".
 */

const SHEET_NAME = 'Gift Cards';
const CODE_PREFIX = 'FRAT';
// Sin 0/O, 1/I/L para que no se confundan al leerlos.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const TIMEZONE = 'America/Guayaquil';

const HEADERS = [
  'Código', 'Estado', 'Servicio', 'Valor (USD)', 'Para', 'De',
  'Mensaje', 'Teléfono comprador', 'Forma de pago', 'Vence',
  'Creada', 'Creada por', 'Canjeada', 'Canjeada por', 'Notas'
];
const COL = {};
HEADERS.forEach(function (h, i) { COL[h] = i; });

const STATUS = { ACTIVE: 'ACTIVA', REDEEMED: 'CANJEADA', VOID: 'ANULADA' };

// Bloqueo simple contra quien intente adivinar el PIN.
const MAX_PIN_FAILS = 8;
const PIN_LOCK_SECONDS = 15 * 60;

/* ───────────────────────── Menú en la hoja ───────────────────────── */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Gift Cards')
    .addItem('1. Preparar la hoja', 'setup')
    .addItem('2. Cambiar PIN del staff', 'changePin')
    .addToUi();
}

function setup() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
    .setFontWeight('bold').setBackground('#333d29').setFontColor('#f0ece0');
  sh.setFrozenRows(1);
  sh.getRange('A:A').setNumberFormat('@');
  sh.getRange('H:H').setNumberFormat('@');
  sh.setColumnWidth(1, 150);
  sh.setColumnWidth(7, 260);

  const rules = [
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(STATUS.ACTIVE)
      .setBackground('#dfe6c8').setRanges([sh.getRange('B2:B')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(STATUS.REDEEMED)
      .setBackground('#e0dccf').setFontColor('#656d4a').setRanges([sh.getRange('B2:B')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(STATUS.VOID)
      .setBackground('#f4d6d0').setRanges([sh.getRange('B2:B')]).build()
  ];
  sh.setConditionalFormatRules(rules);
  sh.getRange('B2:B').setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInList([STATUS.ACTIVE, STATUS.REDEEMED, STATUS.VOID], true).build());

  const s1 = ss.getSheetByName('Sheet1') || ss.getSheetByName('Hoja 1');
  if (s1 && s1.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s1);

  const ui = SpreadsheetApp.getUi();
  if (!PropertiesService.getScriptProperties().getProperty('STAFF_PIN')) {
    ui.alert('Hoja lista. Ahora elige el PIN del staff en el menú Gift Cards > Cambiar PIN del staff.');
  } else {
    ui.alert('Hoja lista.');
  }
}

function changePin() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('PIN del staff',
    'Escribe el nuevo PIN (mínimo 6 caracteres). Los barberos lo usarán para crear y canjear gift cards.',
    ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const pin = String(res.getResponseText() || '').trim();
  if (pin.length < 6) { ui.alert('El PIN debe tener al menos 6 caracteres. No se cambió.'); return; }
  PropertiesService.getScriptProperties().setProperty('STAFF_PIN', pin);
  CacheService.getScriptCache().remove('pin_fails');
  ui.alert('PIN guardado. Los celulares que tenían el PIN anterior tendrán que ingresarlo de nuevo.');
}

/* ───────────────────────── API web ───────────────────────── */

// GET ?action=check&code=FRAT-XXXX-XXXX  → consulta pública
function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.action === 'check') return json(checkCard_(p.code));
    return json({ ok: true, service: 'fratelli-giftcards' });
  } catch (err) {
    return json({ ok: false, error: 'server', message: String(err) });
  }
}

// POST (cuerpo JSON como text/plain) → acciones del staff
function doPost(e) {
  let body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return json({ ok: false, error: 'bad_request' }); }

  try {
    const auth = checkPin_(body.pin);
    if (auth) return json(auth);
    switch (body.action) {
      case 'login':  return json({ ok: true });
      case 'create': return json(createCard_(body));
      case 'redeem': return json(redeemCard_(body));
      case 'recent': return json(recentCards_());
      default:       return json({ ok: false, error: 'bad_request' });
    }
  } catch (err) {
    return json({ ok: false, error: 'server', message: String(err) });
  }
}

/* ───────────────────────── Acciones ───────────────────────── */

function checkCard_(rawCode) {
  const code = normalizeCode_(rawCode);
  if (!code) return { ok: false, error: 'not_found' };
  const found = findRow_(code);
  if (!found) return { ok: false, error: 'not_found' };
  return { ok: true, card: publicCard_(found.values) };
}

function createCard_(b) {
  const service = clean_(b.service, 80);
  const amount = Math.round(Number(b.amount) * 100) / 100;
  const to = clean_(b.to, 60);
  const from = clean_(b.from, 60);
  if (!service || !(amount > 0) || !to || !from) return { ok: false, error: 'missing_fields' };

  const expires = parseDate_(b.expires);
  if (!expires) return { ok: false, error: 'bad_date' };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    let code;
    for (let i = 0; i < 10; i++) {
      code = newCode_();
      if (!findRow_(code, sh)) break;
    }
    const row = new Array(HEADERS.length).fill('');
    row[COL['Código']] = code;
    row[COL['Estado']] = STATUS.ACTIVE;
    row[COL['Servicio']] = service;
    row[COL['Valor (USD)']] = amount;
    row[COL['Para']] = to;
    row[COL['De']] = from;
    row[COL['Mensaje']] = clean_(b.message, 160);
    row[COL['Teléfono comprador']] = String(b.phone || '').replace(/[^\d+ ]/g, '').slice(0, 20);
    row[COL['Forma de pago']] = clean_(b.payment, 30);
    row[COL['Vence']] = expires;
    row[COL['Creada']] = new Date();
    row[COL['Creada por']] = clean_(b.staff, 40);
    sh.appendRow(row);
    SpreadsheetApp.flush();
    return { ok: true, card: publicCard_(row) };
  } finally {
    lock.releaseLock();
  }
}

function redeemCard_(b) {
  const code = normalizeCode_(b.code);
  if (!code) return { ok: false, error: 'not_found' };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const found = findRow_(code, sh);
    if (!found) return { ok: false, error: 'not_found' };
    const card = publicCard_(found.values);
    if (card.status !== STATUS.ACTIVE) return { ok: false, error: 'not_active', card: card };
    if (card.expired) return { ok: false, error: 'expired', card: card };

    const now = new Date();
    sh.getRange(found.row, COL['Estado'] + 1).setValue(STATUS.REDEEMED);
    sh.getRange(found.row, COL['Canjeada'] + 1).setValue(now);
    sh.getRange(found.row, COL['Canjeada por'] + 1).setValue(clean_(b.staff, 40));
    SpreadsheetApp.flush();

    found.values[COL['Estado']] = STATUS.REDEEMED;
    found.values[COL['Canjeada']] = now;
    return { ok: true, card: publicCard_(found.values) };
  } finally {
    lock.releaseLock();
  }
}

function recentCards_() {
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return { ok: true, cards: [] };
  const n = Math.min(15, last - 1);
  const rows = sh.getRange(last - n + 1, 1, n, HEADERS.length).getValues().reverse();
  return { ok: true, cards: rows.filter(function (r) { return r[0]; }).map(function (r) {
    const c = publicCard_(r);
    c.createdBy = String(r[COL['Creada por']] || '');
    c.redeemedBy = String(r[COL['Canjeada por']] || '');
    return c;
  }) };
}

/* ───────────────────────── Ayudantes ───────────────────────── */

function checkPin_(pin) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('pin_fails') || 0);
  if (fails >= MAX_PIN_FAILS) return { ok: false, error: 'locked' };
  const real = PropertiesService.getScriptProperties().getProperty('STAFF_PIN');
  if (!real) return { ok: false, error: 'no_pin_configured' };
  if (String(pin || '') !== real) {
    cache.put('pin_fails', String(fails + 1), PIN_LOCK_SECONDS);
    return { ok: false, error: 'bad_pin' };
  }
  return null;
}

function publicCard_(r) {
  const expires = r[COL['Vence']] instanceof Date ? r[COL['Vence']] : parseDate_(r[COL['Vence']]);
  const redeemed = r[COL['Canjeada']];
  const status = String(r[COL['Estado']] || '').trim().toUpperCase();
  const today = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
  const exp = expires ? Utilities.formatDate(expires, TIMEZONE, 'yyyy-MM-dd') : '';
  return {
    code: String(r[COL['Código']]),
    status: status,
    expired: !!exp && exp < today,
    service: String(r[COL['Servicio']] || ''),
    amount: Number(r[COL['Valor (USD)']]) || 0,
    to: String(r[COL['Para']] || ''),
    from: String(r[COL['De']] || ''),
    message: String(r[COL['Mensaje']] || ''),
    expires: exp,
    created: fmt_(r[COL['Creada']]),
    redeemedAt: fmt_(redeemed)
  };
}

function sheet_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
  if (!sh) throw new Error('Falta la pestaña "' + SHEET_NAME + '". Usa el menú Gift Cards > Preparar la hoja.');
  return sh;
}

function findRow_(code, sh) {
  sh = sh || sheet_();
  const last = sh.getLastRow();
  if (last < 2) return null;
  const cell = sh.getRange(2, 1, last - 1, 1).createTextFinder(code)
    .matchEntireCell(true).matchCase(false).findNext();
  if (!cell) return null;
  const row = cell.getRow();
  return { row: row, values: sh.getRange(row, 1, 1, HEADERS.length).getValues()[0] };
}

function newCode_() {
  // Bytes aleatorios a partir de UUID v4 (generador seguro de Google).
  const bytes = [];
  while (bytes.length < 8) {
    const hex = Utilities.getUuid().replace(/-/g, '');
    for (let i = 0; i < hex.length && bytes.length < 8; i += 2) {
      const v = parseInt(hex.substr(i, 2), 16);
      if (i === 12 || i === 16) continue; // bytes de versión/variante del UUID, no aleatorios
      if (v < 248) bytes.push(v % CODE_ALPHABET.length); // 248 = 31 * 8, evita sesgo
    }
  }
  const s = bytes.map(function (v) { return CODE_ALPHABET[v]; }).join('');
  return CODE_PREFIX + '-' + s.slice(0, 4) + '-' + s.slice(4, 8);
}

function normalizeCode_(raw) {
  const s = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = s.indexOf(CODE_PREFIX) === 0 ? s.slice(CODE_PREFIX.length) : s;
  if (body.length !== 8) return '';
  return CODE_PREFIX + '-' + body.slice(0, 4) + '-' + body.slice(4);
}

function parseDate_(v) {
  if (v instanceof Date) return v;
  const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

function fmt_(d) {
  return d instanceof Date ? Utilities.formatDate(d, TIMEZONE, "yyyy-MM-dd'T'HH:mm") : '';
}

function clean_(v, max) {
  // Evita que un texto empiece con = + - @ y se interprete como fórmula en la hoja.
  return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim()
    .replace(/^[=+\-@]+/, '').slice(0, max);
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
