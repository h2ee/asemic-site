// 균사 receiver

import * as THREE from 'three';
import { renderDpr } from '../renderRes.js';
import { seededRng } from '../seed.js';

// 파라미터
const D3_DISPLACE_DEFAULT = true;

// 경로 함수
const pathSrc = `
vec3 orbitalPoint(float r, float freq, float angle, float theta, float phi, float e) {
    vec3 axis = vec3(sin(phi)*cos(theta), sin(phi)*sin(theta), cos(phi));
    vec3 up   = abs(axis.z) < 0.99 ? vec3(0,0,1) : vec3(1,0,0);
    vec3 u    = normalize(cross(axis, up));
    vec3 v    = cross(axis, u) * 1.2; // 임의 조정
    float a   = freq * (1.0/3200.0) * angle;
    return r * cos(a)*u + r*(1.0-e) * sin(a)*v;
}

vec3 syllablePath(vec3 start, vec3 center, vec3 cho, float f1, float f2, float f3,
                float amp, float t, float yang, float diph) {
    float angle = t * TWO_PI * 5.0; // 에피사이클 회전
    float r1 = amp*(1.0/1.75), r2=r1*0.5, r3=r1*0.25;

    vec3 ep1 = orbitalPoint(r1, f1, angle, cho.x * TWO_PI,           cho.y * PI, 0.03);
    vec3 ep2 = orbitalPoint(r2, f2, angle, cho.y * TWO_PI + yang*PI, cho.z * PI, 0.25);
    vec3 ep3 = orbitalPoint(r3, f3, angle, cho.z * TWO_PI + diph*PI, yang  * PI, 0.65);

    vec3 ep4 = orbitalPoint(r3*0.4, f1*1.7, angle*1.3, cho.x*PI, cho.z*TWO_PI, 0.99);

    return center + ep1 + ep2 + ep3 - ep4*1.3; // 임의 조정
}
`;

// 경로 JS 사본
function orbitalPointJS(r, freq, angle, theta, phi, e) {
    const axis = new THREE.Vector3(Math.sin(phi) * Math.cos(theta), Math.sin(phi) * Math.sin(theta), Math.cos(phi));
    const up = Math.abs(axis.z) < 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(axis, up).normalize();
    const v = new THREE.Vector3().crossVectors(axis, u).multiplyScalar(1.2);
    const a = freq * (1 / 3200) * angle;
    return u.multiplyScalar(r * Math.cos(a)).addScaledVector(v, r * (1 - e) * Math.sin(a));
}
function syllablePathJS(center, cho, f1, f2, f3, amp, t, yang, diph) {
    const PI = 3.14159;
    const TWO_PI = 6.28318;
    const angle = t * TWO_PI * 5.0;
    const r1 = amp * (1 / 1.75);
    const r2 = r1 * 0.5;
    const r3 = r1 * 0.25;
    const ep1 = orbitalPointJS(r1, f1, angle, cho.x * TWO_PI, cho.y * PI, 0.03);
    const ep2 = orbitalPointJS(r2, f2, angle, cho.y * TWO_PI + yang * PI, cho.z * PI, 0.25);
    const ep3 = orbitalPointJS(r3, f3, angle, cho.z * TWO_PI + diph * PI, yang * PI, 0.65);
    const ep4 = orbitalPointJS(r3 * 0.4, f1 * 1.7, angle * 1.3, cho.x * PI, cho.z * TWO_PI, 0.99);
    return center.clone().add(ep1).add(ep2).add(ep3).addScaledVector(ep4, -1.3);
}
// 경계 여백
const GLYPH_BOX_PAD = 0.08;

// 셰이더

// 공통 vert
const vertSrc = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position, 1.0);
}
`;

// SDF 유틸
const sdfSrc = `
#define MAX_STEPS 20
#define MAX_DIST  20.0
#define EPS       5e-3
#define PI        3.14159
#define TWO_PI    6.28318
#define MAX_SYL   1

uniform vec2  u_resolution;
uniform float u_time;

uniform vec3  u_ro;
uniform mat3  u_camMat;
uniform float u_fov;

uniform vec3  u_start;
uniform vec3  u_center;
uniform vec3  u_cho;
uniform vec3  u_end;
uniform vec3  u_jung;
uniform vec3  u_hubCenters[2]; // 허브 중심
uniform float u_connCount; // 연결 개수
uniform float u_amp;
// 글자 배율
uniform float u_glyphScale;
uniform float u_yangseong;
uniform float u_diphthong;
uniform float u_growT;
uniform float u_d3Displace; // 노이즈 방식

// 재질 ID
float g_matID;

float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
    vec3 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * (h*1.0)) - r; // 약간 끊김 0.95
}

// HSL 변환
vec3 hsl2rgb(vec3 c) {
    vec3 rgb = clamp(abs(mod(c.x*6.0+vec3(0,4,2),6.0)-3.0)-1.0, 0.0, 1.0);
    return c.z + c.y*(rgb-0.5)*(1.0-abs(2.0*c.z-1.0));
}

// 초성 색
vec3 choToColor(vec3 cho) {
    float h = cho.x * 0.70;
    float s = 0.15 + cho.z * 0.75;
    float l = 0.45 + (cho.y - 0.5) * 0.12;
    return hsl2rgb(vec3(h, s, l));
}

float sdSphere(vec3 p, float r) { return length(p) - r; }

float opSmoothUnion(float d1, float d2, float k) {
    float h = max(k - abs(d1 - d2), 0.0);
    return min(d1, d2) - h * h * 0.25 / k;
}

vec3 opTwistPoint(vec3 p) {
    const float k = 0.5;
    float c = cos(k * p.y);
    float s = sin(k * p.y);
    mat2 m = mat2(c, -s, s, c);
    return vec3(m * p.xz, p.y);
}

float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f); // smoothstep

    return mix(mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), u.x),
                   mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), u.x), u.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), u.x),
                   mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), u.x), u.y), u.z);
}

float displacement(vec3 p) {
    return sin(p.y * 10.0) * 0.1;
}

${pathSrc}

// 경로 텍스처
uniform sampler2D u_pathTex;
uniform float     u_usePathTex;
// 묶음 범위
#define PATH_TEX_W 151.0
#define PATH_TEX_H 5.0
vec4 pathTexel(float i, float row) {
  return texture2D(u_pathTex, vec2((i + 0.5) / PATH_TEX_W, (row + 0.5) / PATH_TEX_H));
}

// 먼 구간 건너뛰기
#define CHUNK_CULL 1
#define CHUNK_N    5 // 묶음 크기
#define CULL_EPS   1e-4

float taperNoiseAt(float t0) {
  return 0.8 + 0.6 * noise(vec3(t0 * 18.0, u_cho.x * 7.0, u_cho.z * 3.0));
}

