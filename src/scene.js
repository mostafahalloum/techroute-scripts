// The route: the logo's wave as a 3D line with five stations, one bead per script.
// World units are CSS pixels, so the line always sits exactly on the page's [data-route] element,
// and flies from one place to the next when Barba changes the page.
import { WebGLRenderer, Scene, PerspectiveCamera, Mesh, BufferGeometry, BufferAttribute, ShaderMaterial, Color, InstancedMesh, SphereGeometry, TorusGeometry,
  MeshStandardMaterial, HemisphereLight, DirectionalLight, Matrix4, Vector3, Quaternion, LineSegments, LineBasicMaterial, Points, AdditiveBlending, DynamicDrawUsage } from 'three';
import gsap from 'gsap';

const C = { line: '#12414E', green: '#00A86B', neon: '#00FF88', grey: '#AABEC8' };
const STOPS = [.1, .3, .5, .7, .9], MAX = 160, calm = matchMedia('(prefers-reduced-motion: reduce)');
const f = t => Math.sin(6.6 * t + .7) * (1 - .3 * t), g = t => Math.cos(5 * Math.PI * t);
const CURVE = 'float f(float t){return sin(6.6*t+.7)*(1.-.3*t);} float g(float t){return cos(15.70796*t);}';

export function createScene(canvas) {
  const gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  const scene = new Scene(), cam = new PerspectiveCamera(30, 1, 10, 9000);
  scene.add(new HemisphereLight('#dffcf0', '#06222c', 2.2));
  const sun = new DirectionalLight('#ffffff', 2.4); sun.position.set(300, 700, 900); scene.add(sun);

  const box = { x: 0, y: 0, w: 1, h: 1 }, from = { ...box }; let anchor = null;
  const s = { mix: 1, reveal: calm.matches ? 1 : 0, lit: 0, crowd: 1, zoom: 0, bead: 0 };      // everything GSAP moves
  let W = 1, H = 1, amp = 1, px = 0, py = 0, tx = 0, ty = 0, sel = -1, cur = null, live = true, idle = false;
  const P = (t, o = new Vector3()) => o.set(W / 2 - t * W, amp * f(t), H * .55 * s.crowd * g(t));

  // main line
  const SEG = 360, RING = 10, pos = new Float32Array((SEG + 1) * (RING + 1) * 3), idx = [];
  for (let i = 0, k = 0; i <= SEG; i++) for (let j = 0; j <= RING; j++) { pos[k++] = i / SEG; pos[k++] = j / RING * Math.PI * 2; pos[k++] = 0; }
  for (let i = 0; i < SEG; i++) for (let j = 0; j < RING; j++) { const a = i * (RING + 1) + j, b = a + RING + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const lineGeo = new BufferGeometry(); lineGeo.setAttribute('position', new BufferAttribute(pos, 3)); lineGeo.setIndex(idx);
  const U = { W: { value: 1 }, A: { value: 1 }, D: { value: 1 }, R: { value: 3 }, reveal: { value: 0 }, lit: { value: 0 }, pulse: { value: -1 }, line: { value: new Color(C.line) }, green: { value: new Color(C.green) }, neon: { value: new Color(C.neon) } };
  const line = new Mesh(lineGeo, new ShaderMaterial({ uniforms: U, side: 2,
    vertexShader: `uniform float W,A,D,R; varying float t; varying vec3 n; ${CURVE}
      vec3 p(float t){return vec3(W*.5-t*W, A*f(t), D*g(t));}
      void main(){ t=position.x; vec3 T=normalize(p(t+.002)-p(t-.002)), B=normalize(cross(T,vec3(0.,0.,1.))), N=cross(B,T);
        n=B*cos(position.y)+N*sin(position.y); gl_Position=projectionMatrix*modelViewMatrix*vec4(p(t)+n*R,1.); }`,
    fragmentShader: `uniform float reveal,lit,pulse; uniform vec3 line,green,neon; varying float t; varying vec3 n;
      void main(){ if(t>reveal) discard; float l=.62+.38*clamp(dot(normalize(n),normalize(vec3(.3,.7,.6))),-1.,1.);
        vec3 c=mix(line*1.35,green*1.25,smoothstep(lit+.004,lit-.004,t))*l;
        float q=smoothstep(.09,0.,pulse-t)*step(t,pulse); c=mix(c,neon,q*.9); c=mix(c,neon,smoothstep(.02,0.,reveal-t)*step(reveal,.999));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }` }));
  line.frustumCulled = false; scene.add(line);

  // many paths joining the one route
  const N = 14, K = 34, side = Array.from({ length: N }, (_, i) => ({ t0: Math.min(.99, .02 + i / N + (i * 37 % 10) * .004), up: i % 2 ? 1 : -1, r: (i * 53 % 17) / 17, z: -260 - (i * 71 % 13) * 60 }));
  const sPos = new Float32Array(N * K * 6), sCol = new Float32Array(N * K * 6), sGeo = new BufferGeometry();
  const base = new Color(C.line);
  for (let i = 0, k = 0; i < N; i++) for (let j = 0; j < K; j++) for (const e of [0, 1]) { const a = (j + e) / K; for (const c of ['r', 'g', 'b']) sCol[k++] = base[c] * a * .95; }
  sGeo.setAttribute('position', new BufferAttribute(sPos, 3).setUsage(DynamicDrawUsage)); sGeo.setAttribute('color', new BufferAttribute(sCol, 3));
  const sideMat = new LineBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false }), sides = new LineSegments(sGeo, sideMat);
  sides.frustumCulled = false; scene.add(sides);

  // stations with a pin down to their name
  const ring = new TorusGeometry(1, .13, 10, 48), rings = STOPS.map(() => { const m = new Mesh(ring, new MeshStandardMaterial({ color: C.line, roughness: .35, metalness: .25 })); m.userData = { r: 1, goal: 14 }; scene.add(m); return m; });
  const pinGeo = new BufferGeometry(); pinGeo.setAttribute('position', new BufferAttribute(new Float32Array(30), 3).setUsage(DynamicDrawUsage));
  const pins = new LineSegments(pinGeo, new LineBasicMaterial({ color: C.line, transparent: true })); pins.frustumCulled = false; scene.add(pins);

  // beads
  const beads = new InstancedMesh(new SphereGeometry(1, 20, 14), new MeshStandardMaterial({ roughness: .3, metalness: .05 }), MAX); beads.frustumCulled = false; scene.add(beads);
  beads.setColorAt(0, new Color('#fff'));
  const all = new Map(), m4 = new Matrix4(), q0 = new Quaternion(), v = new Vector3(), v2 = new Vector3(), col = new Color();
  const TINT = [C.grey, '#ffffff', '#7fe3bd', C.green, C.neon].map(c => new Color(c));

  // celebration
  const BN = 110, bGeo = new BufferGeometry(), bPos = new Float32Array(BN * 3), bDir = Array.from({ length: BN }, () => new Vector3().randomDirection().multiplyScalar(.35 + Math.random())), burst = { k: 1, at: new Vector3() };
  bGeo.setAttribute('position', new BufferAttribute(bPos, 3).setUsage(DynamicDrawUsage));
  const bMat = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { o: { value: 0 }, r: { value: 1 }, c: U.neon },
    vertexShader: 'uniform float r; void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=5.*r;}', fragmentShader: 'uniform float o; uniform vec3 c; void main(){float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(c,o);}' });
  const sparks = new Points(bGeo, bMat); sparks.frustumCulled = false; sparks.visible = false; scene.add(sparks);

  let vw = 0, vh = 0;
  function size() {
    vw = canvas.clientWidth; vh = canvas.clientHeight; const r = Math.min(devicePixelRatio, 1.75);
    gl.setPixelRatio(r); gl.setSize(vw, vh, false); bMat.uniforms.r.value = r;
    cam.aspect = vw / vh; cam.position.z = vh / 2 / Math.tan(Math.PI / 12); cam.updateProjectionMatrix();
  }
  size(); new ResizeObserver(size).observe(canvas);
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { tx = e.clientX / vw - .5; ty = e.clientY / vh - .5; } }, { passive: true });
  document.addEventListener('visibilitychange', () => { live = !document.hidden; });

  const beadR = () => W < 640 ? 5 : 7;
  function frame(time) {
    if (!live) return;
    if (anchor?.isConnected) { const r = anchor.getBoundingClientRect(), k = s.mix; for (const [a, b] of [['x', r.x + r.width / 2], ['y', r.y + r.height / 2], ['w', r.width], ['h', r.height]]) box[a] = from[a] + (b - from[a]) * k; }
    // Nothing of the route on screen (scrolled past, or a page without it): draw one empty frame, then rest.
    if (box.y + box.h < -120 || !anchor) { if (!idle) { idle = true; gl.clear(); } return; }
    idle = false;
    W = box.w; H = box.h; amp = Math.min(H * .2, 110);
    px += (tx - px) * .05; py += (ty - py) * .05;
    scene.position.set(box.x - vw / 2, vh / 2 - box.y + H * .06, 0);
    scene.rotation.set(calm.matches ? 0 : py * .12 * s.crowd, calm.matches ? 0 : px * .16 * s.crowd, 0);
    U.W.value = W; U.A.value = amp; U.D.value = H * .55 * s.crowd; U.R.value = W < 640 ? 2 : 3; U.reveal.value = s.reveal * 1.001; U.lit.value = s.lit;
    U.pulse.value = calm.matches ? -1 : (time * .16 % 1.7);

    for (let i = 0, k = 0; i < N; i++) {
      const c = side[i], a = P(c.t0 + .06, v), sx = a.x + W * (.22 + c.r * .3), sy = c.up * (H * (.55 + c.r * .5)), sz = c.z;
      const at = u => { const e = u * u * (3 - 2 * u); v2.set(sx + (a.x - sx) * u, sy + (a.y - sy) * e, sz + (a.z - sz) * e); sPos[k++] = v2.x; sPos[k++] = v2.y; sPos[k++] = v2.z; };
      const top = Math.min(1, s.reveal * 1.4); for (let j = 0; j < K; j++) { at(j / K * top); at((j + 1) / K * top); }
    }
    sGeo.attributes.position.needsUpdate = true; sideMat.opacity = s.crowd; sides.visible = s.crowd > .01;

    const pp = pinGeo.attributes.position; pins.material.opacity = .9;
    STOPS.forEach((t, i) => {
      const r = rings[i], on = Math.min(1, Math.max(0, (s.reveal - t) * 12)); P(t, r.position);
      const goal = (s.crowd > .5 ? r.userData.goal : 9) * (sel === i ? 1.18 : 1); r.userData.r += (goal - r.userData.r) * .14;
      r.scale.setScalar(Math.max(.001, r.userData.r * on)); r.rotation.y = calm.matches ? 0 : Math.sin(time * .7 + i) * .3 * s.crowd;
      const lit = s.crowd > .5 ? r.userData.n > 0 : t <= s.lit + .01; col.set(sel === i ? C.neon : lit ? C.green : C.line); r.material.color.lerp(col, .15);
      pp.setXYZ(i * 2, r.position.x, r.position.y - r.scale.x, 0); pp.setXYZ(i * 2 + 1, r.position.x, on ? -H * .56 + 58 : r.position.y - r.scale.x, 0);
    });
    pins.visible = s.crowd > .3; pins.material.opacity = Math.max(0, s.crowd * 2 - 1); pp.needsUpdate = true;

    let n = 0; const R = beadR();
    for (const b of all.values()) {
      if (n >= MAX) break;
      const me = b.id === cur, on = Math.min(1, Math.max(0, (s.reveal - b.t) * 10)), show = me ? 1 : s.crowd * (sel < 0 || sel === b.st ? 1 : .55);
      P(me && s.crowd < .5 ? s.bead : b.t, b.p); const spread = me ? s.crowd : 1;
      b.p.x += Math.cos(b.a) * b.d * R * spread; b.p.y += Math.sin(b.a) * b.d * R * spread + b.hop; b.p.z += R * 1.5;
      const r = (me ? R + (1 - s.crowd) * 3.5 : R) * (b.hot ? 1.5 : 1) * show * on * b.s;
      beads.setMatrixAt(n, m4.compose(b.p, q0, v.setScalar(Math.max(r, .001)))); beads.setColorAt(n, me && s.crowd < .5 ? TINT[4] : TINT[b.st]); n++;
    }
    beads.count = n; beads.instanceMatrix.needsUpdate = true; if (beads.instanceColor) beads.instanceColor.needsUpdate = true;

    if (burst.k < 1) {
      const e = 1 - (1 - burst.k) ** 3; bDir.forEach((d, i) => { bPos[i * 3] = burst.at.x + d.x * e * 190; bPos[i * 3 + 1] = burst.at.y + d.y * e * 150 - burst.k ** 2 * 70; bPos[i * 3 + 2] = burst.at.z + d.z * e * 160; });
      bGeo.attributes.position.needsUpdate = true; bMat.uniforms.o.value = 1 - burst.k; sparks.visible = true;
    } else sparks.visible = false;
    gl.render(scene, cam);
  }
  gsap.ticker.add(frame);

  function layout() {
    const n = [0, 0, 0, 0, 0];
    for (const b of all.values()) { const k = n[b.st]++; b.d = k ? 2.15 * Math.sqrt(k) : 0; b.a = k * 2.39996; b.big = k > 34 ? 0 : 1; b.s = Math.min(b.s, b.big); if (b.big && b.s === 0 && !b.born) gsap.to(b, { s: 1, duration: .5, ease: 'back.out(2)' }); b.born = false; }
    rings.forEach((r, i) => { r.userData.n = n[i]; r.userData.goal = Math.max(W < 640 ? 11 : 15, n[i] > 1 ? (2.15 * Math.sqrt(Math.min(n[i], 35) - 1) + 2) * beadR() : 0); });
  }
  const T = (vars, d = .9) => gsap.to(s, { duration: calm.matches ? 0 : d, ease: 'power3.inOut', overwrite: 'auto', ...vars });
  return {
    // The page changed: fly to its anchor. crowd = the full map, otherwise one script's own line.
    place(el, { crowd, id, jump }) {
      Object.assign(from, box); anchor = el; s.mix = jump ? 1 : 0; cur = id || null; sel = -1;
      const b = id && all.get(id); if (crowd) T({ mix: 1, crowd: 1, lit: 0, ...(jump && { duration: 0 }) }); else { if (b) s.bead = b.t; T({ mix: 1, crowd: 0, lit: s.bead, ...(jump && { duration: 0 }) }); }
      setTimeout(layout, 950);
    },
    reveal: d => gsap.fromTo(s, { reveal: 0 }, { reveal: 1, duration: calm.matches ? 0 : d, ease: 'power2.inOut' }),
    beads(list) {
      const seen = new Set();
      for (const { id, st } of list) {
        seen.add(id); let b = all.get(id);
        if (!b) { all.set(id, b = { id, st, t: STOPS[st], a: 0, d: 0, hop: 0, s: 0, p: new Vector3() }); if (id === cur) { s.bead = b.t; s.lit = b.t; } }
        else if (b.st !== st) {
          b.st = st; gsap.to(b, { t: STOPS[st], duration: calm.matches ? 0 : .9, ease: 'power2.inOut' });
          gsap.fromTo(b, { hop: 0 }, { hop: 16, duration: .45, ease: 'power2.out', yoyo: true, repeat: 1 });
          if (id === cur) T({ bead: STOPS[st], lit: STOPS[st] });
          if (st === 4 && !calm.matches) gsap.delayedCall(.85, () => { P(STOPS[4], burst.at); gsap.fromTo(burst, { k: 0 }, { k: 1, duration: 1.5, ease: 'none' }); });
        }
      }
      for (const id of all.keys()) if (!seen.has(id)) all.delete(id);
      layout();
    },
    select(i) { sel = i; },
    progress(t) { s.bead = s.lit = .02 + t * .96; },
    near(x, y) { let best = null, d = 24; for (const b of all.values()) { b.hot = false; if (!b.s) continue; v.copy(b.p).applyMatrix4(scene.matrixWorld).project(cam); const k = Math.hypot((v.x + 1) / 2 * vw - x, (1 - v.y) / 2 * vh - y); if (k < d) { d = k; best = b; best.sx = (v.x + 1) / 2 * vw; best.sy = (1 - v.y) / 2 * vh; } } if (best) best.hot = true; return best; },
  };
}
