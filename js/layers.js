/* Shared by the film (scene.js) and the "Probaj" viewer: the designs, the body parts they live on, the layer shader, and the saved layout. */
import * as THREE from 'three';

export const MAXL = 10;
/* f = feathered art (torso/leg/neck), s = filled sleeve art (arms); sc = default size */
export const DESIGNS = [
  { id: 'angel', f: 'chest', s: 'sleeve-angel' },
  { id: 'gothic', f: 'back', s: 'sleeve-gothic' },
  { id: 'demon', f: 'arm', s: 'sleeve-demon' },
  { id: 'floral', f: 'larm', s: 'larm' },
  { id: 'mandala', f: 'neck', s: 'sleeve-mandala' },
  { id: 'geo', f: 'geo', s: 'sleeve-geo' },
  ...['hand', 'swallow', 'shark', 'reaper', 'smoker', 'faces', 'koi', 'knife', 'masks'].map((k) => ({ id: k, f: `fl-${k}`, s: `fl-${k}-s`, sc: 0.55 })),
];
/* partId matches body.bin (0 torso, 1 right arm, 2 leg, 3 neck, 4 left arm); mode 0 = arc from the front, 1 = arc from the back, 2 = wraps the arm.
   c = centre (arc, height), box = max size in model units, xm 1 = keep off the arms, 2 = keep to the outer arm, band = vertical range (lo, hi, fade),
   up = also continue onto this part id, win = film scroll window in which the ink appears */
export const PARTS = {
  chest: { id: 0, mode: 0, c: [0.2, 0.36], box: [0.34, 0.58], xm: 1, band: [-0.2, 0.72, 0.05], up: 3, fx: 0.14, rot: 0.5, win: [0.2, 0.34] },
  back: { id: 0, mode: 1, c: [0, 0.3], box: [0.5, 0.62], xm: 1, band: [-0.2, 0.72, 0.05], up: 3, fx: 0.14, rot: 0, win: [0.4, 0.54] },
  armR: { id: 1, mode: 2, c: [0, 0.14], box: null, xm: 2, band: [-0.03, 0.34, 0.05], up: -9, fx: 0.0001, rot: 0, win: [0.4, 0.54] },
  armL: { id: 4, mode: 2, c: [0, 0.14], box: null, xm: 2, band: [-0.03, 0.34, 0.05], up: -9, fx: 0.0001, rot: 0, win: [0.4, 0.54] },
  calf: { id: 2, mode: 0, c: [0.06, -0.56], box: [0.26, 0.414], xm: 0, band: [-0.8, -0.25, 0.05], up: -9, fx: 0.14, rot: 0, win: [0.7, 0.82] },
  neck: { id: 3, mode: 0, c: [0.12, 0.67], box: [0.12, 0.1], xm: 0, band: [0.645, 0.715, 0.02], up: -9, fx: 0.14, rot: 0, win: [0.16, 0.28] },
};
export const DEFAULT_LAYOUT = [
  { part: 'chest', des: 'demon' }, { part: 'armR', des: 'angel' }, { part: 'armL', des: 'gothic' }, { part: 'calf', des: 'floral' }, { part: 'neck', des: 'mandala' },
];
export const LS_KEY = 'ubod-layout';

/* the layout the site shows: the visitor's own saved one (set in "Probaj"), else assets/figure.json, else the built-in default */
export async function loadLayout() {
  let list = null;
  try { const raw = localStorage.getItem(LS_KEY); if (raw) list = JSON.parse(raw); } catch (e) { /* ignore */ }
  if (!Array.isArray(list)) { try { const r = await fetch('assets/figure.json'); if (r.ok) list = await r.json(); } catch (e) { /* ignore */ } }
  if (!Array.isArray(list)) list = DEFAULT_LAYOUT;
  return list.filter((l) => PARTS[l.part] && DESIGNS.some((d) => d.id === l.des)).slice(0, MAXL);
}

const v4 = () => Array.from({ length: MAXL }, () => new THREE.Vector4());
export const emptyTex = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); t.needsUpdate = true; return t; };

