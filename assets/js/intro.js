/* BMSCE Pulse intro: a field of dots rises out of black, and a heartbeat ripples across it.
   Holding the button flies the camera through the field into the site. */
const root = document.documentElement;
const body = document.body;
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEST = 'home.html';
let leaving = false;
let warp = null; // set once the scene exists

function enter() {
  if (leaving) return;
  leaving = true;
  body.classList.add('is-leaving');
  try { sessionStorage.setItem('pulse:intro-seen', '1'); } catch (e) { /* ignore */ }
  if (warp && !reduce) warp();
  setTimeout(() => { location.href = DEST; }, reduce ? 150 : 1000);
}

/* One way in: hold the button. Holding Space or Enter holds it too. */
const holdEl = document.querySelector('[data-enter-hold]');
let keyHeld = false;
window.addEventListener('keydown', (e) => {
  if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !(document.activeElement && document.activeElement.classList.contains('skip-intro'))) {
    e.preventDefault(); keyHeld = true; if (holdEl && holdEl.start) holdEl.start();
  }
});
window.addEventListener('keyup', (e) => {
  if ((e.key === ' ' || e.key === 'Enter') && keyHeld) { keyHeld = false; if (holdEl && holdEl.end) holdEl.end(); }
});
document.addEventListener('complete', (e) => { if (e.target.matches('[data-enter-hold]')) enter(); });

requestAnimationFrame(() => body.classList.add('is-ready'));

/* The 3D field -------------------------------------------------------- */
const canvas = document.querySelector('[data-gl]');
import('three').then((THREE) => scene(THREE)).catch(() => root.classList.add('no-gl'));

