import { useEffect, useRef, useState } from 'react';

/**
 * Per-character normalized facial rig coordinates in the 896x1200 illustration space.
 * Allows seamless pixel-locked eye blinking, lip-sync, and expression overlays,
 * plus GPU-accelerated organic hair-breeze regions outside the locked face zone.
 */
const CHARACTER_RIGS = {
  'maya-2d': {
    skin: '#fad9c5',
    lip: '#e4725b',
    mouthInterior: '#7f1d2d',
    lash: '#1c1821',
    leftEye: { cx: 376, cy: 478, rx: 46, ry: 27 },
    rightEye: { cx: 525, cy: 478, rx: 46, ry: 27 },
    mouth: { cx: 450, cy: 600, rx: 52, ry: 21 },
    leftCheek: { cx: 348, cy: 534 },
    rightCheek: { cx: 552, cy: 534 },
    hairZones: [
      { cx: 0.24, cy: 0.48, rx: 0.11, ry: 0.22, amp: 0.009, freq: 1.9, phase: 0.2 },
      { cx: 0.76, cy: 0.48, rx: 0.11, ry: 0.22, amp: 0.009, freq: 1.8, phase: 2.1 },
    ],
  },
  'aiko-2d': {
    skin: '#fee7d9',
    lip: '#d66e76',
    mouthInterior: '#7b1d34',
    lash: '#241b35',
    leftEye: { cx: 374, cy: 518, rx: 45, ry: 31 },
    rightEye: { cx: 523, cy: 518, rx: 45, ry: 31 },
    mouth: { cx: 449, cy: 616, rx: 45, ry: 18 },
    leftCheek: { cx: 345, cy: 564 },
    rightCheek: { cx: 554, cy: 564 },
    hairZones: [
      { cx: 0.23, cy: 0.50, rx: 0.11, ry: 0.20, amp: 0.009, freq: 2.0, phase: 0.7 },
      { cx: 0.77, cy: 0.50, rx: 0.11, ry: 0.20, amp: 0.009, freq: 1.9, phase: 2.6 },
    ],
  },
  'hana-2d': {
    skin: '#d89c8d',
    lip: '#c97265',
    mouthInterior: '#6b1a26',
    lash: '#2a1816',
    leftEye: { cx: 495, cy: 284, rx: 43, ry: 22 },
    rightEye: { cx: 607, cy: 318, rx: 32, ry: 20 },
    mouth: { cx: 547, cy: 428, rx: 36, ry: 16 },
    leftCheek: { cx: 472, cy: 350 },
    rightCheek: { cx: 615, cy: 368 },
    hairZones: [
      { cx: 0.23, cy: 0.36, rx: 0.145, ry: 0.18, amp: 0.012, freq: 2.0, phase: 0.3 },
      { cx: 0.15, cy: 0.66, rx: 0.115, ry: 0.175, amp: 0.015, freq: 2.3, phase: 1.4 },
      { cx: 0.765, cy: 0.36, rx: 0.105, ry: 0.18, amp: 0.013, freq: 2.1, phase: 2.8 },
    ],
  },
  'sora-2d': {
    skin: '#c4927c',
    lip: '#ba7768',
    mouthInterior: '#681a24',
    lash: '#2d1812',
    leftEye: { cx: 416, cy: 271, rx: 35, ry: 18 },
    rightEye: { cx: 522, cy: 260, rx: 40, ry: 20 },
    mouth: { cx: 467, cy: 355, rx: 32, ry: 14 },
    leftCheek: { cx: 405, cy: 308 },
    rightCheek: { cx: 515, cy: 300 },
    hairZones: [
      { cx: 0.285, cy: 0.325, rx: 0.16, ry: 0.115, amp: 0.015, freq: 2.2, phase: 0.4 },
      { cx: 0.26, cy: 0.445, rx: 0.13, ry: 0.08, amp: 0.017, freq: 2.5, phase: 1.6 },
      { cx: 0.76, cy: 0.33, rx: 0.075, ry: 0.075, amp: 0.013, freq: 2.1, phase: 3.1 },
    ],
  },
};

