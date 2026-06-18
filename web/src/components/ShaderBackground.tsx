'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { subscribeBg, getActivity } from '@/lib/bgSignal';

// Accent (#ff6a3d) in linear-ish rgb for additive blending on the dark canvas.
const AR = 1.0;
const AG = 0.42;
const AB = 0.24;

function makeDotTexture(): THREE.CanvasTexture {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

export default function ShaderBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    } catch {
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x0a0a0a, 1);

    const scene = new THREE.Scene();
    let W = window.innerWidth;
    let H = window.innerHeight;
    const camera = new THREE.OrthographicCamera(0, W, 0, H, -10, 10);
    camera.position.z = 5;

    // --- node field --------------------------------------------------------
    let N = 0;
    let xs = new Float32Array(0);
    let ys = new Float32Array(0);
    let vx = new Float32Array(0);
    let vy = new Float32Array(0);

    const MAX_LINES = 1600;
    const linePos = new Float32Array(MAX_LINES * 2 * 3);
    const lineCol = new Float32Array(MAX_LINES * 2 * 3);

    const pointGeo = new THREE.BufferGeometry();
    let pointPos = new Float32Array(0);
    let pointCol = new Float32Array(0);

    const dot = makeDotTexture();
    const pointMat = new THREE.PointsMaterial({
      size: 7,
      map: dot,
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: false,
    });
    const points = new THREE.Points(pointGeo, pointMat);
    points.frustumCulled = false;
    scene.add(points);

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
    lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const lines = new THREE.LineSegments(lineGeo, lineMat);
    lines.frustumCulled = false;
    scene.add(lines);

    function initNodes() {
      N = Math.max(36, Math.min(120, Math.floor((W * H) / 16000)));
      xs = new Float32Array(N);
      ys = new Float32Array(N);
      vx = new Float32Array(N);
      vy = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        xs[i] = Math.random() * W;
        ys[i] = Math.random() * H;
        const a = Math.random() * Math.PI * 2;
        const sp = 6 + Math.random() * 10; // px/sec
        vx[i] = Math.cos(a) * sp;
        vy[i] = Math.sin(a) * sp;
      }
      pointPos = new Float32Array(N * 3);
      pointCol = new Float32Array(N * 3);
      pointGeo.setAttribute('position', new THREE.BufferAttribute(pointPos, 3));
      pointGeo.setAttribute('color', new THREE.BufferAttribute(pointCol, 3));
    }

    function resize() {
      W = window.innerWidth;
      H = window.innerHeight;
      renderer.setSize(W, H, false);
      camera.left = 0;
      camera.right = W;
      camera.top = 0;
      camera.bottom = H;
      camera.updateProjectionMatrix();
      initNodes();
    }
    initNodes();
    resize();
    window.addEventListener('resize', resize);

    // --- pointer (smoothed) ------------------------------------------------
    const targetM = { x: -9999, y: -9999 };
    const mouse = { x: -9999, y: -9999 };
    let hasMouse = false;
    function onMove(e: MouseEvent) {
      targetM.x = e.clientX;
      targetM.y = e.clientY;
      hasMouse = true;
    }
    function onLeave() {
      hasMouse = false;
    }
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseout', onLeave);

    // --- news-data driven signals ------------------------------------------
    let pulseVal = 0;
    const unsub = subscribeBg((ev) => {
      if (ev.type === 'pulse') {
        pulseVal = 1;
        // a gentle outward kick from screen centre on each pulse
        for (let i = 0; i < N; i++) {
          const dx = xs[i] - W / 2;
          const dy = ys[i] - H / 2;
          const d = Math.hypot(dx, dy) || 1;
          vx[i] += (dx / d) * 8;
          vy[i] += (dy / d) * 8;
        }
      }
    });

    const CURSOR_R = 200;
    let raf = 0;
    let running = true;
    let last = performance.now();

    function frame(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      // density rises with how much news is loaded
      const density = Math.min(1, getActivity() / 36);
      const connR = 120 + density * 70;
      const connR2 = connR * connR;
      const globalBright = 0.6 + density * 0.5 + pulseVal * 0.7;
      pulseVal *= 0.95;
      if (pulseVal < 0.01) pulseVal = 0;

      if (hasMouse) {
        mouse.x += (targetM.x - mouse.x) * 0.08;
        mouse.y += (targetM.y - mouse.y) * 0.08;
      }

      // integrate + soft speed clamp + edge wrap
      for (let i = 0; i < N; i++) {
        vx[i] *= 0.99;
        vy[i] *= 0.99;
        xs[i] += vx[i] * dt;
        ys[i] += vy[i] * dt;
        if (xs[i] < -20) xs[i] = W + 20;
        else if (xs[i] > W + 20) xs[i] = -20;
        if (ys[i] < -20) ys[i] = H + 20;
        else if (ys[i] > H + 20) ys[i] = -20;

        pointPos[i * 3] = xs[i];
        pointPos[i * 3 + 1] = ys[i];
        pointPos[i * 3 + 2] = 0;
      }

      // base node brightness + cursor highlight
      for (let i = 0; i < N; i++) {
        let f = 0.22 + density * 0.12 + pulseVal * 0.5;
        if (hasMouse) {
          const dx = xs[i] - mouse.x;
          const dy = ys[i] - mouse.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < CURSOR_R * CURSOR_R) {
            f += (1 - Math.sqrt(d2) / CURSOR_R) * 1.1;
          }
        }
        pointCol[i * 3] = AR * f;
        pointCol[i * 3 + 1] = AG * f;
        pointCol[i * 3 + 2] = AB * f;
      }

      // connections
      let li = 0;
      const push = (x1: number, y1: number, x2: number, y2: number, b: number) => {
        if (li / 6 >= MAX_LINES) return;
        linePos[li] = x1; linePos[li + 1] = y1; linePos[li + 2] = 0;
        linePos[li + 3] = x2; linePos[li + 4] = y2; linePos[li + 5] = 0;
        const r = AR * b, g = AG * b, bl = AB * b;
        lineCol[li] = r; lineCol[li + 1] = g; lineCol[li + 2] = bl;
        lineCol[li + 3] = r; lineCol[li + 4] = g; lineCol[li + 5] = bl;
        li += 6;
      };

      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          const dx = xs[i] - xs[j];
          const dy = ys[i] - ys[j];
          const d2 = dx * dx + dy * dy;
          if (d2 < connR2) {
            const prox = 1 - Math.sqrt(d2) / connR;
            push(xs[i], ys[i], xs[j], ys[j], prox * 0.42 * globalBright);
          }
        }
        // link nearby nodes to the cursor — the "highlight on the mouse"
        if (hasMouse) {
          const dx = xs[i] - mouse.x;
          const dy = ys[i] - mouse.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < CURSOR_R * CURSOR_R) {
            const prox = 1 - Math.sqrt(d2) / CURSOR_R;
            push(xs[i], ys[i], mouse.x, mouse.y, prox * 0.9);
          }
        }
      }

      lineGeo.setDrawRange(0, li / 3);
      (lineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (lineGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      (pointGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (pointGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

      renderer.render(scene, camera);
      if (running) raf = requestAnimationFrame(frame);
    }

    function onVisibility() {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
      } else if (!running) {
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    }
    document.addEventListener('visibilitychange', onVisibility);

    if (reduce) {
      // one static frame, no loop
      frame(performance.now());
      running = false;
      cancelAnimationFrame(raf);
    } else {
      raf = requestAnimationFrame(frame);
    }

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      unsub();
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseout', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      pointGeo.dispose();
      lineGeo.dispose();
      pointMat.dispose();
      lineMat.dispose();
      dot.dispose();
      renderer.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className="webgl-bg" aria-hidden />;
}
