"use client";

import { useEffect, useRef } from "react";

/*
 * "Aurora", the offset-hedge.com background: a slow green weather system of
 * domain-warped noise drawn by a WebGL2 shader on one fixed canvas behind every
 * page. Scrolling moves through the field; scrolling fast brightens the mint
 * crests. Half resolution, about 30 frames a second, one still frame under
 * reduced motion, and the plain --bg ground when WebGL2 isn't available.
 */
const VERT = "#version 300 es\nin vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }";
const FRAG = `#version 300 es
precision highp float;
uniform vec2 R; uniform float T; uniform float S; uniform float V;
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), u.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p){ float a = 0.5, r = 0.0; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { r += a * n(p); p = m * p; a *= 0.5; } return r; }
void main(){
  vec2 uv = gl_FragCoord.xy / R.y;
  vec2 p = uv * 1.5 + vec2(0.0, -S * 3.2);
  vec2 q = vec2(fbm(p + T * 0.025), fbm(p + vec2(5.2, 1.3) - T * 0.02));
  vec2 w = vec2(fbm(p + 3.0 * q + vec2(1.7, 9.2) + T * 0.04), fbm(p + 3.0 * q + vec2(8.3, 2.8)));
  float f = fbm(p + 3.0 * w + S * 1.5);
  vec3 bg = vec3(0.027, 0.043, 0.039);
  vec3 deep = vec3(0.05, 0.2, 0.16);
  vec3 mint = vec3(0.486, 0.878, 0.737);
  vec3 amber = vec3(0.878, 0.651, 0.361);
  vec3 c = mix(bg, deep, smoothstep(0.35, 0.95, f) * 0.85);
  c = mix(c, mint, pow(smoothstep(0.6, 1.05, f), 3.0) * (0.22 + 0.25 * V) * length(q));
  c = mix(c, amber, pow(smoothstep(0.75, 1.1, w.x), 4.0) * 0.08);
  vec2 cu = gl_FragCoord.xy / R - 0.5;
  c = mix(bg, c, 1.0 - 0.9 * dot(cu, cu));
  o = vec4(c, 1.0);
}`;

export default function SiteBackground() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!canvas || !gl) return;
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uR = gl.getUniformLocation(prog, "R"), uT = gl.getUniformLocation(prog, "T");
    const uS = gl.getUniformLocation(prog, "S"), uV = gl.getUniformLocation(prog, "V");
    document.documentElement.classList.add("has-site-bg");

    let s = 0, v = 0, lastY = window.scrollY, lastT = performance.now(), lastFrame = 0, raf = 0;
    const fit = () => {
      const scale = Math.min(2, window.devicePixelRatio || 1) * 0.5;
      const w = Math.round(window.innerWidth * scale), h = Math.round(window.innerHeight * scale);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    };
    const draw = (t: number) => {
      fit();
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uR, canvas.width, canvas.height);
      gl.uniform1f(uT, t);
      gl.uniform1f(uS, s);
      gl.uniform1f(uV, v);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const still = () => draw(12);
      still();
      window.addEventListener("resize", still);
      return () => { window.removeEventListener("resize", still); document.documentElement.classList.remove("has-site-bg"); };
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - lastFrame < 32) return;
      lastFrame = now;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const target = Math.min(1, Math.max(0, window.scrollY / max));
      const speed = Math.min(1, Math.abs(window.scrollY - lastY) / Math.max(1, now - lastT) / 3);
      lastY = window.scrollY;
      lastT = now;
      v += (speed - v) * 0.12;
      s += (target - s) * 0.12;
      draw(now / 1000);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); document.documentElement.classList.remove("has-site-bg"); };
  }, []);

  return <canvas ref={ref} className="site-bg" aria-hidden />;
}