const VERT_SRC = `
  attribute vec2 aPos;
  attribute vec2 aTex;
  varying vec2 vTex;
  void main() {
    vTex = aTex;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

const FRAG_SRC = `
  precision mediump float;
  uniform sampler2D uTex;
  uniform float uTime;
  uniform vec4 uZone0;
  uniform vec4 uParam0;
  uniform vec4 uZone1;
  uniform vec4 uParam1;
  uniform vec4 uZone2;
  uniform vec4 uParam2;
  varying vec2 vTex;

  vec2 hairOffset(vec2 uv, vec4 zone, vec4 param) {
    if (param.x <= 0.0001 || zone.z <= 0.001) return vec2(0.0);
    vec2 rel = (uv - zone.xy) / zone.zw;
    float d = length(rel);
    float w = smoothstep(1.0, 0.15, d);
    w = w * w;
    float t = uTime;
    float waveX = sin(t * param.y + uv.y * 12.0 + param.z) * 0.65
                + sin(t * (param.y * 0.58) + uv.y * 5.5 + param.z * 1.3) * 0.35;
    float waveY = cos(t * (param.y * 0.85) + uv.x * 10.0 + param.z) * 0.25;
    return vec2(waveX, waveY) * (param.x * w);
  }

  void main() {
    vec2 disp = hairOffset(vTex, uZone0, uParam0)
              + hairOffset(vTex, uZone1, uParam1)
              + hairOffset(vTex, uZone2, uParam2);
    gl_FragColor = texture2D(uTex, clamp(vTex - disp, 0.001, 0.999));
  }
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

const AMBIENT_PALETTES = {
  'maya-2d': {
    primary: '139, 92, 246',
    secondary: '99, 102, 241',
    floor: '124, 58, 237',
  },
  'aiko-2d': {
    primary: '168, 85, 247',
    secondary: '217, 70, 239',
    floor: '147, 51, 234',
  },
  'hana-2d': {
    primary: '244, 114, 182',
    secondary: '139, 92, 246',
    floor: '192, 132, 252',
  },
  'sora-2d': {
    primary: '167, 139, 250',
    secondary: '245, 158, 11',
    floor: '139, 92, 246',
  },
};