// 혹 하나
void lumpAt(int j, out float lt, out vec3 lumpPos, out float lumpR) {
  float f1 = u_jung.x, f2 = u_jung.y, f3 = u_jung.z;
  float amp = u_amp, yang = u_yangseong, diph = u_diphthong;
  float k = 0.08, rad = 0.007;
  float seed = u_cho.x * 13.7 + u_cho.z * 5.3 + f1 * 0.01;
  float numLumps = 20.0 + u_cho.z * 34.0;
  float fj = float(j) * 91.7;

    // 혹 구간
    float jitter = hash(vec3(fj + seed * 3.1, seed, fj * 0.37));
    lt = (float(j) + 0.15 + jitter * 0.05) / numLumps;

    float dt = 0.01;
    vec3 pathPos = syllablePath(u_start, u_center, u_cho, f1, f2, f3, amp, lt, yang, diph);

    // 혹 방향
    float side = hash(vec3(fj * 1.7 + seed, fj, seed * 0.9)) > 0.5 ? 1.0 : -1.0;
    vec3 perpDir = normalize(vec3(
      hash(vec3(fj * 2.3 + seed, 1.0, fj)) * 2.0 - 1.0,
      side * (0.6 + 0.4 * hash(vec3(fj * 4.1 + seed, 2.0, fj))), // 위/아래 쪽으로 치우침
      hash(vec3(fj * 5.1 + seed, 3.0, fj)) * 2.0 - 1.0
    ));

// 혹 크기
    float taperBaseAtLt  = 0.1 + 0.9 * sin(lt * PI);
    float taperNoiseAtLt = 0.85 + 0.05 * noise(vec3(lt * 18.0, u_cho.x * 7.0, u_cho.z * 3.0));
    float bodyR = rad * taperBaseAtLt * taperNoiseAtLt + k * 0.75; // 관절 보정

    lumpR  = rad * (1.0 + hash(vec3(fj * 13.7 + seed, seed, 1.0)) * 1.8) * 2.2; // 크기 0.8배
    // 혹 위치
    lumpPos = pathPos + perpDir * bodyR;
}

float map(vec3 p) {
  p = u_center + (p - u_center) / u_glyphScale; // 기준 크기 공간
  float f1   = u_jung.x;
  float f2   = u_jung.y;
  float f3   = u_jung.z;
  float amp  = u_amp;
  float yang = u_yangseong;
  float diph = u_diphthong;
  float num  = 150.0;
  float k    = 0.08;
  float rad  = 0.007;
  float d    = MAX_DIST;

  // 루프 밖 계산
  float d2 = sin(p.y * 10.0) * 0.1 * 0.175-0.0155; // 루프 밖 계산
  float d3 = u_d3Displace > 0.5 ? 0.008 * noise(p * 95.0) : 0.0; // 진폭·주파수
  // 납작한 캡슐
  vec3 twistedP = opTwistPoint(p);
  twistedP *= 0.85;
  twistedP.y = twistedP.y + 4.0;
  twistedP.xz = twistedP.xz * 1.1;
  // 경로 텍스처
  vec4 pathA = pathTexel(0.0, 0.0);

#if CHUNK_CULL
  bool  cull  = u_growT >= 1.0 && u_usePathTex > 0.5;
  // 건너뛰기 상한
  float cullM = max(pathTexel(0.0, 4.0).x, length(u_center + u_end));
#endif
  for (int c = 0; c < int(num) / CHUNK_N; c++) {
    if (float(c * CHUNK_N) / num > u_growT) break;
#if CHUNK_CULL
    if (cull && c < int(num) / CHUNK_N - 1) {
      vec4  S  = pathTexel(float(c), 3.0);
      float dc = length(p - S.xyz) - S.w; // 묶음 거리
      // 건너뛰기 조건
      if (dc - rad * 1.4 + d2 + d3 >= d + k + CULL_EPS && 45.0 * dc - cullM - 0.8 >= d + 0.008 + CULL_EPS) continue;
    }
#endif
    pathA = pathTexel(float(c * CHUNK_N), 0.0); // 묶음 첫 점
  for (int j = 0; j < CHUNK_N; j++) {
    int i = c * CHUNK_N + j;
    float t0  = float(i)     / num;
    float t1  = float(i + 1) / num;
    if (t0 > u_growT) break;
    float t1c = min(t1, u_growT);
    vec3 a, b;
    float taperNoise;
    if (u_usePathTex > 0.5) {
      a = pathA.xyz;
      taperNoise = pathA.w;
      // 자라는 끝 구간
      if (t1 <= u_growT) {
        pathA = pathTexel(float(i + 1), 0.0);
        b = pathA.xyz;
      } else {
        b = syllablePath(u_start, u_center, u_cho, f1, f2, f3, amp, t1c, yang, diph);
      }
    } else {
      a = syllablePath(u_start, u_center, u_cho, f1, f2, f3, amp, t0,  yang, diph);
      b = syllablePath(u_start, u_center, u_cho, f1, f2, f3, amp, t1c, yang, diph);
      taperNoise = taperNoiseAt(t0);
    }
    float pull = step(0.99, u_growT);
    b = mix(b, u_center + u_end, pull * step(u_growT - 0.001, t1));

    // 비틀린 캡슐
    float twistedCapsule = sdCapsule(twistedP, a, b, rad);
    
    // 얇은 선
    vec3 p1 = p;
    p1 = (p1 - a) * 45.0;
    float thinD = opSmoothUnion(d, sdCapsule(p1, a, b, 0.8), 0.008);
    
    // 굵기 변화
    float taperBase  = 0.7 + 0.3 * sin(t0 * PI); // 0.3~1.0 범위
    // 굵기 노이즈
    float taper = taperBase * taperNoise;
    float d1 = sdCapsule(p, a, b, rad * taper);

    // 표면 결
    float displaced = d1 + d2;
    if (u_d3Displace > 0.5) displaced += d3; // 고주파 노이즈

    d = opSmoothUnion(d, displaced, k);
    // 부드러운 합치기
    
    d = min(d, thinD); // 얇은 부분
    
  }
  }

  // 혹
  float seed = u_cho.x * 13.7 + u_cho.z * 5.3 + f1 * 0.01;
  float numLumps = 20.0 + u_cho.z * 34.0; // 혹 개수
  float dLump = MAX_DIST;

  vec3 placed[54];
  int  placedCount = 0;

  for (int c = 0; c < 2; c++) {
    if (float(c) >= u_connCount) break;
    float connOn = step(0.99, u_growT);
    if (connOn > 0.5) {
        vec3 hub = u_center + (u_hubCenters[c] - u_center) / u_glyphScale; // 허브
        float cSeed = seed + float(c) * 7.0; // 연결 시드

        vec3 mid = mix(u_center, hub, 0.5);
        mid += vec3(hash(vec3(cSeed, 1.0, 2.0)) - 0.5, hash(vec3(cSeed, 3.0, 4.0)) - 0.5, 0.0) * 0.8; // 휘어짐 세기

        float dConn = min(
            sdCapsule(p, u_center, mid, rad * 1.8),
            sdCapsule(p, mid, hub, rad * 0.3)
        );

        // 앵커
        float dAnchor = sdSphere(p - hub, rad * 0.2);
        dConn = opSmoothUnion(dConn, dAnchor, k * 1.6); // 앵커 녹이기

        d = opSmoothUnion(d, dConn, k * 1.4);
    }
  }

  for (int j = 0; j < 54; j++) {
    if (float(j) >= numLumps * u_growT) break;
    float lt, lumpR;
    vec3 lumpPos;
    if (u_usePathTex > 0.5) {
      vec4 L = pathTexel(float(j), 1.0);
      lumpPos = L.xyz;
      lumpR = L.w;
      lt = pathTexel(float(j), 2.0).x;
    } else {
      lumpAt(j, lt, lumpPos, lumpR);
    }
    if (lt > u_growT) continue; // 미도달 건너뛰기

    placed[placedCount] = lumpPos;
    placedCount++;

    float dl = sdSphere(p - lumpPos, lumpR);
    dLump = min(dLump, dl);
  }

  // 몸통·혹 섞기
  float lumpK = 0.012;
  float h = clamp(0.5 + 0.5 * (dLump - d) / lumpK, 0.0, 1.0);
  g_matID = 1.0 - h; // 재질
  d = mix(dLump, d, h) - lumpK * h * (1.0 - h);

  return d * u_glyphScale;
}


