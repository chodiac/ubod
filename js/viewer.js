/* "Probaj tetovažu": the same body as the film. Pick a body part (camera flies there), add as many designs as you like, then move / rotate / resize each one. */
import * as THREE from 'three';
import { MAXL, DESIGNS, PARTS, loadLayout, makeUniforms, bindSlot, loadDesignTextures, VERT_COMMON, VERT_MAIN, FRAG_COMMON, FRAG_MAIN } from './layers.js';
export { MAXL, DESIGNS };

const FOV = 30, SKIN = 0xd09a7e;
const TAU = Math.PI * 2;

/* camera shots per part: ty target height, vh visible height, az orbit (0 = from the front), el tilt */
export const SHOTS = {
  all: { ty: 0.02, vh: 2.45, az: 0.55, el: 0.04 },
  chest: { ty: 0.34, vh: 1.0, az: 0.3, el: 0.02 },
  back: { ty: 0.3, vh: 1.15, az: Math.PI - 0.2, el: 0.02 },
  armR: { ty: 0.15, vh: 1.05, az: -Math.PI / 2 - 0.15, el: 0.02 },
  armL: { ty: 0.15, vh: 1.05, az: Math.PI / 2 + 0.15, el: 0.02 },
  calf: { ty: -0.56, vh: 0.95, az: 0.35, el: 0.0 },
  neck: { ty: 0.66, vh: 0.5, az: 0.25, el: 0.0 },
};