export default function AnimeCharacter2D({
  character,
  emotion = 'neutral',
  isSpeaking = false,
  isListening = false,
  isThinking = false,
  visemeRef,
  onReadyChange,
}) {
  const rig = CHARACTER_RIGS[character?.id] || CHARACTER_RIGS['maya-2d'];
  const ambientPalette =
    AMBIENT_PALETTES[character?.id] || AMBIENT_PALETTES['maya-2d'];
  const imageUrl = character?.imageUrl || character?.vrmUrl || '/characters/maya_2d.png';

  const breathRef = useRef(null);
  const ambientBackRef = useRef(null);
  const ambientLeftRef = useRef(null);
  const ambientRightRef = useRef(null);
  const ambientFloorRef = useRef(null);
  const hairCanvasRef = useRef(null);
  const onReadyChangeRef = useRef(onReadyChange);
  onReadyChangeRef.current = onReadyChange;

  const [hairReady, setHairReady] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [readyImageUrl, setReadyImageUrl] = useState('');
  const isStageReady = readyImageUrl === imageUrl;

  useEffect(() => {
    setImgLoaded(false);
    setHairReady(false);
    setReadyImageUrl('');
    onReadyChangeRef.current?.(false);
  }, [imageUrl]);
  const leftLidRef = useRef(null);
  const rightLidRef = useRef(null);
  const leftLashRef = useRef(null);
  const rightLashRef = useRef(null);
  const mouthMaskRef = useRef(null);
  const mouthCavityRef = useRef(null);
  const mouthTongueRef = useRef(null);
  const mouthLipLineRef = useRef(null);
  const irisSparkleLeftRef = useRef(null);
  const irisSparkleRightRef = useRef(null);

  const pointerRef = useRef({ x: 0, y: 0 });
  const effectiveEmotion = isThinking ? 'thinking' : emotion;

  const livePropsRef = useRef({
    rig,
    effectiveEmotion,
    isSpeaking,
    isListening,
    visemeRef,
  });
  livePropsRef.current = {
    rig,
    effectiveEmotion,
    isSpeaking,
    isListening,
    visemeRef,
  };

  // Track subtle cursor position in a ref (zero re-renders on pointermove)
  useEffect(() => {
    const onMove = (e) => {
      pointerRef.current.x = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointerRef.current.y = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  // Single persistent 60fps animation loop — never restarts on prop/pointer updates
  useEffect(() => {
    let rafId = null;
    let lastTime = performance.now();
    let blinkTimer = 2.4;
    let blinkProgress = 0;
    let blinkClosing = false;
    let smoothOpen = 0;
    let smoothWidth = 1;

    // Smoothly interpolated body motion state (prevents any sudden jumps or jitter)
    let smoothSway = 0;
    let smoothZoom = 1;
    let smoothDriftX = 0;
    let smoothDriftY = 0;
    let smoothAmbient = 0.25;

    const tick = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const t = now / 1000;

      const {
        rig: curRig,
        effectiveEmotion: curEmotion,
        isSpeaking: curSpeaking,
        isListening: curListening,
        visemeRef: curVisemeRef,
      } = livePropsRef.current;

      // 1. Calm, smooth breathing & subtle idle posture
      if (breathRef.current) {
        const breathY = Math.sin(t * 1.45) * 2.2;
        const breathScale = 1 + Math.sin(t * 1.45) * 0.003;

        const targetSway =
          Math.sin(t * 0.6) * 0.45 +
          (curEmotion === 'thinking'
            ? -1.6
            : curEmotion === 'playful'
            ? 1.4
            : curEmotion === 'sad'
            ? 1.1
            : curListening
            ? -0.6
            : 0);

        const targetZoom =
          curEmotion === 'surprised' ? 1.012 : curListening ? 1.008 : 1.0;

        // Smooth exponential damping (~6% per frame) so transitions never jerk
        const alpha = 1 - Math.exp(-5.5 * dt);
        smoothSway += (targetSway - smoothSway) * alpha;
        smoothZoom += (targetZoom - smoothZoom) * alpha;

        breathRef.current.style.transform = `translate3d(0, ${breathY.toFixed(
          2
        )}px, 0) rotate(${smoothSway.toFixed(3)}deg) scale(${smoothZoom.toFixed(
          4
        )}, ${(smoothZoom * breathScale).toFixed(4)})`;
      }

      // 2. Natural brief eye blinking (both eyes stay completely open & clear outside blinks)
      blinkTimer -= dt;
      if (blinkTimer <= 0 && !blinkClosing && blinkProgress === 0) {
        blinkClosing = true;
      }
      if (blinkClosing) {
        blinkProgress = Math.min(1, blinkProgress + dt * 16);
        if (blinkProgress >= 1) blinkClosing = false;
      } else if (blinkProgress > 0) {
        blinkProgress = Math.max(0, blinkProgress - dt * 14);
        if (blinkProgress === 0) blinkTimer = 3.2 + Math.random() * 3.8;
      }

      const updateEye = (lidEl, lashEl, eye, closedAmt) => {
        if (!lidEl || !lashEl) return;
        if (closedAmt <= 0.02) {
          lidEl.style.opacity = '0';
          lashEl.style.opacity = '0';
          return;
        }
        lidEl.style.opacity = Math.min(1, closedAmt * 1.35).toFixed(3);
        const topY = eye.cy - eye.ry;
        const lidBottomY = topY + eye.ry * 2.0 * closedAmt;
        const ryCurrent = Math.max(2, (lidBottomY - topY) * 0.58);
        lidEl.setAttribute('cy', (topY + ryCurrent * 0.82).toFixed(1));
        lidEl.setAttribute('ry', ryCurrent.toFixed(1));

        lashEl.style.opacity = closedAmt > 0.2 ? Math.min(1, closedAmt * 1.45).toFixed(3) : '0';
        const curveDip = curEmotion === 'happy' ? -6 : 9 * closedAmt;
        const yPos = topY + eye.ry * 1.48 * closedAmt;
        const x1 = eye.cx - eye.rx * 0.9;
        const x2 = eye.cx + eye.rx * 0.9;
        lashEl.setAttribute(
          'd',
          `M ${x1} ${yPos.toFixed(1)} Q ${eye.cx} ${(yPos + curveDip).toFixed(1)} ${x2} ${yPos.toFixed(1)}`
        );
      };

      updateEye(leftLidRef.current, leftLashRef.current, curRig.leftEye, blinkProgress);
      updateEye(rightLidRef.current, rightLashRef.current, curRig.rightEye, blinkProgress);

      // Smooth eye sparkle drift
      const targetDriftX = pointerRef.current.x * 2.8 + Math.sin(t * 1.1) * 0.9;
      const targetDriftY = pointerRef.current.y * 1.8 + (curEmotion === 'thinking' ? -3.5 : 0);
      smoothDriftX += (targetDriftX - smoothDriftX) * 0.12;
      smoothDriftY += (targetDriftY - smoothDriftY) * 0.12;
      if (irisSparkleLeftRef.current && irisSparkleRightRef.current) {
        irisSparkleLeftRef.current.setAttribute(
          'transform',
          `translate(${smoothDriftX.toFixed(1)}, ${smoothDriftY.toFixed(1)})`
        );
        irisSparkleRightRef.current.setAttribute(
          'transform',
          `translate(${smoothDriftX.toFixed(1)}, ${smoothDriftY.toFixed(1)})`
        );
      }

      // 3. Lip-sync & expressive mouth animation (closes cleanly during speech pauses!)
      const v = curVisemeRef?.current || { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
      const vocalEnergy = Math.min(
        1,
        v.aa * 1.0 + v.oh * 0.85 + v.ou * 0.78 + v.ih * 0.62
      );
      const targetOpen = curSpeaking
        ? vocalEnergy
        : curEmotion === 'surprised'
        ? 0.62
        : 0;
      const targetWidth = curSpeaking
        ? 1 + v.ee * 0.28 + v.ih * 0.2 - v.ou * 0.45
        : curEmotion === 'surprised'
        ? 0.56
        : 1;

      smoothOpen += (targetOpen - smoothOpen) * 0.52;
      smoothWidth += (targetWidth - smoothWidth) * 0.42;

      const showAnimatedMouth =
        (curSpeaking && smoothOpen > 0.045) ||
        curEmotion === 'surprised' ||
        curEmotion === 'sad';

      if (
        mouthMaskRef.current &&
        mouthCavityRef.current &&
        mouthTongueRef.current &&
        mouthLipLineRef.current
      ) {
        mouthMaskRef.current.style.opacity = showAnimatedMouth ? '1' : '0';
        mouthCavityRef.current.style.opacity =
          showAnimatedMouth && smoothOpen > 0.06 ? '1' : '0';
        mouthTongueRef.current.style.opacity =
          showAnimatedMouth && smoothOpen > 0.28 ? '0.9' : '0';
        mouthLipLineRef.current.style.opacity = showAnimatedMouth ? '1' : '0';

        const { cx, cy, rx, ry } = curRig.mouth;
        const curRx = rx * 0.66 * smoothWidth;
        const curRy = Math.max(2, ry * 0.95 * smoothOpen);

        mouthCavityRef.current.setAttribute('cx', cx);
        mouthCavityRef.current.setAttribute('cy', (cy + curRy * 0.15).toFixed(1));
        mouthCavityRef.current.setAttribute('rx', curRx.toFixed(1));
        mouthCavityRef.current.setAttribute('ry', curRy.toFixed(1));

        mouthTongueRef.current.setAttribute('cx', cx);
        mouthTongueRef.current.setAttribute('cy', (cy + curRy * 0.55).toFixed(1));
        mouthTongueRef.current.setAttribute('rx', (curRx * 0.62).toFixed(1));
        mouthTongueRef.current.setAttribute('ry', Math.max(1.5, curRy * 0.42).toFixed(1));

        if (!curSpeaking && curEmotion === 'sad') {
          mouthLipLineRef.current.setAttribute(
            'd',
            `M ${cx - rx * 0.58} ${cy + 5} Q ${cx} ${cy - 6} ${cx + rx * 0.58} ${cy + 5}`
          );
        } else {
          const lipCurve = curSpeaking ? -4 - smoothOpen * 4 : -3;
          mouthLipLineRef.current.setAttribute(
            'd',
            `M ${cx - curRx} ${(cy - curRy * 0.2).toFixed(1)} Q ${cx} ${(
              cy -
              curRy * 0.7 +
              lipCurve
            ).toFixed(1)} ${cx + curRx} ${(cy - curRy * 0.2).toFixed(1)}`
          );
        }
      }

      // 3b. Smooth voice & state-reactive Ambient Light halo (always ON, GPU opacity/transform only)
      const targetAmbient = curSpeaking
        ? 0.65 + vocalEnergy * 0.35
        : curEmotion === 'thinking'
        ? 0.68 + Math.sin(t * 2.4) * 0.14
        : curListening
        ? 0.64 + Math.sin(t * 2.1) * 0.12
        : 0.54 + Math.sin(t * 0.9) * 0.08;
      smoothAmbient += (targetAmbient - smoothAmbient) * (1 - Math.exp(-6.5 * dt));

      if (ambientBackRef.current) {
        const backScale = 0.98 + smoothAmbient * 0.12 + Math.sin(t * 0.7) * 0.02;
        ambientBackRef.current.style.opacity = (0.58 + smoothAmbient * 0.42).toFixed(3);
        ambientBackRef.current.style.transform = `translate3d(0, ${(
          Math.sin(t * 0.65) * 6
        ).toFixed(1)}px, 0) scale(${backScale.toFixed(3)})`;
      }
      if (ambientLeftRef.current) {
        ambientLeftRef.current.style.opacity = (
          0.45 +
          smoothAmbient * 0.42 +
          Math.sin(t * 0.55) * 0.05
        ).toFixed(3);
        ambientLeftRef.current.style.transform = `translate3d(${(
          Math.sin(t * 0.48) * 10
        ).toFixed(1)}px, ${(Math.cos(t * 0.52) * 8).toFixed(1)}px, 0)`;
      }
      if (ambientRightRef.current) {
        ambientRightRef.current.style.opacity = (
          0.45 +
          smoothAmbient * 0.42 +
          Math.cos(t * 0.55) * 0.05
        ).toFixed(3);
        ambientRightRef.current.style.transform = `translate3d(${(
          Math.cos(t * 0.48) * -10
        ).toFixed(1)}px, ${(Math.sin(t * 0.52) * 8).toFixed(1)}px, 0)`;
      }
      if (ambientFloorRef.current) {
        ambientFloorRef.current.style.opacity = (0.48 + smoothAmbient * 0.45).toFixed(3);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  // GPU WebGL 60fps organic hair-breeze + decoded zero-jank character reveal
  useEffect(() => {
    let cancelled = false;
    let rafId = null;
    let assetReady = false;
    let minDelayDone = false;

    const markStageReadyIfDone = () => {
      if (cancelled || !assetReady || !minDelayDone) return;
      setReadyImageUrl(imageUrl);
      onReadyChangeRef.current?.(true);
    };

    const minDelayTimer = setTimeout(() => {
      minDelayDone = true;
      markStageReadyIfDone();
    }, 280);

    // Fallback safety so UI never stays locked if an asset fails unexpectedly
    const maxWaitTimer = setTimeout(() => {
      if (!cancelled) {
        assetReady = true;
        minDelayDone = true;
        markStageReadyIfDone();
      }
    }, 6000);

    const canvas = hairCanvasRef.current;
    const zones = rig.hairZones;
    const gl =
      canvas && zones && zones.length > 0
        ? canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false })
        : null;

    if (!gl) {
      setHairReady(false);
      const fallbackImg = new Image();
      fallbackImg.crossOrigin = 'anonymous';
      fallbackImg.onload = async () => {
        try {
          if (fallbackImg.decode) await fallbackImg.decode();
        } catch {
          // ignore decode rejection
        }
        if (cancelled) return;
        setImgLoaded(true);
        requestAnimationFrame(() => {
          if (cancelled) return;
          assetReady = true;
          markStageReadyIfDone();
        });
      };
      fallbackImg.onerror = () => {
        if (cancelled) return;
        assetReady = true;
        markStageReadyIfDone();
      };
      fallbackImg.src = imageUrl;

      return () => {
        cancelled = true;
        clearTimeout(minDelayTimer);
        clearTimeout(maxWaitTimer);
      };
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      clearTimeout(minDelayTimer);
      clearTimeout(maxWaitTimer);
      setReadyImageUrl(imageUrl);
      onReadyChangeRef.current?.(true);
      return undefined;
    }

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      clearTimeout(minDelayTimer);
      clearTimeout(maxWaitTimer);
      setReadyImageUrl(imageUrl);
      onReadyChangeRef.current?.(true);
      return undefined;
    }
    gl.useProgram(program);

    const quad = new Float32Array([
      -1, 1, 0, 0,
      -1, -1, 0, 1,
      1, 1, 1, 0,
      1, -1, 1, 1,
    ]);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(program, 'aPos');
    const aTex = gl.getAttribLocation(program, 'aTex');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(aTex);
    gl.vertexAttribPointer(aTex, 2, gl.FLOAT, false, 16, 8);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const uTimeLoc = gl.getUniformLocation(program, 'uTime');
    for (let i = 0; i < 3; i += 1) {
      const z = zones[i];
      const uZone = gl.getUniformLocation(program, `uZone${i}`);
      const uParam = gl.getUniformLocation(program, `uParam${i}`);
      if (z) {
        gl.uniform4f(uZone, z.cx, z.cy, z.rx, z.ry);
        gl.uniform4f(uParam, z.amp, z.freq, z.phase, 0);
      } else {
        gl.uniform4f(uZone, 0, 0, 0, 0);
        gl.uniform4f(uParam, 0, 0, 0, 0);
      }
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    setHairReady(false);

    img.onload = async () => {
      try {
        if (img.decode) await img.decode();
      } catch {
        // ignore decode error
      }
      if (cancelled) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      // Draw initial WebGL frame synchronously before showing canvas so zero blank frame occurs
      gl.uniform1f(uTimeLoc, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      setHairReady(true);

      const startMs = performance.now();
      const renderHairFrame = (now) => {
        if (cancelled) return;
        gl.uniform1f(uTimeLoc, (now - startMs) / 1000);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        rafId = requestAnimationFrame(renderHairFrame);
      };
      rafId = requestAnimationFrame(() => {
        if (cancelled) return;
        assetReady = true;
        markStageReadyIfDone();
        renderHairFrame(performance.now());
      });
    };

    img.onerror = () => {
      if (cancelled) return;
      assetReady = true;
      markStageReadyIfDone();
    };
    img.src = imageUrl;

    return () => {
      cancelled = true;
      clearTimeout(minDelayTimer);
      clearTimeout(maxWaitTimer);
      if (rafId) cancelAnimationFrame(rafId);
      gl.deleteTexture(tex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [imageUrl, rig]);

  return (
    <div className="absolute inset-0 flex items-end justify-center pb-0 overflow-hidden bg-black pointer-events-none">
      {/* Multi-layer Cinema Ambient Light behind character on pure #000000 backdrop (always ON) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
          {/* Central breathing behind-head / shoulder halo anchored to bottom stage */}
          <div className="absolute left-1/2 bottom-[6%] -translate-x-1/2 w-[min(115vw,880px)] h-[min(86vh,780px)]">
            <div
              ref={ambientBackRef}
              className="w-full h-full rounded-full blur-3xl will-change-transform transition-opacity duration-500"
              style={{
                background: `radial-gradient(circle at 50% 48%, rgba(${ambientPalette.primary}, 0.52) 0%, rgba(${ambientPalette.secondary}, 0.28) 44%, rgba(0, 0, 0, 0) 74%)`,
              }}
            />
          </div>
          {/* Left soft edge studio wash */}
          <div
            ref={ambientLeftRef}
            className="hidden sm:block absolute left-[6%] md:left-[14%] top-[16%] w-[380px] h-[540px] rounded-full blur-[95px] will-change-transform transition-opacity duration-500"
            style={{
              background: `radial-gradient(circle, rgba(${ambientPalette.secondary}, 0.44) 0%, rgba(0, 0, 0, 0) 72%)`,
            }}
          />
          {/* Right soft edge studio wash */}
          <div
            ref={ambientRightRef}
            className="hidden sm:block absolute right-[6%] md:right-[14%] top-[16%] w-[380px] h-[540px] rounded-full blur-[95px] will-change-transform transition-opacity duration-500"
            style={{
              background: `radial-gradient(circle, rgba(${ambientPalette.primary}, 0.42) 0%, rgba(0, 0, 0, 0) 72%)`,
            }}
          />
          {/* Subtle bottom stage horizon glow behind control bar */}
          <div
            ref={ambientFloorRef}
            className="absolute left-1/2 bottom-0 -translate-x-1/2 w-[min(96vw,880px)] h-[180px] rounded-full blur-2xl will-change-opacity transition-opacity duration-500"
            style={{
              background: `radial-gradient(ellipse at 50% 95%, rgba(${ambientPalette.floor}, 0.48) 0%, rgba(${ambientPalette.secondary}, 0.2) 48%, rgba(0, 0, 0, 0) 78%)`,
            }}
          />
      </div>

      {/* Smooth Reveal Wrapper — snaps hidden during load, fades smoothly in once image + WebGL frame 0 are decoded */}
      <div
        className={`flex items-end justify-center will-change-transform ${
          isStageReady
            ? 'opacity-100 scale-100 transition-all duration-500 ease-out'
            : 'opacity-0 scale-[0.985] transition-none'
        }`}
      >
        {/* Main aspect-locked 2D Anime Character Rig (exact 896:1200 shrink-0 on mobile & desktop) */}
        <div
          ref={breathRef}
          className="relative shrink-0 origin-bottom will-change-transform"
          style={{
            height: 'min(90dvh, 880px, calc(112vw * 1200 / 896))',
            width: 'min(112vw, calc(min(90dvh, 880px) * 896 / 1200))',
            aspectRatio: '896 / 1200',
            transformOrigin: '50% 85%',
            filter: effectiveEmotion === 'sad' ? 'saturate(0.88) brightness(0.94)' : 'none',
          }}
        >
          <img
            src={imageUrl}
            alt={character?.name || 'Maya'}
            draggable={false}
            onLoad={() => setImgLoaded(true)}
            className="w-full h-full object-contain object-bottom select-none"
            style={{
              opacity: hairReady ? 0 : imgLoaded ? 1 : 0,
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, black 14%, black 100%), radial-gradient(ellipse 50% 62% at 50% 60%, black 66%, transparent 96%)',
              WebkitMaskComposite: 'source-in',
              maskImage:
                'linear-gradient(to bottom, transparent 0%, black 14%, black 100%), radial-gradient(ellipse 50% 62% at 50% 60%, black 66%, transparent 96%)',
              maskComposite: 'intersect',
            }}
          />
          <canvas
            ref={hairCanvasRef}
            width={896}
            height={1200}
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-contain object-bottom select-none pointer-events-none"
            style={{
              opacity: hairReady ? 1 : 0,
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, black 14%, black 100%), radial-gradient(ellipse 50% 62% at 50% 60%, black 66%, transparent 96%)',
              WebkitMaskComposite: 'source-in',
              maskImage:
                'linear-gradient(to bottom, transparent 0%, black 14%, black 100%), radial-gradient(ellipse 50% 62% at 50% 60%, black 66%, transparent 96%)',
              maskComposite: 'intersect',
            }}
          />

        {/* Pixel-locked SVG Facial Animation Rig (blinking, eye shimmer, lip-sync, expressions) */}
        <svg
          viewBox="0 0 896 1200"
          preserveAspectRatio="xMidYMax meet"
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ opacity: imgLoaded || hairReady ? 1 : 0 }}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="skinMaskGrad" cx="50%" cy="50%" r="50%">
              <stop offset="74%" stopColor={rig.skin} stopOpacity="1" />
              <stop offset="100%" stopColor={rig.skin} stopOpacity="0" />
            </radialGradient>
            <radialGradient id="lidMaskGrad" cx="50%" cy="48%" r="52%">
              <stop offset="68%" stopColor={rig.skin} stopOpacity="1" />
              <stop offset="100%" stopColor={rig.skin} stopOpacity="0" />
            </radialGradient>
            <radialGradient id="blushGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fb7185" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#fb7185" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Extra rosy blush for happy / playful moods */}
          <g
            style={{
              opacity:
                effectiveEmotion === 'happy' || effectiveEmotion === 'playful' ? 1 : 0,
              transition: 'opacity 350ms ease',
            }}
          >
            <ellipse
              cx={rig.leftCheek.cx}
              cy={rig.leftCheek.cy}
              rx="42"
              ry="24"
              fill="url(#blushGlow)"
            />
            <ellipse
              cx={rig.rightCheek.cx}
              cy={rig.rightCheek.cy}
              rx="42"
              ry="24"
              fill="url(#blushGlow)"
            />
          </g>

          {/* Eye tracking catchlight shimmer */}
          <g ref={irisSparkleLeftRef} style={{ opacity: isSpeaking || isListening ? 0.85 : 0.45 }}>
            <circle cx={rig.leftEye.cx - 10} cy={rig.leftEye.cy - 9} r="4.5" fill="#ffffff" />
          </g>
          <g ref={irisSparkleRightRef} style={{ opacity: isSpeaking || isListening ? 0.85 : 0.45 }}>
            <circle cx={rig.rightEye.cx - 10} cy={rig.rightEye.cy - 9} r="4.5" fill="#ffffff" />
          </g>

          {/* Animated Upper Eyelids (natural blinking & happy/playful squint) */}
          <ellipse
            ref={leftLidRef}
            cx={rig.leftEye.cx}
            cy={rig.leftEye.cy - rig.leftEye.ry}
            rx={rig.leftEye.rx * 1.16}
            ry="4"
            fill="url(#lidMaskGrad)"
            style={{ opacity: 0 }}
          />
          <ellipse
            ref={rightLidRef}
            cx={rig.rightEye.cx}
            cy={rig.rightEye.cy - rig.rightEye.ry}
            rx={rig.rightEye.rx * 1.16}
            ry="4"
            fill="url(#lidMaskGrad)"
            style={{ opacity: 0 }}
          />
          <path
            ref={leftLashRef}
            d={`M ${rig.leftEye.cx - 40} ${rig.leftEye.cy} Q ${rig.leftEye.cx} ${
              rig.leftEye.cy + 8
            } ${rig.leftEye.cx + 40} ${rig.leftEye.cy}`}
            fill="none"
            stroke={rig.lash}
            strokeWidth="5"
            strokeLinecap="round"
            style={{ opacity: 0 }}
          />
          <path
            ref={rightLashRef}
            d={`M ${rig.rightEye.cx - 40} ${rig.rightEye.cy} Q ${rig.rightEye.cx} ${
              rig.rightEye.cy + 8
            } ${rig.rightEye.cx + 40} ${rig.rightEye.cy}`}
            fill="none"
            stroke={rig.lash}
            strokeWidth="5"
            strokeLinecap="round"
            style={{ opacity: 0 }}
          />

          {/* Lip-Sync Mouth Rig (seamless skin mask + animated cavity & lips) */}
          <ellipse
            ref={mouthMaskRef}
            cx={rig.mouth.cx}
            cy={rig.mouth.cy + 1}
            rx={rig.mouth.rx * 1.55}
            ry={rig.mouth.ry * 1.45}
            fill="url(#skinMaskGrad)"
            style={{ opacity: 0 }}
          />
          <ellipse
            ref={mouthCavityRef}
            cx={rig.mouth.cx}
            cy={rig.mouth.cy}
            rx="28"
            ry="10"
            fill={rig.mouthInterior}
            stroke={rig.lip}
            strokeWidth="3.5"
            style={{ opacity: 0 }}
          />
          <ellipse
            ref={mouthTongueRef}
            cx={rig.mouth.cx}
            cy={rig.mouth.cy + 6}
            rx="16"
            ry="5"
            fill="#f47285"
            style={{ opacity: 0 }}
          />
          <path
            ref={mouthLipLineRef}
            d={`M ${rig.mouth.cx - 28} ${rig.mouth.cy} Q ${rig.mouth.cx} ${
              rig.mouth.cy - 4
            } ${rig.mouth.cx + 28} ${rig.mouth.cy}`}
            fill="none"
            stroke={rig.lip}
            strokeWidth="3.5"
            strokeLinecap="round"
            style={{ opacity: 0 }}
          />
        </svg>

        {/* Subtle expression badges floating beside hair */}
        {effectiveEmotion === 'thinking' && (
          <div className="absolute top-[22%] right-[12%] px-3 py-1.5 rounded-2xl bg-zinc-900/90 border border-violet-500/40 text-violet-200 text-xs font-medium shadow-lg">
            💭 Thinking…
          </div>
        )}
        {effectiveEmotion === 'surprised' && (
          <div className="absolute top-[22%] right-[14%] px-2.5 py-1 rounded-full bg-zinc-900/90 border border-violet-500/50 text-violet-300 text-sm font-bold shadow-lg">
            ❗
          </div>
        )}
        {(effectiveEmotion === 'happy' || effectiveEmotion === 'playful') && isSpeaking && (
          <div className="absolute top-[24%] left-[12%] text-violet-300/90 text-lg">
            ✦
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
