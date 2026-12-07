/* Fratelli Barbería · Gift Cards: funciones compartidas por tarjeta.html y staff.html */
(function () {
  'use strict';
  var CFG = window.GIFTCARD_CONFIG || {};
  var DEMO = !CFG.API_URL || CFG.API_URL.indexOf('https://') !== 0;
  var MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  /* Guardado local tolerante a navegadores que bloquean localStorage. */
  var mem = {};
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return k in mem ? mem[k] : null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { mem[k] = String(v); } },
    remove: function (k) { try { localStorage.removeItem(k); } catch (e) { delete mem[k]; } }
  };

  /* ───────── API ───────── */

  function check(code) {
    if (DEMO) return Promise.resolve(demo.check(code));
    var url = CFG.API_URL + '?action=check&code=' + encodeURIComponent(code);
    return fetch(url, { method: 'GET' }).then(readJson);
  }

  function post(body) {
    if (DEMO) return Promise.resolve(demo.post(body));
    // text/plain evita la consulta previa CORS que Apps Script no responde.
    return fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    }).then(readJson);
  }

  function readJson(res) {
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  var ERRORS = {
    bad_pin: 'PIN incorrecto.',
    locked: 'Demasiados intentos con PIN incorrecto. Espera 15 minutos.',
    no_pin_configured: 'Falta configurar el PIN en la hoja de Google (menú Gift Cards).',
    not_found: 'Ese código no existe. Revisa que esté bien escrito.',
    not_active: 'Esta gift card ya no está activa.',
    expired: 'Esta gift card está vencida.',
    missing_fields: 'Elige al menos un servicio y completa para y de.',
    item_unavailable: 'Ese servicio ya no está disponible en esta gift card.',
    bad_date: 'La fecha de vencimiento no es válida.',
    bad_request: 'Solicitud no válida.',
    server: 'Error en el servidor de gift cards.'
  };
  function errorText(res) {
    return (res && ERRORS[res.error]) || 'No se pudo conectar. Revisa tu internet e inténtalo de nuevo.';
  }

  /* ───────── Formatos ───────── */

  function normalize(raw) {
    var s = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (s.indexOf('FRAT') === 0) s = s.slice(4);
    if (s.length !== 8) return '';
    return 'FRAT-' + s.slice(0, 4) + '-' + s.slice(4);
  }

  // Acepta el código suelto o el link completo de la tarjeta (lo que lee un QR).
  function extractCode(text) {
    var m = String(text || '').match(/[?&]c=([^&#]+)/);
    return normalize(m ? decodeURIComponent(m[1]) : text);
  }

  function money(n) {
    n = Number(n) || 0;
    return '$' + (n % 1 ? n.toFixed(2) : String(n));
  }

  function dateEs(iso) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
    if (!m) return '';
    var s = Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1] + ' ' + m[1];
    if (m[4]) s += ', ' + m[4] + ':' + m[5];
    return s;
  }

  function cardUrl(code) {
    return (CFG.CARD_PAGE_URL || location.origin + '/giftcards/tarjeta.html') + '?c=' + encodeURIComponent(code);
  }

  // "2 × Corte de cabello, 1 × Arreglo de barba"
  function itemsText(items, onlyLeft, sep) {
    return (items || []).map(function (it) {
      var n = onlyLeft ? it.qty - it.used : it.qty;
      return n > 0 ? n + ' × ' + it.name : '';
    }).filter(String).join(sep || ', ');
  }

  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function effectiveStatus(card) {
    if (card.status === 'ACTIVA' && card.expired) return 'VENCIDA';
    return card.status;
  }

  function statusInfo(card) {
    var st = effectiveStatus(card);
    if (st === 'ACTIVA') return {
      cls: 'ok', icon: '✓', title: 'Gift card válida',
      text: 'Le ' + (card.remaining === 1 ? 'queda ' : 'quedan ') + plural(card.remaining, 'servicio', 'servicios') +
        ': ' + itemsText(card.items, true) + '. Válida hasta el ' + dateEs(card.expires) + '.'
    };
    if (st === 'CANJEADA') return {
      cls: 'bad', icon: '✕', title: 'Ya se usó por completo',
      text: 'Ya se usaron todos los servicios' + (card.lastUse ? ' (el último el ' + dateEs(card.lastUse) + ')' : '') + '. No se puede volver a usar.'
    };
    if (st === 'VENCIDA') return {
      cls: 'bad', icon: '✕', title: 'Gift card vencida',
      text: 'Venció el ' + dateEs(card.expires) + (card.remaining ? ', con ' + plural(card.remaining, 'servicio pendiente', 'servicios pendientes') : '') + '.'
    };
    return { cls: 'bad', icon: '✕', title: 'Gift card anulada', text: 'Esta gift card fue anulada por Fratelli.' };
  }

  /* ───────── Dibujo de la tarjeta ───────── */

  var W = 1600, H = 1000;
  var assetsReady = null;

  function loadAssets() {
    if (assetsReady) return assetsReady;
    var fonts = [
      '700 80px "Cormorant Garamond"', '600 80px "Cormorant Garamond"',
      'italic 600 60px "Cormorant Garamond"', 'italic 400 40px "Cormorant Garamond"',
      '500 30px "Jost"', '400 30px "Jost"', '300 30px "Jost"'
    ];
    var fontP = document.fonts ? Promise.all(fonts.map(function (f) { return document.fonts.load(f); })).catch(function () {}) : Promise.resolve();
    var logoP = new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(whiten(img)); };
      img.onerror = function () { resolve(null); };
      img.src = (CFG.LOGO_URL || '../fratelli-logo.png');
    });
    assetsReady = Promise.all([fontP, logoP]).then(function (r) { return { logo: r[1] }; });
    return assetsReady;
  }

  function whiten(img) {
    var c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    var x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = '#f0ece0';
    x.fillRect(0, 0, c.width, c.height);
    return c;
  }

  function renderCard(card) {
    return loadAssets().then(function (assets) {
      var c = document.createElement('canvas');
      c.width = W; c.height = H;
      var x = c.getContext('2d');

      // Fondo
      var g = x.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#1a1f13');
      g.addColorStop(.55, '#2a3221');
      g.addColorStop(1, '#414833');
      x.fillStyle = g;
      roundRect(x, 0, 0, W, H, 36); x.fill();
      x.save(); roundRect(x, 0, 0, W, H, 36); x.clip();

      // Brillo suave
      var rg = x.createRadialGradient(W * .82, H * .1, 20, W * .82, H * .1, 700);
      rg.addColorStop(0, 'rgba(201,168,76,.20)');
      rg.addColorStop(1, 'rgba(201,168,76,0)');
      x.fillStyle = rg; x.fillRect(0, 0, W, H);
      x.restore();

      // Marco dorado doble
      x.strokeStyle = 'rgba(201,168,76,.75)'; x.lineWidth = 3;
      roundRect(x, 36, 36, W - 72, H - 72, 20); x.stroke();
      x.strokeStyle = 'rgba(201,168,76,.30)'; x.lineWidth = 1.5;
      roundRect(x, 50, 50, W - 100, H - 100, 14); x.stroke();

      // Destellos navideños
      [[1010, 120, 14], [1090, 200, 8], [940, 230, 6], [1180, 90, 6], [700, 120, 6], [560, 840, 5], [640, 790, 8]]
        .forEach(function (s) { sparkle(x, s[0], s[1], s[2]); });

      // Logo
      if (assets.logo) {
        var lh = 92, lw = assets.logo.width * (lh / assets.logo.height);
        x.drawImage(assets.logo, 110, 105, lw, lh);
      } else {
        x.fillStyle = '#f0ece0'; x.font = '700 70px "Cormorant Garamond"';
        x.textBaseline = 'top'; x.fillText('FRATELLI', 110, 110);
      }

      // Encabezado derecho
      x.textAlign = 'right'; x.textBaseline = 'alphabetic';
      x.fillStyle = '#a4ac86'; x.font = '500 24px "Jost"';
      spaced(x, 'GIFT CARD', W - 110, 140, 9);
      x.fillStyle = '#c9a84c'; x.font = 'italic 600 52px "Cormorant Garamond"';
      x.fillText(CFG.CAMPAIGN || 'Navidad', W - 110, 198);

      // Para / De
      x.textAlign = 'left';
      x.fillStyle = '#a4ac86'; x.font = '500 22px "Jost"';
      spaced(x, 'PARA', 110, 330, 6);
      x.fillStyle = '#f0ece0'; x.font = '700 82px "Cormorant Garamond"';
      fitText(x, card.to, 110, 410, 900, 82, '700', 'Cormorant Garamond');

      x.fillStyle = '#a4ac86'; x.font = '500 22px "Jost"';
      spaced(x, 'DE', 110, 475, 6);
      x.fillStyle = '#e0dccf'; x.font = '600 46px "Cormorant Garamond"';
      fitText(x, card.from, 170, 478, 840, 46, '600', 'Cormorant Garamond');

      // Mensaje
      if (card.message) {
        x.fillStyle = '#c2c5aa'; x.font = 'italic 400 38px "Cormorant Garamond"';
        wrap(x, '“' + card.message + '”', 110, 555, 880, 46, 2);
      }

      // Servicios incluidos y valor
      var lines = (card.items || []).map(function (it) { return (it.qty + ' × ' + it.name).toUpperCase(); });
      if (lines.length > 3) lines = lines.slice(0, 2).concat(['+ ' + (lines.length - 2) + ' MÁS']);
      x.fillStyle = '#a4ac86'; x.font = '500 22px "Jost"';
      lines.forEach(function (l, i) { spaced(x, l, 110, 735 - (lines.length - 1 - i) * 34, 4, 880); });
      x.fillStyle = '#c9a84c'; x.font = '700 128px "Cormorant Garamond"';
      x.fillText(money(card.amount), 104, 860);

      // QR
      var qx = 1110, qy = 300, qs = 380;
      x.fillStyle = '#f0ece0';
      roundRect(x, qx, qy, qs, qs, 18); x.fill();
      drawQr(x, cardUrl(card.code), qx + 26, qy + 26, qs - 52);

      // Código
      x.textAlign = 'center';
      x.fillStyle = '#a4ac86'; x.font = '500 20px "Jost"';
      spaced(x, 'CÓDIGO', qx + qs / 2, qy + qs + 58, 6);
      x.fillStyle = '#f0ece0'; x.font = '500 44px "Jost"';
      spaced(x, card.code, qx + qs / 2, qy + qs + 112, 4);

      // Pie
      x.textAlign = 'left';
      x.fillStyle = 'rgba(194,197,170,.75)'; x.font = '300 22px "Jost"';
      x.fillText('Válida hasta el ' + dateEs(card.expires) + '  ·  fratellibarberia.com', 110, 925);

      // Sello si no está activa
      var st = effectiveStatus(card);
      if (st && st !== 'ACTIVA') stamp(x, st === 'CANJEADA' ? 'USADA' : st);

      return c;
    });
  }

  function drawQr(x, text, px, py, size) {
    if (typeof window.qrcode !== 'function') return;
    var qr = window.qrcode(0, 'M');
    qr.addData(text); qr.make();
    var n = qr.getModuleCount(), cell = size / n;
    x.fillStyle = '#1a1f13';
    for (var r = 0; r < n; r++) for (var col = 0; col < n; col++) {
      if (qr.isDark(r, col)) x.fillRect(px + col * cell, py + r * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }

  function stamp(x, text) {
    x.save();
    x.fillStyle = 'rgba(26,31,19,.55)'; roundRect(x, 0, 0, W, H, 36); x.fill();
    x.translate(W / 2, H / 2); x.rotate(-0.22);
    x.strokeStyle = '#d98a74'; x.lineWidth = 10;
    x.strokeRect(-430, -95, 860, 190);
    x.fillStyle = '#d98a74'; x.font = '700 120px "Jost"';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    spaced(x, text, 0, 8, 14);
    x.restore();
  }

  function sparkle(x, cx, cy, r) {
    x.save();
    x.fillStyle = 'rgba(232,213,163,.85)';
    x.beginPath();
    x.moveTo(cx, cy - r * 2.2);
    x.quadraticCurveTo(cx, cy, cx + r * 2.2, cy);
    x.quadraticCurveTo(cx, cy, cx, cy + r * 2.2);
    x.quadraticCurveTo(cx, cy, cx - r * 2.2, cy);
    x.quadraticCurveTo(cx, cy, cx, cy - r * 2.2);
    x.fill();
    x.restore();
  }

  function roundRect(x, px, py, w, h, r) {
    x.beginPath();
    x.moveTo(px + r, py);
    x.arcTo(px + w, py, px + w, py + h, r);
    x.arcTo(px + w, py + h, px, py + h, r);
    x.arcTo(px, py + h, px, py, r);
    x.arcTo(px, py, px + w, py, r);
    x.closePath();
  }

  // Texto con espaciado entre letras (respeta textAlign left/center/right).
  function spaced(x, text, px, py, gap, maxW) {
    text = String(text || '');
    var chars = text.split('');
    var widths = chars.map(function (ch) { return x.measureText(ch).width; });
    var total = widths.reduce(function (a, b) { return a + b; }, 0) + gap * Math.max(0, chars.length - 1);
    if (maxW && total > maxW) gap = Math.max(0, gap - (total - maxW) / Math.max(1, chars.length - 1));
    total = widths.reduce(function (a, b) { return a + b; }, 0) + gap * Math.max(0, chars.length - 1);
    var align = x.textAlign, start = px;
    if (align === 'center') start = px - total / 2;
    else if (align === 'right') start = px - total;
    x.textAlign = 'left';
    chars.forEach(function (ch, i) { x.fillText(ch, start, py); start += widths[i] + gap; });
    x.textAlign = align;
  }

  function fitText(x, text, px, py, maxW, size, weight, family) {
    text = String(text || '');
    while (size > 24) {
      x.font = weight + ' ' + size + 'px "' + family + '"';
      if (x.measureText(text).width <= maxW) break;
      size -= 4;
    }
    x.fillText(text, px, py);
  }

  function wrap(x, text, px, py, maxW, lh, maxLines) {
    var words = String(text).split(/\s+/), line = '', lines = [];
    words.forEach(function (w) {
      var test = line ? line + ' ' + w : w;
      if (x.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
    });
    if (line) lines.push(line);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (x.measureText(last + '…”').width > maxW && last.length) last = last.slice(0, -1);
      lines[maxLines - 1] = last.replace(/[\s“]+$/, '') + '…”';
    }
    lines.forEach(function (l, i) { x.fillText(l, px, py + i * lh); });
  }

  /* ───────── Compartir / descargar ───────── */

  function toBlob(canvas) {
    return new Promise(function (resolve) { canvas.toBlob(resolve, 'image/png'); });
  }

  function fileName(card) { return 'GiftCard-Fratelli-' + card.code + '.png'; }

  function download(canvas, card) {
    return toBlob(canvas).then(function (blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fileName(card);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    });
  }

  function shareText(card) {
    return '🎁 ¡Tienes una Gift Card de Fratelli Barbería!\n' +
      'Para: ' + card.to + '\nDe: ' + card.from + '\n' +
      'Incluye: ' + itemsText(card.items, false) + '\n' +
      'Código: ' + card.code + '\n' +
      'Válida hasta el ' + dateEs(card.expires) + '. Reserva por WhatsApp al +593 97 909 6771.\n' +
      cardUrl(card.code);
  }

  // En el celular abre el menú de compartir con la imagen (WhatsApp, Instagram…).
  // Si no se puede, abre WhatsApp con el texto y el link.
  function share(canvas, card) {
    return toBlob(canvas).then(function (blob) {
      var file = new File([blob], fileName(card), { type: 'image/png' });
      var data = { files: [file], text: shareText(card) };
      if (navigator.canShare && navigator.canShare(data)) {
        return navigator.share(data).catch(function (e) { if (e && e.name !== 'AbortError') shareWhatsApp(card); });
      }
      shareWhatsApp(card);
    });
  }

  function shareWhatsApp(card) {
    window.open('https://wa.me/?text=' + encodeURIComponent(shareText(card)), '_blank');
  }

  /* ───────── Modo demo (sin Google Sheets todavía) ───────── */

  var demo = {
    PIN: '123456',
    all: function () { try { return JSON.parse(store.get('gc_demo2') || '{}'); } catch (e) { return {}; } },
    save: function (d) { store.set('gc_demo2', JSON.stringify(d)); },
    pub: function (c) {
      var today = new Date().toISOString().slice(0, 10);
      var o = JSON.parse(JSON.stringify(c)); o.expired = o.expires < today;
      o.remaining = o.items.reduce(function (t, it) { return t + Math.max(0, it.qty - it.used); }, 0); return o;
    },
    check: function (code) {
      var c = demo.all()[normalize(code)];
      return c ? { ok: true, card: demo.pub(c) } : { ok: false, error: 'not_found' };
    },
    post: function (b) {
      if (b.pin !== demo.PIN) return { ok: false, error: 'bad_pin' };
      var d = demo.all(), now = new Date();
      var stamp = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + 'T' + pad(now.getHours()) + ':' + pad(now.getMinutes());
      if (b.action === 'login') return { ok: true };
      if (b.action === 'create') {
        var items = (b.items || []).filter(function (it) { return it.name && it.qty > 0; })
          .map(function (it) { return { name: it.name, price: Number(it.price) || 0, qty: Number(it.qty), used: 0 }; });
        if (!items.length || !b.to || !b.from) return { ok: false, error: 'missing_fields' };
        var A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', s = '', rnd = new Uint8Array(8);
        crypto.getRandomValues(rnd);
        for (var i = 0; i < 8; i++) s += A[rnd[i] % A.length];
        var code = 'FRAT-' + s.slice(0, 4) + '-' + s.slice(4);
        d[code] = { code: code, status: 'ACTIVA', items: items, to: b.to, from: b.from,
          amount: items.reduce(function (t, it) { return t + it.price * it.qty; }, 0),
          message: b.message || '', expires: b.expires, created: stamp, lastUse: '', uses: [] };
        demo.save(d); return { ok: true, card: demo.pub(d[code]) };
      }
      if (b.action === 'redeem') {
        var c = d[normalize(b.code)];
        if (!c) return { ok: false, error: 'not_found' };
        if (c.status !== 'ACTIVA') return { ok: false, error: 'not_active', card: demo.pub(c) };
        if (demo.pub(c).expired) return { ok: false, error: 'expired', card: demo.pub(c) };
        var t = c.items.filter(function (it) { return it.name === b.item && it.used < it.qty; })[0];
        if (!t) return { ok: false, error: 'item_unavailable', card: demo.pub(c) };
        t.used++; c.lastUse = stamp; c.uses.push({ date: stamp, item: t.name });
        if (!demo.pub(c).remaining) c.status = 'CANJEADA';
        demo.save(d); var out = demo.pub(c); out.usedNow = t.name; return { ok: true, card: out };
      }
      if (b.action === 'recent') {
        return { ok: true, cards: Object.keys(d).map(function (k) { return demo.pub(d[k]); })
          .sort(function (a, b2) { return a.created < b2.created ? 1 : -1; }).slice(0, 15) };
      }
      return { ok: false, error: 'bad_request' };
    }
  };
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // Lista de servicios con lo que queda. Con canUse=true agrega botones "Usar 1".
  function itemsHtml(card, canUse) {
    return '<ul class="gc-items">' + (card.items || []).map(function (it) {
      var left = it.qty - it.used;
      return '<li class="gc-item' + (left > 0 ? '' : ' done') + '"><div><div class="name">' + esc(it.name) + '</div>' +
        '<div class="meta">' + (left > 0 ? 'Quedan ' + left + ' de ' + it.qty : 'Usado' + (it.qty > 1 ? 's los ' + it.qty : '')) + '</div></div>' +
        (canUse && left > 0 ? '<button class="btn btn-gold" type="button" data-use="' + esc(it.name) + '">Usar 1</button>' : '') +
        '</li>';
    }).join('') + '</ul>';
  }

  function historyHtml(card) {
    var uses = card.uses || [];
    if (!uses.length) return '';
    return '<span class="gc-sub">Historial de uso</span><ul class="gc-history">' + uses.map(function (u) {
      return '<li><span>' + esc(dateEs(u.date)) + '</span><span>' + esc(u.item) + '</span></li>';
    }).join('') + '</ul>';
  }

  // Botones "Usar 1": primer toque pide confirmar, segundo toque ejecuta onUse(nombre, boton).
  function bindUseButtons(container, onUse) {
    container.addEventListener('click', function (e) {
      var b = e.target.closest('[data-use]');
      if (!b || b.disabled) return;
      if (!b.dataset.armed) {
        container.querySelectorAll('[data-use]').forEach(function (o) { delete o.dataset.armed; o.textContent = 'Usar 1'; });
        b.dataset.armed = '1'; b.textContent = '¿Confirmar?';
        setTimeout(function () { if (b.dataset.armed) { delete b.dataset.armed; b.textContent = 'Usar 1'; } }, 5000);
        return;
      }
      delete b.dataset.armed;
      b.disabled = true; b.textContent = 'Guardando…';
      onUse(b.dataset.use, b);
    });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  window.GC = {
    CFG: CFG, DEMO: DEMO, DEMO_PIN: demo.PIN,
    check: check, post: post, errorText: errorText,
    normalize: normalize, extractCode: extractCode, money: money, dateEs: dateEs,
    cardUrl: cardUrl, itemsText: itemsText, plural: plural, statusInfo: statusInfo, effectiveStatus: effectiveStatus,
    renderCard: renderCard, download: download, share: share, shareWhatsApp: shareWhatsApp,
    esc: esc, store: store,
    itemsHtml: itemsHtml, historyHtml: historyHtml, bindUseButtons: bindUseButtons
  };
})();
