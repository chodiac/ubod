/* The tattooed unicorn skull — a loose 3D element beside the "usluge" heading. Loads only when the section is near. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function mountSkull(box, { still = false } = {}) {
  const canvas = box.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  cam.position.set(0, 0.3, 12.5);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a2b4a, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-3, 4, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xff5a2a, 2.4); rim.position.set(4, 1, -4); scene.add(rim);

  const gltf = await new GLTFLoader().loadAsync('assets/model/skull.glb');
  const skull = gltf.scene;
  const holder = new THREE.Group(); holder.add(skull); scene.add(holder);
  /* model is long in z (snout) — stand it so the face looks at the viewer */
  skull.rotation.set(0.0, -Math.PI / 2, 0.0);
  skull.traverse((o) => { if (o.isMesh) { o.material.side = THREE.DoubleSide; o.material.needsUpdate = true; } });

  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (e) => { ptr.tx = (e.clientX / innerWidth - 0.5) * 2; ptr.ty = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });

  let vis = false, raf = 0, t0 = performance.now();
  const fit = () => {
    const w = box.clientWidth || 300, h = box.clientHeight || 300;
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  };
  fit(); new ResizeObserver(() => { fit(); draw(); }).observe(box);

  function draw() {
    const t = (performance.now() - t0) / 1000;
    ptr.x += (ptr.tx - ptr.x) * 0.06; ptr.y += (ptr.ty - ptr.y) * 0.06;
    const spin = still ? 0.6 : Math.sin(t * 0.35) * 0.9;
    holder.rotation.y = spin + ptr.x * 0.5;
    holder.rotation.x = ptr.y * 0.25 - 0.08;
    renderer.render(scene, cam);
  }
  function loop() { raf = 0; if (!vis) return; draw(); if (!still) raf = requestAnimationFrame(loop); }
  new IntersectionObserver(([e]) => { vis = e.isIntersecting; if (vis && !raf) raf = requestAnimationFrame(loop); }, { threshold: 0 }).observe(box);
  draw();
  box.classList.add('is-on');
  return { draw };
}
