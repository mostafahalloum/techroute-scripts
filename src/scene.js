// The route: the logo's wave as a 3D line with five stations, one bead per script.
// World units are CSS pixels, so the line always sits exactly on the page's [data-route] element,
// and flies from one place to the next when Barba changes the page.
import {
  WebGLRenderer,
  Scene,
  PerspectiveCamera,
  Mesh,
  BufferGeometry,
  BufferAttribute,
  ShaderMaterial,
  Color,
  InstancedMesh,
  SphereGeometry,
  TorusGeometry,
  MeshStandardMaterial,
  HemisphereLight,
  DirectionalLight,
  Matrix4,
  Vector3,
  Quaternion,
  LineSegments,
  LineBasicMaterial,
  Points,
  AdditiveBlending,
  DynamicDrawUsage,
} from 'three';
import gsap from 'gsap';

const COLORS = { line: '#12414E', green: '#00A86B', neon: '#00FF88', grey: '#AABEC8' };
const STOPS = [0.1, 0.3, 0.5, 0.7, 0.9];
const MAX_BEADS = 160;
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
const waveHeight = (progress) => Math.sin(6.6 * progress + 0.7) * (1 - 0.3 * progress);
const waveDepth = (progress) => Math.cos(5 * Math.PI * progress);
const CURVE_SHADER = `
  float waveHeight(float t) { return sin(6.6 * t + .7) * (1. - .3 * t); }
  float waveDepth(float t) { return cos(15.70796 * t); }`;

