/* BMSCE Pulse: <glass-hold label="Hold to continue">, a glass pill that fills with light while it's held.
   The disc rides the leading edge; letting go early springs it back. Fires "complete" when full.
   A real button inside, so it takes focus, Space and Enter; start() and end() drive it from elsewhere. */
const HOLD_MS = 1100, PUCK = 44, GAP = 6;
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
const ARROW = '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>', TICK = '<path d="M20 6 9 17l-5-5"/>';

const STYLE = `
:host { display: inline-block; width: 260px; max-width: 100%; container-type: inline-size; }
button {
  all: unset; box-sizing: border-box; position: relative; display: block; width: 100%; height: ${PUCK + GAP * 2}px; border-radius: 999px;
  cursor: pointer; overflow: hidden; isolation: isolate; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none;
  font: 500 16px/1 var(--font-sans, system-ui, sans-serif); letter-spacing: -0.01em; color: var(--ink, #f2f2f2);
  background: linear-gradient(180deg, rgba(255,255,255,.17) 0%, rgba(255,255,255,.05) 42%, rgba(255,255,255,.02) 58%, rgba(255,255,255,.1) 100%);
  -webkit-backdrop-filter: blur(14px) saturate(150%); backdrop-filter: blur(14px) saturate(150%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.42), inset 0 -1px 0 rgba(255,255,255,.12), inset 0 0 0 1px rgba(255,255,255,.12), 0 18px 40px -18px rgba(0,0,0,.8);
  transition: transform 160ms cubic-bezier(.23,1,.32,1), box-shadow 240ms ease;
}
:host-context([data-theme="light"]) button {
  background: linear-gradient(180deg, #fff, #ececec 60%, #f8f8f8);
  box-shadow: inset 0 1px 0 #fff, inset 0 0 0 1px rgba(0,0,0,.13), 0 14px 30px -18px rgba(0,0,0,.45);
}
button.on { transform: scale(.985); }
button:focus-visible { outline: 2px solid var(--ring, #fff); outline-offset: 4px; }
.label { position: absolute; inset: 0; display: grid; place-items: center; padding: 0 ${PUCK + GAP}px; white-space: nowrap; }
@container (max-width: 250px) { .label { font-size: 15px; padding: 0 16px 0 ${PUCK + GAP * 2}px; } }
/* the light: the same label in dark ink, uncovered as the disc passes over it */
.fill { position: absolute; inset: 0; border-radius: inherit; clip-path: inset(0 calc(100% - var(--w, ${PUCK + GAP * 2}px)) 0 0 round 999px); opacity: var(--o, 0);
  color: var(--accent-ink, #050505); background: linear-gradient(180deg, #fff, #cfcfcf); box-shadow: inset 0 -8px 14px -8px rgba(0,0,0,.25); }
:host-context([data-theme="light"]) .fill { background: linear-gradient(180deg, #333, #000); }
.puck { position: absolute; left: ${GAP}px; top: ${GAP}px; width: ${PUCK}px; height: ${PUCK}px; display: grid; place-items: center; border-radius: 50%; transform: translateX(var(--x, 0px));
  color: var(--accent-ink, #050505); background: radial-gradient(120% 120% at 30% 18%, #fff 0%, #ededed 40%, #b4b4b4 100%);
  box-shadow: inset 0 1px 0 #fff, 0 2px 8px rgba(0,0,0,.35), 0 0 calc(var(--o, 0) * 26px) rgba(255,255,255,.55); }
:host-context([data-theme="light"]) .puck { background: radial-gradient(120% 120% at 30% 18%, #666 0%, #222 50%, #000 100%); box-shadow: 0 2px 8px rgba(0,0,0,.35); }
svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
button.done .fill { animation: flash 620ms cubic-bezier(.23,1,.32,1); }
@keyframes flash { 0% { filter: brightness(1.5); } 100% { filter: none; } }
@media (hover: hover) and (pointer: fine) { button:hover { box-shadow: inset 0 1px 0 rgba(255,255,255,.6), inset 0 -1px 0 rgba(255,255,255,.18), inset 0 0 0 1px rgba(255,255,255,.22), 0 18px 40px -16px rgba(0,0,0,.8); } }
@media (prefers-reduced-motion: reduce) { button.on { transform: none; } button.done .fill { animation: none; } }
@media (prefers-reduced-transparency: reduce) { button { -webkit-backdrop-filter: none; backdrop-filter: none; background: var(--surface-2, #141414); } }
`;

