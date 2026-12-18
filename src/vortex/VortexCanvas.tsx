import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ToolSpec } from '../data/tools';
import { drawCardCanvas, loadCardFonts } from './cardArt';
import {
  BG_FRAGMENT_SHADER,
  BG_VERTEX_SHADER,
  CARD_FRAGMENT_SHADER,
  CARD_VERTEX_SHADER,
} from './shaders';
import {
  clamp,
  computeCardPose,
  easeInOutCubic,
  easeOutQuart,
  mod,
  selectRig,
} from './spiralMath';

export interface HoverPayload {
  index: number;
  clientX: number;
  clientY: number;
}

interface VortexCanvasProps {
  tools: ToolSpec[];
  targetProgress: number;
  theme: 'dark' | 'light';
  openIndex: number | null;
  reducedMotion: boolean;
  slotRef: React.RefObject<HTMLDivElement | null>;
  stageRef: React.RefObject<HTMLDivElement | null>;
  onDispTick: (disp: number) => void;
  onActiveIndexChange: (index: number) => void;
  onHoverChange: (hover: HoverPayload | null) => void;
  onCardClick: (index: number) => void;
  onSwipeStep?: (direction: -1 | 1) => void;
  onWebglUnavailable: () => void;
}

const DARK_STAGE = new THREE.Color('#0d0809');
const LIGHT_STAGE = new THREE.Color('#f5f3f2');
const DARK_LIT = new THREE.Vector3(1, 0.96, 0.95);
const LIGHT_LIT = new THREE.Vector3(1, 1, 1);

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function bendCardGeometry(geom: THREE.PlaneGeometry, baseX: Float32Array, k: number) {
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const norm = geom.attributes.normal as THREE.BufferAttribute;
  const count = pos.count;
  if (Math.abs(k) < 1e-4) {
    for (let i = 0; i < count; i++) {
      pos.setX(i, baseX[i]);
      pos.setZ(i, 0);
      norm.setXYZ(i, 0, 0, 1);
    }
  } else {
    const invK = 1 / k;
    for (let i = 0; i < count; i++) {
      const x = baseX[i];
      const angle = x * k;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      pos.setX(i, sinA * invK);
      pos.setZ(i, (1 - cosA) * invK);
      norm.setXYZ(i, -sinA, 0, cosA);
    }
  }
  pos.needsUpdate = true;
  norm.needsUpdate = true;
}