// 경계 판정
#define BOUND_MARGIN 0.45
// 연결 실
#define CONN_MARGIN  0.75

bool hitSphere(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 oc = ro - c;
  float b = dot(oc, rd);
  float h = b * b - (dot(oc, oc) - r * r);
  return h >= 0.0 && (-b + sqrt(h)) > 0.0;
}

// 광선 거리
bool hitCapsule(vec3 ro, vec3 rd, vec3 pa, vec3 pb, float r) {
  vec3 ba = pb - pa, oa = ro - pa;
  float baba = dot(ba, ba), bard = dot(ba, rd), baoa = dot(ba, oa), rdoa = dot(rd, oa), oaoa = dot(oa, oa);
  float a = baba - bard * bard;
  float b = baba * rdoa - baoa * bard;
  float c = baba * oaoa - baoa * baoa - r * r * baba;
  float h = b * b - a * c;
  if (h >= 0.0 && a > 1e-6) {
    float t = (-b - sqrt(h)) / a;
    float y = baoa + t * bard;
    if (y > 0.0 && y < baba) return true;
  }
  return hitSphere(ro, rd, pa, r) || hitSphere(ro, rd, pb, r);
}

bool hitSyllableBounds(vec3 ro, vec3 rd) {
  float R = (max(1.3 * u_amp, length(u_end)) + BOUND_MARGIN) * u_glyphScale;
  if (hitSphere(ro, rd, u_center, R)) return true;
  if (u_growT >= 0.99) {
    for (int c = 0; c < 2; c++) {
      if (float(c) >= u_connCount) break;
      if (hitCapsule(ro, rd, u_center, u_hubCenters[c], CONN_MARGIN * u_glyphScale)) return true;
    }
  }
  return false;
}

float raymarch(vec3 ro, vec3 rd) {
  float t = 0.0;
  for (int i = 0; i < MAX_STEPS; i++) {
    float d = map(ro + rd * t);
    if (d < EPS * u_glyphScale) return t; // 명중 임계
    t += d;
    if (t > MAX_DIST) break;
  }
  return -1.0;
}

vec3 estimateNormal(vec3 p) {
  vec2 e = vec2(0.005 * u_glyphScale, 0.0);
  return normalize(vec3(
    map(p + e.xyy) - map(p - e.xyy),
    map(p + e.yxy) - map(p - e.yxy),
    map(p + e.yyx) - map(p - e.yyx)
  ));
}

// 범프 맵
float bumpMap(vec3 p) {
  return 0.05 * noise(p * 105.0); // 진폭·주파수
}

vec3 applyBump(vec3 p, vec3 n) {
  p = u_center + (p - u_center) / u_glyphScale; // 범프 공간
  vec2 e = vec2(0.005, 0.0);
  vec3 grad = vec3(
    bumpMap(p + e.xyy) - bumpMap(p - e.xyy),
    bumpMap(p + e.yxy) - bumpMap(p - e.yxy),
    bumpMap(p + e.yyx) - bumpMap(p - e.yyx)
  );
  return normalize(n + grad * 12.0);
}

float rand(vec3 p){
  float sd  = dot(p, vec3(13.4545, 17.1717, 31.3131));
  float sd2 = dot(p, vec3(23.4545, 27.1717, 11.3131));
  return fract(sin(sd + sd2) * 45678.54321);
}
`;

// 경로 패스
const pathFrag = `
#ifdef GL_ES
precision highp float;
#endif

${sdfSrc}

void main() {
    float i   = floor(gl_FragCoord.x);
    float row = floor(gl_FragCoord.y);
    if (row < 0.5) {
        float t0 = i / 150.0;
        vec3 P = syllablePath(u_start, u_center, u_cho, u_jung.x, u_jung.y, u_jung.z, u_amp, t0, u_yangseong, u_diphthong);
        gl_FragColor = vec4(P, taperNoiseAt(t0));
    } else if (row < 2.5) {
        float lt, lumpR;
        vec3 lumpPos;
        lumpAt(int(i), lt, lumpPos, lumpR);
        gl_FragColor = row < 1.5 ? vec4(lumpPos, lumpR) : vec4(lt, 0.0, 0.0, 0.0);
    } else if (row < 3.5) {
        // 묶음 범위
        vec3 lo = vec3(1e9), hi = vec3(-1e9);
        vec3 P[CHUNK_N + 1];
        for (int n = 0; n <= CHUNK_N; n++) {
            float t0 = min((i * float(CHUNK_N) + float(n)) / 150.0, 1.0);
            P[n] = syllablePath(u_start, u_center, u_cho, u_jung.x, u_jung.y, u_jung.z, u_amp, t0, u_yangseong, u_diphthong);
            lo = min(lo, P[n]);
            hi = max(hi, P[n]);
        }
        vec3 C = (lo + hi) * 0.5;
        float R = 0.0;
        for (int n = 0; n <= CHUNK_N; n++) R = max(R, length(P[n] - C));
        gl_FragColor = vec4(C, R + 0.002); // 여유
    } else {
        // 최대 반경
        float M = 0.0;
        for (int n = 0; n <= 150; n++) {
            M = max(M, length(syllablePath(u_start, u_center, u_cho, u_jung.x, u_jung.y, u_jung.z, u_amp, float(n) / 150.0, u_yangseong, u_diphthong)));
        }
        gl_FragColor = vec4(M + 0.002);
    }
}
`;

// 성장 패스
const growFrag = `
#ifdef GL_ES
precision highp float;
#endif

${sdfSrc}

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    uv = uv * 2.0 - 1.0;
    uv.x *= u_resolution.x / u_resolution.y;

    vec3 rd = normalize(
        u_camMat[0] * uv.x +
        u_camMat[1] * uv.y -
        u_camMat[2] * u_fov
    );

    float t = hitSyllableBounds(u_ro, rd) ? raymarch(u_ro, rd) : -1.0;

    if (t < 0.0) {
        gl_FragColor = vec4(0.0);
        return;
    }

    vec3 pos = u_ro + rd * t;

    vec3 nor = estimateNormal(pos);
    // 노이즈 분기
    if (u_d3Displace < 0.5) nor = applyBump(pos, nor);
    // 재질 확정
    float _surfD = map(pos);

    vec3 V      = normalize(-rd);
    vec3 choCol = u_cho;
    vec3 col    = vec3(0.0);

    vec3 L = vec3(1.0, -1.0, -0.2);
    float shk_a = rand(vec3(uv, .0)) * 1.2 * PI;
    float shk_r = rand(vec3(uv, 1.)) * 1.;
    vec2 shk = vec2(cos(shk_a), sin(shk_a)) * shk_r;
    L.xz += shk;

    float diff      = max(dot(nor, L), 0.0);
    float toonSteps = 4.0;
    float diffQ     = floor(diff * toonSteps) / toonSteps;
    float band      = floor(diffQ * (toonSteps - 1.0) + 1e-3);
    vec3 baseCol = vec3(0.999) * (0.85 + 0.15 * diff);
    vec3 monoCol = mix(vec3(0.48), baseCol, (toonSteps - 1.0) - band) * 1.2 + 0.3;
    baseCol = mix(choCol, baseCol, (toonSteps - 1.0) - band) * 1.2;

    // 색 분리
    vec3 bodyCol = monoCol;
    vec3 lumpCol = baseCol * 0.95;
    col = mix(bodyCol, lumpCol, g_matID);

    // 외곽 발광
    float rim = pow(1.0 - max(dot(nor, V), 0.0), 1.2);
    float flareStr = 1.4;
    col = mix(col, vec3(0.0), rim * rim * flareStr * 1.2);

    gl_FragColor = vec4(col, 1.0);
}
`;

// 누적 패스
const accumFrag = `
#ifdef GL_ES
precision highp float;
#endif

