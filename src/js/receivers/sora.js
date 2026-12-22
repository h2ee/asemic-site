// 소라 receiver

import { jongEntry } from './trail/jamoTrail.js';
import { renderDpr } from '../renderRes.js';
import { seededRng } from '../seed.js';

// 최대 원 수
export const MAX_SYL = 32;
export const MAX_WORDS = 9;
const MORPH_DUR = 0.8;
const WAVE_DUR = 2.4;

// 복잡도 파라미터
const M_MAX = 2.0; // 모드 상한
const N_MAX = 7.0; // 모드 상한

// 종성 잔물결
const DISP_FREQ = 12;
// 조음방법 주파수
const JONG_FREQ = [
    [0, 8],
    [0.33, 9.5],
    [0.5, 15],
    [0.75, 17],
    [1, 19],
];
// 조음위치 위상
const JONG_PHASE = 1.5 * Math.PI;

// 색 경계 폭
const COLOR_BLEND_K = 20;

function jongFreq(y) {
    let i = 1;
    while (i < JONG_FREQ.length - 1 && y > JONG_FREQ[i][0]) i++;
    const [y0, f0] = JONG_FREQ[i - 1],
        [y1, f1] = JONG_FREQ[i];
    return f0 + (f1 - f0) * Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
}

// 잔물결 계산
function jongRipple(JAMO, jong) {
    const e = jongEntry(JAMO, jong);
    if (!e?.pos) return [DISP_FREQ, 0];
    const [x, y] = e.pos;
    return [jongFreq(y), x * JONG_PHASE];
}

const VERT = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`;

const FRAG = `#version 300 es
#ifdef GL_ES
precision highp float;
#endif
#define PI      3.14159265
#define MAX_SYL ${MAX_SYL}
#define COLOR_BLEND_K ${COLOR_BLEND_K.toFixed(1)}

uniform vec2  u_resolution;
uniform float u_time;
uniform int   u_sylCount;
uniform vec2  u_pos[MAX_SYL];
uniform vec4  u_cells[MAX_SYL];
uniform vec4  u_prev[MAX_SYL];
uniform float u_morphT[MAX_SYL];
uniform float u_waveT[MAX_SYL];
uniform float u_radii[MAX_SYL];
uniform float u_sminK;
uniform float u_f3Norm[MAX_SYL];
uniform vec2  u_ripple[MAX_SYL]; // 종성 잔물결
uniform vec2  u_ripplePrev[MAX_SYL]; // 모프 시작값

out vec4 fragColor;

float rand(vec3 p){
  float sd = dot(p, vec3(13.1313, 17.3535, 31.2323));
  float sv = sin(sd) * 45678.54321;
  return fract(sv);
}

float chladniVal(float m, float n, float theta, float r) {
  float A = cos(m * theta) * cos(n * PI * r);
  float B = cos(n * theta) * cos(m * PI * r);
  return abs(A - B);
}

float chladniAtUV(vec4 params, vec2 p, vec2 sylPos, float aspect, float radius) {
  vec2 delta = p - sylPos;
  delta.x   *= aspect;
  float r     = length(delta) / radius;
  float theta = atan(delta.y, delta.x);
  return chladniVal(params.x, params.y, theta, r);
}

float smin(float a, float b, float k) {
  k *= 4.0;
  float h = max(k - abs(a - b), 0.0);
  return min(a, b) - h * h * 0.25 / k;
}

float eio(float t) {
  return t < 0.5 ? 2.0*t*t : -1.0+(4.0-2.0*t)*t;
}

vec4 interpParams(int i) {
  float mt = eio(clamp(u_morphT[i], 0.0, 1.0));
  return mix(u_prev[i], u_cells[i], mt);
}

vec3 calcNormal(int i, vec2 uv, float aspect, float hsc) {
  vec4  params = interpParams(i);
  vec2  pos    = u_pos[i];
  float radius = u_radii[i];
  vec2  e      = vec2(0.003, 0.0);
  float h0 = chladniAtUV(params, uv,       pos, aspect, radius) * hsc;
  float h1 = chladniAtUV(params, uv+e.xy,  pos, aspect, radius) * hsc;
  float h2 = chladniAtUV(params, uv+e.yx,  pos, aspect, radius) * hsc;
  return normalize(cross(
    vec3(uv+e.xy, h1) - vec3(uv, h0),
    vec3(uv+e.yx, h2) - vec3(uv, h0)
  ));
}

