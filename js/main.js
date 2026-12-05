/* UBOD — page behaviour. One coordinated film timeline, everything else is plain HTML. */
const BOOKING = { email: '', endpoint: '' }; // email: where mailto goes (empty = copy-only). endpoint: POST JSON target if you add a backend.

const QS = new URLSearchParams(location.search);
const doc = document.documentElement;
const mq = matchMedia('(prefers-reduced-motion: reduce)');
/* motion preference: ?motion=full|reduced (remembered) > saved toggle > full by default (the OS setting is ignored; the header toggle turns it off) */
const qm = QS.get('motion') || (QS.get('rm') === '1' ? 'reduced' : null);
if (qm === 'full' || qm === 'reduced') { try { localStorage.setItem('ubod-motion', qm); } catch (e) {} }
let saved = null; try { saved = localStorage.getItem('ubod-motion'); } catch (e) {}
const RM = (qm || saved) ? (qm || saved) === 'reduced' : false;
doc.classList.add(RM ? 'rm' : 'mo');
const moBtn = document.querySelector('.bar__mo');
moBtn.setAttribute('aria-pressed', String(!RM));
moBtn.title = RM ? 'Animacije su isključene — klikni da ih uključiš' : 'Animacije su uključene — klikni da ih isključiš';
moBtn.addEventListener('click', () => {
  try { localStorage.setItem('ubod-motion', RM ? 'full' : 'reduced'); } catch (e) {}
  const u = new URL(location.href); u.searchParams.delete('motion'); u.searchParams.delete('rm'); location.href = u.toString();
});
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const BAR = () => parseFloat(getComputedStyle(doc).getPropertyValue('--bar')) || 56;

/* clock */
const clock = $('[data-clock]');
const tick = () => { const d = new Date(); clock.textContent = d.toLocaleTimeString('sr-RS', { hour: '2-digit', minute: '2-digit' }); };
tick(); setInterval(tick, 20000);
$('[data-year]').textContent = new Date().getFullYear();

/* anchors */
function goTo(hash) {
  const el = hash === '#top' ? document.body : $(hash);
  if (!el) return;
  const y = hash === '#top' ? 0 : el.getBoundingClientRect().top + scrollY - BAR();
  scrollTo({ top: y, behavior: RM ? 'auto' : 'smooth' });
  history.replaceState(null, '', hash);
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || a.getAttribute('href') === '#') return;
  e.preventDefault();
  if (menu.open) menu.set(false);
  goTo(a.getAttribute('href'));
});

/* word-mask headline reveal */
$$('.rv').forEach((h) => {
  const out = [];
  h.childNodes.forEach((n) => {
    if (n.nodeType === 3) n.textContent.split(/(\s+)/).forEach((t) => { if (t.trim()) out.push(`<span class="w"><span>${t}</span></span>`); else if (t) out.push(' '); });
    else out.push(n.outerHTML);
  });
  h.innerHTML = out.join('');
});
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.25 });
$$('.rv, .foot').forEach((e) => io.observe(e));

/* menu */
const menu = (() => {
  const nav = $('#menu'), btn = $('.bar__menu');
  const o = {
    open: false,
    set(v) {
      o.open = v;
      nav.classList.toggle('is-open', v);
      nav.setAttribute('aria-hidden', String(!v));
      btn.setAttribute('aria-expanded', String(v));
      btn.firstElementChild.textContent = v ? 'Zatvori' : 'Meni';
      if (v) setTimeout(() => $('a', nav).focus(), 80); else btn.focus({ preventScroll: true });
    },
  };
  nav.inert = true;
  const sync = o.set;
  o.set = (v) => { nav.inert = !v; sync(v); };
  btn.addEventListener('click', () => o.set(!o.open));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && o.open) o.set(false); });
  nav.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const f = [...$$('a', nav), btn]; const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); btn.focus(); } else if (!e.shiftKey && document.activeElement === btn) { e.preventDefault(); f[0].focus(); }
  });
  return o;
})();

/* accordions */
$$('.row__btn').forEach((b) => b.addEventListener('click', () => {
  const li = b.closest('.row'), open = !li.classList.contains('is-open');
  $$('.row.is-open').forEach((r) => { r.classList.remove('is-open'); $('.row__btn', r).setAttribute('aria-expanded', 'false'); });
  li.classList.toggle('is-open', open); b.setAttribute('aria-expanded', String(open));
}));
$$('.qa button').forEach((b) => b.addEventListener('click', () => {
  const q = b.closest('.qa'), open = !q.classList.contains('is-open');
  q.classList.toggle('is-open', open); b.setAttribute('aria-expanded', String(open));
}));