export function VortexCanvas(props: VortexCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const targetRef = useRef(props.targetProgress);
  const themeRef = useRef(props.theme);
  const openIndexRef = useRef(props.openIndex);
  const reducedRef = useRef(props.reducedMotion);
  const callbacksRef = useRef({
    onDispTick: props.onDispTick,
    onActiveIndexChange: props.onActiveIndexChange,
    onHoverChange: props.onHoverChange,
    onCardClick: props.onCardClick,
    onSwipeStep: props.onSwipeStep,
    onWebglUnavailable: props.onWebglUnavailable,
  });

  targetRef.current = props.targetProgress;
  themeRef.current = props.theme;
  openIndexRef.current = props.openIndex;
  reducedRef.current = props.reducedMotion;
  callbacksRef.current = {
    onDispTick: props.onDispTick,
    onActiveIndexChange: props.onActiveIndexChange,
    onHoverChange: props.onHoverChange,
    onCardClick: props.onCardClick,
    onSwipeStep: props.onSwipeStep,
    onWebglUnavailable: props.onWebglUnavailable,
  };

  useEffect(() => {
    const mountEl = mountRef.current;
    const stageEl = props.stageRef.current;
    if (!mountEl || !stageEl) return;
    const stage: HTMLDivElement = stageEl;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      callbacksRef.current.onWebglUnavailable();
      return;
    }

    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setClearColor(themeRef.current === 'light' ? LIGHT_STAGE : DARK_STAGE, 1);

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    mountEl.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 120);
    camera.position.set(0, 0, 0);

    // Background full-screen triangle
    const bgGeo = new THREE.BufferGeometry();
    bgGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)
    );
    const bgUniforms = {
      uResolution: { value: new THREE.Vector2(1, 1) },
      uCorePixel: { value: new THREE.Vector2(0.5, 0.5) },
      uStage: { value: (themeRef.current === 'light' ? LIGHT_STAGE : DARK_STAGE).clone() },
      uAccent: { value: new THREE.Color(props.tools[0].color) },
      uSpin: { value: 0 },
      uDisp: { value: 0 },
      uTravel: { value: 0 },
      uOpen: { value: 0 },
      uTime: { value: 0 },
      uLightMode: { value: themeRef.current === 'light' ? 1 : 0 },
    };
    const bgMat = new THREE.ShaderMaterial({
      uniforms: bgUniforms,
      vertexShader: BG_VERTEX_SHADER,
      fragmentShader: BG_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
    });
    const bgMesh = new THREE.Mesh(bgGeo, bgMat);
    bgMesh.renderOrder = -10;
    bgMesh.frustumCulled = false;
    scene.add(bgMesh);

    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const placeholderTex = new THREE.DataTexture(new Uint8Array([20, 17, 18, 255]), 1, 1);
    placeholderTex.colorSpace = THREE.NoColorSpace;
    placeholderTex.needsUpdate = true;

    const priorityIndices = new Set<number>([0, 1, 2, props.tools.length - 1]);
    if (openIndexRef.current !== null && openIndexRef.current >= 0 && openIndexRef.current < props.tools.length) {
      priorityIndices.add(openIndexRef.current);
    }

    const configureCardTexture = (canvasEl: HTMLCanvasElement) => {
      const tex = new THREE.CanvasTexture(canvasEl);
      tex.colorSpace = THREE.NoColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = maxAniso;
      tex.needsUpdate = true;
      return tex;
    };

    const cardEntries = props.tools.map((tool, index) => {
      const geo = new THREE.PlaneGeometry(2.5, 1.5625, 40, 1);
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const baseX = new Float32Array(posAttr.count);
      for (let i = 0; i < posAttr.count; i++) {
        baseX[i] = posAttr.getX(i);
      }

      const artCanvas = document.createElement('canvas');
      const isPriority = priorityIndices.has(index);
      let texture: THREE.CanvasTexture | null = null;
      if (isPriority) {
        drawCardCanvas(artCanvas, tool);
        texture = configureCardTexture(artCanvas);
      }

      const cardCol = new THREE.Color(tool.color);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: texture ?? placeholderTex },
          uHasMap: { value: isPriority ? 1 : 0 },
          uCardColor: { value: cardCol },
          uStageColor: { value: (themeRef.current === 'light' ? LIGHT_STAGE : DARK_STAGE).clone() },
          uCoreWorld: { value: new THREE.Vector3(0, 0, -20) },
          uLitColor: { value: (themeRef.current === 'light' ? LIGHT_LIT : DARK_LIT).clone() },
          uAlpha: { value: 1 },
          uFog: { value: 0 },
          uGlint: { value: -0.5 },
          uHover: { value: 0 },
        },
        vertexShader: CARD_VERTEX_SHADER,
        fragmentShader: CARD_FRAGMENT_SHADER,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: true,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.index = index;
      scene.add(mesh);

      return {
        index,
        tool,
        geo,
        baseX,
        artCanvas,
        texture,
        mat,
        mesh,
        hasDrawn: isPriority,
        lastK: 0,
        hover: 0,
        glint: -0.5,
        wasHovered: false,
        openProgress: openIndexRef.current === index ? 1 : 0,
        flightFrom: openIndexRef.current === index ? 1 : 0,
        flightTo: openIndexRef.current === index ? 1 : 0,
        flightTime: 1,
        flightDuration: 0.95,
        rollSign: 1,
      };
    });

    const ensureCardTexture = (entry: (typeof cardEntries)[number]) => {
      if (entry.hasDrawn) return;
      drawCardCanvas(entry.artCanvas, entry.tool);
      const tex = configureCardTexture(entry.artCanvas);
      entry.texture = tex;
      entry.mat.uniforms.uMap.value = tex;
      entry.mat.uniforms.uHasMap.value = 1;
      entry.hasDrawn = true;
    };

    // Draw remaining background cards in idle-sliced 1-card batches so startup stays non-blocking on mobile
    let disposed = false;
    const deferredQueue = cardEntries.filter((entry) => !entry.hasDrawn);
    let deferredTimer = 0;

    const scheduleIdleSlice = (fn: () => void, fallbackMs: number): number => {
      const g = globalThis as unknown as {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      };
      if (typeof g.requestIdleCallback === 'function') {
        return g.requestIdleCallback(fn, { timeout: fallbackMs + 80 });
      }
      return Number(globalThis.setTimeout(fn, fallbackMs));
    };

    const cancelIdleSlice = (id: number) => {
      if (!id) return;
      const g = globalThis as unknown as {
        cancelIdleCallback?: (handle: number) => void;
      };
      if (typeof g.cancelIdleCallback === 'function') {
        g.cancelIdleCallback(id);
      }
      globalThis.clearTimeout(id);
    };

    const flushDeferredBatch = () => {
      if (disposed || deferredQueue.length === 0) return;
      const entry = deferredQueue.shift();
      if (entry) {
        ensureCardTexture(entry);
      }
      if (deferredQueue.length > 0) {
        deferredTimer = scheduleIdleSlice(flushDeferredBatch, 32);
      }
    };
    if (deferredQueue.length > 0) {
      deferredTimer = scheduleIdleSlice(flushDeferredBatch, 48);
    }

    // Refresh typography across frames once webfonts finish loading (non-blocking)
    let fontRefreshTimer = 0;
    loadCardFonts().then(() => {
      if (disposed) return;
      const refreshQueue = [...cardEntries];
      const flushFontBatch = () => {
        if (disposed || refreshQueue.length === 0) return;
        const entry = refreshQueue.shift();
        if (entry) {
          if (!entry.hasDrawn) {
            ensureCardTexture(entry);
          } else {
            drawCardCanvas(entry.artCanvas, entry.tool);
            if (entry.texture) {
              entry.texture.needsUpdate = true;
            }
          }
        }
        if (refreshQueue.length > 0) {
          fontRefreshTimer = scheduleIdleSlice(flushFontBatch, 32);
        }
      };
      fontRefreshTimer = scheduleIdleSlice(flushFontBatch, 48);
    });

    // State variables for animation loop
    let stageW = Math.max(1, stageEl.clientWidth);
    let stageH = Math.max(1, stageEl.clientHeight);
    let stageRectCache = { left: 0, top: 0, width: stageW, height: stageH };
    let slotRectCache = { left: 0, top: 0, width: 0, height: 0 };
    let disp = reducedRef.current ? targetRef.current : -1.6;
    let warp = 0;
    let spin = 0;
    let openAmount = openIndexRef.current !== null ? 1 : 0;
    let prevOpenIndex: number | null = openIndexRef.current;
    let pointerX = 0;
    let pointerY = 0;
    let pointerClientX = 0;
    let pointerClientY = 0;
    let pointerInside = false;
    let isTouchOnly = false;
    let lookX = 0;
    let lookY = 0;
    let hoveredIndex: number | null = null;
    let lastReportedIdx = -1;
    let totalTime = 0;
    let isVisibleInViewport = true;
    let isTabVisible = !document.hidden;

    // Drag tracking
    let pointerDown = false;
    let downX = 0;
    let downY = 0;
    let lastDragX = 0;
    let lastDragY = 0;
    let dragged = false;

    const accentColor = new THREE.Color(props.tools[0].color);
    const targetAccent = new THREE.Color(props.tools[0].color);

    // Pre-allocated scratch math objects (zero GC in loop)
    const _raycaster = new THREE.Raycaster();
    const _ndc = new THREE.Vector2();
    const _coreWorld = new THREE.Vector3();
    const _coreProj = new THREE.Vector3();
    const _n = new THREE.Vector3();
    const _up = new THREE.Vector3();
    const _right = new THREE.Vector3();
    const _worldUp = new THREE.Vector3(0, 1, 0);
    const _rotMat = new THREE.Matrix4();
    const _spiralPos = new THREE.Vector3();
    const _spiralQuat = new THREE.Quaternion();
    const _targetLocal = new THREE.Vector3();
    const _targetWorld = new THREE.Vector3();
    const _camForward = new THREE.Vector3();
    const _camQuat = new THREE.Quaternion();
    const _tiltEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const _tiltQuat = new THREE.Quaternion();
    const _rollAxis = new THREE.Vector3(0, 0, 1);
    const _rollQuat = new THREE.Quaternion();

    function syncLayoutRects() {
      if (!stageEl) return;
      const sRect = stageEl.getBoundingClientRect();
      stageRectCache = {
        left: sRect.left,
        top: sRect.top,
        width: Math.max(1, sRect.width),
        height: Math.max(1, sRect.height),
      };
      const slotEl = props.slotRef.current;
      if (slotEl) {
        const slRect = slotEl.getBoundingClientRect();
        slotRectCache = {
          left: slRect.left,
          top: slRect.top,
          width: slRect.width,
          height: slRect.height,
        };
      }
    }

    function updateSize() {
      if (!stageEl) return;
      stageW = Math.max(1, stageEl.clientWidth);
      stageH = Math.max(1, stageEl.clientHeight);
      syncLayoutRects();
      const rig = selectRig(stageW, stageH);
      camera.fov = rig.fov;
      camera.aspect = stageW / stageH;
      camera.updateProjectionMatrix();
      renderer.setSize(stageW, stageH, false);
      const dpr = renderer.getPixelRatio();
      bgUniforms.uResolution.value.set(stageW * dpr, stageH * dpr);
    }

    updateSize();

    const resizeObserver = new ResizeObserver(() => {
      updateSize();
    });
    resizeObserver.observe(stageEl);
    if (props.slotRef.current) {
      resizeObserver.observe(props.slotRef.current);
    }

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisibleInViewport = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.01 }
    );
    intersectionObserver.observe(stageEl);

    const onVisibilityChange = () => {
      isTabVisible = !document.hidden;
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onPointerEnter = () => {
      syncLayoutRects();
    };

    // Pointer & touch swipe/scroll interaction listeners on stage (uses cached rect to avoid reflow)
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        isTouchOnly = true;
      } else if (e.pointerType === 'mouse') {
        isTouchOnly = false;
      }
      pointerClientX = e.clientX;
      pointerClientY = e.clientY;
      pointerInside = true;
      pointerX = clamp(((e.clientX - stageRectCache.left) / stageRectCache.width) * 2 - 1, -1, 1);
      pointerY = clamp(-(((e.clientY - stageRectCache.top) / stageRectCache.height) * 2 - 1), -1, 1);

      if (pointerDown && openIndexRef.current === null) {
        const dx = e.clientX - lastDragX;
        const dy = e.clientY - lastDragY;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
        const threshold = e.pointerType === 'touch' ? 8 : 5;
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > threshold) {
          dragged = true;
          if (e.pointerType === 'mouse') {
            stageEl.classList.add('is-grabbing');
            window.scrollBy(0, -(dy * 2.2 + dx * 1.4));
          }
        }
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') isTouchOnly = true;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointerDown = true;
      dragged = false;
      downX = e.clientX;
      downY = e.clientY;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerDown) return;
      pointerDown = false;
      stageEl.classList.remove('is-grabbing');
      const totalDx = e.clientX - downX;
      const totalDy = e.clientY - downY;
      const movedTouch = e.pointerType === 'touch' && Math.hypot(totalDx, totalDy) > 8;
      if (dragged || movedTouch) {
        if (
          e.pointerType === 'touch' &&
          openIndexRef.current === null &&
          Math.abs(totalDx) > 36 &&
          Math.abs(totalDx) > Math.abs(totalDy) * 1.25
        ) {
          callbacksRef.current.onSwipeStep?.(totalDx < 0 ? 1 : -1);
        }
        dragged = false;
        return;
      }
      if (openIndexRef.current !== null) return;

      // Raycast click on cards
      const rect = stageEl.getBoundingClientRect();
      _ndc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      _ndc.y = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
      _raycaster.setFromCamera(_ndc, camera);
      const hitCandidates = cardEntries
        .filter((c) => c.mat.uniforms.uAlpha.value > 0.35)
        .map((c) => c.mesh);
      const hits = _raycaster.intersectObjects(hitCandidates, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.index as number;
        callbacksRef.current.onCardClick(idx);
      }
    };

    const onPointerCancel = () => {
      pointerDown = false;
      dragged = false;
      stageEl.classList.remove('is-grabbing');
    };

    const onPointerLeave = () => {
      pointerInside = false;
      pointerX = 0;
      pointerY = 0;
      if (hoveredIndex !== null) {
        hoveredIndex = null;
        stageEl.classList.remove('is-card-hover');
        callbacksRef.current.onHoverChange(null);
      }
    };

    stageEl.addEventListener('pointerenter', onPointerEnter);
    stageEl.addEventListener('pointermove', onPointerMove);
    stageEl.addEventListener('pointerdown', onPointerDown);
    stageEl.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('pointerup', onPointerUp);
    stageEl.addEventListener('pointerleave', onPointerLeave);

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    let frameId = 0;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function scheduleNext() {
      if (disposed) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!isVisibleInViewport || !isTabVisible) {
        scheduleNext();
        return;
      }

      const reduced = reducedRef.current;
      const openIdx = openIndexRef.current;

      // Detect open index transition for shared-element flight
      if (openIdx !== prevOpenIndex) {
        syncLayoutRects();
        const durOpen = reduced ? 0.32 : 0.95;
        const durClose = reduced ? 0.32 : 0.85;
        if (prevOpenIndex !== null && cardEntries[prevOpenIndex]) {
          const prevCard = cardEntries[prevOpenIndex];
          prevCard.flightFrom = prevCard.openProgress;
          prevCard.flightTo = 0;
          prevCard.flightTime = 0;
          prevCard.flightDuration = durClose;
        }
        if (openIdx !== null && cardEntries[openIdx]) {
          const nextCard = cardEntries[openIdx];
          ensureCardTexture(nextCard);
          nextCard.flightFrom = nextCard.openProgress;
          nextCard.flightTo = 1;
          nextCard.flightTime = 0;
          nextCard.flightDuration = durOpen;
          nextCard.rollSign = Math.random() < 0.5 ? 1 : -1;
        }
        prevOpenIndex = openIdx;
      }

      totalTime += dt;
      const prevDisp = disp;
      const target = targetRef.current;
      const dispRate = reduced ? 40 : 6;
      disp += (target - disp) * (1 - Math.exp(-dispRate * dt));

      const vel = (disp - prevDisp) / dt;
      const targetWarp = reduced ? 0 : clamp(Math.abs(vel) * 0.32, 0, 1.3);
      warp += (targetWarp - warp) * (1 - Math.exp(-5 * dt));

      const targetOpen = openIdx !== null ? 1 : 0;
      openAmount += (targetOpen - openAmount) * (1 - Math.exp(-5 * dt));

      if (!reduced) {
        spin += dt * 0.03 * (1 - openAmount * 0.7);
      }
      const travel = reduced ? disp * 0.5 : disp * 0.5 + totalTime * 0.04;

      // Pointer parallax
      const lookRate = 3;
      if (reduced) {
        lookX = 0;
        lookY = 0;
      } else {
        lookX += (pointerX - lookX) * (1 - Math.exp(-lookRate * dt));
        lookY += (pointerY - lookY) * (1 - Math.exp(-lookRate * dt));
      }
      camera.rotation.set(lookY * 0.035, -lookX * 0.05, 0, 'YXZ');
      camera.updateMatrixWorld();

      // Active index & accent color
      const activeIdx =
        openIdx !== null
          ? openIdx
          : mod(Math.round(clamp(disp, 0, cardEntries.length - 1)), cardEntries.length);

      callbacksRef.current.onDispTick(disp);
      if (activeIdx !== lastReportedIdx) {
        lastReportedIdx = activeIdx;
        callbacksRef.current.onActiveIndexChange(activeIdx);
      }

      targetAccent.set(cardEntries[activeIdx].tool.color);
      accentColor.lerp(targetAccent, 1 - Math.exp(-3 * dt));

      const isLight = themeRef.current === 'light';
      const stageCol = isLight ? LIGHT_STAGE : DARK_STAGE;
      const litVec = isLight ? LIGHT_LIT : DARK_LIT;
      renderer.setClearColor(stageCol, 1);

      const rig = selectRig(stageW, stageH);
      _coreWorld.set(rig.axisX, rig.axisY, rig.z0 - rig.depthStep * 12);

      // Project core to pixels
      _coreProj.copy(_coreWorld).project(camera);
      const dpr = renderer.getPixelRatio();
      bgUniforms.uCorePixel.value.set(
        ((_coreProj.x + 1) * 0.5) * stageW * dpr,
        ((_coreProj.y + 1) * 0.5) * stageH * dpr
      );
      bgUniforms.uStage.value.copy(stageCol);
      bgUniforms.uAccent.value.copy(accentColor);
      bgUniforms.uSpin.value = spin;
      bgUniforms.uDisp.value = disp;
      bgUniforms.uTravel.value = travel;
      bgUniforms.uOpen.value = openAmount;
      bgUniforms.uTime.value = totalTime;
      bgUniforms.uLightMode.value = isLight ? 1 : 0;

      // Desktop mouse raycast hover
      let newHoverIdx: number | null = null;
      if (!isTouchOnly && pointerInside && openIdx === null) {
        _ndc.set(pointerX, pointerY);
        _raycaster.setFromCamera(_ndc, camera);
        const candidates = cardEntries
          .filter((c) => c.mat.uniforms.uAlpha.value > 0.35)
          .map((c) => c.mesh);
        const hits = _raycaster.intersectObjects(candidates, false);
        if (hits.length > 0) {
          newHoverIdx = hits[0].object.userData.index as number;
        }
      }

      if (newHoverIdx !== hoveredIndex) {
        hoveredIndex = newHoverIdx;
        if (hoveredIndex !== null) {
          stage.classList.add('is-card-hover');
        } else {
          stage.classList.remove('is-card-hover');
        }
      }
      if (hoveredIndex !== null) {
        callbacksRef.current.onHoverChange({
          index: hoveredIndex,
          clientX: pointerClientX,
          clientY: pointerClientY,
        });
      } else if (!pointerInside || openIdx !== null || newHoverIdx === null) {
        callbacksRef.current.onHoverChange(null);
      }

      // Compute slot target in world space using ResizeObserver-cached rects (zero per-frame reflow)
      let hasSlotTarget = false;
      if (slotRectCache.width > 10 && slotRectCache.height > 10) {
        const F = Math.max(40, Math.min(slotRectCache.width, slotRectCache.height * 1.6));
        const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
        const D = (2.5 * stageRectCache.height) / (2 * F * tanHalfFov);
        const cx = slotRectCache.left + slotRectCache.width / 2 - stageRectCache.left;
        const cy = slotRectCache.top + slotRectCache.height / 2 - stageRectCache.top;
        const ndcX = (cx / stageRectCache.width) * 2 - 1;
        const ndcY = -((cy / stageRectCache.height) * 2 - 1);
        const halfH = D * tanHalfFov;
        const halfW = halfH * camera.aspect;
        _targetLocal.set(ndcX * halfW, ndcY * halfH, -D);
        _targetWorld.copy(_targetLocal).applyMatrix4(camera.matrixWorld);
        hasSlotTarget = true;
      }
      _camForward.set(0, 0, -1).applyQuaternion(camera.quaternion);

      // Update every card
      for (const entry of cardEntries) {
        // Advance flight progress
        if (entry.flightFrom !== entry.flightTo) {
          entry.flightTime = Math.min(1, entry.flightTime + dt / entry.flightDuration);
          if (entry.flightTo > entry.flightFrom) {
            const eased = reduced ? entry.flightTime : easeInOutCubic(entry.flightTime);
            entry.openProgress = entry.flightFrom + (entry.flightTo - entry.flightFrom) * eased;
          } else {
            const eased = reduced ? entry.flightTime : easeOutQuart(entry.flightTime);
            entry.openProgress = entry.flightFrom + (entry.flightTo - entry.flightFrom) * eased;
          }
          if (entry.flightTime >= 1) {
            entry.openProgress = entry.flightTo;
            entry.flightFrom = entry.flightTo;
          }
        }

        const isHovered = hoveredIndex === entry.index && openIdx === null;
        if (isHovered && !entry.wasHovered && !reduced) {
          entry.glint = -0.4;
        }
        entry.wasHovered = isHovered;

        entry.hover += ((isHovered ? 1 : 0) - entry.hover) * (1 - Math.exp(-9 * dt));
        if (!reduced && entry.glint >= -0.4 && entry.glint < 1.6) {
          entry.glint += 2.2 * dt;
          if (entry.glint >= 1.6) entry.glint = -0.5;
        } else if (reduced) {
          entry.glint = -0.5;
        }

        const pose = computeCardPose({
          index: entry.index,
          disp,
          warp,
          spin,
          hover: entry.hover,
          openProgress: entry.openProgress,
          openAmount,
          rig,
          count: cardEntries.length,
        });

        // Re-bend geometry if curvature changed
        if (Math.abs(pose.curvature - entry.lastK) > 0.0005) {
          bendCardGeometry(entry.geo, entry.baseX, pose.curvature);
          entry.lastK = pose.curvature;
        }

        _spiralPos.set(pose.x, pose.y, pose.z);
        _n.set(pose.normal[0], pose.normal[1], pose.normal[2]);
        _up.copy(_worldUp).addScaledVector(_n, -_n.y).normalize();
        _right.crossVectors(_up, _n).normalize();
        _rotMat.makeBasis(_right, _up, _n);
        _spiralQuat.setFromRotationMatrix(_rotMat);

        const op = entry.openProgress;
        if (op > 0.001 && hasSlotTarget) {
          if (reduced) {
            entry.mesh.position.copy(_targetWorld);
            entry.mesh.quaternion.copy(camera.quaternion);
          } else {
            entry.mesh.position.lerpVectors(_spiralPos, _targetWorld, op);
            entry.mesh.position.addScaledVector(_camForward, -Math.sin(Math.PI * op) * 0.7);

            _tiltEuler.set(pointerY * 0.1, -pointerX * 0.14, 0, 'YXZ');
            _tiltQuat.setFromEuler(_tiltEuler);
            _camQuat.copy(camera.quaternion).multiply(_tiltQuat);
            entry.mesh.quaternion.slerpQuaternions(_spiralQuat, _camQuat, op);

            _rollQuat.setFromAxisAngle(_rollAxis, Math.sin(Math.PI * op) * 0.22 * entry.rollSign);
            entry.mesh.quaternion.multiply(_rollQuat);
          }
        } else {
          entry.mesh.position.copy(_spiralPos);
          entry.mesh.quaternion.copy(_spiralQuat);
        }

        const scaleVal = 1 + entry.hover * 0.035 * (1 - op);
        entry.mesh.scale.setScalar(scaleVal);

        const finalAlpha = reduced && openIdx !== null && op > 0.01 ? op : pose.alpha;
        entry.mesh.visible = finalAlpha >= 0.002;
        if (!entry.hasDrawn && (entry.index === activeIdx || finalAlpha >= 0.25)) {
          ensureCardTexture(entry);
        }
        entry.mat.depthTest = op <= 0.02;
        entry.mesh.renderOrder = op > 0.02 ? 10 + Math.round(op * 10) : 0;

        entry.mat.uniforms.uStageColor.value.copy(stageCol);
        entry.mat.uniforms.uCoreWorld.value.copy(_coreWorld);
        entry.mat.uniforms.uLitColor.value.copy(litVec);
        entry.mat.uniforms.uAlpha.value = finalAlpha;
        entry.mat.uniforms.uFog.value = pose.fog;
        entry.mat.uniforms.uGlint.value = entry.glint;
        entry.mat.uniforms.uHover.value = entry.hover;
      }

      renderer.render(scene, camera);
      scheduleNext();
    }

    scheduleNext();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      cancelIdleSlice(deferredTimer);
      cancelIdleSlice(fontRefreshTimer);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stage.removeEventListener('pointerenter', onPointerEnter);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('pointerup', onPointerUp);
      stage.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('webglcontextlost', onContextLost);

      bgGeo.dispose();
      bgMat.dispose();
      placeholderTex.dispose();
      for (const entry of cardEntries) {
        entry.geo.dispose();
        entry.mat.dispose();
        entry.texture?.dispose();
      }
      renderer.dispose();
      if (canvas.parentNode === mountEl) {
        mountEl.removeChild(canvas);
      }
    };
  }, []);

  return <div ref={mountRef} className="vx-canvas-mount" data-testid="vortex-canvas" />;
}