float sylSDF(int i, vec2 p, float aspect) {
  float radius = u_radii[i];
  vec2  delta  = p - u_pos[i];
  delta.x     *= aspect;

  float dist  = length(delta);
  float r     = dist / radius;
  float theta = atan(delta.y, delta.x);

  vec4  params  = interpParams(i);
  float m       = params.x;
  float n       = params.y;
  float wt      = u_waveT[i];

  float waveEnv = exp(-wt * 3.2);
  float waveSin = sin(wt * 8.0 * PI);
  float waveAmp = waveEnv * waveSin * 0.5;

  float d = chladniVal(m, n, theta, r);
  d *= 1.0 + waveAmp * 0.4;

  // sine 방식
  vec2  rip  = mix(u_ripplePrev[i], u_ripple[i], eio(clamp(u_morphT[i], 0.0, 1.0)));
  float disp = sin(r * rip.x + theta * 2.0 + rip.y) * 0.9;
  // noise 방식
  float disp2 = rand(vec3(floor(delta * 270.0), 0.0)) * 0.05;
  // 필압 효과
  float disp3 = cos(r * 2.0 + theta * 2.0) * 0.48;

  d += disp;
  d += disp2;
  d += disp3;

  float outside = max(0.0, r*0.9 - 1.0) * 2.0; // r*2.0, 0.8
  return d + outside + 0.2; // 오프셋
}

// 컬러 등고선
vec3 hue2rgb(float h) {
  float r = abs(h * 6.0 - 3.0) - 1.0;
  float g = 2.0 - abs(h * 6.0 - 2.0);
  float b = 2.0 - abs(h * 6.0 - 4.0);
  return clamp(vec3(r, g, b), 0.0, 1.0);
}

// 컬러 등고선
vec3 heatmap(float t, float choX, float choZ) {
  vec3  hue   = hue2rgb(choX * 0.82); // 색상
  float vivid = 0.20 + choZ * 0.80; // 채도
  vec3  peak  = mix(vec3(0.65), hue, vivid); // 포화 색
  vec3  dark  = peak * 0.15; // 마디선
  dark = peak * 1.5;
  if (t < 0.35) {
    return mix(dark, peak, t / 0.35);
  } else {
    return mix(peak, vec3(1.0), (t - 0.35) / 0.65);
  }
}

vec3 heatmap2(float t, float choX, float choZ) {
  vec3  hue   = hue2rgb(choX * 0.82);
  float vivid = 0.20 + choZ * 0.80;
  vec3  peak  = mix(vec3(0.65), hue, vivid);
  vec3  dark  = peak * 0.15;
  float midT = 0.15;
  if (t > midT) {
    return mix(dark, peak, t / midT);
  } else {
    return mix(peak, vec3(1.0), (t - midT) / 0.65);
  }
}

// 현재 사용
vec3 heatmap3(float t, float choX, float choZ) {
  vec3  hue   = hue2rgb(choX * 0.82);
  float vivid = 0.05 + choZ * 0.50;
  vec3  peak  = mix(vec3(0.95), hue, vivid);
  vec3  dark  = peak * 1.5;
  float midT = 0.1;
  if (t < midT) {
    return mix(dark, peak, t / midT);
  } else {
    return mix(peak, vec3(0.9804, 0.9882, 1.0), (t - midT) / 0.65); // 배경색
  }
}