/* ── film ── */
const film = $('#film'), stick = $('.film__stick'), canvas = $('.film__canvas');
const letters = $$('.film__title i');
const beats = $$('[data-win]').map((el) => ({ el, w: el.dataset.win.split(',').map(Number), tag: el.classList.contains('tag'), a: el.dataset.a && el.dataset.a.split(',').map(Number), n: el.dataset.n && el.dataset.n.split(',').map(Number) }));
const PRESETS = [0.05, 0.3, 0.52, 0.7, 0.97];
let stage = null, pT = 0, pS = 0, raf = 0, wasVisible = true;

const FREEZE = new URLSearchParams(location.search).get('p');
const target = () => {
  const r = film.getBoundingClientRect();
  const span = film.offsetHeight - stick.offsetHeight;
  let p = FREEZE !== null ? clamp01(+FREEZE) : clamp01(-r.top / Math.max(1, span)); // ?p=0.5 pins the film (dev / screenshots)
  if (RM) p = PRESETS.reduce((b, v) => (Math.abs(v - p) < Math.abs(b - p) ? v : b), PRESETS[0]);
  return p;
};

function paint(p) {
  letters.forEach((l, i) => l.style.setProperty('--out', sstep(0.1 + i * 0.015, 0.17 + i * 0.015, p).toFixed(3)));
  stick.style.setProperty('--sub', (1 - sstep(0.03, 0.09, p)).toFixed(3));
  const w = stick.clientWidth, h = stick.clientHeight;
  for (const b of beats) {
    const [a, c, d, e] = b.w;
    const v = sstep(a, c, p) * (1 - sstep(d, e, p));
    if (b.tag) {
      let show = v;
      if (stage && v > 0.01) {
        const q = stage.project(b.a[0], b.a[1], b.a[2], b.n[0], b.n[1], b.n[2]);
        if (q.facing < 0.15 || q.x < 0 || q.x > w || q.y < 0 || q.y > h) show = 0;
        else {
          const len = Math.min(70, Math.max(34, w * 0.05));
          b.el.style.setProperty('--len', len + 'px');
          b.el.style.setProperty('--x', Math.round(q.x + len) + 'px');
          b.el.style.setProperty('--y', Math.round(q.y - 13) + 'px');
        }
      }
      b.el.style.opacity = show.toFixed(2);
    } else {
      b.el.style.setProperty('--v', v.toFixed(3));
      b.el.style.setProperty('--vis', v > 0.002 ? 'visible' : 'hidden');
    }
  }
}

function frame() {
  raf = 0;
  pT = target();
  const d = pT - pS;
  pS = RM || FREEZE !== null || Math.abs(d) < 0.0004 ? pT : pS + d * 0.14;
  if (stage) stage.setProgress(pS);
  paint(pS);
  if (pS !== pT) raf = requestAnimationFrame(frame);
}
const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

/* ruler (whole page) */
const mark = $('.ruler__mark'), markB = $('b', mark);
function ruler() {
  const f = clamp01(scrollY / Math.max(1, doc.scrollHeight - innerHeight));
  const H = innerHeight - BAR();
  mark.style.transform = `translateY(${(f * (H - 2)).toFixed(1)}px)`;
  markB.textContent = String(Math.round(f * 100)).padStart(3, '0');
}
addEventListener('scroll', () => { kick(); ruler(); }, { passive: true });
addEventListener('resize', () => { kick(); ruler(); });
ruler();

/* stage boot */
function fallback(why) {
  film.classList.add('no-webgl'); stage = null; kick();
  console.info('[MASA] static fallback:', why);
}
async function bootStage() {
  const gl = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();
  if (QS.get('nogl') === '1' || !gl) return fallback(gl ? 'forced' : 'no webgl');
  const low = QS.get('low') === '1' || innerWidth < 800 || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
  let step = 0; const lt = (n) => stick.style.setProperty('--load', n);
  lt(0.15);
  try {
    const { createStage } = await import('./scene.js');
    lt(0.5);
    stage = await createStage(canvas, { low }, () => { step++; lt(Math.min(0.95, 0.5 + step * 0.15)); });
  } catch (e) { console.error(e); return fallback('init error'); }
  film.classList.add('is-ready'); lt(1);
  const fit = () => { stage.resize(stick.clientWidth, stick.clientHeight); };
  new ResizeObserver(fit).observe(stick);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fallback('context lost'); });
  new IntersectionObserver(([e]) => { wasVisible = e.isIntersecting; stage && stage.setActive(wasVisible && !document.hidden); }, { threshold: 0 }).observe(stick);
  document.addEventListener('visibilitychange', () => stage && stage.setActive(wasVisible && !document.hidden));
  if (matchMedia('(pointer:fine)').matches && !RM) addEventListener('pointermove', (e) => stage && stage.setPointer((e.clientX / innerWidth - 0.5) * 2, (e.clientY / innerHeight - 0.5) * 2), { passive: true });
  pS = target(); stage.setProgress(pS); paint(pS);
}
paint(0); kick(); bootStage();

