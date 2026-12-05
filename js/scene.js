/* The figure as a specification: clay body, scan plane, contour lines, wire above the cut. */
import * as THREE from 'three';
import { PARTS, DESIGNS, loadLayout, makeUniforms, bindSlot, loadDesignTextures, VERT_COMMON, VERT_MAIN, FRAG_COMMON, FRAG_MAIN } from './layers.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));

/* Fritsch–Carlson monotone cubic: no overshoot, still on holds */
function mono(xs, ys) {
  const n = xs.length, d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/* shots: ty = target height, vh = visible height at target, az/el = orbit, sx = lateral frame offset */
const KEYS = [
  { p: 0.00, ty: 0.02, vh: 2.45, az: -0.55, el: 0.02, sx: 0.16 },
  { p: 0.12, ty: 0.02, vh: 2.45, az: -0.55, el: 0.02, sx: 0.16 },
  { p: 0.30, ty: 0.46, vh: 1.05, az: 0.35, el: 0.0, sx: -0.14 },
  { p: 0.48, ty: 0.34, vh: 1.2, az: 3.2, el: 0.04, sx: 0.14 },
  { p: 0.66, ty: 0.1, vh: 1.3, az: 4.75, el: 0.0, sx: -0.14 },
  { p: 0.84, ty: 0.0, vh: 2.3, az: 6.55, el: 0.1, sx: 0.1 },
  { p: 1.00, ty: 0.0, vh: 2.5, az: 6.9, el: 0.06, sx: 0.0 },
];
/* the scan runs head -> feet: red mesh below the plane, skin above it */
const SCAN = { p: [0, 0.07, 0.2, 0.42, 0.64, 0.82, 1], h: [1.1, 1.1, 0.12, -0.1, -0.75, -1.1, -1.1] };
const CONTOUR = { p: [0, 0.1, 0.3, 0.7, 1], v: [0, 0, 0.5, 0.25, 0.1] };
/* ink windows (scroll progress): start, end */
const INK = { chest: [0.2, 0.34], back: [0.4, 0.54], arm: [0.4, 0.54], leg: [0.7, 0.82], neck: [0.16, 0.28] };
const FOV = 30;
const ACC = new THREE.Color('#ff4a1c');
const SKIN = 0xd09a7e;

export async function createStage(canvas, opts = {}, onStep = () => {}) {
  const low = !!opts.low;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.localClippingEnabled = true;
  let pr = Math.min(window.devicePixelRatio || 1, low ? 1.25 : 2);
  renderer.setPixelRatio(pr);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 40);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8780, 0.85));
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(-3, 4, 3); scene.add(key);
  const fill = new THREE.DirectionalLight(0xd9d6cf, 0.45); fill.position.set(4, 0, 2); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xff6a3d, 0.5); rim.position.set(3, 2, -4); scene.add(rim);

  /* model */
  const texLoader = new THREE.TextureLoader();
  const layout = await loadLayout();
  const used = [...new Set(layout.map((l) => l.des))].map((id) => DESIGNS.find((d) => d.id === id));
  const [bin] = await Promise.all([
    fetch('assets/model/body.bin').then((r) => { if (!r.ok) throw new Error('body'); return r.arrayBuffer(); }),
    loadDesignTextures(texLoader, Math.min(8, renderer.capabilities.getMaxAnisotropy()), used),
  ]);
  onStep('model');
  /* body.bin: [nV u32][nI u32] pos[3nV] nor[3nV] S[nV] halfPerimeter[nV] part[nV] idx[nI u16] — S is the arc length around the limb/torso */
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
  off += nI * 2; if (off % 4) off += 2;
  /* second, lighter mesh for the red wireframe (the skin mesh would read as a solid red mass) */
  const [wV, wI] = new Uint32Array(bin, off, 2); off += 8;
  const wgeo = new THREE.BufferGeometry();
  wgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, off, wV * 3), 3)); off += wV * 12;
  wgeo.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, off, wI), 1));
  geo.computeBoundingBox();

  const U = Object.assign(makeUniforms(), { uContour: { value: 0 }, uScan: { value: 1.1 }, uBand: { value: 0 } });
  /* the saved layout: one entry per tattoo; each shows up inside its part's scroll window */
  const lay = layout.map((l, i) => {
    const d = DESIGNS.find((x) => x.id === l.des);
    const xf = bindSlot(U, i, l.part, d, l);
    U.uT.value[i].set(xf.x, xf.y, xf.r, xf.s);
    const w = PARTS[l.part].win, sib = layout.slice(0, i).filter((q) => q.part === l.part).length;
    return { i, win: [w[0] + sib * 0.03, w[1] + sib * 0.03] };
  });
  /* skin is kept above the plane, the red mesh below it */
  const clipSolid = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.1);
  const clipWire = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1.1);

  const clay = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.74, metalness: 0, clippingPlanes: [clipSolid] });
  clay.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_COMMON + '\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.0)).xyz; ' + VERT_MAIN);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uContour, uScan, uBand;\n' + FRAG_COMMON)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + FRAG_MAIN)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float cy = vW.y * 22.0;
        float cd = abs(fract(cy - 0.5) - 0.5) / max(fwidth(cy), 1e-4);
        float ln = 1.0 - min(cd, 1.0);
        float major = 1.0 - min(abs(fract(vW.y * 4.4 - 0.5) - 0.5) / max(fwidth(vW.y * 4.4), 1e-4), 1.0);
        float cv = uContour * (1.0 - gInk);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.05), ln * cv * 0.3);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.29, 0.11), major * cv * 0.6);
        float bd = vW.y - uScan;
        float band = exp(-pow(max(bd, 0.0) * 30.0, 2.0)) * step(-0.002, bd) * uBand;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.29, 0.11), band * 0.85);`);
  };
  const body = new THREE.Mesh(geo, clay);

  const wireMat = new THREE.MeshBasicMaterial({ color: ACC, wireframe: true, transparent: true, opacity: low ? 0.7 : 0.62, depthWrite: false, clippingPlanes: [clipWire] });
  const wire = new THREE.Mesh(wgeo, wireMat);
  /* depth-only twin: the wire shows the near skin only, not the far one */
  const occ = new THREE.Mesh(wgeo, new THREE.MeshBasicMaterial({ colorWrite: false, clippingPlanes: [clipWire] }));
  occ.renderOrder = -1; wire.renderOrder = 1;

  const rig = new THREE.Group();
  rig.add(body, occ, wire);
  scene.add(rig);

  /* the scan plane: a hard bar, always square to the camera */
  const barMat = new THREE.MeshBasicMaterial({ color: ACC, side: THREE.DoubleSide, depthTest: false, transparent: true });
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.012), barMat);
  bar.renderOrder = 10;
  scene.add(bar);

  const xs = KEYS.map((k) => k.p);
  const C = { ty: mono(xs, KEYS.map((k) => k.ty)), vh: mono(xs, KEYS.map((k) => k.vh)), az: mono(xs, KEYS.map((k) => k.az)), el: mono(xs, KEYS.map((k) => k.el)), sx: mono(xs, KEYS.map((k) => k.sx)) };
  const scanH = mono(SCAN.p, SCAN.h), contour = mono(CONTOUR.p, CONTOUR.v);

  let W = 1, H = 1, p = 0, dirty = true, active = true, raf = 0, disposed = false, h = 1.06;
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  const half = Math.tan((FOV * Math.PI) / 360);

  function applyPose() {
    const aspect = W / H, portrait = aspect < 0.9;
    const vh = C.vh(p) * (portrait ? 1.12 : 1);
    let d = vh / (2 * half);
    const wNeed = (portrait ? 0.95 : 0.78) / (2 * half * aspect) * (vh > 1.8 ? 1 : 0.7); // keep shoulders in frame
    d = Math.max(d, wNeed);
    const az = C.az(p), el = C.el(p), ty = C.ty(p);
    camera.position.set(d * Math.sin(az) * Math.cos(el), ty + d * Math.sin(el), d * Math.cos(az) * Math.cos(el));
    camera.lookAt(0, ty, 0);
    const sx = portrait ? C.sx(p) * 0.2 : C.sx(p);
    camera.setViewOffset(W, H, -sx * W, 0, W, H);
    camera.updateProjectionMatrix();
    return az;
  }

  function draw() {
    ptr.x += (ptr.tx - ptr.x) * 0.06; ptr.y += (ptr.ty - ptr.y) * 0.06;
    const az = applyPose();
    h = scanH(p);
    clipSolid.constant = -h; clipWire.constant = h;
    U.uContour.value = contour(p);
    U.uScan.value = h; U.uBand.value = h > 1.04 || h < -1.04 ? 0 : 1;
    for (const q of lay) U.uRv.value[q.i] = clamp01((p - q.win[0]) / (q.win[1] - q.win[0]));
    bar.position.set(0, h, 0);
    bar.rotation.set(0, az, 0);
    barMat.opacity = h > 1.04 || h < -1.04 ? 0 : 1;
    rig.rotation.y = ptr.x * 0.08 * (1 - clamp01((p - 0.1) / 0.2));
    renderer.render(scene, camera);
    if (Math.abs(ptr.tx - ptr.x) > 0.0005 || Math.abs(ptr.ty - ptr.y) > 0.0005) dirty = true;
  }
  function loop() {
    raf = 0;
    if (disposed || !active) return;
    if (dirty) { dirty = false; draw(); raf = requestAnimationFrame(loop); }
  }
  const kick = () => { dirty = true; if (!raf && active && !disposed) raf = requestAnimationFrame(loop); };

  function resize(w, hh) {
    W = Math.max(1, w | 0); H = Math.max(1, hh | 0);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    kick();
  }

  const v3 = new THREE.Vector3();
  const api = {
    setProgress(v) { if (v !== p) { p = clamp01(v); kick(); } },
    setPointer(x, y) { ptr.tx = x; ptr.ty = y; kick(); },
    setActive(a) { active = a; if (a) kick(); else if (raf) { cancelAnimationFrame(raf); raf = 0; } },
    resize,
    setPixelRatio(v) { pr = v; renderer.setPixelRatio(v); resize(W, H); },
    renderNow() { dirty = false; draw(); },
    get scanHeight() { return h; },
    /* world point -> css px inside the canvas, plus facing (1 = towards camera) */
    project(x, y, z, nx = 0, ny = 0, nz = 1) {
      applyPose(); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
      v3.set(x, y, z).applyMatrix4(rig.matrixWorld).project(camera);
      const facing = camera.position.clone().sub(new THREE.Vector3(x, y, z)).normalize().dot(new THREE.Vector3(nx, ny, nz));
      return { x: (v3.x * 0.5 + 0.5) * W, y: (-v3.y * 0.5 + 0.5) * H, facing };
    },
    dispose() {
      disposed = true; if (raf) cancelAnimationFrame(raf);
      geo.dispose(); wgeo.dispose(); clay.dispose(); occ.material.dispose(); wireMat.dispose(); barMat.dispose(); bar.geometry.dispose();
      renderer.dispose(); renderer.forceContextLoss();
    },
  };
  resize(canvas.clientWidth || 800, canvas.clientHeight || 600);
  api.renderNow();
  onStep('frame');
  return api;
}