export function createScene(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 10, 9000);
  scene.add(new HemisphereLight('#dffcf0', '#06222c', 2.2));
  const sun = new DirectionalLight('#ffffff', 2.4);
  sun.position.set(300, 700, 900);
  scene.add(sun);

  const box = { x: 0, y: 0, width: 1, height: 1 };
  const startBox = { ...box };
  let anchor = null;
  const motion = { mix: 1, reveal: calmMotion.matches ? 1 : 0, lit: 0, crowd: 1, zoom: 0, bead: 0 }; // everything GSAP moves
  let width = 1;
  let height = 1;
  let amplitude = 1;
  let tiltX = 0;
  let tiltY = 0;
  let pointerX = 0;
  let pointerY = 0;
  let selectedStep = -1;
  let currentId = null;
  let isVisible = true;
  let isResting = false;
  const pointAt = (progress, target = new Vector3()) =>
    target.set(
      width / 2 - progress * width,
      amplitude * waveHeight(progress),
      height * 0.55 * motion.crowd * waveDepth(progress),
    );

  // main line
  const SEGMENTS = 360;
  const RING_POINTS = 10;
  const linePositions = new Float32Array((SEGMENTS + 1) * (RING_POINTS + 1) * 3);
  const lineIndices = [];
  for (let segment = 0, offset = 0; segment <= SEGMENTS; segment++)
    for (let ringPoint = 0; ringPoint <= RING_POINTS; ringPoint++) {
      linePositions[offset++] = segment / SEGMENTS;
      linePositions[offset++] = (ringPoint / RING_POINTS) * Math.PI * 2;
      linePositions[offset++] = 0;
    }
  for (let segment = 0; segment < SEGMENTS; segment++)
    for (let ringPoint = 0; ringPoint < RING_POINTS; ringPoint++) {
      const corner = segment * (RING_POINTS + 1) + ringPoint;
      const nextCorner = corner + RING_POINTS + 1;
      lineIndices.push(corner, corner + 1, nextCorner, nextCorner, corner + 1, nextCorner + 1);
    }
  const lineGeometry = new BufferGeometry();
  lineGeometry.setAttribute('position', new BufferAttribute(linePositions, 3));
  lineGeometry.setIndex(lineIndices);
  const uniforms = {
    routeWidth: { value: 1 },
    waveSize: { value: 1 },
    routeDepth: { value: 1 },
    tubeRadius: { value: 3 },
    reveal: { value: 0 },
    lit: { value: 0 },
    pulse: { value: -1 },
    line: { value: new Color(COLORS.line) },
    green: { value: new Color(COLORS.green) },
    neon: { value: new Color(COLORS.neon) },
  };
  const line = new Mesh(
    lineGeometry,
    new ShaderMaterial({
      uniforms,
      side: 2,
      vertexShader: `
        uniform float routeWidth, waveSize, routeDepth, tubeRadius;
        varying float along;
        varying vec3 surface;
        ${CURVE_SHADER}
        vec3 pointAt(float t) {
          return vec3(routeWidth * .5 - t * routeWidth, waveSize * waveHeight(t), routeDepth * waveDepth(t));
        }
        void main() {
          along = position.x;
          vec3 forward = normalize(pointAt(along + .002) - pointAt(along - .002));
          vec3 upward = normalize(cross(forward, vec3(0., 0., 1.)));
          vec3 outward = cross(upward, forward);
          surface = upward * cos(position.y) + outward * sin(position.y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pointAt(along) + surface * tubeRadius, 1.);
        }`,
      fragmentShader: `
        uniform float reveal, lit, pulse;
        uniform vec3 line, green, neon;
        varying float along;
        varying vec3 surface;
        void main() {
          if (along > reveal) discard;
          float light = .62 + .38 * clamp(dot(normalize(surface), normalize(vec3(.3, .7, .6))), -1., 1.);
          vec3 color = mix(line * 1.35, green * 1.25, smoothstep(lit + .004, lit - .004, along)) * light;
          float glow = smoothstep(.09, 0., pulse - along) * step(along, pulse);
          color = mix(color, neon, glow * .9);
          color = mix(color, neon, smoothstep(.02, 0., reveal - along) * step(reveal, .999));
          gl_FragColor = vec4(color, 1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  line.frustumCulled = false;
  scene.add(line);

  // many paths joining the one route
  const SIDE_COUNT = 14;
  const SIDE_SEGMENTS = 34;
  const sidePaths = Array.from({ length: SIDE_COUNT }, (_, index) => ({
    joinsAt: Math.min(0.99, 0.02 + index / SIDE_COUNT + ((index * 37) % 10) * 0.004),
    direction: index % 2 ? 1 : -1,
    spread: ((index * 53) % 17) / 17,
    depth: -260 - ((index * 71) % 13) * 60,
  }));
  const sidePositions = new Float32Array(SIDE_COUNT * SIDE_SEGMENTS * 6);
  const sideColors = new Float32Array(SIDE_COUNT * SIDE_SEGMENTS * 6);
  const sideGeometry = new BufferGeometry();
  const baseColor = new Color(COLORS.line);
  for (let pathIndex = 0, offset = 0; pathIndex < SIDE_COUNT; pathIndex++)
    for (let segment = 0; segment < SIDE_SEGMENTS; segment++)
      for (const end of [0, 1]) {
        const strength = (segment + end) / SIDE_SEGMENTS;
        for (const channel of ['r', 'g', 'b']) sideColors[offset++] = baseColor[channel] * strength * 0.95;
      }
  sideGeometry.setAttribute('position', new BufferAttribute(sidePositions, 3).setUsage(DynamicDrawUsage));
  sideGeometry.setAttribute('color', new BufferAttribute(sideColors, 3));
  const sideMaterial = new LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const sideLines = new LineSegments(sideGeometry, sideMaterial);
  sideLines.frustumCulled = false;
  scene.add(sideLines);

  // stations with a pin down to their name
  const ringGeometry = new TorusGeometry(1, 0.13, 10, 48);
  const stations = STOPS.map(() => {
    const station = new Mesh(
      ringGeometry,
      new MeshStandardMaterial({ color: COLORS.line, roughness: 0.35, metalness: 0.25 }),
    );
    station.userData = { radius: 1, goalRadius: 14 };
    scene.add(station);
    return station;
  });
  const pinGeometry = new BufferGeometry();
  pinGeometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(30), 3).setUsage(DynamicDrawUsage),
  );
  const pins = new LineSegments(
    pinGeometry,
    new LineBasicMaterial({ color: COLORS.line, transparent: true }),
  );
  pins.frustumCulled = false;
  scene.add(pins);

  // beads
  const beadMesh = new InstancedMesh(
    new SphereGeometry(1, 20, 14),
    new MeshStandardMaterial({ roughness: 0.3, metalness: 0.05 }),
    MAX_BEADS,
  );
  beadMesh.frustumCulled = false;
  scene.add(beadMesh);
  beadMesh.setColorAt(0, new Color('#fff'));
  const beadsById = new Map();
  const matrix = new Matrix4();
  const noRotation = new Quaternion();
  const point = new Vector3();
  const sidePoint = new Vector3();
  const color = new Color();
  const STEP_COLORS = [COLORS.grey, '#ffffff', '#7fe3bd', COLORS.green, COLORS.neon].map(
    (hexColor) => new Color(hexColor),
  );

  // celebration
  const SPARK_COUNT = 110;
  const sparkGeometry = new BufferGeometry();
  const sparkPositions = new Float32Array(SPARK_COUNT * 3);
  const sparkDirections = Array.from({ length: SPARK_COUNT }, () =>
    new Vector3().randomDirection().multiplyScalar(0.35 + Math.random()),
  );
  const burst = { amount: 1, center: new Vector3() };
  sparkGeometry.setAttribute('position', new BufferAttribute(sparkPositions, 3).setUsage(DynamicDrawUsage));
  const sparkMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { opacity: { value: 0 }, pixelRatio: { value: 1 }, sparkColor: uniforms.neon },
    vertexShader: `
      uniform float pixelRatio;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        gl_PointSize = 5. * pixelRatio;
      }`,
    fragmentShader: `
      uniform float opacity;
      uniform vec3 sparkColor;
      void main() {
        if (length(gl_PointCoord - .5) > .5) discard;
        gl_FragColor = vec4(sparkColor, opacity);
      }`,
  });
  const sparks = new Points(sparkGeometry, sparkMaterial);
  sparks.frustumCulled = false;
  sparks.visible = false;
  scene.add(sparks);

  let viewWidth = 0;
  let viewHeight = 0;
  function resize() {
    viewWidth = canvas.clientWidth;
    viewHeight = canvas.clientHeight;
    const pixelRatio = Math.min(devicePixelRatio, 1.75);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(viewWidth, viewHeight, false);
    sparkMaterial.uniforms.pixelRatio.value = pixelRatio;
    camera.aspect = viewWidth / viewHeight;
    camera.position.z = viewHeight / 2 / Math.tan(Math.PI / 12);
    camera.updateProjectionMatrix();
  }
  resize();
  new ResizeObserver(resize).observe(canvas);
  addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'mouse') {
        pointerX = event.clientX / viewWidth - 0.5;
        pointerY = event.clientY / viewHeight - 0.5;
      }
    },
    { passive: true },
  );
  document.addEventListener('visibilitychange', () => {
    isVisible = !document.hidden;
  });

  const beadRadius = () => (width < 640 ? 5 : 7);
  // Runs on every screen refresh.
  function frame(time) {
    if (!isVisible) return;
    if (anchor?.isConnected) {
      const rect = anchor.getBoundingClientRect();
      const mix = motion.mix;
      for (const [key, target] of [
        ['x', rect.x + rect.width / 2],
        ['y', rect.y + rect.height / 2],
        ['width', rect.width],
        ['height', rect.height],
      ])
        box[key] = startBox[key] + (target - startBox[key]) * mix;
    }
    // Nothing of the route on screen (scrolled past, or a page without it): draw one empty frame, then rest.
    if (box.y + box.height < -120 || !anchor) {
      if (!isResting) {
        isResting = true;
        renderer.clear();
      }
      return;
    }
    isResting = false;
    width = box.width;
    height = box.height;
    amplitude = Math.min(height * 0.2, 110);
    tiltX += (pointerX - tiltX) * 0.05;
    tiltY += (pointerY - tiltY) * 0.05;
    scene.position.set(box.x - viewWidth / 2, viewHeight / 2 - box.y + height * 0.06, 0);
    scene.rotation.set(
      calmMotion.matches ? 0 : tiltY * 0.12 * motion.crowd,
      calmMotion.matches ? 0 : tiltX * 0.16 * motion.crowd,
      0,
    );
    uniforms.routeWidth.value = width;
    uniforms.waveSize.value = amplitude;
    uniforms.routeDepth.value = height * 0.55 * motion.crowd;
    uniforms.tubeRadius.value = width < 640 ? 2 : 3;
    uniforms.reveal.value = motion.reveal * 1.001;
    uniforms.lit.value = motion.lit;
    uniforms.pulse.value = calmMotion.matches ? -1 : (time * 0.16) % 1.7;

    for (let pathIndex = 0, offset = 0; pathIndex < SIDE_COUNT; pathIndex++) {
      const path = sidePaths[pathIndex];
      const joint = pointAt(path.joinsAt + 0.06, point);
      const startX = joint.x + width * (0.22 + path.spread * 0.3);
      const startY = path.direction * (height * (0.55 + path.spread * 0.5));
      const startZ = path.depth;
      const addPoint = (progress) => {
        const eased = progress * progress * (3 - 2 * progress);
        sidePoint.set(
          startX + (joint.x - startX) * progress,
          startY + (joint.y - startY) * eased,
          startZ + (joint.z - startZ) * eased,
        );
        sidePositions[offset++] = sidePoint.x;
        sidePositions[offset++] = sidePoint.y;
        sidePositions[offset++] = sidePoint.z;
      };
      const drawnPart = Math.min(1, motion.reveal * 1.4);
      for (let segment = 0; segment < SIDE_SEGMENTS; segment++) {
        addPoint((segment / SIDE_SEGMENTS) * drawnPart);
        addPoint(((segment + 1) / SIDE_SEGMENTS) * drawnPart);
      }
    }
    sideGeometry.attributes.position.needsUpdate = true;
    sideMaterial.opacity = motion.crowd;
    sideLines.visible = motion.crowd > 0.01;

    const pinPositions = pinGeometry.attributes.position;
    pins.material.opacity = 0.9;
    STOPS.forEach((stop, index) => {
      const station = stations[index];
      const shown = Math.min(1, Math.max(0, (motion.reveal - stop) * 12));
      pointAt(stop, station.position);
      const goalRadius =
        (motion.crowd > 0.5 ? station.userData.goalRadius : 9) * (selectedStep === index ? 1.18 : 1);
      station.userData.radius += (goalRadius - station.userData.radius) * 0.14;
      station.scale.setScalar(Math.max(0.001, station.userData.radius * shown));
      station.rotation.y = calmMotion.matches ? 0 : Math.sin(time * 0.7 + index) * 0.3 * motion.crowd;
      const isLit = motion.crowd > 0.5 ? station.userData.scriptCount > 0 : stop <= motion.lit + 0.01;
      color.set(selectedStep === index ? COLORS.neon : isLit ? COLORS.green : COLORS.line);
      station.material.color.lerp(color, 0.15);
      pinPositions.setXYZ(index * 2, station.position.x, station.position.y - station.scale.x, 0);
      pinPositions.setXYZ(
        index * 2 + 1,
        station.position.x,
        shown ? -height * 0.56 + 58 : station.position.y - station.scale.x,
        0,
      );
    });
    pins.visible = motion.crowd > 0.3;
    pins.material.opacity = Math.max(0, motion.crowd * 2 - 1);
    pinPositions.needsUpdate = true;

    let beadCount = 0;
    const baseRadius = beadRadius();
    for (const bead of beadsById.values()) {
      if (beadCount >= MAX_BEADS) break;
      const isCurrent = bead.id === currentId;
      const shown = Math.min(1, Math.max(0, (motion.reveal - bead.position) * 10));
      const emphasis = isCurrent
        ? 1
        : motion.crowd * (selectedStep < 0 || selectedStep === bead.step ? 1 : 0.55);
      pointAt(isCurrent && motion.crowd < 0.5 ? motion.bead : bead.position, bead.point);
      const spread = isCurrent ? motion.crowd : 1;
      bead.point.x += Math.cos(bead.angle) * bead.distance * baseRadius * spread;
      bead.point.y += Math.sin(bead.angle) * bead.distance * baseRadius * spread + bead.hop;
      bead.point.z += baseRadius * 1.5;
      const radius =
        (isCurrent ? baseRadius + (1 - motion.crowd) * 3.5 : baseRadius) *
        (bead.hovered ? 1.5 : 1) *
        emphasis *
        shown *
        bead.scale;
      beadMesh.setMatrixAt(
        beadCount,
        matrix.compose(bead.point, noRotation, point.setScalar(Math.max(radius, 0.001))),
      );
      beadMesh.setColorAt(
        beadCount,
        isCurrent && motion.crowd < 0.5 ? STEP_COLORS[4] : STEP_COLORS[bead.step],
      );
      beadCount++;
    }
    beadMesh.count = beadCount;
    beadMesh.instanceMatrix.needsUpdate = true;
    if (beadMesh.instanceColor) beadMesh.instanceColor.needsUpdate = true;

    if (burst.amount < 1) {
      const eased = 1 - (1 - burst.amount) ** 3;
      sparkDirections.forEach((direction, index) => {
        sparkPositions[index * 3] = burst.center.x + direction.x * eased * 190;
        sparkPositions[index * 3 + 1] = burst.center.y + direction.y * eased * 150 - burst.amount ** 2 * 70;
        sparkPositions[index * 3 + 2] = burst.center.z + direction.z * eased * 160;
      });
      sparkGeometry.attributes.position.needsUpdate = true;
      sparkMaterial.uniforms.opacity.value = 1 - burst.amount;
      sparks.visible = true;
    } else sparks.visible = false;
    renderer.render(scene, camera);
  }
  gsap.ticker.add(frame);

  // Arranges the beads around their stations.
  function layout() {
    const counts = [0, 0, 0, 0, 0];
    for (const bead of beadsById.values()) {
      const pileIndex = counts[bead.step]++;
      bead.distance = pileIndex ? 2.15 * Math.sqrt(pileIndex) : 0;
      bead.angle = pileIndex * 2.39996;
      bead.fits = pileIndex > 34 ? 0 : 1;
      bead.scale = Math.min(bead.scale, bead.fits);
      if (bead.fits && bead.scale === 0 && !bead.born)
        gsap.to(bead, { scale: 1, duration: 0.5, ease: 'back.out(2)' });
      bead.born = false;
    }
    stations.forEach((station, index) => {
      station.userData.scriptCount = counts[index];
      station.userData.goalRadius = Math.max(
        width < 640 ? 11 : 15,
        counts[index] > 1 ? (2.15 * Math.sqrt(Math.min(counts[index], 35) - 1) + 2) * beadRadius() : 0,
      );
    });
  }
  const animateRoute = (changes, seconds = 0.9) =>
    gsap.to(motion, {
      duration: calmMotion.matches ? 0 : seconds,
      ease: 'power3.inOut',
      overwrite: 'auto',
      ...changes,
    });
  return {
    // The page changed: fly to its anchor. crowd = the full map, otherwise one script's own line.
    place(element, { crowd, id, jump }) {
      Object.assign(startBox, box);
      anchor = element;
      motion.mix = jump ? 1 : 0;
      currentId = id || null;
      selectedStep = -1;
      const bead = id && beadsById.get(id);
      if (crowd) animateRoute({ mix: 1, crowd: 1, lit: 0, ...(jump && { duration: 0 }) });
      else {
        if (bead) motion.bead = bead.position;
        animateRoute({ mix: 1, crowd: 0, lit: motion.bead, ...(jump && { duration: 0 }) });
      }
      setTimeout(layout, 950);
    },
    reveal: (seconds) =>
      gsap.fromTo(
        motion,
        { reveal: 0 },
        { reveal: 1, duration: calmMotion.matches ? 0 : seconds, ease: 'power2.inOut' },
      ),
    beads(list) {
      const seenIds = new Set();
      for (const { id, step: stepIndex } of list) {
        seenIds.add(id);
        let bead = beadsById.get(id);
        if (!bead) {
          beadsById.set(
            id,
            (bead = {
              id,
              step: stepIndex,
              position: STOPS[stepIndex],
              angle: 0,
              distance: 0,
              hop: 0,
              scale: 0,
              point: new Vector3(),
            }),
          );
          if (id === currentId) {
            motion.bead = bead.position;
            motion.lit = bead.position;
          }
        } else if (bead.step !== stepIndex) {
          bead.step = stepIndex;
          gsap.to(bead, {
            position: STOPS[stepIndex],
            duration: calmMotion.matches ? 0 : 0.9,
            ease: 'power2.inOut',
          });
          gsap.fromTo(
            bead,
            { hop: 0 },
            { hop: 16, duration: 0.45, ease: 'power2.out', yoyo: true, repeat: 1 },
          );
          if (id === currentId) animateRoute({ bead: STOPS[stepIndex], lit: STOPS[stepIndex] });
          if (stepIndex === 4 && !calmMotion.matches)
            gsap.delayedCall(0.85, () => {
              pointAt(STOPS[4], burst.center);
              gsap.fromTo(burst, { amount: 0 }, { amount: 1, duration: 1.5, ease: 'none' });
            });
        }
      }
      for (const id of beadsById.keys()) if (!seenIds.has(id)) beadsById.delete(id);
      layout();
    },
    select(stepIndex) {
      selectedStep = stepIndex;
    },
    progress(progress) {
      motion.bead = motion.lit = 0.02 + progress * 0.96;
    },
    near(x, y) {
      let nearest = null;
      let nearestDistance = 24;
      for (const bead of beadsById.values()) {
        bead.hovered = false;
        if (!bead.scale) continue;
        point.copy(bead.point).applyMatrix4(scene.matrixWorld).project(camera);
        const distance = Math.hypot(
          ((point.x + 1) / 2) * viewWidth - x,
          ((1 - point.y) / 2) * viewHeight - y,
        );
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = bead;
          nearest.screenX = ((point.x + 1) / 2) * viewWidth;
          nearest.screenY = ((1 - point.y) / 2) * viewHeight;
        }
      }
      if (nearest) nearest.hovered = true;
      return nearest;
    },
  };
}