/* tattooed skull beside the services heading: loaded only when the section is close */
(() => {
  const box = document.getElementById('skull');
  if (!box) return;
  const gl = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();
  if (!gl || new URLSearchParams(location.search).has('nogl')) { box.hidden = true; return; }
  new IntersectionObserver((es, io) => {
    if (!es[0].isIntersecting) return;
    io.disconnect();
    import('./skull.js').then((m) => m.mountSkull(box, { still: RM })).catch(() => { box.hidden = true; });
  }, { rootMargin: '600px 0px' }).observe(box);
})();
/* "Probaj tetovažu": second renderer on the same body, loaded when the section is near */
(() => {
  const root = document.getElementById('probaj');
  if (!root) return;
  const gl = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();
  const off = () => { root.classList.add('pv--off'); root.querySelector('.pv__off').hidden = false; root.querySelectorAll('button[data-part],button[data-des],[data-clear],[data-clear-all],[data-xf],[data-xf-reset],[data-home-save],[data-home-reset],[data-home-copy]').forEach((b) => { b.disabled = true; }); };
  if (!gl || new URLSearchParams(location.search).has('nogl')) { off(); return; }
  const NAMES = { all: 'Cela figura', neck: 'Vrat', chest: 'Grudi', back: 'Leđa', armR: 'Desna ruka', armL: 'Leva ruka', calf: 'List' };
  const DES = ['angel', 'gothic', 'demon', 'floral', 'mandala', 'geo', 'hand', 'swallow', 'shark', 'reaper', 'smoker', 'faces', 'koi', 'knife', 'masks'];
  const DNAME = {}; root.querySelectorAll('[data-des]').forEach((b) => { DNAME[b.dataset.des] = b.querySelector('span').textContent; });
  const MAXL = 10;
  const NECK_OK = ['mandala', 'geo'];
  const parts = [...root.querySelectorAll('[data-part]')], des = [...root.querySelectorAll('[data-des]')];
  const chips = root.querySelector('[data-layers]'), cnt = root.querySelector('[data-count]');
  let part = 'all', v = null, sel = 0;
  const here = () => (v ? v.layers().filter((l) => l.part === part) : []);
  const sync = () => {
    const ls = here();
    if (!ls.some((l) => l.id === sel)) sel = ls.length ? ls[ls.length - 1].id : 0;
    const n = v ? v.count() : 0, full = n >= MAXL;
    parts.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.part === part)));
    root.querySelector('[data-now]').textContent = NAMES[part];
    des.forEach((b) => { b.disabled = part === 'all' || full || (part === 'neck' && !NECK_OK.includes(b.dataset.des)); b.removeAttribute('aria-pressed'); });
    cnt.textContent = `${n} / ${MAXL}`;
    chips.innerHTML = '';
    if (part === 'all') chips.innerHTML = '<span class="pv__empty">Izaberi deo tela.</span>';
    else if (!ls.length) chips.innerHTML = '<span class="pv__empty">Ništa na ovom delu. Dodaj crtež.</span>';
    ls.forEach((l) => {
      const c = document.createElement('span'); c.className = 'chip'; c.dataset.on = String(l.id === sel);
      const b1 = document.createElement('button'); b1.type = 'button'; b1.textContent = DNAME[DES[l.des]]; b1.setAttribute('aria-pressed', String(l.id === sel));
      b1.addEventListener('click', () => { sel = l.id; sync(); });
      const b2 = document.createElement('button'); b2.type = 'button'; b2.textContent = '×'; b2.setAttribute('aria-label', 'Skini: ' + DNAME[DES[l.des]]);
      b2.addEventListener('click', () => { v.remove(l.id); });
      c.append(b1, b2); chips.appendChild(c);
    });
    root.querySelector('[data-clear]').disabled = !sel;
    root.querySelector('[data-clear-all]').disabled = n === 0;
    root.querySelectorAll('[data-xf],[data-xf-reset]').forEach((b) => { b.disabled = !sel; });
  };
  sync();
  new IntersectionObserver((es, io) => {
    if (!es[0].isIntersecting) return;
    io.disconnect();
    import('./viewer.js').then(async (m) => {
      v = await m.mountViewer(root, { still: RM });
      v.onChange = sync;
      parts.forEach((b) => b.addEventListener('click', () => { part = b.dataset.part; sel = 0; v.shot(part); sync(); }));
      des.forEach((b) => b.addEventListener('click', () => { if (part !== 'all') { const id = v.add(part, DES.indexOf(b.dataset.des)); if (id) sel = id; sync(); } }));
      /* move / rotate / resize the selected tattoo: hold a button to repeat */
      root.querySelectorAll('[data-xf]').forEach((b) => {
        const [x, y, r, k] = b.dataset.xf.split(',').map(Number);
        const go = () => { if (sel) v.nudge(sel, x * 0.012, y * 0.012, r * 0.08, k); };
        let t = 0;
        const stop = () => { clearInterval(t); t = 0; };
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); go(); stop(); t = setInterval(go, 60); });
        ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach((ev) => b.addEventListener(ev, stop));
        b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      });
      root.querySelector('[data-xf-reset]').addEventListener('click', () => { if (sel) v.resetXf(sel); });
      root.querySelector('[data-clear-all]').addEventListener('click', () => { v.clearAll(); });
      /* make this figure the one on the home page (stored in this browser; "Kopiraj raspored" gives the JSON for assets/figure.json) */
      const msg = root.querySelector('[data-msg]'), say = (t) => { msg.textContent = t; };
      root.querySelector('[data-home-save]').addEventListener('click', () => {
        try { localStorage.setItem('ubod-layout', JSON.stringify(v.dump())); say('Sačuvano. Početna sada prikazuje ovu figuru (u ovom pregledaču).'); } catch (e) { say('Čuvanje nije uspelo u ovom pregledaču.'); }
      });
      root.querySelector('[data-home-reset]').addEventListener('click', async () => {
        try { localStorage.removeItem('ubod-layout'); } catch (e) { /* ignore */ }
        const { loadLayout } = await import('./layers.js'); v.load(await loadLayout()); say('Vraćena je osnovna figura.');
      });
      root.querySelector('[data-home-copy]').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(JSON.stringify(v.dump(), null, 1)); say('Raspored je kopiran (JSON).'); } catch (e) { say('Kopiranje nije uspelo — dozvoli pristup clipboardu.'); }
      });
      root.querySelector('[data-clear]').addEventListener('click', () => { if (sel) v.remove(sel); });
      new IntersectionObserver((e2) => v.setActive(e2[0].isIntersecting), { rootMargin: '100px' }).observe(root.querySelector('.pv__stage'));
      window.__pv = v;
      sync();
    }).catch((e) => { console.warn(e); off(); });
  }, { rootMargin: '600px 0px' }).observe(root);
})();
window.__masa = { get p() { return pS; }, set(v) { pS = pT = v; stage && stage.setProgress(v); paint(v); } }; // test hook