class GlassHold extends HTMLElement {
  connectedCallback() {
    if (this.shadowRoot) return;
    const root = this.attachShadow({ mode: 'open', delegatesFocus: true }), text = this.getAttribute('label') || 'Hold to continue';
    root.innerHTML = `<style>${STYLE}</style><button type="button"><span class="label"></span><span class="fill" aria-hidden="true"><span class="label"></span></span><span class="puck" aria-hidden="true"><svg viewBox="0 0 24 24">${ARROW}</svg></span></button>`;
    this.b = root.querySelector('button'); this.labels = root.querySelectorAll('.label'); this.icon = root.querySelector('svg');
    this.text = text; this.say(text); this.b.setAttribute('aria-label', text + ', press and hold');
    this.p = 0; this.v = 0; this.holding = false; this.done = false;

    this.b.addEventListener('pointerdown', (e) => { if (e.button) return; try { this.b.setPointerCapture(e.pointerId); } catch (x) { /* synthetic press */ } this.start(); });
    ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'].forEach((n) => this.b.addEventListener(n, () => this.end()));
    this.b.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) this.start(); } });
    this.b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') this.end(); });
    this.b.addEventListener('contextmenu', (e) => e.preventDefault());
    // a screen reader's "activate" is a click with no press behind it, and can't be held
    this.b.addEventListener('click', (e) => { if (e.detail === 0 && !this.done) this.finish(); });
  }
  say(t) { this.labels.forEach((l) => { l.textContent = t; }); }
  start() { if (this.holding || this.done) return; this.holding = true; this.since = performance.now(); this.from = this.p; this.b.classList.add('on'); clearTimeout(this.hint); this.say(this.text); this.run(); }
  end() {
    if (!this.holding) return;
    this.holding = false; this.b.classList.remove('on');
    if (!this.done && performance.now() - this.since < 350) { this.say('Keep holding'); this.hint = setTimeout(() => this.say(this.text), 1400); }
  }
  finish() {
    this.done = true; this.holding = false; this.p = 1; this.v = 0; this.paint();
    this.b.classList.remove('on'); this.b.classList.add('done'); this.icon.innerHTML = TICK;
    if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(12);
    this.dispatchEvent(new CustomEvent('complete', { bubbles: true }));
    setTimeout(() => { this.done = false; this.b.classList.remove('done'); this.icon.innerHTML = ARROW; this.run(); }, 1200);
  }
  paint() {
    const x = this.p * (this.b.clientWidth - PUCK - GAP * 2);
    this.b.style.setProperty('--x', x.toFixed(1) + 'px'); this.b.style.setProperty('--w', (x + PUCK + GAP * 2).toFixed(1) + 'px'); this.b.style.setProperty('--o', Math.min(1, this.p * 9).toFixed(3));
  }
  run() {
    if (this.running) return;
    this.running = true; let last = performance.now();
    const step = (now) => {
      let dt = Math.min(0.25, Math.max(0, now - last) / 1000); last = now;
      if (this.done) { this.running = false; return; }
      if (this.holding) { this.p = Math.min(1, this.from + Math.max(0, now - this.since) / HOLD_MS); this.v = 0; if (this.p === 1) { this.running = false; this.finish(); return; } }
      else if (reduce.matches) this.p = 0;
      else for (; dt > 0; dt -= 0.016) { const h = Math.min(dt, 0.016); this.v += (-210 * this.p - 26 * this.v) * h; this.p = Math.max(0, this.p + this.v * h); }
      this.paint();
      if (!this.holding && this.p < 0.001) { this.p = 0; this.v = 0; this.paint(); this.running = false; return; }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}
customElements.define('glass-hold', GlassHold);