uniform sampler2D u_growTex;
uniform sampler2D u_bckbuffer;
uniform vec2      u_resolution;
uniform float     u_isFirst;

void main() {
    vec2 uv  = gl_FragCoord.xy / u_resolution;
    vec4 grow = texture2D(u_growTex,   uv);
    vec4 prev = texture2D(u_bckbuffer, uv);

    vec4 col = (grow.a > 0.5)
        ? grow
        : (u_isFirst > 0.5 ? vec4(0.0) : prev);

    gl_FragColor = col;
}
`;

// 표시 패스
const DISPERSE_MS = 1600; // 흩어짐 길이
const composeGlsl = `
uniform sampler2D u_accumTex;
uniform sampler2D u_ghostTex;
uniform float     u_ghostT;
uniform vec2      u_resolution;

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}

vec4 ghostAt(vec2 uv) {
    float p = u_ghostT;
    if (p >= 1.0) return vec4(0.0);
    vec2 asp = vec2(u_resolution.x / u_resolution.y, 1.0);
    // 덩어리 흐름
    vec2 dir = vec2(vnoise(uv * asp * 6.0 + 3.1), vnoise(uv * asp * 6.0 + 7.7)) - 0.5;
    vec2 suv = uv - (dir * 0.06 + vec2(0.0, 0.025)) * p * p; // 흩어짐 거리
    vec4 g = texture2D(u_ghostTex, suv);
    // 침식
    vec2 sq = suv * asp;
    float n = vnoise(sq * 160.0) * 0.55 + vnoise(sq * 22.0) * 0.45; // 알갱이 크기
    float th = mix(-0.1, 1.05, p);
    g.a *= smoothstep(th, th + 0.08, n);
    return g;
}

vec4 compose(vec2 uv) {
    vec4 a = texture2D(u_accumTex, uv);
    vec4 g = ghostAt(uv);
    float outA = a.a + g.a * (1.0 - a.a);
    vec3 rgb = outA > 0.0 ? (a.rgb * a.a + g.rgb * g.a * (1.0 - a.a)) / outA : vec3(0.0);
    return vec4(rgb, outA);
}
`;

// 흩어짐
const ghostFrag = `
#ifdef GL_ES
precision highp float;
#endif
${composeGlsl}
void main() {
    gl_FragColor = compose(gl_FragCoord.xy / u_resolution);
}
`;

const dispFrag = `
#ifdef GL_ES
precision highp float;
#endif
${composeGlsl}
// 보기 보정
uniform vec2 u_view;
void main() {
    vec2 uv  = (gl_FragCoord.xy + u_view) / u_resolution;
    vec4 acc = uv.x >= 0.0 && uv.x < 1.0 && uv.y >= 0.0 && uv.y < 1.0 ? compose(uv) : vec4(0.0);

    gl_FragColor = vec4(acc.rgb, acc.a);
}
`;

// 스크롤 패스
const shiftFrag = `
#ifdef GL_ES
precision highp float;
#endif

uniform sampler2D u_src;
uniform vec2      u_resolution;
uniform vec2      u_shift;