/* ── booking: honest, nothing is "sent" without a backend ── */
const form = $('.form'), result = $('.result'), err = $('.form__err');
const fieldOf = (n) => form.elements[n].closest('.f');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = Object.fromEntries(new FormData(form));
  const bad = [];
  ['name', 'email', 'goal'].forEach((k) => { const f = fieldOf(k); const ok = k === 'email' ? /^\S+@\S+\.\S+$/.test((v[k] || '').trim()) : (v[k] || '').trim().length > 1; f.removeAttribute('aria-invalid'); form.elements[k].removeAttribute('aria-describedby'); if (!ok) { bad.push(k); f.setAttribute('aria-invalid', 'true'); } });
  if (bad.length) {
    err.hidden = false; err.textContent = 'Popuni: ' + bad.map((k) => ({ name: 'ime', email: 'ispravan email', goal: 'ideju' }[k])).join(', ') + '.';
    form.elements[bad[0]].focus(); return;
  }
  err.hidden = true;
  const text = `Zdravo, želim konsultaciju.\n\nIme: ${v.name.trim()}\nEmail: ${v.email.trim()}\nUsluga: ${v.prog}\nIdeja: ${v.goal.trim()}\n`;
  const note = $('.result__note', result), mail = $('[data-mail]', result);
  $('.result__text', result).textContent = text;
  mail.hidden = true;
  if (BOOKING.endpoint) {
    try {
      const r = await fetch(BOOKING.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) });
      if (!r.ok) throw new Error(r.status);
      $('.label', result).textContent = '/ POSLATO'; $('h3', result).innerHTML = 'Poruka<br>je poslata.'; note.textContent = 'Odgovor stiže na unetu email adresu.';
    } catch { note.textContent = 'Slanje nije uspelo. Tekst ispod možeš kopirati i poslati ručno.'; }
  } else {
    note.textContent = BOOKING.email
      ? 'Forma nema server, pa se ništa ne šalje automatski. Otvori email sa gotovim tekstom ili ga kopiraj.'
      : 'Forma još nema podešen server ni email adresu, pa se ništa ne šalje. Kopiraj tekst i pošalji ga ručno.';
    if (BOOKING.email) { mail.href = `mailto:${BOOKING.email}?subject=${encodeURIComponent('Konsultacija — ' + v.name.trim())}&body=${encodeURIComponent(text)}`; mail.hidden = false; }
  }
  form.hidden = true; result.hidden = false; result.focus();
});
$('[data-copy]').addEventListener('click', async (e) => {
  const b = e.currentTarget.firstElementChild;
  try { await navigator.clipboard.writeText($('.result__text').textContent); b.textContent = 'Kopirano ✓'; } catch { b.textContent = 'Označi i kopiraj ručno'; }
  setTimeout(() => (b.textContent = 'Kopiraj tekst'), 2200);
});
$('[data-back]').addEventListener('click', () => { result.hidden = true; form.hidden = false; form.elements.name.focus(); });