void main() {
  int count = u_sylCount;
  if (count < 1) { fragColor = vec4(0.0); return; } // 프리멀티플라이드

  vec2  uv     = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y) / u_resolution;
  float aspect = u_resolution.x / u_resolution.y;

  // 그레인
  float shk_a = rand(vec3(uv, .0)) * 2. * PI;
  float shk_r = rand(vec3(uv, 1.)) * .005;
  vec2 shk = vec2(cos(shk_a), sin(shk_a)) * shk_r;

  // 색
  float d       = 1e9;
  float choXAcc = 0.0;
  float choZAcc = 0.0;
  float totalW  = 0.0;

  float dnMin = 1e9; // 최근접 원
  for (int i = 0; i < MAX_SYL; i++) {
    if (i >= count) break;
    vec2 dl = uv - u_pos[i];
    dl.x   *= aspect;
    dnMin   = min(dnMin, length(dl) / u_radii[i]);
  }

  for (int i = 0; i < MAX_SYL; i++) {
    if (i >= count) break;
    float di   = sylSDF(i, uv, aspect);
    vec4  cp   = interpParams(i);
    vec2  dl   = uv - u_pos[i];
    dl.x      *= aspect;
    float dn   = length(dl) / u_radii[i];
    float w    = exp(-(dn - dnMin) * COLOR_BLEND_K); // 최근접 원
    choXAcc   += cp.z * w;
    choZAcc   += cp.w * w;
    totalW    += w;
    d = smin(d, di, u_sminK);
  }
  choXAcc = choXAcc / totalW + 0.5 * (d * d + 0.001);
  choZAcc = choZAcc / totalW + 0.33 * (d * d + 0.001);

  // 존재감
  float presence = 0.0;
  for (int i = 0; i < MAX_SYL; i++) {
    if (i >= count) break;
    float radius = u_radii[i];
    vec2  delta  = uv - u_pos[i];
    delta.x     *= aspect;
    presence = max(presence, smoothstep(radius * 1.2, radius * 0.6, length(delta)));
  }
  if (presence < 0.001) { fragColor = vec4(0.0); return; }

  // 가짜 노멀
  vec3  nrmAcc = vec3(0.0);
  float nrmW   = 0.0;
  for (int i = 0; i < MAX_SYL; i++) {
    if (i >= count) break;
    float di  = sylSDF(i, uv, aspect);
    float w   = 1.0 / (di * di + 0.001);
    float hsc = mix(3.0, 7.0, u_f3Norm[i]);
    nrmAcc   += calcNormal(i, uv, aspect, hsc) * w;
    nrmW     += w;
  }
  vec3 nrm = normalize(nrmAcc / max(nrmW, 0.001));

  vec3 light = vec3(0.5, 0.8, 1.0);
  vec3  lightDir = normalize(light);
  float diff     = clamp(dot(nrm, lightDir), 0.0, 1.0);
  float spec     = pow(max(dot(reflect(-lightDir, nrm), vec3(0.0, 0.0, 1.0)), 0.0), 32.0);

  // 컬러 등고선
  float t   = clamp(d * 3.0, 0.0, 1.0);
  vec3  col = heatmap3(t, choXAcc, choZAcc);

  // 노멀 조명
  col = col * (0.82 + 0.18 * diff);
  col = clamp(col + spec * 0.12, 0.0, 1.0);

  // 흑백 등고선
  float fw      = fwidth(d) * 0.8;
  float lineStr = 1.0 - smoothstep(0.0, fw, abs(d));
  float band    = abs(fract(d * 1.5) - 0.5) * 2.0;
  float bandStr = (1.0 - smoothstep(0.0, fw * 2.0, band)) * 0.18;
  float dark    = clamp(lineStr + bandStr, 0.0, 1.0);
  dark = lineStr; // 등고선만
  // 등고선 겹치기
  col = mix(col, vec3(0.0), dark);

  // 프리멀티플라이드 출력
  fragColor = vec4(col * presence, presence);
}
`;

// Hz 변환
function f1ToM(f1Hz, choX = 0.5) {
    const range = M_MAX - 1.0;
    const base = 1.0 + ((f1Hz - 250) / (900 - 250)) * range;
    return Math.max(1.0, Math.min(M_MAX, base + (choX - 0.5) * 0.6));
}
function f2ToN(f2Hz) {
    const range = N_MAX - 1.0;
    return Math.max(1.0, Math.min(N_MAX, 1.0 + ((f2Hz - 580) / (2600 - 580)) * range));
}

function createShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error('[sora] Shader error:', gl.getShaderInfoLog(sh));
        gl.deleteShader(sh);
        return null;
    }
    return sh;
}
function createProgram(gl, vSrc, fSrc) {
    const vs = createShader(gl, gl.VERTEX_SHADER, vSrc);
    const fs = createShader(gl, gl.FRAGMENT_SHADER, fSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.error('[sora] Link error:', gl.getProgramInfoLog(prog));
        return null;
    }
    return prog;
}

export class SoraReceiver {
    constructor() {
        this._canvas = null;
        this._gl = null;
        this._prog = null;
        this._locs = {};
        this._raf = null;
        this._startT = performance.now();
        this._ownCanvas = false;
        this._cells = Array.from({ length: MAX_SYL }, () => [2.0, 3.0, 0.5, 0.33]);
        this._prevCells = Array.from({ length: MAX_SYL }, () => [2.0, 3.0, 0.5, 0.33]);
        this._positions = Array.from({ length: MAX_SYL }, () => [0.5, 0.5]);
        this._radii = Array(MAX_SYL).fill(0.1);
        this._morphStart = Array(MAX_SYL).fill(-999);
        this._waveStart = Array(MAX_SYL).fill(-999);
        this._f3Norms = Array(MAX_SYL).fill(0.5);
        this._ripple = Array.from({ length: MAX_SYL }, () => [DISP_FREQ, 0]); // 종성 잔물결
        this._prevRipple = Array.from({ length: MAX_SYL }, () => [DISP_FREQ, 0]);
        this._frozen = Array(MAX_SYL).fill(false);
        this._wordPositions = new Map(); // 단어 위치
        this._wordRadii = new Map(); // 단어 반경
        this._rect = null; // 글자 영역
        this.sylSize = 150; // 음절 크기
        this._sylCount = 0;
        this._sminK = 0.06;
        this.lineHeightRatio = 1.5;
        this.maxWords = MAX_WORDS; // 최대 원 수

        // 패널 노브
        this.spreadX = 1;
        this.spreadY = 1;
        this.knobFields = { spacing: 'spreadX', leading: 'spreadY' }; // 노브 필드
        // 노브 범위
        this.knobRange = { leading: [0.8, 1.3] };
    }

    // 크기 배율
    _sizeMult() {
        return this.sylSize / (this._ctlBase?.sylSize ?? this.sylSize);
    }
    // 퍼진 자리
    _spread([u, v]) {
        const r = this._rect;
        const cu = r ? (r.x + r.w / 2) / window.innerWidth : 0.5;
        const cv = r ? (r.y + r.h / 2) / window.innerHeight : 0.5;
        return [cu + (u - cu) * this.spreadX, cv + (v - cv) * this.spreadY];
    }

    async init(canvas) {
        if (canvas) {
            this._canvas = canvas;
        } else {
            this._canvas = document.createElement('canvas');
            this._canvas.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;';
            document.body.appendChild(this._canvas);
            this._ownCanvas = true;
        }
        this._resize();
        window.addEventListener('resize', this._onResize);

        // 버퍼 보존
        const gl = this._canvas.getContext('webgl2', { preserveDrawingBuffer: true });
        if (!gl) {
            console.error('[sora] WebGL2 not supported');
            return;
        }
        this._gl = gl;

        this._prog = createProgram(gl, VERT, FRAG);
        if (!this._prog) return;
        gl.useProgram(this._prog);

        gl.enable(gl.BLEND);
        // 블렌딩
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
        const pos = gl.getAttribLocation(this._prog, 'position');
        gl.enableVertexAttribArray(pos);
        gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

        this._locs = {
            res: gl.getUniformLocation(this._prog, 'u_resolution'),
            time: gl.getUniformLocation(this._prog, 'u_time'),
            count: gl.getUniformLocation(this._prog, 'u_sylCount'),
            sminK: gl.getUniformLocation(this._prog, 'u_sminK'),
        };
        for (let i = 0; i < MAX_SYL; i++) {
            this._locs[`pos_${i}`] = gl.getUniformLocation(this._prog, `u_pos[${i}]`);
            this._locs[`cell_${i}`] = gl.getUniformLocation(this._prog, `u_cells[${i}]`);
            this._locs[`prev_${i}`] = gl.getUniformLocation(this._prog, `u_prev[${i}]`);
            this._locs[`morph_${i}`] = gl.getUniformLocation(this._prog, `u_morphT[${i}]`);
            this._locs[`wave_${i}`] = gl.getUniformLocation(this._prog, `u_waveT[${i}]`);
            this._locs[`f3_${i}`] = gl.getUniformLocation(this._prog, `u_f3Norm[${i}]`);
            this._locs[`rad_${i}`] = gl.getUniformLocation(this._prog, `u_radii[${i}]`);
            this._locs[`rip_${i}`] = gl.getUniformLocation(this._prog, `u_ripple[${i}]`);
            this._locs[`ripPrev_${i}`] = gl.getUniformLocation(this._prog, `u_ripplePrev[${i}]`);
        }

        this._raf = requestAnimationFrame(this._animate);
    }

    // 글자 영역 설정
    setRect(rect) {
        this._rect = rect ?? null;
    }

    // 단어 원 목록
    wordAnchors() {
        const W = window.innerWidth;
        const H = window.innerHeight;
        return (this._slotWordIds ?? []).map((wordId, i) => ({
            wordId,
            x: this._positions[i][0] * W,
            y: this._positions[i][1] * H,
            // 반경
            r: this._radii[i] * H,
        }));
    }

    // 미정 단어 자리
    pendingAnchor(wordId) {
        const [u, v] = this._spread(this._wordPositions.get(wordId) ?? this._wordPos(wordId));
        const r = (this._wordRadii.get(wordId) ?? this._wordRadius(wordId)) * this._sizeMult();
        return { wordId, x: u * window.innerWidth, y: v * window.innerHeight, r: r * window.innerHeight };
    }

    // 원 배정
    _wordPos(wid) {
        const MARGIN = 0.22;
        const rnd = seededRng('sora-pos', wid);
        return this._toRect(MARGIN + rnd() * (1 - MARGIN * 2), MARGIN + rnd() * (1 - MARGIN * 2));
    }
    _wordRadius(wid) {
        // 영역 배율
        const rectScale = this._rect ? this._rect.h / window.innerHeight : 1;
        // 기본 반경
        const baseRadius = ((this._ctlBase?.sylSize ?? this.sylSize) / 550) * rectScale;
        return baseRadius * (seededRng('sora-r', wid)() * 0.75 + 0.25);
    }

    // 영역 uv 변환
    _toRect(u, v) {
        const r = this._rect;
        if (!r) return [u, v];
        // 논리 크기
        return [(r.x + u * r.w) / window.innerWidth, (r.y + v * r.h) / window.innerHeight];
    }

    // update
    update(sylItems, positions, JAMO) {
        if (!JAMO) return;
        const nowSec = (performance.now() - this._startT) / 1000;

        // 단어별 그룹화
        const wordGroups = new Map();
        (sylItems ?? []).forEach((syl, i) => {
            const wid = syl.wordId ?? 0;
            if (!wordGroups.has(wid)) wordGroups.set(wid, []);
            wordGroups.get(wid).push({ syl, pos: positions[i] ?? [0.5, 0.5] });
        });

        const wordIds = [...wordGroups.keys()].sort((a, b) => a - b);
        const slotCount = Math.min(wordIds.length, this.maxWords, MAX_SYL);

        // 단어 자리 배정
        for (const wid of wordIds) {
            if (!this._wordPositions.has(wid)) this._wordPositions.set(wid, this._wordPos(wid));
            if (!this._wordRadii.has(wid)) this._wordRadii.set(wid, this._wordRadius(wid));
        }
        // 단어 정리
        for (const wid of this._wordPositions.keys()) {
            if (!wordGroups.has(wid)) {
                this._wordPositions.delete(wid);
                this._wordRadii.delete(wid);
            }
        }

        // 슬롯 업데이트
        for (let slotIdx = 0; slotIdx < slotCount; slotIdx++) {
            const wid = wordIds[slotIdx];
            const group = wordGroups.get(wid);
            const lastSyl = group[group.length - 1];

            const isComplete = wordIds.some(w => w > wid);
            this._frozen[slotIdx] = isComplete;
            this._positions[slotIdx] = this._spread(this._wordPositions.get(wid));
            this._radii[slotIdx] = this._wordRadii.get(wid) * this._sizeMult();

            if (isComplete) continue;

            const jungEntry = JAMO[lastSyl.syl.jung];
            const choEntry = JAMO[lastSyl.syl.cho]?.cho;
            if (!jungEntry?.pos) continue;

            const [f1, f2] = jungEntry.pos;
            const choX = choEntry?.pos?.[0] ?? 0.5;
            const choZ = choEntry?.pos?.[2] ?? 0.33;
            const f3Hz = jungEntry.pos[2] ?? 2500;
            const f3Norm = Math.max(0, Math.min(1, (f3Hz - 2080) / (3200 - 2080)));
            this._f3Norms[slotIdx] = f3Norm;

            const next = [f1ToM(f1, choX), f2ToN(f2), choX, choZ];
            const cur = this._cells[slotIdx];
            // 종성 변경
            const nextRip = jongRipple(JAMO, lastSyl.syl.jong);
            const curRip = this._ripple[slotIdx];

            const changed =
                next.some((v, j) => Math.abs(v - cur[j]) > 0.01) ||
                nextRip.some((v, j) => Math.abs(v - curRip[j]) > 0.01);
            if (changed) {
                // 모프 인터럽트
                const elapsed = nowSec - this._morphStart[slotIdx];
                const rawT = Math.min(elapsed / MORPH_DUR, 1.0);
                const eased = rawT < 0.5 ? 2 * rawT * rawT : -1 + (4 - 2 * rawT) * rawT;
                const prev = this._prevCells[slotIdx];
                this._prevCells[slotIdx] = cur.map((v, j) => prev[j] + (v - prev[j]) * eased);
                this._cells[slotIdx] = next;
                const prevRip = this._prevRipple[slotIdx];
                this._prevRipple[slotIdx] = curRip.map((v, j) => prevRip[j] + (v - prevRip[j]) * eased);
                this._ripple[slotIdx] = nextRip;
                this._morphStart[slotIdx] = nowSec;
                this._waveStart[slotIdx] = nowSec;
            }
        }

        this._sylCount = slotCount;
        this._slotWordIds = wordIds.slice(0, slotCount);
        for (let i = slotCount; i < MAX_SYL; i++) {
            this._frozen[i] = false;
        }
    }

    // 제출 계약

    // 큐 비우기
    async flushQueue() {
        for (let i = 0; i < MAX_SYL; i++) {
            this._prevCells[i] = [...this._cells[i]];
            this._prevRipple[i] = [...this._ripple[i]];
            this._morphStart[i] = -999;
            this._waveStart[i] = -999;
        }
        await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
    }

    // 캡처
    captureFrame() {
        if (!this._gl || !this._canvas) return null;
        this._render(); // 마지막 렌더
        return this._canvas.toDataURL('image/png');
    }

    // 누적 비우기
    clearAccum() {
        this._cells = Array.from({ length: MAX_SYL }, () => [2.0, 3.0, 0.5, 0.33]);
        this._prevCells = Array.from({ length: MAX_SYL }, () => [2.0, 3.0, 0.5, 0.33]);
        this._positions = Array.from({ length: MAX_SYL }, () => [0.5, 0.5]);
        this._radii = Array(MAX_SYL).fill(0.1);
        this._morphStart = Array(MAX_SYL).fill(-999);
        this._waveStart = Array(MAX_SYL).fill(-999);
        this._f3Norms = Array(MAX_SYL).fill(0.5);
        this._ripple = Array.from({ length: MAX_SYL }, () => [DISP_FREQ, 0]);
        this._prevRipple = Array.from({ length: MAX_SYL }, () => [DISP_FREQ, 0]);
        this._frozen = Array(MAX_SYL).fill(false);
        this._wordPositions.clear();
        this._wordRadii.clear();
        this._slotWordIds = [];
        this._sylCount = 0;
        this._render(); // 즉시 렌더
    }

    dispose() {
        cancelAnimationFrame(this._raf);
        window.removeEventListener('resize', this._onResize);
        if (this._ownCanvas && this._canvas?.parentNode) this._canvas.parentNode.removeChild(this._canvas);
        if (this._gl && this._prog) this._gl.deleteProgram(this._prog);
        this._gl = null;
    }

    _animate = () => {
        this._raf = requestAnimationFrame(this._animate);
        this._render();
    };

    _render() {
        const gl = this._gl;
        if (!gl) return;
        const nowSec = (performance.now() - this._startT) / 1000;
        const l = this._locs;

        gl.viewport(0, 0, this._canvas.width, this._canvas.height);
        // 투명 배경
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.uniform2f(l.res, this._canvas.width, this._canvas.height);
        gl.uniform1f(l.time, nowSec);
        gl.uniform1i(l.count, this._sylCount);
        gl.uniform1f(l.sminK, this._sminK);

        for (let i = 0; i < MAX_SYL; i++) {
            const c = this._cells[i];
            const pv = this._prevCells[i];
            const p = this._positions[i];
            const mt = Math.min((nowSec - this._morphStart[i]) / MORPH_DUR, 1.0);
            const wt = Math.min((nowSec - this._waveStart[i]) / WAVE_DUR, 1.0);
            gl.uniform2f(l[`pos_${i}`], p[0], p[1]);
            gl.uniform4f(l[`cell_${i}`], c[0], c[1], c[2], c[3]);
            gl.uniform4f(l[`prev_${i}`], pv[0], pv[1], pv[2], pv[3]);
            gl.uniform1f(l[`morph_${i}`], mt);
            gl.uniform1f(l[`wave_${i}`], wt);
            gl.uniform1f(l[`f3_${i}`], this._f3Norms[i]);
            gl.uniform1f(l[`rad_${i}`], this._radii[i]);
            gl.uniform2fv(l[`rip_${i}`], this._ripple[i]);
            gl.uniform2fv(l[`ripPrev_${i}`], this._prevRipple[i]);
        }

        gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    _resize() {
        if (!this._canvas) return;
        const dpr = renderDpr(2); // 해상도 상한
        this._canvas.width = window.innerWidth * dpr;
        this._canvas.height = window.innerHeight * dpr;
    }

    _onResize = () => {
        this._resize();
    };
}
