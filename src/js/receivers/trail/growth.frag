#version 300 es

// 성장 패스

precision highp float;

#include './noise.glsl';

in vec2 v_uv;
out vec4 outGrowth;

uniform sampler2D u_prev;
uniform sampler2D u_baked;
uniform sampler2D u_live;

uniform vec2 u_fieldTexel; // 텍셀 크기
uniform vec2 u_cssSize; // CSS 크기
uniform float u_time;
uniform float u_dt;

uniform float u_th; // goo 임계
uniform float u_compCap; // 밀도 상한
uniform float u_decay; // 감쇠
uniform float u_outward; // 바깥 속도
uniform float u_curlAmp; // 바람 세기
uniform float u_curlScale; // 바람 주파수
uniform float u_curlSpeed;
uniform float u_source; // 발아 세기
uniform float u_bandLo; // 발아 밴드
uniform float u_bandHi;
uniform float u_nowMin; // 현재 시각
uniform float u_ageDelay; // 성장 지연

// 밀도 상한
float capComp(float c) {
    if (u_compCap <= 0.0) return c;
    float r = c / u_compCap;
    return c / pow(1.0 + r * r * r * r, 0.25);
}

float fieldAt(vec2 uv) {
    vec4 b = texture(u_baked, uv);
    vec4 l = texture(u_live, uv);
    return b.r + l.r + capComp(b.a + l.a);
}

void main() {
    vec2 px = v_uv * u_cssSize;

    // 이류 + 감쇠
    vec2 g = vec2(
        fieldAt(v_uv + vec2(u_fieldTexel.x, 0.0)) - fieldAt(v_uv - vec2(u_fieldTexel.x, 0.0)),
        fieldAt(v_uv + vec2(0.0, u_fieldTexel.y)) - fieldAt(v_uv - vec2(0.0, u_fieldTexel.y))
    );
    vec2 outward = length(g) > 1e-6 ? -normalize(g) : vec2(0.0);

    vec2 vel = outward * u_outward + curlWind(px * u_curlScale, u_time * u_curlSpeed) * u_curlAmp;
    vec2 back = v_uv - vel * u_dt / u_cssSize; // 역방향 이류
    float prev = texture(u_prev, back).r * pow(u_decay, u_dt * 60.0);

    // 발아
    float f = fieldAt(v_uv);
    float band = smoothstep(u_th - u_bandLo, u_th, f) * (1.0 - smoothstep(u_th, u_th + u_bandHi, f));

    // 나이 게이팅
    vec4 bk = texture(u_baked, v_uv);
    float birth = bk.r > 1e-4 ? bk.b / bk.r : u_nowMin;
    float age = max(u_nowMin - birth, 0.0);
    float gate = smoothstep(u_ageDelay, u_ageDelay * 2.5, age);

    float src = band * u_source * gate;

    outGrowth = vec4(max(prev, src), 0.0, 0.0, 0.0);
}
