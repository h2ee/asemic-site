#version 300 es

// 합성 패스

precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_baked;
uniform sampler2D u_live;
uniform sampler2D u_growth; // 성장장

uniform vec2 u_texel; // 텍셀 크기
uniform float u_pxPerTexel; // 텍셀 크기

uniform float u_th;
uniform float u_compCap; // 밀도 상한
uniform float u_edge;

uniform vec3 u_paper;
uniform vec3 u_ink;

uniform int u_shade;
uniform vec3 u_light; // 광원 방향
uniform float u_normalZ; // 노멀 스케일
uniform float u_amb;
uniform float u_diff;
uniform float u_spec;
uniform float u_specPow;
uniform float u_fres;
uniform float u_bands; // toon 계단 수

uniform vec3 u_growInk; // 성장 잉크 색
uniform float u_growGain; // 성장 게인
uniform float u_growOpacity;

uniform vec2 u_cssSize; // 화면 크기
uniform float u_pixel; // 픽셀 칸
uniform float u_pixelHi; // 칸 크기 범위
uniform vec2 u_pixelVar; // 블록 크기
uniform vec2 u_origin; // 노이즈 원점
uniform vec4 u_grain; // 결
uniform float u_grainWidth; // 결 폭

#include './noise.glsl';

const float GRAD = 1.5; // 차분 간격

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

// 결
float grainCut(float f, vec2 css) {
    if (u_grain.x <= 0.0) return 0.0;
    float b = f * u_grain.y + u_grain.z * (vnoise((css - u_origin) * u_grain.w) * 2.0 - 1.0);
    float d = abs(fract(b + 0.5) - 0.5) * 2.0; // 띠 마스크
    return u_grain.x * (1.0 - smoothstep(u_grainWidth * 0.5, u_grainWidth, d));
}

void main() {
    // 픽셀화
    vec2 css = vec2(v_uv.x, 1.0 - v_uv.y) * u_cssSize;
    vec2 uv = v_uv;
    float px = u_pixel;
    vec2 org = u_origin;
    if (u_pixel > 0.0 && u_pixelHi > u_pixel) {
        // 블록별 칸
        vec2 blk = floor((css - u_origin) / u_pixelVar.x);
        float n = u_pixelVar.y > 0.0 ? vnoise((blk + 0.5) * u_pixelVar.x * u_pixelVar.y) : hash21(blk);
        px = min(u_pixelHi, u_pixel + floor(clamp(n, 0.0, 0.999) * (u_pixelHi - u_pixel + 1.0)));
        org = u_origin + blk * u_pixelVar.x;
    }
    if (px > 0.0) {
        css = (floor((css - org) / px) + 0.5) * px + org;
        uv = vec2(css.x / u_cssSize.x, 1.0 - css.y / u_cssSize.y);
    }
    float f0 = fieldAt(uv);
    if (px > 0.0) {
        // 3×3 최댓값
        vec2 s = vec2(px / 3.0) / u_cssSize * vec2(1.0, -1.0);
        for (int j = -1; j <= 1; j++)
            for (int i = -1; i <= 1; i++)
                if (i != 0 || j != 0) f0 = max(f0, fieldAt(uv + vec2(float(i), float(j)) * s));
    }
    float f = f0 - grainCut(f0, css);

    // 디버그
    if (u_shade == 3) {
        vec3 c = mix(u_paper, vec3(0.06, 0.06, 0.09), clamp(f / 3.0, 0.0, 1.0));
        float iso = abs(fract(f * 2.0) - 0.5) * 2.0; // 등고선
        float onField = step(0.05, f); // 빈 배경
        c = mix(c, vec3(0.25, 0.55, 1.0), smoothstep(0.9, 1.0, iso) * 0.55 * onField);
        c = mix(c, vec3(1.0, 0.35, 0.1), (1.0 - smoothstep(0.0, max(u_edge, 1e-4), abs(f - u_th))) * onField);
        // 성장장 표시
        c = mix(c, vec3(0.3, 0.9, 0.4), clamp(texture(u_growth, v_uv).r * u_growGain, 0.0, 1.0) * 0.7);
        outColor = vec4(c, 1.0);
        return;
    }

    float a = smoothstep(u_th - u_edge, u_th + u_edge, f);

    vec3 col = u_ink;

    if (a > 0.0) {
        if (u_shade != 0) {
            // 노멀
            vec2 t = u_texel * GRAD;
            vec2 g = vec2(
                fieldAt(uv + vec2(t.x, 0.0)) - fieldAt(uv - vec2(t.x, 0.0)),
                fieldAt(uv + vec2(0.0, t.y)) - fieldAt(uv - vec2(0.0, t.y))
            ) / (2.0 * GRAD * u_pxPerTexel);

            vec3 n = normalize(vec3(-g * u_normalZ, 1.0));
            vec3 L = normalize(u_light);

            float diff = max(dot(n, L), 0.0);
            if (u_shade == 2) diff = floor(diff * u_bands) / max(u_bands - 1.0, 1.0);

            vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
            float spec = pow(max(dot(n, H), 0.0), u_specPow);
            if (u_shade == 2) spec = step(0.5, spec);

            float fres = pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0);

            col = u_ink * (u_amb + u_diff * diff) + vec3(spec * u_spec) + vec3(fres * u_fres);
        }
    }
    col = clamp(col, 0.0, 1.0);

    // 성장 레이어
    float ag = clamp(texture(u_growth, v_uv).r * u_growGain, 0.0, 1.0) * (1.0 - a) * u_growOpacity;

    // 알파 출력
    float alpha = clamp(a + ag, 0.0, 1.0);
    // 빈 곳
    vec3 rgb = alpha > 1e-4 ? (col * a + u_growInk * ag) / alpha : vec3(0.0);

    outColor = vec4(rgb, alpha);
}
