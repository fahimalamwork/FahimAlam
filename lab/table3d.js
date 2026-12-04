// The Lab's contact sheet as a table of 3D prints. Prints are dealt onto the table on load, lift when
// you hover or focus them, and the selected one rises highest with an orange edge. Filters slide the
// others off the table. WebGPU where available, WebGL 2 otherwise.
// The real frame buttons from lab.js sit invisibly on top of each print, so clicks, keyboard focus,
// screen readers and the loupe all keep working. Phones, reduced motion and Save-Data keep the flat sheet.
const table = document.getElementById('table');
const list = document.getElementById('frames');
const wide = matchMedia('(min-width: 761px)');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const saveData = navigator.connection && navigator.connection.saveData;

function hasWebGL() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

if (table && window.LAB && !reduce && !saveData && hasWebGL()) {
  let started = false;
  const maybe = () => {
    if (!wide.matches || started) return;
    started = true;
    start().catch((err) => { console.warn('3D table off:', err); off(); });
  };
  wide.addEventListener('change', maybe);
  maybe();
}

let off = () => {};

const PW = 1, PH = 0.78;               // print size in world units
const TILT = -0.36;                     // the table leans away from you

function drawCard(g, p, i, img) {
  const W = 512, H = 400;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#f4f4ef'; g.fillRect(0, 0, W, H);
  if (img) {
    g.drawImage(img, 16, 16, 480, 300);
  } else {
    g.fillStyle = '#0c0c0b'; g.fillRect(16, 16, 480, 300);
    g.strokeStyle = '#3a3a36'; g.setLineDash([8, 6]); g.lineWidth = 2; g.strokeRect(28, 28, 456, 276); g.setLineDash([]);
    g.fillStyle = '#a3a39c'; g.font = '500 20px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText((p.status || 'No public build').toUpperCase(), 256, 166);
  }
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillStyle = '#8a8a84'; g.font = '400 20px "JetBrains Mono", monospace';
  g.fillText(String(i + 1).padStart(2, '0') + 'A', 18, 358);
  g.fillStyle = '#111111'; g.font = '600 30px "Space Grotesk", sans-serif';
  let name = p.name;
  while (g.measureText(name).width > 400 && name.length > 4) name = name.slice(0, -2);
  if (name !== p.name) name = name.trimEnd() + '…';
  g.fillText(name, 82, 358);
}

function radial(alpha) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  grd.addColorStop(0, `rgba(0,0,0,${alpha})`); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return c;
}