void main() {
    vec2 uv = (gl_FragCoord.xy + u_shift) / u_resolution;
    bool inside = uv.x >= 0.0 && uv.x < 1.0 && uv.y >= 0.0 && uv.y < 1.0;
    gl_FragColor = inside ? texture2D(u_src, uv) : vec4(0.0);
}
`;

const INSTANT_BUDGET_MS = 10;

// 스크롤 감속
const SCROLL_EASE = 0.12;

// 균사 receiver

export class MyceliumReceiver {
    // 투명 출력
    constructor(opts = {}) {
        // 사운드
        this.emitsSyllableStart = true;
        this._pendingUpdate = null; // 미룬 update
        this._syncPx = new Uint8Array(4);
        this._renderer = null;
        this._clock = null;
        this._raf = null;
        this._lastTime = 0;
        this._FRAME_INTERVAL = 1000 / 24; // 프레임 간격

        this._camPos = new THREE.Vector3(0.3, 0.5, 7);
        this._camTarget = new THREE.Vector3(0, 0, 0);

        this._growTarget = null;
        this._accumTarget = null;
        this._prevTarget = null;

        this._growScene = null;
        this._accumScene = null;
        this._dispScene = null;
        this._growUniforms = null;
        this._accumUniforms = null;
        this._dispUniforms = null;
        this._quadCam = null;

        // 성장 큐
        this._queue = [];
        this._growing = false;
        this._instantBake = false;
        this._growStart = 0;
        this._isFirstGlyph = true;
        this._prevSylCount = 0;
        this._forceComplete = false;
        this._forceFinish = false;

        // 허브 상태
        this._hubs = new Map();
        this._curScale = 1; // 기본 배율
        this._sylHubIds = []; // 음절 허브
        this._bakedCenters = []; // 구운 중심
        this._bakedScale = 1; // 구운 배율
        // 재굽기 중
        this._rebaking = false;

        // 역투영
        this.lineHeightRatio = 2.3; // 행간 비율
        this.sylSize = 100; // 음절 크기
        this.wrapStep = 165; // 자간
        this.wrapMargin = 0;
        // 글자 범위
        this.glyphExtent = 1.5;
        // 광학 배치
        this.opticalGap = 0.05; // 가로 간격
        this.opticalLineGap = 0; // 세로 간격
        // 위 끝 기준
        this.opticalTop = 0.9;
        // 기준 높이
        this.refHeight = 859;
        // 레이아웃 보정
        this.layoutScale = { x: 1.28, y: 1.0 };
        // 표시 배율
        this.displayScale = 1.2;

        // 스크롤 양
        this._scrollTarget = 0;
        this._scrollPos = 0;
        this._scrollBase = 0;
        this._shownScrollBase = 0; // 보이는 스크롤
        this._scrollJump = true; // 즉시 이동
        // 스크롤 축
        this._scrollAxis = 'x';
        this._rect = null;

        this._ghostStart = null; // 흩어짐 시작

        // 노이즈 방식
        this._d3Displace = D3_DISPLACE_DEFAULT;
    }

    // receiver 인터페이스

    async init(canvas) {
        const W = window.innerWidth;
        const H = window.innerHeight;
        const dpr = renderDpr(2.0); // 해상도

        this._renderer = new THREE.WebGLRenderer({
            antialias: true,
            canvas: canvas ?? undefined,
            alpha: true,
            premultipliedAlpha: false,
        });
        this._renderer.setSize(W, H);
        this._renderer.setClearColor(0x000000, 0);
        this._renderer.setPixelRatio(dpr);
        // 캔버스 소유
        this._ownCanvas = !canvas;
        if (!canvas) {
            this._renderer.domElement.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;';
            document.body.appendChild(this._renderer.domElement);
        }

        this._clock = new THREE.Clock();
        this._quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

        const rtOpts = {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            format: THREE.RGBAFormat,
            type: THREE.UnsignedByteType,
        };
        const rW = W * dpr,
            rH = H * dpr;
        this._growTarget = new THREE.WebGLRenderTarget(rW, rH, rtOpts);
        this._accumTarget = new THREE.WebGLRenderTarget(rW, rH, rtOpts);
        this._prevTarget = new THREE.WebGLRenderTarget(rW, rH, rtOpts);
        // 경로 사전계산
        this._pathTarget = new THREE.WebGLRenderTarget(151, 5, {
            minFilter: THREE.NearestFilter,
            magFilter: THREE.NearestFilter,
            format: THREE.RGBAFormat,
            type: THREE.FloatType,
            depthBuffer: false,
        });

        const { ro, camMat, fov } = this._calcCamera();

        // 성장 패스
        this._growUniforms = {
            u_resolution: { value: new THREE.Vector2(rW, rH) },
            u_time: { value: 0 },
            u_ro: { value: ro },
            u_camMat: { value: camMat },
            u_fov: { value: fov },
            u_start: { value: new THREE.Vector3() },
            u_center: { value: new THREE.Vector3() },
            u_cho: { value: new THREE.Vector3() },
            u_end: { value: new THREE.Vector3() },
            u_jung: { value: new THREE.Vector3() },
            u_hubCenters: { value: [new THREE.Vector3(), new THREE.Vector3()] },
            u_connCount: { value: 0 },
            u_amp: { value: 0 },
            u_yangseong: { value: 0 },
            u_diphthong: { value: 0 },
            u_growT: { value: 0 },
            u_d3Displace: { value: this._d3Displace ? 1.0 : 0.0 },
            u_glyphScale: { value: 1.0 },
            u_pathTex: { value: this._pathTarget.texture },
            u_usePathTex: { value: 1.0 }, // 경로 텍스처 사용
        };
        this._growScene = this._makeQuadScene(vertSrc, growFrag, this._growUniforms);
        // 경로 패스
        const { u_pathTex, ...pathUniforms } = this._growUniforms;
        this._pathScene = this._makeQuadScene(vertSrc, pathFrag, pathUniforms);

        // 텍스처 해상도
        const texRes = new THREE.Vector2(Math.floor(rW), Math.floor(rH));

        // 누적 패스
        this._accumUniforms = {
            u_growTex: { value: this._growTarget.texture },
            u_bckbuffer: { value: this._prevTarget.texture },
            u_resolution: { value: texRes.clone() },
            u_isFirst: { value: 1.0 },
        };
        this._accumScene = this._makeQuadScene(vertSrc, accumFrag, this._accumUniforms);

        // 표시 패스
        this._ghostTarget = new THREE.WebGLRenderTarget(rW, rH, rtOpts);
        this._ghostTarget2 = new THREE.WebGLRenderTarget(rW, rH, rtOpts);
        this._dispUniforms = {
            u_accumTex: { value: this._accumTarget.texture },
            u_ghostTex: { value: this._ghostTarget.texture },
            u_ghostT: { value: 1.0 }, // 흩어짐 없음
            u_resolution: { value: texRes.clone() },
            u_view: { value: new THREE.Vector2() },
        };
        this._dispScene = this._makeQuadScene(vertSrc, dispFrag, this._dispUniforms);

        // 흩어짐 패스
        this._ghostUniforms = {
            u_accumTex: { value: null },
            u_ghostTex: { value: null },
            u_ghostT: { value: 1.0 },
            u_resolution: { value: texRes.clone() },
        };
        this._ghostScene = this._makeQuadScene(vertSrc, ghostFrag, this._ghostUniforms);

        // 스크롤 패스
        this._shiftUniforms = {
            u_src: { value: null },
            u_resolution: { value: new THREE.Vector2(rW, rH) },
            u_shift: { value: new THREE.Vector2() },
        };
        this._shiftScene = this._makeQuadScene(vertSrc, shiftFrag, this._shiftUniforms);

        window.addEventListener('resize', this._onResize);
        this._raf = requestAnimationFrame(this._animate);
    }

    update(uniformData, newSylCount = 0, sylItems = null) {
        if (!uniformData) return;
        // 빠른 재굽기 ①
        if (this._rebaking && (this._growing || this._queue.length > 0)) {
            this._pendingUpdate = [uniformData, newSylCount, sylItems];
            return;
        }
        const { starts, centers, chos, ends, jungs, amps, yangseong, diphthong, confirmed } = uniformData;
        const prevCount = this._prevSylCount;
        this._curScale = uniformData.scale ?? 1;

        // 중심 이동 판정
        const moved =
            newSylCount >= prevCount &&
            (this._bakedCenters.some((c, i) => i < prevCount && c.distanceToSquared(centers[i]) > 1e-8) ||
                (prevCount > 0 && Math.abs(this._curScale - this._bakedScale) > 1e-6)); // 크기 노브
        if (moved) this._rebake(uniformData, prevCount);
        this._bakedCenters = centers.slice(0, newSylCount).map(c => c.clone());
        this._bakedScale = this._curScale;

        if (newSylCount < prevCount) {
            this._queue = [];
            this._growing = false;
            this._isFirstGlyph = true;
            this._hubs = new Map(); // 허브 초기화
            this._sylHubIds = [];
            for (let i = 0; i < newSylCount; i++) {
                this._queue.push(
                    this._makeItem(
                        starts[i],
                        centers[i],
                        chos[i],
                        ends[i],
                        jungs[i],
                        amps[i],
                        yangseong[i],
                        diphthong[i],
                        true,
                    ),
                );
            }
        } else {
            for (let i = prevCount; i < newSylCount; i++) {
                if (i > 0) {
                    this._maybeRegisterHub(i - 1, uniformData);
                }

                // 연결 실 조건
                let hubCenters = [];
                if (sylItems && sylItems[i]) {
                    const cho = chos[i];
                    const tense = cho.z >= 0.65; // 된소리·거센소리
                    const prevSyl = sylItems[i - 1];
                    const curSyl = sylItems[i];
                    const yeonum = i > 0 && !!prevSyl?.jong && curSyl.cho === 'ㅇ';
                    const hasJong = !!curSyl.jong;

                    const triggerCount = [tense, yeonum, hasJong].filter(Boolean).length;
                    const desired = triggerCount >= 2 ? 2 : triggerCount >= 1 ? 1 : 0;

                    if (desired > 0) {
                        const targets = this._pickHubTargets(desired, i);
                        hubCenters = targets.map(t => t.center);
                        this._sylHubIds[i] = targets.map(t => t.id);
                    }
                }

                const isInstant = confirmed ? confirmed[i] : false;
                const item = this._makeItem(
                    starts[i],
                    centers[i],
                    chos[i],
                    ends[i],
                    jungs[i],
                    amps[i],
                    yangseong[i],
                    diphthong[i],
                    isInstant,
                    hubCenters,
                    hubCenters.length,
                );
                item.syl = sylItems?.[i] ?? null; // 사운드 음절
                this._queue.push(item);
            }
            if (newSylCount > prevCount && prevCount > 0 && this._growing) {
                this._growUniforms.u_end.value.copy(ends[prevCount - 1]);
                this._forceComplete = true;
            }
        }

        this._prevSylCount = newSylCount;
        if (!this._growing) this._dequeue();
    }

    // 허브 등록
    _maybeRegisterHub(i, uniformData) {
        const cho = uniformData.chos[i];
        if (cho.y >= 0.75) return; // 비음/유음 제외

        const amp = uniformData.amps[i];
        const choOffset = new THREE.Vector3((cho.x - 0.5) * 2, (cho.y - 0.5) * 2, (cho.z - 0.5) * 2).multiplyScalar(
            amp * 0.6 * (uniformData.scale ?? 1), // 실제 크기
        ); // 오프셋 세기

        const hubCenter = uniformData.centers[i].clone().add(choOffset);
        this._hubs.set(i, { id: i, center: hubCenter, connections: 0 });
    }

    // 다시 굽기
    _rebake(uniformData, count) {
        const { starts, centers, chos, ends, jungs, amps, yangseong, diphthong } = uniformData;
        for (const [id, hub] of this._hubs) {
            const cho = chos[id];
            const off = new THREE.Vector3((cho.x - 0.5) * 2, (cho.y - 0.5) * 2, (cho.z - 0.5) * 2).multiplyScalar(
                amps[id] * 0.6 * (uniformData.scale ?? 1),
            );
            hub.center = centers[id].clone().add(off);
        }
        this._queue = [];
        this._growing = false;
        this._forceComplete = false;
        this._isFirstGlyph = true; // 첫 굽기
        this._rebaking = count > 0;
        for (let i = 0; i < count; i++) {
            const hubCenters = (this._sylHubIds[i] ?? []).map(id => this._hubs.get(id)?.center).filter(Boolean);
            this._queue.push(
                this._makeItem(
                    starts[i],
                    centers[i],
                    chos[i],
                    ends[i],
                    jungs[i],
                    amps[i],
                    yangseong[i],
                    diphthong[i],
                    true,
                    hubCenters,
                    hubCenters.length,
                ),
            );
        }
    }

    // 허브 고르기
    _pickHubTargets(count, sylIndex = 0) {
        const rnd = seededRng('myc-hub', sylIndex);
        const picks = [];
        const used = new Set();
        for (let n = 0; n < count; n++) {
            const entries = [...this._hubs.entries()].filter(([id]) => !used.has(id));
            if (entries.length === 0) break;
            const weights = entries.map(([, h]) => h.connections + 1);
            const total = weights.reduce((a, b) => a + b, 0);
            let r = rnd() * total;
            let chosen = entries[entries.length - 1];
            for (let idx = 0; idx < entries.length; idx++) {
                r -= weights[idx];
                if (r <= 0) {
                    chosen = entries[idx];
                    break;
                }
            }
            const [id, hub] = chosen;
            hub.connections++;
            used.add(id);
            picks.push(hub);
        }
        return picks;
    }

    dispose() {
        cancelAnimationFrame(this._raf);
        window.removeEventListener('resize', this._onResize);
        this._growTarget?.dispose();
        this._accumTarget?.dispose();
        this._prevTarget?.dispose();
        this._pathTarget?.dispose();
        this._ghostTarget?.dispose();
        this._ghostTarget2?.dispose();
        this._renderer?.dispose();
        const el = this._renderer?.domElement;
        if (this._ownCanvas && el?.parentNode) el.parentNode.removeChild(el);
    }

    // 공개 유틸

    // 화면→월드
    screenToWorld(u, v) {
        const W = window.innerWidth;
        const H = window.innerHeight;
        const { ro, camMat, fov } = this._calcCamera();
        const rd = new THREE.Vector3((u * 2 - 1) * (W / H), 1 - v * 2, -fov).applyMatrix3(camMat).normalize();
        return ro.clone().addScaledVector(rd, -ro.z / rd.z);
    }

    // 광학 배치
    pathBox(u) {
        const W = window.innerWidth;
        const H = window.innerHeight;
        const c = this._toScreen(u.center);
        let l = 0,
            r = 0,
            t = 0,
            b = 0;
        for (let i = 0; i <= 151; i++) {
            const p =
                i <= 150
                    ? syllablePathJS(u.center, u.cho, u.jung.x, u.jung.y, u.jung.z, u.amp, i / 150, u.yang, u.diph)
                    : u.center.clone().add(u.end);
            const s = this._toScreen(p);
            const dx = (s.u - c.u) * W;
            const dy = (s.v - c.v) * H;
            l = Math.max(l, -dx);
            r = Math.max(r, dx);
            t = Math.max(t, -dy);
            b = Math.max(b, dy);
        }
        // 굵기
        const pad = (this._toScreen(u.center.clone().add(new THREE.Vector3(GLYPH_BOX_PAD, 0, 0))).u - c.u) * W;
        return { l: l + pad, r: r + pad, t: t + pad, b: b + pad };
    }

    // 월드→화면
    _toScreen(p) {
        const W = window.innerWidth;
        const H = window.innerHeight;
        const { ro, camMat, fov } = this._calcCamera();
        const d = p.clone().sub(ro).applyMatrix3(camMat.clone().transpose()); // 정규직교 행렬
        const t = -d.z / fov;
        return { u: (d.x / t / (W / H) + 1) / 2, v: (1 - d.y / t) / 2, t };
    }

    // 화면 이동
    _shiftAtDepth(p, du, dv = 0) {
        const { camMat } = this._calcCamera();
        const { t } = this._toScreen(p);
        const W = window.innerWidth;
        const H = window.innerHeight;
        return p.clone().add(new THREE.Vector3(-2 * du * (W / H) * t, 2 * dv * t, 0).applyMatrix3(camMat));
    }

    // 스크롤
    setScrollAxis(axis) {
        if (axis === this._scrollAxis) return;
        this._scrollAxis = axis;
        this._scrollTarget = this._scrollPos = this._scrollBase = 0;
        this._scrollJump = true;
    }

    scrollTo(x) {
        const t = Math.max(0, x) * this._renderer.getPixelRatio();
        this._scrollTarget = t;
        if (this._scrollJump || t < this._scrollPos) {
            // 즉시 이동
            this._scrollJump = false;
            this._scrollPos = t;
            this._scrollBase = Math.round(t);
            return;
        }
        // 뒤처짐 보정
        const W = window.innerWidth;
        const H = window.innerHeight;
        const slackCss =
            this._scrollAxis === 'y'
                ? this._rect
                    ? H - (this._rect.y + this._rect.h)
                    : H * 0.1
                : this._rect
                  ? W - (this._rect.x + this._rect.w)
                  : W * 0.1;
        const maxLag = Math.max(1, slackCss * 0.8 * this._renderer.getPixelRatio());
        // 버퍼 밀기
        const k = Math.round(t - maxLag) - this._scrollBase;
        if (k > 0) this._shiftAccum(k);
    }

    // 흩어짐
    disperse() {
        const r = this._renderer;
        const gu = this._ghostUniforms;
        gu.u_accumTex.value = this._accumTarget.texture;
        gu.u_ghostTex.value = this._ghostTarget.texture;
        gu.u_ghostT.value = this._dispUniforms.u_ghostT.value;
        r.setRenderTarget(this._ghostTarget2);
        r.render(this._ghostScene, this._quadCam);
        r.setRenderTarget(null);
        [this._ghostTarget, this._ghostTarget2] = [this._ghostTarget2, this._ghostTarget];
        this._dispUniforms.u_ghostTex.value = this._ghostTarget.texture;
        this._dispUniforms.u_ghostT.value = 0;
        this._ghostStart = performance.now();
    }

    // 스크롤 양
    get scrollBase() {
        return this._scrollBase / (this._renderer?.getPixelRatio() ?? 1);
    }
    // 보이는 스크롤
    get shownScrollBase() {
        return this._shownScrollBase / (this._renderer?.getPixelRatio() ?? 1);
    }
    // 재굽기 중
    get rebaking() {
        return this._rebaking;
    }

    // 글자 영역
    setRect(rect) {
        this._rect = rect;
    }

    // 유휴 판정
    isIdle() {
        return !this._growing && this._queue.length === 0 && !this._pendingUpdate;
    }

    // 즉시 완성
    finishGrowing() {
        if (this._growing || this._queue.length > 0) this._forceFinish = true;
    }

    // 큐 비우기
    flushQueue() {
        const wait2 = resolve => requestAnimationFrame(() => requestAnimationFrame(resolve));

        this.finishGrowing();

        if (!this._growing && this._queue.length === 0) {
            return new Promise(wait2);
        }
        return new Promise(resolve => {
            const check = () => {
                if (!this._growing && this._queue.length === 0) {
                    wait2(resolve);
                } else {
                    requestAnimationFrame(check);
                }
            };
            requestAnimationFrame(check);
        });
    }

    captureFrame() {
        const rW = this._accumTarget.width;
        const rH = this._accumTarget.height;
        const buf = new Uint8Array(rW * rH * 4);
        this._renderer.readRenderTargetPixels(this._accumTarget, 0, 0, rW, rH, buf);

        const cvs = document.createElement('canvas');
        cvs.width = rW;
        cvs.height = rH;
        const ctx = cvs.getContext('2d');
        const imgData = ctx.createImageData(rW, rH);
        for (let y = 0; y < rH; y++) {
            const srcRow = (rH - 1 - y) * rW * 4;
            const dstRow = y * rW * 4;
            imgData.data.set(buf.subarray(srcRow, srcRow + rW * 4), dstRow);
        }
        ctx.putImageData(imgData, 0, 0);
        return cvs.toDataURL('image/png');
    }

    // 누적 초기화
    clearAccum() {
        this._pendingUpdate = null;
        this._queue = [];
        this._growing = false;
        this._forceFinish = false;
        this._isFirstGlyph = true;
        this._prevSylCount = 0;
        this._hubs = new Map();
        this._sylHubIds = [];
        this._bakedCenters = [];
        this._scrollTarget = this._scrollPos = this._scrollBase = 0;
        this._scrollJump = true;

        const prevClear = this._renderer.getClearColor(new THREE.Color());
        const prevAlpha = this._renderer.getClearAlpha();
        this._renderer.setClearColor(0x000000, 0);
        this._renderer.setRenderTarget(this._accumTarget);
        this._renderer.clear();
        this._renderer.setRenderTarget(this._prevTarget);
        this._renderer.clear();
        this._renderer.setRenderTarget(null);
        this._renderer.setClearColor(prevClear, prevAlpha);
    }

    // 내부

    // 기본 배율
    _makeItem(start, center, cho, end, jung, amp, yang, diph, instant, hubCenters = [], connCount = 0, scale = this._curScale) {
        return {
            scale,
            start: start.clone(),
            center: center.clone(),
            cho: cho.clone(),
            end: end.clone(),
            jung: jung.clone(),
            amp,
            yang,
            diph,
            instant,
            hubCenters: hubCenters.map(v => v.clone()),
            connCount,
        };
    }

    // 경로 굽기
    _bakePath() {
        const prev = this._renderer.getRenderTarget();
        this._renderer.setRenderTarget(this._pathTarget);
        this._renderer.render(this._pathScene, this._quadCam);
        this._renderer.setRenderTarget(prev);
    }

    _dequeue() {
        if (this._queue.length === 0) return;
        const item = this._queue.shift();
        const u = this._growUniforms;
        u.u_start.value.copy(item.start);
        u.u_center.value.copy(item.center);
        u.u_cho.value.copy(item.cho);
        u.u_end.value.copy(item.end);
        u.u_jung.value.copy(item.jung);
        u.u_amp.value = item.amp;
        u.u_yangseong.value = item.yang;
        u.u_diphthong.value = item.diph;
        u.u_hubCenters.value[0].copy(item.hubCenters[0] ?? new THREE.Vector3());
        u.u_hubCenters.value[1].copy(item.hubCenters[1] ?? new THREE.Vector3());
        u.u_connCount.value = item.connCount ?? 0;
        u.u_glyphScale.value = item.scale ?? 1;
        this._bakePath();
        u.u_growT.value = 0.0;
        this._growStart = this._clock.getElapsedTime();
        this._growing = true;
        this._instantBake = item.instant;
        // 사운드 트리거
        if (!item.instant && item.syl) this.onSyllableStart?.(item.syl);
    }

    // 스크롤 한 프레임
    _stepScroll() {
        if (this._scrollPos === this._scrollTarget) return;
        this._scrollPos += (this._scrollTarget - this._scrollPos) * SCROLL_EASE;
        if (Math.abs(this._scrollTarget - this._scrollPos) < 0.5) this._scrollPos = this._scrollTarget;
        const k = Math.round(this._scrollPos) - this._scrollBase;
        if (k > 0) this._shiftAccum(k);
    }

    // 버퍼 밀기
    _shiftAccum(k) {
        const r = this._renderer;
        const src = this._accumTarget;
        const w = Math.floor(src.width);
        const h = Math.floor(src.height);
        this._shiftUniforms.u_src.value = src.texture;
        this._shiftUniforms.u_resolution.value.set(w, h);
        const vertical = this._scrollAxis === 'y';
        this._shiftUniforms.u_shift.value.set(vertical ? 0 : k, vertical ? -k : 0);
        r.setRenderTarget(this._prevTarget);
        r.render(this._shiftScene, this._quadCam);
        r.setRenderTarget(null);
        this._accumTarget = this._prevTarget;
        this._prevTarget = src;
        this._dispUniforms.u_accumTex.value = this._accumTarget.texture;
        this._accumUniforms.u_bckbuffer.value = this._prevTarget.texture;
        this._scrollBase += k;

        // uv 이동량
        const du = vertical ? 0 : k / (window.innerWidth * r.getPixelRatio());
        const dv = vertical ? k / (window.innerHeight * r.getPixelRatio()) : 0;
        // 평면 위 이동
        const onPlane = c => {
            const s = this._toScreen(c);
            return this.screenToWorld(s.u - du, s.v - dv);
        };
        // 음절 이동
        const moveItem = (start, center, hubs) => {
            const d = onPlane(center).sub(center);
            start.add(d);
            center.add(d);
            for (const hb of hubs) hb.copy(this._shiftAtDepth(hb, du, dv));
        };

        this._bakedCenters = this._bakedCenters.map(onPlane);
        for (const hub of this._hubs.values()) hub.center = this._shiftAtDepth(hub.center, du, dv);
        for (const it of this._queue) moveItem(it.start, it.center, it.hubCenters);
        // 미룬 update 밀기
        if (this._pendingUpdate) {
            const [ud, n] = this._pendingUpdate;
            for (let i = 0; i < n; i++) moveItem(ud.starts[i], ud.centers[i], []);
        }
        if (this._growing) {
            const u = this._growUniforms;
            moveItem(u.u_start.value, u.u_center.value, u.u_hubCenters.value.slice(0, u.u_connCount.value));
            this._bakePath(); // 경로 다시 굽기
        }
    }

    _swapAndAccum(isFirst) {
        const tmp = this._prevTarget;
        this._prevTarget = this._accumTarget;
        this._accumTarget = tmp;

        this._accumUniforms.u_bckbuffer.value = this._prevTarget.texture;
        this._accumUniforms.u_isFirst.value = isFirst ? 1.0 : 0.0;
        this._dispUniforms.u_accumTex.value = this._accumTarget.texture;

        this._renderer.setRenderTarget(this._accumTarget);
        this._renderer.render(this._accumScene, this._quadCam);
    }

    // 셰이더 예열
    async warmUp() {
        const r = this._renderer;
        if (!r || !this._growScene || !this._accumScene) return false;
        const prev = r.getRenderTarget();
        r.setRenderTarget(this._growTarget);
        const grow = r.compileAsync(this._growScene, this._quadCam);
        r.setRenderTarget(this._accumTarget);
        const accum = r.compileAsync(this._accumScene, this._quadCam);
        r.setRenderTarget(prev);
        await Promise.all([grow, accum]);
        return true;
    }

    // 빠른 재굽기 ②
    _flushInstant() {
        if (!(this._growing && this._instantBake)) return;
        const t0 = performance.now();
        while (this._growing && this._instantBake) {
            this._growUniforms.u_growT.value = 1.0;
            this._renderer.setRenderTarget(this._growTarget);
            this._renderer.render(this._growScene, this._quadCam);
            this._swapAndAccum(this._isFirstGlyph);
            this._isFirstGlyph = false;
            this._growing = false;
            this._dequeue();
            if (!(this._growing && this._instantBake)) break;
            // GPU 대기
            this._renderer.readRenderTargetPixels(this._accumTarget, 0, 0, 1, 1, this._syncPx);
            if (performance.now() - t0 > INSTANT_BUDGET_MS) return; // 다음 프레임
        }
        if (!this._growing && this._queue.length === 0) this._renderDisplay();
    }

    _animate = timestamp => {
        this._raf = requestAnimationFrame(this._animate);
        this._flushInstant();
        // 시간 허용오차
        if (timestamp - this._lastTime < this._FRAME_INTERVAL - 4) return;
        this._lastTime = timestamp;

        this._growUniforms.u_time.value = this._clock.getElapsedTime();
        this._stepScroll();
        if (this._ghostStart !== null) {
            const p = (performance.now() - this._ghostStart) / DISPERSE_MS;
            this._dispUniforms.u_ghostT.value = Math.min(1, p);
            if (p >= 1) this._ghostStart = null;
        }

        // 빠른 재굽기
        if (this._growing && this._instantBake) return;

        if (!this._growing) {
            // 재굽기 중 대기
            if (this._queue.length) return;
            this._renderDisplay();
            return;
        }

        const prev = this._growUniforms.u_growT.value;
        const growT = this._forceComplete || this._forceFinish ? 1.0 : prev + (1.0 - prev) * 0.08; // 성장 속도
        this._forceComplete = false;
        this._growUniforms.u_growT.value = growT >= 0.98 ? 1.0 : growT;

        this._renderer.setRenderTarget(this._growTarget);
        this._renderer.render(this._growScene, this._quadCam);

        this._swapAndAccum(this._isFirstGlyph);
        this._isFirstGlyph = false;

        this._renderDisplay();

        if (growT >= 1.0) {
            this._growing = false;
            this._dequeue();
            if (this._forceFinish && this._queue.length === 0 && !this._growing) {
                this._forceFinish = false;
            }
        }
    };

    // 표시 패스
    _renderDisplay() {
        // 뒤처짐 보정
        const lag = Math.max(0, Math.round(this._scrollBase - this._scrollPos));
        this._dispUniforms.u_view.value.set(this._scrollAxis === 'y' ? 0 : -lag, this._scrollAxis === 'y' ? lag : 0);
        this._renderer.setRenderTarget(null);
        this._renderer.render(this._dispScene, this._quadCam);
        this._shownScrollBase = this._scrollBase - lag;
        this._rebaking = false; // 재굽기 끝
        // 미룬 update 적용
        if (this._pendingUpdate) {
            const p = this._pendingUpdate;
            this._pendingUpdate = null;
            this.update(...p);
        }
    }

    // 화면 높이
    get viewHeight() {
        return window.innerHeight;
    }

    _calcCamera() {
        const cam = this._camPos.clone();
        const target = this._camTarget.clone();
        const camDir = target.clone().sub(cam).normalize();
        const up = new THREE.Vector3(0, 1, 0);
        const right = new THREE.Vector3().crossVectors(camDir, up).normalize();
        const camUp = new THREE.Vector3().crossVectors(right, camDir).normalize();
        const camMat = new THREE.Matrix3().set(
            right.x,
            right.y,
            right.z,
            camUp.x,
            camUp.y,
            camUp.z,
            -camDir.x,
            -camDir.y,
            -camDir.z,
        );
        // 화각
        const fov = (1.0 / Math.tan(THREE.MathUtils.degToRad(45) / 2.0)) * (this.viewHeight / window.innerHeight);
        return { ro: cam, camMat, fov };
    }

    _makeQuadScene(vert, frag, uniforms) {
        const scene = new THREE.Scene();
        scene.add(
            new THREE.Mesh(
                new THREE.PlaneGeometry(2, 2),
                new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag }),
            ),
        );
        return scene;
    }

    _onResize = () => {
        const W = window.innerWidth;
        const H = window.innerHeight;
        const dpr = this._renderer.getPixelRatio();
        const rW = W * dpr,
            rH = H * dpr;

        this._renderer.setSize(W, H);
        this._growTarget.setSize(rW, rH);
        this._accumTarget.setSize(rW, rH);
        this._prevTarget.setSize(rW, rH);
        this._ghostTarget.setSize(rW, rH);
        this._ghostTarget2.setSize(rW, rH);
        this._dispUniforms.u_ghostT.value = 1; // ghost 버리기
        this._ghostStart = null;

        const res = new THREE.Vector2(rW, rH);
        const texRes = new THREE.Vector2(Math.floor(rW), Math.floor(rH)); // 텍스처 해상도
        this._growUniforms.u_resolution.value.copy(res);
        this._accumUniforms.u_resolution.value.copy(texRes);
        this._dispUniforms.u_resolution.value.copy(texRes);
        this._ghostUniforms.u_resolution.value.copy(texRes);

        const { ro, camMat, fov } = this._calcCamera();
        this._growUniforms.u_ro.value.copy(ro);
        this._growUniforms.u_camMat.value.copy(camMat);
        this._growUniforms.u_fov.value = fov;

        this._pendingUpdate = null;
        this._queue = [];
        this._growing = false;
        this._isFirstGlyph = true;
        this._scrollJump = true; // 즉시 이동
    };
}
