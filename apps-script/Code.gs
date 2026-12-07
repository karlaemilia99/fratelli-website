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
  'Código', 'Estado', 'Servicios', 'Quedan', 'Valor (USD)', 'Para', 'De',
  'Mensaje', 'Teléfono comprador', 'Forma de pago', 'Vence',
  'Creada', 'Creada por', 'Último uso', 'Notas', 'Detalle (no editar)'
];
const USES_SHEET = 'Usos';
const USES_HEADERS = ['Fecha', 'Código', 'Servicio usado', 'Quedan después', 'Barbero'];
const MAX_ITEMS = 8;
const MAX_QTY = 12;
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
  sh.getRange(1, COL['Teléfono comprador'] + 1, sh.getMaxRows(), 1).setNumberFormat('@');
  sh.setColumnWidth(1, 150);
  sh.setColumnWidth(COL['Servicios'] + 1, 260);
  sh.setColumnWidth(COL['Quedan'] + 1, 260);
  sh.setColumnWidth(COL['Mensaje'] + 1, 220);
  sh.getRange(1, COL['Detalle (no editar)'] + 1).setFontColor('#a4ac86');

  let us = ss.getSheetByName(USES_SHEET);
  if (!us) us = ss.insertSheet(USES_SHEET);
  us.getRange(1, 1, 1, USES_HEADERS.length).setValues([USES_HEADERS])
    .setFontWeight('bold').setBackground('#333d29').setFontColor('#f0ece0');
  us.setFrozenRows(1);
  us.getRange('B:B').setNumberFormat('@');
  us.setColumnWidth(2, 150);
  us.setColumnWidth(3, 200);
  us.setColumnWidth(4, 260);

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
  const card = publicCard_(found.values);
  card.uses = usesFor_(code).map(function (u) { return { date: u.date, item: u.item }; });
  return { ok: true, card: card };
}

function createCard_(b) {
  const items = cleanItems_(b.items);
  const to = clean_(b.to, 60);
  const from = clean_(b.from, 60);
  if (!items.length || !to || !from) return { ok: false, error: 'missing_fields' };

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
    row[COL['Para']] = to;
    row[COL['De']] = from;
    row[COL['Mensaje']] = clean_(b.message, 160);
    row[COL['Teléfono comprador']] = String(b.phone || '').replace(/[^\d+ ]/g, '').slice(0, 20);
    row[COL['Forma de pago']] = clean_(b.payment, 30);
    row[COL['Vence']] = expires;
    row[COL['Creada']] = new Date();
    row[COL['Creada por']] = clean_(b.staff, 40);
    writeItems_(row, items);
    sh.appendRow(row);
    SpreadsheetApp.flush();
    const card = publicCard_(row);
    card.uses = [];
    return { ok: true, card: card };
  } finally {
    lock.releaseLock();
  }
}

// Usa UNA unidad de un servicio de la tarjeta (b.item = nombre del servicio).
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
    if (card.status !== STATUS.ACTIVE) return { ok: false, error: 'not_active', card: withUses_(card) };
    if (card.expired) return { ok: false, error: 'expired', card: withUses_(card) };

    const items = card.items;
    let target = null;
    for (let i = 0; i < items.length; i++) {
      if (items[i].name === String(b.item || '') && items[i].used < items[i].qty) { target = items[i]; break; }
    }
    if (!target) return { ok: false, error: 'item_unavailable', card: withUses_(card) };
    target.used += 1;

    const now = new Date();
    const row = found.values;
    writeItems_(row, items);
    row[COL['Último uso']] = now;
    const left = remaining_(items);
    if (left === 0) row[COL['Estado']] = STATUS.REDEEMED;
    sh.getRange(found.row, 1, 1, HEADERS.length).setValues([row]);

    usesSheet_().appendRow([now, code, target.name, describe_(items, true) || 'Nada (tarjeta agotada)', clean_(b.staff, 40)]);
    SpreadsheetApp.flush();

    const out = publicCard_(row);
    out.usedNow = target.name;
    return { ok: true, card: withUses_(out) };
  } finally {
    lock.releaseLock();
  }
}

function recentCards_() {
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return { ok: true, cards: [] };
  const n = Math.min(20, last - 1);
  const rows = sh.getRange(last - n + 1, 1, n, HEADERS.length).getValues().reverse();
  return { ok: true, cards: rows.filter(function (r) { return r[0]; }).map(publicCard_) };
}

/* ───────────────────────── Servicios de la tarjeta ───────────────────────── */

// items: [{ name, price, qty, used }]
function cleanItems_(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  raw.slice(0, MAX_ITEMS).forEach(function (it) {
    const name = clean_(it && it.name, 50);
    const qty = Math.floor(Number(it && it.qty));
    const price = Math.round(Number(it && it.price) * 100) / 100;
    if (!name || !(qty >= 1) || !(price >= 0)) return;
    const same = out.filter(function (o) { return o.name === name; })[0];
    if (same) same.qty = Math.min(MAX_QTY, same.qty + qty);
    else out.push({ name: name, price: price, qty: Math.min(MAX_QTY, qty), used: 0 });
  });
  return out;
}

function readItems_(row) {
  try {
    const items = JSON.parse(String(row[COL['Detalle (no editar)']] || '[]'));
    return Array.isArray(items) ? items.map(function (it) {
      return { name: String(it.name), price: Number(it.price) || 0, qty: Number(it.qty) || 0, used: Number(it.used) || 0 };
    }) : [];
  } catch (e) {
    return [];
  }
}

function writeItems_(row, items) {
  row[COL['Detalle (no editar)']] = JSON.stringify(items);
  row[COL['Servicios']] = describe_(items, false);
  row[COL['Quedan']] = describe_(items, true) || '—';
  row[COL['Valor (USD)']] = items.reduce(function (s, it) { return s + it.price * it.qty; }, 0);
}

// "2 × Corte de cabello, 1 × Arreglo de barba"
function describe_(items, onlyLeft) {
  return items.map(function (it) {
    const n = onlyLeft ? it.qty - it.used : it.qty;
    return n > 0 ? n + ' × ' + it.name : '';
  }).filter(String).join(', ');
}

function remaining_(items) {
  return items.reduce(function (s, it) { return s + Math.max(0, it.qty - it.used); }, 0);
}

function usesSheet_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(USES_SHEET);
  if (!sh) throw new Error('Falta la pestaña "' + USES_SHEET + '". Usa el menú Gift Cards > Preparar la hoja.');
  return sh;
}

function usesFor_(code) {
  const sh = usesSheet_();
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, USES_HEADERS.length).getValues()
    .filter(function (r) { return String(r[1]) === code; })
    .map(function (r) { return { date: fmt_(r[0]), item: String(r[2]), staff: String(r[4]) }; });
}

function withUses_(card) {
  card.uses = usesFor_(card.code).map(function (u) { return { date: u.date, item: u.item }; });
  return card;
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
  const status = String(r[COL['Estado']] || '').trim().toUpperCase();
  const today = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
  const exp = expires ? Utilities.formatDate(expires, TIMEZONE, 'yyyy-MM-dd') : '';
  const items = readItems_(r);
  return {
    code: String(r[COL['Código']]),
    status: status,
    expired: !!exp && exp < today,
    items: items,
    remaining: remaining_(items),
    amount: Number(r[COL['Valor (USD)']]) || 0,
    to: String(r[COL['Para']] || ''),
    from: String(r[COL['De']] || ''),
    message: String(r[COL['Mensaje']] || ''),
    expires: exp,
    created: fmt_(r[COL['Creada']]),
    lastUse: fmt_(r[COL['Último uso']])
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
