/* BMSCE Pulse landing hero: every semester's SGPA as a 3D column of lit dots.
   Drag to turn it, hover a column to read it. A heartbeat of light runs up the columns. */
const canvas = document.querySelector('[data-hero-gl]');
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (canvas) import('three').then((THREE) => build(THREE)).catch(() => document.documentElement.classList.add('no-gl'));

function build(THREE) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); }
  catch (e) { document.documentElement.classList.add('no-gl'); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  const world = new THREE.Group();
  scene.add(world);

  const SEMS = 8, FOOT = 3, LEVELS = 28, DOT = 0.19, SPACING = 0.98;
  const PER = FOOT * FOOT * LEVELS;
  const geo = new THREE.SphereGeometry(0.07, 14, 12);
  // lit beads, so rows behind one another read as separate dots instead of merging
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0 });
  const key = new THREE.DirectionalLight(0xffffff, 3.4); key.position.set(-5, 9, 10); scene.add(key);
  const fill = new THREE.HemisphereLight(0xffffff, 0x000000, 0.5); scene.add(fill);
  const mesh = new THREE.InstancedMesh(geo, mat, SEMS * PER);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  world.add(mesh);

  // floor of dim dots
  const fCols = 70, fRows = 36, fGap = 0.22, fp = new Float32Array(fCols * fRows * 3);
  let k = 0;
  for (let r = 0; r < fRows; r++) for (let c = 0; c < fCols; c++) {
    fp[k++] = (c - fCols / 2) * fGap; fp[k++] = -0.06; fp[k++] = (r - fRows / 2) * fGap;
  }
  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  const fMat = new THREE.PointsMaterial({ size: 0.035, transparent: true, opacity: 0.35, color: 0xffffff, depthWrite: false });
  const floor = new THREE.Points(fGeo, fMat);
  world.add(floor);

  // column centres on a gentle arc
  const centres = [];
  for (let s = 0; s < SEMS; s++) {
    const x = (s - (SEMS - 1) / 2) * SPACING;
    centres.push(new THREE.Vector3(x, 0, -Math.cos((s / (SEMS - 1) - 0.5) * Math.PI) * 1.1 + 0.7));
  }

  let values = (window.PulseHero && window.PulseHero.values) || [];
  document.addEventListener('pulse:sgpa', (e) => { values = e.detail; requestAnimationFrame(resize); });

  const light = { on: new THREE.Color(), dim: new THREE.Color(), off: new THREE.Color(), bg: '#000' };
  function readTheme() {
    const lightMode = document.documentElement.dataset.theme === 'light';
    light.on.set(lightMode ? '#0a0a0a' : '#ffffff');
    light.dim.set(lightMode ? '#8a8a8a' : '#7d7d7d');
    light.off.set(lightMode ? '#d4d4d4' : '#1c1c1c');
    fMat.color.set(lightMode ? '#000000' : '#ffffff');
    fMat.opacity = lightMode ? 0.18 : 0.3;
    key.intensity = lightMode ? 2.6 : 3.4; fill.intensity = lightMode ? 2.2 : 0.5;
    light.lightMode = lightMode;
  }
  readTheme();
  document.addEventListener('pulse:theme', readTheme);

  function resize() {
    const r = canvas.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    // frame the eight columns in the space the text leaves: right of it on wide screens, under it on narrow ones
    const SPAN = SEMS * SPACING + 0.6, TALL = LEVELS * DOT, narrow = r.width < 900;
    const tan = Math.tan((camera.fov = 34) * Math.PI / 360);
    let viewW, x = 0, eye = 1.3, y = 2.35;
    if (narrow) {
      const copy = document.querySelector('.hero-copy').getBoundingClientRect(), foot = document.querySelector('.hero-foot');
      const floor = r.height - foot.offsetHeight - 56, room = Math.max(120, floor - (copy.bottom - r.top) - 24);
      const viewH = Math.max(SPAN / 0.92 / camera.aspect, TALL / (room / r.height));
      viewW = viewH * camera.aspect; y = (floor / r.height - 0.5) * viewH;
    } else { viewW = Math.max(SPAN / 0.47, TALL / 0.62 * camera.aspect); x = viewW * 0.247; }
    const far = viewW / camera.aspect / 2 / tan;
    camera.position.set(0, y + eye, far); camera.lookAt(0, y, 0);
    world.position.x = x;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  // drag to turn, with inertia; idle sway when untouched
  let rotY = -0.35, vel = 0, dragging = false, lastX = 0, lastTouch = 0;
  canvas.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; canvas.setPointerCapture(e.pointerId); lastTouch = performance.now(); });
  canvas.addEventListener('pointermove', (e) => {
    pointer.set((e.offsetX / canvas.clientWidth) * 2 - 1, -(e.offsetY / canvas.clientHeight) * 2 + 1);
    if (!dragging) return;
    const dx = e.clientX - lastX; lastX = e.clientX;
    vel = dx * 0.006; rotY += vel; lastTouch = performance.now();
  });
  const stop = () => { dragging = false; };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  canvas.addEventListener('pointerleave', () => { pointer.set(9, 9); });

  const pointer = new THREE.Vector2(9, 9);
  const ray = new THREE.Raycaster();
  let hover = -1;

  // one beat, 0 to 1: a small lift, the spike, a dip, then the slow recovery wave
  const bump = (x, at, w) => Math.exp(-Math.pow((x - at) / w, 2));
  function heartbeat(x) { return 0.3 + 0.1 * bump(x, 0.16, 0.05) + 0.62 * bump(x, 0.36, 0.055) - 0.16 * bump(x, 0.47, 0.04) + 0.2 * bump(x, 0.68, 0.09); }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), v3 = new THREE.Vector3(), col = new THREE.Color();
  const t0 = performance.now();
  let visible = true;
  new IntersectionObserver((en) => { visible = en[0].isIntersecting; if (visible) requestAnimationFrame(frame); }).observe(canvas);

  function frame(now) {
    if (!visible) return;
    const t = reduce ? 10 : (now - t0) / 1000;
    if (!dragging) {
      vel *= 0.94; rotY += vel;
      if (now - lastTouch > 2500 && !reduce) rotY += (Math.sin(t * 0.25) * 0.35 - 0.35 - rotY) * 0.01;
    }
    world.rotation.y = rotY;

    // hover: which column is under the pointer
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObject(mesh, false)[0];
    const h = hit ? Math.floor(hit.instanceId / PER) : -1;
    if (h !== hover) { hover = h; document.dispatchEvent(new CustomEvent('pulse:hover', { detail: h })); }

    const beatT = (t % 2.6) / 2.6; // a band of light climbs each column every 2.6 s
    let i = 0;
    for (let s = 0; s < SEMS; s++) {
      const v = values[s] || { value: null };
      const grow = reduce ? 1 : Math.min(1, Math.max(0, (t - 0.25 - s * 0.12) / 1.1));
      const easeG = 1 - Math.pow(1 - grow, 3);
      // signed out: a heartbeat travels across the board, with no values behind it
      const guest = !window.PulseHero || window.PulseHero.guest;
      const lit = guest ? heartbeat((t * 0.42 - s / SEMS * 0.8 + 10) % 1) * LEVELS * easeG
        : v.value == null ? 0 : (v.value / 10) * LEVELS * easeG;
      const c = centres[s];
      for (let l = 0; l < LEVELS; l++) {
        for (let a = 0; a < FOOT; a++) for (let b = 0; b < FOOT; b++) {
          const on = l < lit;
          const y = l * DOT + 0.02;
          v3.set(c.x + (a - 1) * DOT, on ? y : 0, c.z + (b - 1) * DOT);
          const s2 = on ? (l + 1 > lit ? 0.5 + 0.5 * (lit - l) : 1) : (l === 0 ? 0.7 : 0);
          sc.setScalar(s2 * (hover === s && on ? 1.2 : 1));
          m4.compose(v3, q, sc);
          mesh.setMatrixAt(i, m4);
          if (on) {
            const height = l / LEVELS;
            const band = reduce ? 0 : Math.exp(-Math.pow((height - beatT * 1.3 + 0.15) * 9, 2));
            col.copy(v.projected ? light.dim : light.on);
            if (guest) col.lerp(light.dim, 1 - Math.min(1, Math.max(0, (lit / LEVELS - 0.32) * 2.2)));
            col.lerp(light.off, (1 - height) * 0.45 - band * 0.4);
            if (hover !== -1 && hover !== s) col.lerp(light.off, 0.55);
          } else col.copy(light.off);
          mesh.setColorAt(i, col);
          i++;
        }
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    renderer.render(scene, camera);
    if (!reduce || dragging || vel) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  if (reduce) canvas.addEventListener('pointermove', () => requestAnimationFrame(frame));
}
