/* BMSCE Pulse: shared interface pieces. Icons are Lucide paths (ISC licence), inlined so nothing loads from a CDN. */
(function () {
  'use strict';

  var ICONS = {
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    sliders: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
    book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
    grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
    calculator: '<rect width="16" height="20" x="4" y="2" rx="2"/><line x1="8" x2="16" y1="6" y2="6"/><line x1="16" x2="16" y1="14" y2="18"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
    briefcase: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
    menu: '<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    list: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    user: '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
    party: '<path d="M5.8 11.3 2 22l10.7-3.79"/><path d="M4 3h.01"/><path d="M22 8h.01"/><path d="M15 2h.01"/><path d="M22 20h.01"/><path d="m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10"/><path d="m22 13-.82-.33c-.86-.34-1.82.2-1.98 1.11-.11.7-.72 1.22-1.43 1.22H17"/><path d="m11 2 .33.82c.34.86-.2 1.82-1.11 1.98-.7.1-1.22.72-1.22 1.43V7"/><path d="M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z"/>'
  };

  function icon(name, cls) {
    return '<svg class="icon ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICONS[name] || '') + '</svg>';
  }
  function hydrateIcons(root) {
    (root || document).querySelectorAll('[data-icon]').forEach(function (el) {
      if (el.dataset.iconDone) return;
      el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon, el.dataset.iconClass));
      el.dataset.iconDone = '1';
    });
  }

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function fmt(n, d) {
    if (n == null || isNaN(n)) return '–';
    return new Intl.NumberFormat('en-IN', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }).format(n);
  }
  function fmtDate(iso, opts) {
    var p = iso.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return new Intl.DateTimeFormat('en-IN', opts || { day: 'numeric', month: 'short' }).format(d);
  }
  function daysUntil(iso) {
    if (!iso) return null;
    var p = iso.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    var t = new Date(); t.setHours(0, 0, 0, 0);
    return Math.round((d - t) / 86400000);
  }
  function inDays(n) {
    if (n == null) return '';
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    if (n < 0) return Math.abs(n) + (n === -1 ? ' day ago' : ' days ago');
    return 'in ' + n + ' days';
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }

  /* Theme ------------------------------------------------------------- */
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', theme === 'light' ? '#f4f4f4' : '#000000');
    document.dispatchEvent(new CustomEvent('pulse:theme'));
  }

  /* Glass toggles: <button role="switch" aria-checked> ---------------- */
  function toggleMarkup(id, label, on) {
    return '<button type="button" class="toggle" role="switch" id="' + id + '" aria-checked="' + (on ? 'true' : 'false') + '">' +
      '<span class="toggle-track" aria-hidden="true"><span class="toggle-knob"></span></span><span>' + esc(label) + '</span></button>';
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('.toggle[role="switch"]');
    if (!t) return;
    var on = t.getAttribute('aria-checked') !== 'true';
    t.setAttribute('aria-checked', on ? 'true' : 'false');
    t.dispatchEvent(new CustomEvent('toggle', { bubbles: true, detail: { on: on } }));
  });

  /* Press and hold: [data-hold] fires 'hold' after 900ms --------------- */
  function bindHold(root) {
    (root || document).querySelectorAll('[data-hold]').forEach(function (el) {
      if (el._hold) return;
      el._hold = true;
      el.classList.add('hold');
      var timer = null, fired = false;
      function start(e) {
        if (el.disabled) return;
        if (e && e.type === 'pointerdown') {
          if (e.button !== 0) return;
          try { el.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
        }
        fired = false;
        el.classList.remove('is-done');
        void el.offsetWidth;
        el.classList.add('is-holding');
        var ms = parseFloat(getComputedStyle(el).getPropertyValue('--d-hold')) || 900;
        timer = setTimeout(function () {
          fired = true;
          el.classList.remove('is-holding');
          el.classList.add('is-done');
          if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) { try { navigator.vibrate(12); } catch (x) { /* ignore */ } }
          el.dispatchEvent(new CustomEvent('hold', { bubbles: true }));
          setTimeout(function () { el.classList.remove('is-done'); }, 650);
        }, ms);
      }
      function cancel() {
        clearTimeout(timer); timer = null;
        el.classList.remove('is-holding');
      }
      el.addEventListener('pointerdown', start);
      el.addEventListener('pointerup', cancel);
      el.addEventListener('pointercancel', cancel);
      el.addEventListener('lostpointercapture', cancel);
      el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      el.addEventListener('keydown', function (e) {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start(); }
      });
      el.addEventListener('keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') cancel(); });
      el.addEventListener('blur', cancel);
      el.addEventListener('click', function (e) {
        e.preventDefault();
        if (!fired && e.detail === 0) return; // keyboard click is handled by keydown
        if (!fired) toast(el.dataset.holdHint || 'Press and hold to confirm');
      });
    });
  }

  /* Toasts ------------------------------------------------------------ */
  var region;
  function toast(msg, opts) {
    opts = opts || {};
    if (!region) {
      region = document.createElement('div');
      region.className = 'toast-region';
      region.setAttribute('role', 'status');
      region.setAttribute('aria-live', 'polite');
      document.body.appendChild(region);
    }
    var t = document.createElement('div');
    t.className = 'toast glass';
    t.innerHTML = '<span>' + esc(msg) + '</span>';
    if (opts.action) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'btn btn-sm btn-ghost'; b.textContent = opts.action.label;
      b.addEventListener('click', function () { opts.action.run(); t.remove(); });
      t.appendChild(b);
    }
    region.appendChild(t);
    setTimeout(function () {
      t.style.transition = 'opacity 200ms ease, transform 200ms ease';
      t.style.opacity = '0'; t.style.transform = 'translateY(4px)';
      setTimeout(function () { t.remove(); }, 220);
    }, opts.ms || 4000);
  }

  /* Dot-matrix billboard ---------------------------------------------- */
  /* values: [{ label, value (0-10) | null, projected, detail }] */
  function DotMatrix(canvas, opts) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.o = Object.assign({ rows: 40, groupCols: 5, max: 10, intro: true, readout: null }, opts);
    this.hover = -1;
    this.t0 = null;
    this.ready = !this.o.intro || reduceMotion.matches;
    var self = this;
    this.ro = new ResizeObserver(function () { self.layout(); self.draw(); });
    this.ro.observe(canvas);
    canvas.addEventListener('pointermove', function (e) { self.pointer(e); });
    canvas.addEventListener('pointerleave', function () { self.setHover(-1); });
    document.addEventListener('pulse:theme', function () { self.draw(); });
    if (this.o.intro && !reduceMotion.matches) {
      var io = new IntersectionObserver(function (en) {
        if (en[0].isIntersecting) { io.disconnect(); self.play(); }
      }, { threshold: 0.3 });
      io.observe(canvas);
    }
  }
  DotMatrix.prototype.set = function (values) { this.values = values; this.draw(); };
  DotMatrix.prototype.layout = function () {
    var r = this.c.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = r.width; this.h = r.height;
    this.c.width = Math.round(r.width * dpr); this.c.height = Math.round(r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // fit: the board grows with its tile, so the rows follow its height and the dots keep their size
    if (this.o.fit) this.o.rows = Math.max(16, Math.round(r.height / 7));
    this.pitch = this.h / this.o.rows;
    this.cols = Math.max(1, Math.floor(this.w / this.pitch));
    this.offsetX = (this.w - this.cols * this.pitch) / 2;
  };
  DotMatrix.prototype.groups = function () {
    var n = (this.values || []).length;
    var gc = this.o.groupCols;
    if (this.cols < n * (gc + 1)) gc = Math.max(1, Math.floor(this.cols / n) - 1);
    var slot = this.cols / n;
    var out = [];
    for (var i = 0; i < n; i++) {
      var start = Math.round(i * slot + (slot - gc) / 2);
      out.push({ start: start, end: start + gc });
    }
    return out;
  };
  DotMatrix.prototype.groupX = function (i) {
    var g = this.groups()[i];
    if (!g) return 0;
    return this.offsetX + ((g.start + g.end) / 2) * this.pitch;
  };
  DotMatrix.prototype.pointer = function (e) {
    var r = this.c.getBoundingClientRect();
    var col = Math.floor((e.clientX - r.left - this.offsetX) / this.pitch);
    var gs = this.groups(), hit = -1;
    for (var i = 0; i < gs.length; i++) if (col >= gs[i].start - 1 && col < gs[i].end + 1) hit = i;
    this.setHover(hit);
  };
  DotMatrix.prototype.setHover = function (i) {
    if (i === this.hover) return;
    this.hover = i;
    this.draw();
    if (this.o.onHover) this.o.onHover(i);
  };
  DotMatrix.prototype.play = function () {
    var self = this;
    this.t0 = performance.now();
    function frame(now) {
      var done = self.draw(now - self.t0);
      if (!done) requestAnimationFrame(frame); else { self.ready = true; self.draw(); }
    }
    requestAnimationFrame(frame);
  };
  DotMatrix.prototype.draw = function (elapsed) {
    if (!this.values || !this.w) return true;
    var css = getComputedStyle(document.documentElement);
    var on = css.getPropertyValue('--data').trim();
    var deep = css.getPropertyValue('--data-dim').trim();
    var off = css.getPropertyValue('--dot-off').trim();
    var ctx = this.ctx, p = this.pitch, rows = this.o.rows, rad = p * 0.32;
    ctx.clearRect(0, 0, this.w, this.h);
    var gs = this.groups();
    var lit = {};
    var self = this;
    this.values.forEach(function (v, i) {
      if (v.value == null) return;
      var h = (v.value / self.o.max) * rows;
      for (var c = gs[i].start; c < gs[i].end; c++) lit[c] = { h: h, i: i, projected: v.projected };
    });
    var animating = elapsed != null && !this.ready;
    var originX = this.cols / 2, maxDist = Math.hypot(this.cols / 2, rows);
    var allDone = true;
    for (var c = 0; c < this.cols; c++) {
      var L = lit[c];
      for (var r = 0; r < rows; r++) {
        var x = this.offsetX + c * p + p / 2;
        var y = this.h - (r * p + p / 2);
        var a = 1;
        if (animating) {
          var dist = Math.hypot(c - originX, r) / maxDist;
          var start = dist * 650;
          a = Math.min(1, Math.max(0, (elapsed - start) / 260));
          if (a < 1) allDone = false;
        }
        var colour = off, alpha = 1;
        if (L && r < Math.ceil(L.h)) {
          var frac = Math.min(1, L.h - r);
          colour = L.projected ? deep : on;
          alpha = frac < 1 ? 0.35 + 0.65 * frac : 1;
          if (this.hover !== -1 && this.hover !== L.i) alpha *= 0.45;
          alpha *= a;
          if (a < 1) { ctx.globalAlpha = 1; ctx.fillStyle = off; ctx.beginPath(); ctx.arc(x, y, rad, 0, 6.2832); ctx.fill(); }
        } else if (L && this.hover === L.i) {
          colour = off; alpha = 1.8;
        }
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.fillStyle = colour;
        ctx.beginPath(); ctx.arc(x, y, (L && this.hover === L.i && r < Math.ceil(L.h)) ? rad * 1.12 : rad, 0, 6.2832); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    return !animating || allDone;
  };

  /* Command palette --------------------------------------------------- */
  var pal = null;
  function palette(getItems) {
    function build() {
      var wrap = document.createElement('div');
      wrap.className = 'palette-root';
      wrap.innerHTML =
        '<div class="palette-backdrop" data-close></div>' +
        '<div class="palette glass" role="dialog" aria-modal="true" aria-label="Jump to">' +
        '<div class="palette-search">' + icon('search') +
        '<input type="text" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list" placeholder="Jump to a course, tool or deadline…" autocomplete="off" spellcheck="false">' +
        '<span class="kbd">Esc</span></div>' +
        '<ul class="palette-list" id="palette-list" role="listbox"></ul></div>';
      document.body.appendChild(wrap);
      return wrap;
    }
    var root, input, list, items = [], shown = [], sel = 0, lastFocus;
    function render() {
      var q = input.value.trim().toLowerCase();
      shown = items.filter(function (it) { return !q || (it.label + ' ' + (it.meta || '') + ' ' + it.group).toLowerCase().indexOf(q) !== -1; });
      if (sel >= shown.length) sel = Math.max(0, shown.length - 1);
      if (!shown.length) { list.innerHTML = '<li class="palette-empty">Nothing matches "' + esc(input.value) + '". Try a course code like CON, or "calculator".</li>'; return; }
      var html = '', g = null;
      shown.forEach(function (it, i) {
        if (it.group !== g) { g = it.group; html += '<li class="palette-group" role="presentation">' + esc(g) + '</li>'; }
        html += '<li class="palette-item" role="option" id="pi-' + i + '" data-i="' + i + '" aria-selected="' + (i === sel) + '">' + icon(it.icon || 'chevron-right') + '<span>' + esc(it.label) + '</span>' + (it.meta ? '<span class="meta">' + esc(it.meta) + '</span>' : '') + '</li>';
      });
      list.innerHTML = html;
      input.setAttribute('aria-activedescendant', 'pi-' + sel);
      var cur = list.querySelector('[aria-selected="true"]');
      if (cur) cur.scrollIntoView({ block: 'nearest' });
    }
    function open() {
      if (!root) {
        root = build();
        input = root.querySelector('input'); list = root.querySelector('.palette-list');
        input.addEventListener('input', function () { sel = 0; render(); });
        input.addEventListener('keydown', function (e) {
          if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(shown.length - 1, sel + 1); render(); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); render(); }
          else if (e.key === 'Enter') { e.preventDefault(); run(sel); }
          else if (e.key === 'Escape') { e.preventDefault(); close(); }
          else if (e.key === 'Tab') { e.preventDefault(); }
        });
        list.addEventListener('pointermove', function (e) { var li = e.target.closest('[data-i]'); if (li && +li.dataset.i !== sel) { sel = +li.dataset.i; render(); } });
        list.addEventListener('click', function (e) { var li = e.target.closest('[data-i]'); if (li) run(+li.dataset.i); });
        root.querySelector('[data-close]').addEventListener('click', close);
      }
      lastFocus = document.activeElement;
      items = getItems(); sel = 0; input.value = '';
      root.hidden = false;
      render();
      requestAnimationFrame(function () { document.documentElement.classList.add('palette-open'); });
      input.focus();
    }
    function close() {
      document.documentElement.classList.remove('palette-open');
      setTimeout(function () { if (root && !document.documentElement.classList.contains('palette-open')) root.hidden = true; }, 220);
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    function run(i) { var it = shown[i]; if (!it) return; close(); setTimeout(it.run, 0); }
    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        if (document.documentElement.classList.contains('palette-open')) close(); else open();
      }
    });
    pal = { open: open, close: close };
    return pal;
  }

  /* Nav pill shrinks once the page scrolls -------------------------- */
  function navShrink(nav) {
    if (!nav) return;
    var on = false;
    function check() {
      var s = window.scrollY > 24;
      if (s !== on) { on = s; nav.classList.toggle('is-compact', s); }
    }
    window.addEventListener('scroll', check, { passive: true });
    check();
  }

  function isMac() { return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent); }

  window.PulseUI = {
    icon: icon, hydrateIcons: hydrateIcons, esc: esc, fmt: fmt, fmtDate: fmtDate, daysUntil: daysUntil, inDays: inDays, plural: plural,
    applyTheme: applyTheme, toggleMarkup: toggleMarkup, bindHold: bindHold, toast: toast,
    DotMatrix: DotMatrix, palette: palette, navShrink: navShrink, isMac: isMac, reduceMotion: reduceMotion
  };
})();

/* Liquid hover, spotlight tiles and scroll reveals ------------------- */
(function () {
  'use strict';

  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }) : null;

  function enhance(root) {
    root = root || document;
    root.querySelectorAll('.btn').forEach(function (b) {
      if (b.querySelector(':scope > .sheen')) return;
      var s = document.createElement('span'); s.className = 'sheen'; s.setAttribute('aria-hidden', 'true');
      b.appendChild(s);
    });
    root.querySelectorAll('[data-reveal]').forEach(function (el, i) {
      if (el._rv) return; el._rv = true;
      if (!el.style.getPropertyValue('--rd') && el.dataset.reveal) el.style.setProperty('--rd', el.dataset.reveal + 'ms');
      if (io) io.observe(el); else el.classList.add('is-in');
    });
  }
  window.PulseUI.enhance = enhance;
  document.addEventListener('DOMContentLoaded', function () { enhance(); });
})();