export function makeUniforms() {
  const U = { uK: { value: v4() }, uM: { value: v4() }, uC: { value: v4() }, uT: { value: v4() }, uRv: { value: new Array(MAXL).fill(0) } };
  for (let i = 0; i < MAXL; i++) { U['tS' + i] = { value: emptyTex() }; U.uT.value[i].set(0, 0, 0, 1); }
  return U;
}
/* put a design on a slot; returns its default transform */
export function bindSlot(U, i, part, d, saved) {
  const P = PARTS[part], arm = P.mode === 2, tex = arm ? d.ts : d.tf;
  U['tS' + i].value = tex;
  let bw = 0, bh = 0;
  if (P.box) {
    const a = (tex.image && tex.image.width) ? tex.image.width / tex.image.height : 1;
    bw = P.box[0] / P.box[1] > a ? P.box[1] * a : P.box[0]; bh = P.box[0] / P.box[1] > a ? P.box[1] : P.box[0] / a;
  }
  U.uK.value[i].set(P.id, P.mode, P.xm, P.fx);
  U.uM.value[i].set(P.band[0], P.band[1], P.band[2], P.up);
  U.uC.value[i].set(P.c[0], P.c[1], bw, bh);
  const xf = { x: saved && Number.isFinite(saved.x) ? saved.x : 0, y: saved && Number.isFinite(saved.y) ? saved.y : 0, r: saved && Number.isFinite(saved.r) ? saved.r : P.rot, s: saved && Number.isFinite(saved.s) ? saved.s : (d.sc || 1) };
  return xf;
}

export function loadDesignTextures(loader, anisotropy, list) {
  const one = (n) => loader.loadAsync(`assets/tattoo/${n}.webp`).then((t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  }).catch(() => emptyTex());
  return Promise.all(list.map(async (d) => { if (!d.tf) { [d.tf, d.ts] = await Promise.all([one(d.f), one(d.s)]); } }));
}

/* shader pieces */
export const VERT_COMMON = 'attribute float aS; attribute float aH; attribute float aP;\nvarying vec3 vP; varying vec3 vSH; flat varying float vPt;';
export const VERT_MAIN = 'vP=position; vSH=vec3(aS,aH,aP); vPt=aP;';
export const FRAG_COMMON = `
varying vec3 vP; varying vec3 vSH; flat varying float vPt;
uniform vec4 uK[${MAXL}]; uniform vec4 uM[${MAXL}]; uniform vec4 uC[${MAXL}]; uniform vec4 uT[${MAXL}]; uniform float uRv[${MAXL}];
uniform sampler2D ${Array.from({ length: MAXL }, (_, i) => 'tS' + i).join(', ')};
float gInk = 0.0;
float band(float y, float a, float b, float m) { return smoothstep(a, a + m, y) * (1.0 - smoothstep(b - m, b, y)); }
/* ink wraps the body: x = arc length round the limb (vertex attribute), y = height. Draws top-down, line work first */
vec4 ink(sampler2D t, float u, float v, float rev, float on, float fx) {
  vec2 uv = vec2(u, v);
  vec2 e = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  vec4 c4 = texture2D(t, uv);
  float sweep = rev * 1.5 - (1.0 - v);
  float k = smoothstep(0.0, 0.3, sweep + (c4.g - 0.5) * 0.3);
  float fe = smoothstep(0.0, fx, uv.x) * smoothstep(0.0, fx, 1.0 - uv.x) * smoothstep(0.0, 0.08, uv.y) * smoothstep(0.0, 0.08, 1.0 - uv.y);
  return vec4(c4.rgb, c4.a * e.x * e.y * k * on * fe);
}`;
export const FRAG_MAIN = `
float S = vSH.x, Hp = vSH.y, pt = floor(vPt + 0.5), yy = vP.y;
float sb = S - (S > 0.0 ? Hp : -Hp);
float aw = 2.5 * Hp;
${Array.from({ length: MAXL }, (_, i) => `
{ vec4 k = uK[${i}], m = uM[${i}], c = uC[${i}], t = uT[${i}];
  float ss = (k.y > 0.5 && k.y < 1.5) ? sb : S;
  vec2 d = vec2(ss - c.x - t.x, yy - c.y - t.y);
  float cc = cos(t.z), sn = sin(t.z);
  vec2 l = vec2(cc * d.x + sn * d.y, -sn * d.x + cc * d.y) / t.w;
  bool am = k.y > 1.5;
  float u = 0.5 + l.x / (am ? aw : max(c.z, 1e-3));
  float v = l.y / (am ? 0.45 : max(c.w, 1e-3)) + 0.5;
  float on = max(step(abs(pt - k.x), 0.5), step(abs(pt - m.w), 0.5)) * band(yy, m.x, m.y, m.z);
  on *= k.z > 1.5 ? smoothstep(0.22, 0.26, abs(vP.x)) : (k.z > 0.5 ? 1.0 - smoothstep(0.205, 0.225, abs(vP.x)) : 1.0);
  vec4 ii = ink(tS${i}, u, v, uRv[${i}], on, k.w);
  diffuseColor.rgb = mix(diffuseColor.rgb, ii.rgb * 0.96, ii.a);
  gInk = max(gInk, ii.a); }`).join('\n')}`;