/* ── 02 process: one continuous board. Simple target roams the body -> locks -> fine stencil on skin (zoom) -> bold ink traced by the needle -> care wipe reveals the finished, healed tattoo ── */
(() => {
  const sec = $('#metod'), stick = $('.proc__stick', sec);
  const items = $$('.proc__list li', sec), pn = $('[data-pn]', sec), pbar = $('[data-pbar]', sec), cap = $('[data-pcap]', sec);
  const names = ['Razgovor', 'Skica', 'Sesija', 'Nega'];
  const g = (id) => document.getElementById(id);
  const fig = g('fig'), dz = g('dz'), cam = g('cam'), stn = g('stn'), ink = g('ink'), bull = g('bull'), skin = g('skin'), rd = g('rd'), nd = g('nd'), wp = g('wp'), wpr = g('wpr'), bb = g('bb'), ck = g('ck'), rt = g('rt'), spr = g('spr'), pt = g('pt'), pb = g('pb'), cdr = g('cdr'), ccr = g('ccr');
  const NS = 'http://www.w3.org/2000/svg';
  const K = 0.3, KR = 0.2, CH = [236, 222], ZOOM = 3.3;
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const sm = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const mk = (par, tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); par.appendChild(e); return e; };
  const pol = (r, a) => [r * Math.cos((a * Math.PI) / 180), r * Math.sin((a * Math.PI) / 180)];
  const arc = (r, a0, a1) => { if (a1 < a0) a1 += 360; const [x0, y0] = pol(r, a0), [x1, y1] = pol(r, a1); return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`; };
  let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;

  /* 1 — the simple target: two rings + four diagonal ticks (it roams the body) */
  mk(rt, 'circle', { r: 124 }); const ring2 = mk(rt, 'circle', { r: 0 });
  const tickG = mk(rt, 'g', {}), ticks = mk(tickG, 'path', { d: 'M0 0' });
  const dot = mk(rt, 'circle', { r: 11, fill: 'currentColor', stroke: 'none', class: 'rdot' });
  /* 2 — fine stencil crosshair (purple thermal-stencil line) */
  const dr = (d, extra = {}) => mk(stn, 'path', { class: 'dr', pathLength: 1, d, ...extra });
  [[20, 70], [110, 160], [200, 250], [290, 340]].forEach(([a, b]) => dr(arc(118, a, b)));
  dr(arc(92, 200, 340)); dr(arc(92, 20, 160));
  mk(stn, 'circle', { class: 'dr', pathLength: 1, r: 50 });
  dr('M-158 0H-26M26 0H158M0 -158V-26M0 26V158');
  mk(stn, 'circle', { r: 6, fill: '#5b4a8c', stroke: 'none' });
  /* 3 — bold brush crosshair, inked */
  const bold = (d, w) => mk(ink, 'path', { d, 'stroke-width': w });
  bold(arc(104, 195, 285), 15); bold(arc(104, 322, 378), 15); bold(arc(104, 45, 105), 15);
  bold(arc(60, 205, 335), 13); bold(arc(78, 35, 150), 22);
  bold('M-176 -3L-44 0', 13); bold('M44 0L176 5', 13); bold('M0 -176V-92', 13); bold('M0 82V150', 13);
  /* 4 — the finished piece: heavy bullseye, red centre, ink splatter */
  mk(bull, 'circle', { r: 118, 'stroke-width': 30 }); mk(bull, 'circle', { r: 74, 'stroke-width': 26 });
  mk(bull, 'circle', { r: 24, fill: '#b3261f', stroke: 'none' });
  mk(bull, 'path', { d: 'M-186 0H-28M28 0H186M0 -186V-28M0 28V186', 'stroke-width': 3 });
  for (let i = 0; i < 46; i++) { const a = rnd() * 360, r = 132 + rnd() * 62, [x, y] = pol(r, a); mk(bull, 'circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: (1 + rnd() * rnd() * 5).toFixed(1), fill: '#121217', stroke: 'none' }); }
  for (let i = 0; i < 22; i++) { const a = rnd() * 360, [x, y] = pol(128, a), [x2, y2] = pol(128 + 8 + rnd() * 22, a + (rnd() - 0.5) * 6); mk(bull, 'path', { d: `M${x.toFixed(1)} ${y.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`, 'stroke-width': 1.5 }); }
  /* needle spiral (covers r up to ~176) */
  let d = 'M0 0'; for (let i = 1; i <= 200; i++) { const th = (i / 200) * Math.PI * 10.8, r = (th / (2 * Math.PI)) * 33; d += `L${(Math.cos(th) * r).toFixed(1)} ${(Math.sin(th) * r).toFixed(1)}`; }
  spr.setAttribute('d', d); spr.setAttribute('pathLength', '1'); spr.style.strokeDasharray = '1'; const SL = spr.getTotalLength();
  /* soap bubbles in the wake of the wipe */
  const bubs = Array.from({ length: 12 }, (_, i) => { const c = mk(bb, 'circle', { r: 3 + (i % 4) * 2.4 }); return { c, x: -150 + i * 27, ph: (i * 0.37) % 1 }; });

  const SPOTS = [[236, 222], [150, 200], [254, 192], [200, 98], [206, 268], [112, 292], [292, 258], [178, 306], [262, 312], [200, 170], [138, 182], [196, 54]];
  const pos = { x: 200, y: 98 };
  let tgt = SPOTS[3], last = -1, nextAt = 0, tPrev = 0, q = 0, vis = false, raf = 0, cur = -1;
  const seg = (i) => (RM ? (q >= i + 0.001 ? 1 : 0) : clamp01((q - i) / 0.75));

  const apply = (now) => {
    const dt = Math.min(0.06, (now - tPrev) / 1000 || 0.016); tPrev = now;
    const t0 = seg(0), t1 = seg(1), t2 = seg(2), t3 = seg(3);
    const e = ease(t1), s = 1 + (ZOOM - 1) * e;
    const lock = RM ? 1 : sm(0.55, 0.95, t0);
    const cx = 200 + (CH[0] - 200) * e, cy = 200 + (CH[1] - 200) * e;
    cam.setAttribute('transform', `translate(200 200) scale(${s.toFixed(4)}) translate(${(-cx).toFixed(2)} ${(-cy).toFixed(2)})`);
    /* body */
    fig.style.setProperty('--t', clamp01(t0 * 1.3).toFixed(3));
    fig.style.strokeWidth = (2 / s).toFixed(3);
    fig.style.opacity = (1 - sm(0.1, 0.7, e)).toFixed(3);
    /* roaming target */
    if (!RM && now > nextAt && lock < 0.5) { let i; do { i = (Math.random() * SPOTS.length) | 0; } while (i === last || (i === 0 && Math.random() < 0.6)); last = i; tgt = SPOTS[i]; nextAt = now + 650 + Math.random() * 750; }
    const gx = tgt[0] * (1 - lock) + CH[0] * lock, gy = tgt[1] * (1 - lock) + CH[1] * lock;
    const kk = RM ? 1 : 1 - Math.exp(-dt * 7);
    pos.x += (gx - pos.x) * kk; pos.y += (gy - pos.y) * kk;
    const jit = RM ? 0 : (1 - lock) * 1.6, tt = now / 1000;
    const rx = pos.x + Math.sin(tt * 9.1) * jit, ry = pos.y + Math.cos(tt * 7.3) * jit;
    const aim = RM ? 0 : (Math.sin(tt * 5) * 0.5 + 0.5) * (1 - lock) * 0.1;
    const ka = (KR + (K - KR) * e) * (1 - aim);
    rt.setAttribute('transform', `translate(${rx.toFixed(2)} ${ry.toFixed(2)}) scale(${ka.toFixed(4)})`);
    rt.style.strokeWidth = (2.2 / (ka * s)).toFixed(3);
    /* the target builds itself while it hunts: one ring + dot -> second ring and ticks grow in, ticks then turn into the stencil crosshair */
    const gr = RM ? 1 : sm(0.5, 0.92, t0), ee = sm(0.15, 0.9, e);
    ring2.setAttribute('r', (84 * gr * (1 - 0.1 * ee)).toFixed(1));
    const r0 = (58 + (26 - 58) * ee) * gr + 0, r1 = (58 + (98 - 58) * gr) + (158 - 98) * ee * gr;
    ticks.setAttribute('d', [0, 90, 180, 270].map((a) => { const c = Math.cos((a * Math.PI) / 180), n = Math.sin((a * Math.PI) / 180); return `M${(c * r0).toFixed(1)} ${(n * r0).toFixed(1)}L${(c * r1).toFixed(1)} ${(n * r1).toFixed(1)}`; }).join(''));
    ticks.style.opacity = gr.toFixed(3); ring2.style.opacity = gr.toFixed(3);
    tickG.setAttribute('transform', `rotate(${(45 * (1 - ee)).toFixed(1)})`);
    dot.setAttribute('r', (11 - 5 * ee).toFixed(1)); dot.style.fill = 'var(--acc)';
    rt.style.opacity = (clamp01(t0 * 5) * (1 - sm(0.5, 0.85, e))).toFixed(3);
    /* skin patch fades in under the zoom; stencil is pale first, then firm, then covered by ink */
    skin.style.opacity = sm(0.3, 0.8, e).toFixed(3);
    stn.style.strokeWidth = (3 / (K * s)).toFixed(3);
    stn.style.setProperty('--t', clamp01((e - 0.15) / 0.7).toFixed(3));
    stn.style.opacity = (sm(0.45, 0.9, e) * (0.35 + 0.65 * sm(0.55, 1, t1)) * (1 - sm(0, 0.55, t2))).toFixed(3);
    /* session: ink follows the needle along the spiral */
    spr.style.strokeDashoffset = (1 - t2).toFixed(4);
    const pnt = spr.getPointAtLength(SL * t2);
    nd.style.setProperty('--nx', pnt.x.toFixed(1) + 'px'); nd.style.setProperty('--ny', pnt.y.toFixed(1) + 'px');
    nd.style.opacity = (sm(0, 0.04, t2) * (1 - sm(0.97, 1, t2))).toFixed(3);
    /* fresh redness, then care: wipe reveals the healed piece */
    rd.style.opacity = (0.42 * sm(0.55, 1, t2) * (1 - sm(0.1, 0.8, t3))).toFixed(3);
    const wx = -240 + 480 * clamp01(t3 / 0.82);
    cdr.setAttribute('width', Math.max(0, wx + 260).toFixed(1));
    ccr.setAttribute('x', wx.toFixed(1)); ccr.setAttribute('width', (520).toFixed(1));
    wpr.setAttribute('x', (wx - 45).toFixed(1));
    wp.style.opacity = (t3 > 0 && t3 < 0.84 ? 1 : 0).toFixed(1);
    bubs.forEach((b) => { const f = (t3 * 1.8 + b.ph) % 1; b.c.setAttribute('cx', (b.x + Math.sin(f * 9 + b.ph * 6) * 9).toFixed(1)); b.c.setAttribute('cy', (110 - f * 220).toFixed(1)); b.c.style.opacity = (t3 > 0 && t3 < 0.98 && b.x < wx ? Math.sin(Math.PI * f) * 0.8 : 0).toFixed(3); });
    ck.setAttribute('transform', `translate(120 -120) scale(${(0.2 + 0.8 * sm(0.78, 0.97, t3)).toFixed(3)})`);
    ck.style.opacity = sm(0.78, 0.92, t3).toFixed(3);
    pt.style.opacity = sm(0.75, 1, t3).toFixed(3); pb.style.opacity = pt.style.opacity;
    dz.style.strokeWidth = (2 / (K * s)).toFixed(3);
  };
  const run = (now = performance.now()) => {
    raf = 0;
    const r = sec.getBoundingClientRect();
    const p = clamp01(-r.top / Math.max(1, sec.offsetHeight - stick.offsetHeight - BAR()));
    pbar.style.setProperty('--pp', p.toFixed(3));
    q = p * 4;
    const act = Math.min(3, Math.floor(q));
    if (act !== cur) {
      cur = act;
      items.forEach((li, i) => li.classList.toggle('is-on', i === act));
      pn.textContent = String(act + 1).padStart(2, '0');
      cap.textContent = 'ŠTA SE DOGAĐA: ' + names[act].toUpperCase();
    }
    apply(now);
    if (vis && !RM) raf = requestAnimationFrame(run);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(run); };
  new IntersectionObserver((es) => { vis = es[0].isIntersecting; if (vis) kick(); }, { rootMargin: '50px' }).observe(stick);
  addEventListener('scroll', kick, { passive: true }); addEventListener('resize', kick); run();
})();

/* ── 03 placement map ── */
(() => {
  const ZONES = {
    front: [
      ['Rame', 27, 23, 'Okruglo, prirodno platno. Linije i ornamenti prate oblik mišića.', 'Ornament, fine line'],
      ['Grudi', 50, 29, 'Široka površina sa jasnom osom — simetrija ili jedan veliki motiv.', 'Simetrija, veliki motiv'],
      ['Rebra', 63, 42, 'Duga, uska traka koja prati liniju tela.', 'Tekst, botanika'],
      ['Podlaktica', 13, 52, 'Najvidljivija zona. Dobro čita i sitan i krupan crtež.', 'Linije, tekst, simboli'],
      ['Butina', 40, 68, 'Velika, ravna površina za složene kompozicije.', 'Botanika, kompozicije'],
      ['List', 37, 88, 'Vertikalni format — jedan motiv koji se izdužuje.', 'Vertikalni motivi'],
    ],
    back: [
      ['Vrat', 50, 17, 'Mala, diskretna zona sa jasnim položajem na kičmi.', 'Simbol, fine line'],
      ['Lopatica', 36, 27, 'Dve simetrične površine koje prirodno traže krila ili cvet.', 'Simetrija, botanika'],
      ['Leđa', 50, 40, 'Najveće platno na telu. Jedan rad, bez ograničenja formata.', 'Veliki format, blackwork'],
      ['Struk', 50, 53, 'Uska traka u horizontali, ispod linije majice.', 'Ornament, linije'],
      ['Nadlaktica', 15, 34, 'Okruglo, vidljivo, lako se nadovezuje na rame.', 'Ornament, tekst'],
      ['Zadnja butina', 60, 68, 'Zaklonjena zona sa mnogo mesta za veći dizajn.', 'Botanika, kompozicije'],
    ],
  };
  const body = $('.map__body'), hs = $('.map__hs', body), card = $('.map__card');
  const el = { l: $('[data-zl]'), n: $('[data-zn]'), d: $('[data-zd]'), f: $('[data-zf]'), b: $('[data-zbook]') };
  let view = 'front', sel = 0;
  function show(i, anim = true) {
    sel = i; const z = ZONES[view][i];
    el.l.textContent = `ZONA ${String(i + 1).padStart(2, '0')} / ${String(ZONES[view].length).padStart(2, '0')} · ${view === 'front' ? 'NAPRED' : 'LEĐA'}`;
    el.n.textContent = z[0]; el.d.textContent = z[3]; el.f.textContent = z[4];
    $$('.hs', hs).forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
    if (anim && !RM) { card.classList.remove('sw'); void card.offsetWidth; card.classList.add('sw'); }
  }
  function build() {
    hs.innerHTML = ZONES[view].map((z, i) => `<button class="hs" type="button" data-n="${String(i + 1).padStart(2, '0')}" aria-label="${z[0]}" aria-pressed="false" style="left:${z[1]}%;top:${z[2]}%"></button>`).join('');
    $$('.hs', hs).forEach((b, i) => b.addEventListener('click', () => show(i)));
    show(0, false);
  }
  $$('.map__tog button').forEach((b) => b.addEventListener('click', () => {
    view = b.dataset.view; body.dataset.view = view;
    $$('.map__tog button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    build();
  }));
  el.b.addEventListener('click', () => {
    const g = $('.form').elements.goal, z = ZONES[view][sel][0];
    g.value = /^Zona: [^.]*\. /.test(g.value) ? g.value.replace(/^Zona: [^.]*\. /, `Zona: ${z}. `) : `Zona: ${z}. ` + g.value;
  });
  build();
  /* style tiles draw in */
  const tio = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); tio.unobserve(e.target); } }), { threshold: 0.4 });
  $$('.tile').forEach((t, i) => { $$('.dr', t).forEach((d) => (d.style.transitionDelay = i * 0.08 + 's')); tio.observe(t); });
})();