export async function mountViewer(root, { still = false } = {}) {
  const canvas = root.querySelector('.pv__canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 40);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8780, 0.85));
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(-3, 4, 3); scene.add(key);
  const fill = new THREE.DirectionalLight(0xd9d6cf, 0.45); fill.position.set(4, 0, 2); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xff6a3d, 0.5); rim.position.set(3, 2, -4); scene.add(rim);

  /* ── assets ── */
  const loader = new THREE.TextureLoader();
  const [bin] = await Promise.all([
    fetch('assets/model/body.bin').then((r) => { if (!r.ok) throw new Error('body'); return r.arrayBuffer(); }),
    loadDesignTextures(loader, Math.min(8, renderer.capabilities.getMaxAnisotropy()), DESIGNS),
  ]);

  const nV = new Uint32Array(bin, 0, 2)[0], nI = new Uint32Array(bin, 0, 2)[1];
  let off = 8;
  const f32 = (n) => { const a = new Float32Array(bin, off, n); off += n * 4; return a; };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(f32(nV * 3), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(f32(nV * 3), 3));
  geo.setAttribute('aS', new THREE.BufferAttribute(f32(nV), 1));
  geo.setAttribute('aH', new THREE.BufferAttribute(f32(nV), 1));
  geo.setAttribute('aP', new THREE.BufferAttribute(f32(nV), 1));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, off, nI), 1));

  const U = makeUniforms();
  const mat = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.74, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_COMMON).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_MAIN);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_COMMON).replace('#include <map_fragment>', '#include <map_fragment>\n' + FRAG_MAIN);
  };
  scene.add(new THREE.Mesh(geo, mat));

  /* ── layers: a pool of MAXL slots, each is one tattoo ── */
  const L = Array.from({ length: MAXL }, (_, i) => ({ i, id: 0, part: '', des: -1, rv: 0, out: false, xf: { x: 0, y: 0, r: 0, s: 1 } }));
  let nextId = 1;
  const api = { onChange: () => {} };

  function bind(l, saved) { l.xf = bindSlot(U, l.i, l.part, DESIGNS[l.des], saved); }
  const live = () => L.filter((l) => l.des >= 0 && !l.out);
  api.layers = () => live().map((l) => ({ id: l.id, part: l.part, des: l.des }));
  api.count = () => live().length;
  api.add = (part, di, saved) => {
    if (!PARTS[part] || !DESIGNS[di]) return 0;
    const l = L.find((x) => x.des < 0);
    if (!l) return 0;
    l.id = nextId++; l.part = part; l.des = di; l.out = false; bind(l, saved); l.rv = still ? 1 : 0;
    kick(); api.onChange(); return l.id;
  };
  api.remove = (id) => {
    const l = L.find((x) => x.id === id && x.des >= 0 && !x.out); if (!l) return;
    if (still) { l.des = -1; l.rv = 0; } else l.out = true;
    kick(); api.onChange();
  };
  api.clearAll = () => { live().forEach((l) => api.remove(l.id)); };
  api.nudge = (id, dx = 0, dy = 0, dr = 0, ds = 1) => {
    const l = L.find((x) => x.id === id && x.des >= 0 && !x.out); if (!l) return;
    l.xf.x = Math.max(-0.45, Math.min(0.45, l.xf.x + dx)); l.xf.y = Math.max(-0.55, Math.min(0.55, l.xf.y + dy));
    l.xf.r += dr; l.xf.s = Math.max(0.3, Math.min(3, l.xf.s * ds)); kick();
  };
  api.resetXf = (id) => { const l = L.find((x) => x.id === id && x.des >= 0 && !x.out); if (l) { const rv = l.rv; bind(l); l.rv = rv; kick(); } };

  /* ── camera ── */
  const cam = { ty: 0.02, vh: 2.45, az: 0.55, el: 0.04 };
  const tgt = { ...cam };
  const half = Math.tan((FOV * Math.PI) / 360);
  let W = 1, H = 1, active = false, raf = 0, last = 0, auto = false, dragging = false;
  api.shot = (part) => {
    const s = SHOTS[part] || SHOTS.all;
    tgt.ty = s.ty; tgt.vh = s.vh; tgt.el = s.el;
    let a = s.az - cam.az; a -= Math.round(a / TAU) * TAU; tgt.az = cam.az + a;   // shortest way round
    auto = part === 'all';
    if (still) { Object.assign(cam, tgt); }
    kick();
  };
  function pose() {
    const aspect = W / H, portrait = aspect < 0.9;
    const vh = cam.vh * (portrait ? 1.25 : 1);
    let d = vh / (2 * half);
    d = Math.max(d, (portrait ? 0.7 : 0.55) / (2 * half * aspect) * (cam.vh > 1.8 ? 1 : 0.6));
    camera.position.set(d * Math.sin(cam.az) * Math.cos(cam.el), cam.ty + d * Math.sin(cam.el), d * Math.cos(cam.az) * Math.cos(cam.el));
    camera.lookAt(0, cam.ty, 0);
  }
  function step(now) {
    raf = 0;
    if (!active) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    let busy = false;
    const k = 1 - Math.exp(-dt * 4.5);
    for (const key of ['ty', 'vh', 'az', 'el']) { const df = tgt[key] - cam[key]; if (Math.abs(df) > 1e-3) { cam[key] += df * k; busy = true; } else cam[key] = tgt[key]; }
    if (auto && !dragging && !still) { tgt.az += dt * 0.35; cam.az = tgt.az; busy = true; }
    for (const l of L) {
      if (l.des >= 0) {
        if (l.out) { l.rv = Math.max(0, l.rv - dt / 0.3); busy = true; if (l.rv <= 0) { l.des = -1; l.out = false; api.onChange(); } }
        else if (l.rv < 1) { l.rv = Math.min(1, l.rv + dt / 1.15); busy = true; }
      }
      U.uRv.value[l.i] = l.des >= 0 ? l.rv : 0;
      U.uT.value[l.i].set(l.xf.x, l.xf.y, l.xf.r, l.xf.s);
    }
    pose(); renderer.render(scene, camera);
    if (busy || dragging) raf = requestAnimationFrame(step);
  }
  function kick() { if (active && !raf) { last = performance.now(); raf = requestAnimationFrame(step); } }
  api.setActive = (a) => { active = a; if (a) { if (!api.started) { api.started = true; startState(); } kick(); } else if (raf) { cancelAnimationFrame(raf); raf = 0; } };
  api.resize = () => {
    W = Math.max(1, canvas.clientWidth); H = Math.max(1, canvas.clientHeight);
    renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); kick();
  };
  /* the figure as saved: [{part, des, x, y, r, s}] */
  api.dump = () => live().map((l) => ({ part: l.part, des: DESIGNS[l.des].id, x: +l.xf.x.toFixed(3), y: +l.xf.y.toFixed(3), r: +l.xf.r.toFixed(3), s: +l.xf.s.toFixed(3) }));
  api.load = (list) => { api.clearAll(); L.forEach((l) => { if (l.out) { l.des = -1; l.out = false; l.rv = 0; } }); list.forEach((q) => api.add(q.part, DESIGNS.findIndex((d) => d.id === q.des), q)); };
  async function startState() { const list = await loadLayout(); list.forEach((q) => api.add(q.part, DESIGNS.findIndex((d) => d.id === q.des), q)); }
  api.cam = cam; api.tgt = tgt;
  api.renderNow = () => { active = true; step(performance.now()); };

  /* drag to orbit (vertical scroll on touch stays with the page) */
  let px = 0;
  canvas.addEventListener('pointerdown', (e) => { dragging = true; px = e.clientX; canvas.setPointerCapture(e.pointerId); canvas.classList.add('is-drag'); auto = false; kick(); });
  canvas.addEventListener('pointermove', (e) => { if (!dragging) return; tgt.az -= (e.clientX - px) * 0.008; px = e.clientX; kick(); });
  const up = () => { dragging = false; canvas.classList.remove('is-drag'); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  new ResizeObserver(() => api.resize()).observe(canvas);
  api.resize();
  return api;
}