function scene(THREE) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (e) { root.classList.add('no-gl'); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 1);

  const sceneObj = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 100);
  camera.position.set(0, 3.1, 9.5);

  const small = window.innerWidth < 700;
  const COLS = small ? 90 : 160, ROWS = small ? 70 : 110, GAP = small ? 0.26 : 0.2;
  const count = COLS * ROWS;
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  let i = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      pos[i * 3] = (c - COLS / 2) * GAP;
      pos[i * 3 + 1] = 0;
      pos[i * 3 + 2] = (r - ROWS / 2) * GAP - 2.5;
      seed[i] = Math.random();
      i++;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));

  const uniforms = {
    uTime: { value: 0 },
    uCharge: { value: 0 },
    uRise: { value: 0 },
    uWarp: { value: 0 },
    uMouse: { value: new THREE.Vector2(0, 0) },
    uPx: { value: renderer.getPixelRatio() },
    uSpan: { value: Math.max(COLS, ROWS) * GAP * 0.5 }
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      uniform float uTime, uRise, uWarp, uPx, uSpan, uCharge;
      uniform vec2 uMouse;
      attribute float aSeed;
      varying float vLight;
      varying float vFade;
      float g(float x, float w) { return exp(-(x * x) / w); }
      // one heartbeat: a small P bump, the tall QRS spike with its dip, then the T wave
      float beat(float x) {
        return 0.18 * g(x + 1.25, 0.05) - 0.28 * g(x + 0.22, 0.012) + 1.6 * g(x, 0.02) - 0.45 * g(x - 0.24, 0.015) + 0.32 * g(x - 1.15, 0.12);
      }
      void main() {
        vec3 p = position;
        float d = length(p.xz - vec2(0.0, -1.5));
        // rise from flat, outward from the centre
        float rise = clamp(uRise * 1.7 - d / uSpan, 0.0, 1.0);
        rise = rise * rise * (3.0 - 2.0 * rise);
        // slow swell, like breathing
        float swell = sin(p.x * 0.55 + uTime * 0.6) * 0.16 + cos(p.z * 0.7 - uTime * 0.45) * 0.14;
        // the pulse: a ring that travels out every 2.6 seconds
        float period = 2.6;
        float t = mod(uTime, period);
        float ring = d - t * 4.2;
        float h = beat(ring * 0.9) * (1.0 - smoothstep(4.0, 13.0, d)) * 0.85;
        // the pointer presses a soft dent into the field
        float m = g(length(p.xz - uMouse * vec2(9.0, 6.0) - vec2(0.0, -1.0)), 3.5);
        // holding the button gathers the field: it draws in, lifts at the centre and beats harder
        p.xz = mix(p.xz, vec2(0.0, -1.5) + (p.xz - vec2(0.0, -1.5)) * 0.62, uCharge * g(d, 40.0));
        h *= 1.0 + uCharge * 0.9;
        p.y = (swell + h - m * 0.35 + uCharge * 1.5 * g(d, 5.0)) * rise - (1.0 - rise) * 2.2;
        // warp: the field streams toward the camera when leaving
        p.z += uWarp * uWarp * 14.0 * (0.6 + aSeed * 0.8);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float size = (1.0 + h * 2.2 + aSeed * 0.5) * uPx;
        gl_PointSize = size * (16.0 / -mv.z) * (1.0 + uWarp * 2.5);
        vLight = 0.34 + uCharge * 0.5 * g(d, 14.0) + h * 1.25 + swell * 0.35 + aSeed * 0.12;
        vFade = (1.0 - smoothstep(6.0, 15.0, -mv.z)) * rise;
      }
    `,
    fragmentShader: /* glsl */`
      varying float vLight;
      varying float vFade;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        float a = smoothstep(0.5, 0.2, r);
        vec3 col = mix(vec3(0.42), vec3(1.0), clamp(vLight, 0.0, 1.0));
        gl_FragColor = vec4(col, a * vFade * clamp(vLight + 0.25, 0.0, 1.0));
      }
    `
  });
  const points = new THREE.Points(geo, mat);
  sceneObj.add(points);

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 68 : 52;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  const target = new THREE.Vector2(0, 0);
  window.addEventListener('pointermove', (e) => {
    target.set((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
  }, { passive: true });

  // the button is a custom element: a press on it, or on Space or Enter, charges the field until it's let go
  let holding = false, clock = 0, lastNow = 0;
  if (holdEl) holdEl.addEventListener('pointerdown', () => { holding = true; }, true);
  ['pointerup', 'pointercancel', 'blur'].forEach((n) => window.addEventListener(n, () => { holding = false; }, true));
  window.addEventListener('keydown', () => { if (keyHeld) holding = true; }); window.addEventListener('keyup', () => { holding = false; });

  let warpStart = 0;
  warp = () => { warpStart = performance.now(); };

  const look = new THREE.Vector3(0, 0, -2.5);
  const t0 = performance.now();
  let running = true;
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) requestAnimationFrame(frame);
  });

  function frame(now) {
    if (!running) return;
    const t = (now - t0) / 1000;
    const c = uniforms.uCharge; c.value += ((holding || warpStart ? 1 : 0) - c.value) * (holding ? 0.045 : 0.09);
    clock += Math.min(0.05, (now - (lastNow || now)) / 1000) * (1 + c.value * 1.6); lastNow = now;
    uniforms.uTime.value = reduce ? 1.3 : clock;
    uniforms.uRise.value = reduce ? 1 : Math.min(1, t / 2.4);
    uniforms.uMouse.value.lerp(target, 0.05);
    if (warpStart) uniforms.uWarp.value = Math.min(1, (now - warpStart) / 900);
    // slow drift, a little pointer parallax, then a dive on warp
    const w = uniforms.uWarp.value;
    camera.position.x = Math.sin(t * 0.12) * 0.8 + uniforms.uMouse.value.x * 0.6;
    camera.position.y = 3.1 + uniforms.uMouse.value.y * 0.35 - w * 2.2;
    camera.position.z = 9.5 - w * w * 6;
    camera.lookAt(look);
    renderer.render(sceneObj, camera);
    if (!reduce || warpStart) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
