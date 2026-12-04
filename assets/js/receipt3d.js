// The home page receipt, in 3D: a paper receipt unrolls out of a printer slot, curls at the end,
// and leans toward the pointer. Renders with WebGPU where the browser has it and falls back to
// WebGL 2 on its own. The HTML receipt in the page stays the real content (and the fallback when
// there is no WebGL, the visitor asked for reduced motion, or Save-Data is on).
const stage = document.querySelector('.receipt-stage');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const saveData = navigator.connection && navigator.connection.saveData;

function hasWebGL() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

if (stage && !reduce && !saveData && hasWebGL()) {
  const go = () => start().catch((err) => { console.warn('3D receipt off:', err); stage.classList.remove('is-3d'); });
  ('requestIdleCallback' in window) ? requestIdleCallback(go, { timeout: 1200 }) : setTimeout(go, 300);
}

// Read the receipt lines from the HTML so there is one source of truth.
function readReceipt() {
  const r = stage.querySelector('.receipt');
  return {
    head: [...r.querySelectorAll('.r-head')].map((n) => n.textContent.trim()),
    items: [...r.querySelectorAll('.r-line')].map((n) => [n.children[0].textContent, n.children[2].textContent]),
    total: [...r.querySelectorAll('.r-total span')].map((n) => n.textContent),
    foot: r.querySelector('.r-foot').textContent.trim(),
  };
}

// Draw the receipt onto a 2D canvas: this becomes the paper's texture.
function drawPaper(data, W) {
  const S = 2;              // texture pixels per CSS px
  const PAD = 24, LH = 25;
  const H = PAD + LH * data.head.length + 22 + LH * data.items.length + 22 + LH + 22 + 44 + 10 + LH + 16 + 12;
  const c = document.createElement('canvas');
  c.width = W * S; c.height = H * S;
  const g = c.getContext('2d');
  g.scale(S, S);
  // Paper with a torn zigzag bottom edge.
  g.fillStyle = '#ffffff';
  g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, H - 12);
  for (let x = W; x >= 0; x -= 8) g.lineTo(x, ((W - x) / 8) % 2 ? H - 12 : H);
  g.lineTo(0, H - 12); g.closePath(); g.fill();

  const mono = (w) => `${w} 13px "JetBrains Mono", ui-monospace, monospace`;
  const dashed = (y) => {
    g.strokeStyle = '#b9b9b2'; g.lineWidth = 1; g.setLineDash([4, 3]);
    g.beginPath(); g.moveTo(PAD, y + .5); g.lineTo(W - PAD, y + .5); g.stroke(); g.setLineDash([]);
  };
  let y = PAD;
  g.textBaseline = 'middle';
  data.head.forEach((t, i) => {
    g.font = mono(i ? 400 : 500); g.fillStyle = i ? '#5a5a55' : '#111111'; g.textAlign = 'center';
    g.fillText(t, W / 2, y + LH / 2); y += LH;
  });
  y += 10; dashed(y); y += 12;
  g.textAlign = 'left';
  data.items.forEach(([k, v]) => {
    g.font = mono(400); g.fillStyle = '#111111';
    g.fillText(k, PAD, y + LH / 2);
    const vw = g.measureText(v).width, kw = g.measureText(k).width;
    g.fillText(v, W - PAD - vw, y + LH / 2);
    g.strokeStyle = '#c4c4bd'; g.setLineDash([1, 3]);
    g.beginPath(); g.moveTo(PAD + kw + 8, y + LH / 2 + 5.5); g.lineTo(W - PAD - vw - 8, y + LH / 2 + 5.5); g.stroke(); g.setLineDash([]);
    y += LH;
  });
  y += 10; dashed(y); y += 12;
  g.font = mono(500); g.fillStyle = '#111111'; g.fillText(data.total[0], PAD, y + LH / 2);
  g.fillStyle = '#b83a12'; const tw = g.measureText(data.total[1]).width; g.fillText(data.total[1], W - PAD - tw, y + LH / 2);
  y += LH + 10; dashed(y); y += 12;
  // Barcode
  g.fillStyle = '#111111';
  const bars = [2, 1, 3, 1, 1, 2, 4, 1, 2, 2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 4, 2, 1, 2, 1, 3, 1, 2, 2, 1, 1, 3, 2, 1, 2, 4, 1, 1, 2, 1];
  let bx = PAD;
  bars.forEach((b, i) => { if (i % 2 === 0) g.fillRect(bx, y, b * 1.6, 44); bx += b * 1.6 + 1.6; });
  y += 44 + 10;
  g.font = mono(400); g.fillStyle = '#5a5a55'; g.textAlign = 'center';
  g.fillText(data.foot, W / 2, y + LH / 2);
  return { canvas: c, H };
}

function softShadow() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,.22)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return c;
}