async function start() {
  const { PROJECTS, shotSrc, matches } = window.LAB;
  await Promise.all([
    document.fonts.load('600 30px "Space Grotesk"'),
    document.fonts.load('400 20px "JetBrains Mono"'),
  ]).catch(() => {});
  const T = await import('../assets/js/three.webgpu.min.js');

  const renderer = new T.WebGPURenderer({ antialias: true, alpha: true });
  await renderer.init();
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.className = 'table-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  table.prepend(canvas);

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(22, 1, .1, 200);
  scene.add(new T.HemisphereLight(0xffffff, 0x55554f, 2.6));
  const key = new T.DirectionalLight(0xffffff, 1.2);
  key.position.set(-3, 4, 6);
  scene.add(key);

  const rig = new T.Group();
  rig.rotation.x = TILT;
  scene.add(rig);

  const shadowTex = new T.CanvasTexture(radial(.55));
  const lis = [...list.children];
  const rand = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };

  const prints = PROJECTS.map((p, i) => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 400;
    const g = c.getContext('2d');
    drawCard(g, p, i, null);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    if (p.shot) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => { drawCard(g, p, i, img); tex.needsUpdate = true; kick(); };
      img.src = shotSrc(p);
    }
    const holder = new T.Group();
    const edge = new T.Mesh(new T.PlaneGeometry(PW + .05, PH + .05), new T.MeshBasicNodeMaterial({ color: 0xff7a50, transparent: true, opacity: 0 }));
    edge.position.z = -.002;
    const mat = new T.MeshStandardNodeMaterial({ map: tex, roughness: .55, metalness: 0, transparent: true });
    const card = new T.Mesh(new T.PlaneGeometry(PW, PH), mat);
    const shadow = new T.Mesh(new T.PlaneGeometry(PW * 1.5, PH * 1.6), new T.MeshBasicNodeMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: .5 }));
    holder.add(edge, card);
    rig.add(shadow, holder);
    // Dealt in from above the table, each at its own angle.
    const from = { x: (rand(i, 1) - .5) * 2, y: 2.4 + rand(i, 2), z: 2.2, rz: (rand(i, 3) - .5) * 1.4 };
    return {
      p, i, holder, edge, card, mat, shadow, li: lis[i],
      cur: { ...from, s: 1, a: 0, sel: 0 },
      tgt: { x: 0, y: 0, z: 0, rz: (rand(i, 4) - .5) * .09, s: 1, a: 1, sel: 0 },
      wait: 120 + i * 70,
    };
  });

  let cols = 5, rows = 3, gridW = 1, gridH = 1, hover = -1, pw = 0, ph = 0;

  function layout() {
    const shown = prints.filter((o) => matches(o.p));
    const gx = .16, gy = .2;
    const k = shown.length;
    shown.forEach((o, n) => {
      const c = n % cols, r = Math.floor(n / cols);
      o.tgt.x = -gridW / 2 + PW / 2 + c * (PW + gx) + (rand(o.i, 5) - .5) * .04;
      o.tgt.y = gridH / 2 - PH / 2 - r * (PH + gy) + (rand(o.i, 6) - .5) * .04;
    });
    const sel = window.LAB.current;
    prints.forEach((o) => {
      const on = matches(o.p);
      const up = !on ? -.6 : o.i === sel ? .28 : o.i === hover ? .14 : 0;
      o.tgt.z = up;
      o.tgt.s = on && o.i === sel ? 1.06 : 1;
      o.tgt.a = on ? 1 : 0;
      o.tgt.sel = on && o.i === sel ? 1 : 0;
      if (!on) { o.tgt.y = -gridH / 2 - 1.2; }
    });
    return k;
  }

  function resize() {
    pw = Math.max(1, list.parentElement.clientWidth);
    cols = pw >= 900 ? 5 : 4;
    rows = Math.ceil(PROJECTS.length / cols);
    gridW = cols * PW + (cols - 1) * .16;
    gridH = rows * PH + (rows - 1) * .2;
    // Height that fits the tilted grid at this width, with room for lifted prints.
    const visH = gridH * Math.cos(TILT) + .5, visW = gridW + .3;
    ph = Math.round(pw * visH / visW);
    list.style.height = ph + 'px';
    renderer.setSize(pw, ph, false);
    camera.aspect = pw / ph;
    const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const d = Math.max(visH / 2 / tan, visW / 2 / tan / camera.aspect);
    camera.position.set(0, 0, d);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    layout();
    kick();
  }

  // Put each frame button over its print.
  const v = new T.Vector3();
  const corners = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]];
  function placeButtons() {
    rig.updateMatrixWorld(true);
    prints.forEach((o) => {
      if (!o.li || o.li.hidden) return;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      corners.forEach(([cx, cy]) => {
        v.set(cx * PW, cy * PH, 0).applyMatrix4(o.card.matrixWorld).project(camera);
        const x = (v.x + 1) / 2 * pw, y = (1 - v.y) / 2 * ph;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      });
      const s = o.li.style;
      s.left = x0.toFixed(1) + 'px'; s.top = y0.toFixed(1) + 'px';
      s.width = (x1 - x0).toFixed(1) + 'px'; s.height = (y1 - y0).toFixed(1) + 'px';
    });
  }

  // Pointer parallax
  const lean = { x: 0, y: 0, tx: 0, ty: 0 };
  table.addEventListener('pointermove', (e) => {
    const r = table.getBoundingClientRect();
    lean.tx = ((e.clientX - r.left) / r.width - .5) * 2;
    lean.ty = ((e.clientY - r.top) / r.height - .5) * 2;
    kick();
  });
  table.addEventListener('pointerleave', () => { lean.tx = 0; lean.ty = 0; hover = -1; layout(); kick(); });

  lis.forEach((li, i) => {
    const on = () => { hover = i; layout(); kick(); };
    const leave = () => { if (hover === i) { hover = -1; layout(); kick(); } };
    li.addEventListener('pointerenter', on);
    li.addEventListener('pointerleave', leave);
    li.addEventListener('focusin', on);
    li.addEventListener('focusout', leave);
  });
  document.addEventListener('lab:render', () => { layout(); kick(); });

  let raf = 0, last = 0, t0 = performance.now();
  const ease = (dt, k) => 1 - Math.exp(-dt * k);
  function tick(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    let moving = false;
    const a = ease(dt, 7);
    prints.forEach((o) => {
      if (now - t0 < o.wait) { moving = true; return; }
      for (const k in o.tgt) {
        const d = o.tgt[k] - o.cur[k];
        if (Math.abs(d) > 1e-4) { o.cur[k] += d * a; moving = true; } else o.cur[k] = o.tgt[k];
      }
      const c = o.cur;
      o.holder.position.set(c.x, c.y, c.z + .002 * o.i);
      o.holder.rotation.z = c.rz * (1 + c.z * 2);
      o.holder.scale.setScalar(c.s);
      o.mat.opacity = c.a;
      o.edge.material.opacity = c.sel * c.a;
      o.shadow.position.set(c.x + .04 + c.z * .25, c.y - .05 - c.z * .35, .001);
      o.shadow.rotation.z = o.holder.rotation.z;
      o.shadow.scale.setScalar(1 + c.z * 1.2);
      o.shadow.material.opacity = (.45 - Math.max(0, c.z) * .5) * c.a * Math.min(1, Math.max(0, 1.6 - c.z));
    });
    const b = ease(dt, 4);
    lean.x += (lean.tx - lean.x) * b; lean.y += (lean.ty - lean.y) * b;
    if (Math.abs(lean.tx - lean.x) + Math.abs(lean.ty - lean.y) > 1e-3) moving = true;
    rig.rotation.y = lean.x * .06;
    rig.rotation.x = TILT + lean.y * .04;
    renderer.render(scene, camera);
    placeButtons();
    raf = moving && !document.hidden ? requestAnimationFrame(tick) : 0;
  }
  function kick() {
    if (!raf && table.classList.contains('is-3d')) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }

  const ro = new ResizeObserver(() => { if (wide.matches) resize(); });
  ro.observe(list.parentElement);
  document.addEventListener('visibilitychange', kick);

  function on() { table.classList.add('is-3d'); resize(); kick(); }
  off = () => {
    table.classList.remove('is-3d');
    list.style.height = '';
    lis.forEach((li) => { li.style.left = li.style.top = li.style.width = li.style.height = ''; });
    cancelAnimationFrame(raf); raf = 0;
  };
  wide.addEventListener('change', () => (wide.matches ? on() : off()));
  on();
}
