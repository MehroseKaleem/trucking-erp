"use client";

import { useEffect, useRef } from "react";

/**
 * Full-screen WebGL2 background: flowing lime "silk" light + a 3D perspective grid floor.
 * Lightweight by design: renders at reduced resolution, ~30 fps, pauses when the tab is hidden,
 * draws a single still frame for prefers-reduced-motion, and renders nothing without WebGL2.
 */

const VERT = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform float uIntensity;
uniform float uHorizon;
out vec4 outColor;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  p += uMouse * 0.05;
  float t = uTime;

  vec3 lime = vec3(0.83, 1.0, 0.23);
  vec3 col = vec3(0.024, 0.028, 0.024);

  // ── Silk: domain-warped noise folded into a sweeping ribbon of light
  vec2 q = vec2(fbm(p * 1.3 + vec2(0.0, t * 0.05)), fbm(p * 1.3 + vec2(5.2, 1.3) - t * 0.04));
  float f = fbm(p * 1.5 + 2.4 * q + vec2(t * 0.03, 0.0));
  float band = p.y - 0.18 + 0.28 * sin(p.x * 1.4 + t * 0.12) + 0.12 * sin(p.x * 3.1 - t * 0.09);
  float ribbon = exp(-pow(band * 3.0 - (f - 0.5) * 2.4, 2.0) * 1.3);
  float strands = 0.75 + 0.4 * (sin(p.x * 9.0 + f * 14.0 + t * 0.25) * 0.5 + 0.5);
  float silk = (pow(f, 2.0) * 1.7 + 0.12) * ribbon * strands;
  col += lime * silk * 0.5 * uIntensity;
  col += vec3(0.9, 1.0, 0.7) * pow(silk, 3.0) * 0.22 * uIntensity;

  // ── 3D floor: perspective grid receding to a glowing horizon
  float h = uHorizon;
  if (uv.y < h) {
    float d = h - uv.y;
    float z = 0.09 / d;                                   // depth
    vec2 g = vec2((uv.x - 0.5 + uMouse.x * 0.02) * z * 3.2 * uRes.x / uRes.y, z + t * 0.22);
    vec2 w = fwidth(g);
    vec2 l = abs(fract(g) - 0.5) / max(w, 1e-4);
    float line = 1.0 - clamp(min(l.x, l.y), 0.0, 1.0);
    float fade = smoothstep(0.0, h, d) * exp(-z * 0.08);
    col += lime * line * fade * 0.22 * uIntensity;
  }
  col += lime * exp(-abs(uv.y - h) * 38.0) * 0.07 * uIntensity;   // horizon glow

  // ── Vignette + film grain (keeps gradients smooth on cheap screens)
  col *= 1.0 - 0.55 * pow(length(uv - vec2(0.5, 0.55)), 2.2);
  col += (hash(gl_FragCoord.xy + t) - 0.5) * 0.012;
  outColor = vec4(col, 1.0);
}`;

export function ShaderBackground({ intensity = 0.6, horizon = 0.3, className = "" }: { intensity?: number; horizon?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return; // no WebGL2: the page's plain dark background shows instead

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "uRes");
    const uTime = gl.getUniformLocation(prog, "uTime");
    const uMouse = gl.getUniformLocation(prog, "uMouse");
    gl.uniform1f(gl.getUniformLocation(prog, "uIntensity"), intensity);
    gl.uniform1f(gl.getUniformLocation(prog, "uHorizon"), horizon);

    // Render below screen resolution — the image is soft by nature, and this keeps the GPU cool.
    const resize = () => {
      const small = window.innerWidth < 768;
      const scale = Math.min(window.devicePixelRatio || 1, 1) * (small ? 0.4 : 0.55);
      canvas.width = Math.max(1, Math.round(window.innerWidth * scale));
      canvas.height = Math.max(1, Math.round(window.innerHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener("resize", resize);

    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    const onMove = (e: PointerEvent) => {
      mouse.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      mouse.ty = -(e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now() - 20000; // start mid-flow so the first frame already looks alive
    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < 33) return; // ~30 fps
      last = now;
      mouse.x += (mouse.tx - mouse.x) * 0.05;
      mouse.y += (mouse.ty - mouse.y) * 0.05;
      gl.uniform1f(uTime, (now - start) / 1000);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const draw = () => {
      cancelAnimationFrame(raf);
      if (reduce) {
        gl.uniform1f(uTime, 20);
        gl.uniform2f(uMouse, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else if (!document.hidden) raf = requestAnimationFrame(frame);
    };
    const onVis = () => (document.hidden ? cancelAnimationFrame(raf) : draw());
    document.addEventListener("visibilitychange", onVis);
    draw();
    canvas.style.opacity = "1";

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [intensity, horizon]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={`pointer-events-none fixed inset-0 -z-10 h-full w-full opacity-0 transition-opacity duration-1000 print:hidden ${className}`}
    />
  );
}