async function start() {
  await Promise.all([
    document.fonts.load('400 13px "JetBrains Mono"'),
    document.fonts.load('500 13px "JetBrains Mono"'),
  ]).catch(() => {});
  const T = await import('./three.webgpu.min.js');

  const W = 320;
  const { canvas: paperCanvas, H } = drawPaper(readReceipt(), W);

  const renderer = new T.WebGPURenderer({ antialias: true, alpha: true });
  await renderer.init();
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.className = 'receipt-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 1, 10, 5000);

  scene.add(new T.HemisphereLight(0xffffff, 0xe4e4de, 2.6));
  const sun = new T.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-200, 400, 600);
  scene.add(sun);

  const rig = new T.Group();
  scene.add(rig);

  // Printer slot
  const slot = new T.Mesh(new T.BoxGeometry(W + 56, 16, 36), new T.MeshStandardNodeMaterial({ color: 0x111111, roughness: .5 }));
  rig.add(slot);
  const lip = new T.Mesh(new T.BoxGeometry(W + 20, 3, 4), new T.MeshStandardNodeMaterial({ color: 0x2a2a27, roughness: .6 }));
  lip.position.set(0, -8, 18);
  rig.add(lip);

  // Paper: a strip hanging from the slot, top edge at y = 0.
  const cols = 10, rows = 120;
  const geo = new T.PlaneGeometry(W, H, cols, rows);
  geo.translate(0, -H / 2, 0);
  const base = Float32Array.from(geo.attributes.position.array);
  const baseUV = Float32Array.from(geo.attributes.uv.array);
  const tex = new T.CanvasTexture(paperCanvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  const paper = new T.Mesh(geo, new T.MeshStandardNodeMaterial({
    map: tex, roughness: .92, metalness: 0, side: T.DoubleSide, transparent: true, alphaTest: .5,
  }));
  paper.position.set(0, -6, 4);
  rig.add(paper);

  // Soft shadow on the "wall" behind the paper
  const shTex = new T.CanvasTexture(softShadow());
  const shadow = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicNodeMaterial({ map: shTex, transparent: true, depthWrite: false }));
  shadow.position.z = -40;
  rig.add(shadow);

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  // Lay the paper out for a visible length `len` (0..H) at time t.
  function shapePaper(len, t, settle) {
    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3], by = base[i * 3 + 1];
      const d = Math.min(-by, len);                       // distance down the strip, clamped to what's out
      const tail = Math.max(0, d - (len - 70)) / 70;      // 0..1 over the last 70px
      const z = 26 * tail * tail                           // the end curls toward you
        + 10 * Math.pow(d / H, 2)                          // a gentle belly
        + settle * 3 * Math.sin(t * 1.3 + d * .012);       // idle drift once printed
      const x = bx + settle * 1.5 * Math.sin(t * .9 + d * .02);
      pos.setXYZ(i, x, -d, z);
      uv.setXY(i, baseUV[i * 2], 1 - d / H);
    }
    pos.needsUpdate = true; uv.needsUpdate = true;
    geo.computeVertexNormals();
    shadow.scale.set(W * 1.25, Math.max(1, len * 1.1), 1);
    shadow.position.y = -6 - len * .52;
  }

  // Size and framing
  let vw = 0, vh = 0;
  const AGAIN = 44;                       // room under the canvas for "Print again"
  const needH = H + 50, needW = W + 60;  // the slot plus the full receipt, with a little air
  function resize() {
    const r = stage.getBoundingClientRect();
    vw = Math.max(1, Math.round(r.width));
    // On narrow screens size the stage to the receipt, so there's no empty band above or below it.
    if (matchMedia('(max-width: 860px)').matches) stage.style.height = Math.round(vw * needH / needW) + AGAIN + 'px';
    else stage.style.height = '';
    vh = Math.max(1, Math.round(stage.getBoundingClientRect().height) - AGAIN);
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    camera.position.set(0, -H / 2 + 8, Math.max(needH / 2 / tan, needW / 2 / tan / camera.aspect));
    camera.lookAt(0, -H / 2 + 8, 0);
    camera.updateProjectionMatrix();
  }

  // Pointer lean
  const lean = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener('pointermove', (e) => {
    lean.tx = (e.clientX / innerWidth - .5) * 2;
    lean.ty = (e.clientY / innerHeight - .5) * 2;
  }, { passive: true });

  // Printing: the paper comes out in small steps, like a thermal printer.
  let printStart = performance.now() + 250;
  const PRINT_MS = 2300, STEPS = 26;
  const printed = () => {
    const k = Math.min(1, Math.max(0, (performance.now() - printStart) / PRINT_MS));
    const stepped = Math.floor(k * STEPS) / STEPS;
    const inStep = (k * STEPS) % 1;
    return Math.min(1, stepped + Math.min(1, inStep * 3) / STEPS);
  };

  const again = stage.querySelector('.receipt-again');
  if (again) again.addEventListener('click', () => { printStart = performance.now(); });

  // Swap in the canvas only once it has drawn its first frame.
  stage.prepend(canvas);
  resize();
  new ResizeObserver(resize).observe(stage);

  let visible = true, raf = 0, last = performance.now(), settle = 0;
  const tick = (now) => {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const p = printed();
    settle += ((p >= 1 ? 1 : 0) - settle) * Math.min(1, dt * 1.5);
    shapePaper(Math.max(.001, p * H), now / 1000, settle);
    lean.x += (lean.tx - lean.x) * Math.min(1, dt * 4);
    lean.y += (lean.ty - lean.y) * Math.min(1, dt * 4);
    rig.rotation.y = lean.x * .22;
    rig.rotation.x = lean.y * .08 - .04;
    renderer.render(scene, camera);
  };
  const run = () => { if (!raf && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? run() : stop(); }).observe(stage);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : run()));

  renderer.render(scene, camera);
  stage.classList.add('is-3d');
  run();
}
