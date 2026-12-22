#version 300 es

// 스탬프 패스

precision highp float;

layout(location = 0) in vec2 a_corner; // 단위 쿼드 [-1..1]^2
layout(location = 1) in vec4 a_seg; // 세그먼트 끝점
layout(location = 2) in vec4 a_meta; // 획 속성

uniform vec2 u_cssSize; // 화면 크기

out vec2 v_px; // 픽셀 좌표
flat out vec4 v_seg;
flat out vec3 v_meta; // 획 속성
flat out float v_w; // 커널 정규화 가중치
flat out float v_kind; // 채널 종류

// 커널 정규화
const float KERNEL_NORM = 1.55;

void main() {
    vec2 a = a_seg.xy;
    vec2 b = a_seg.zw;
    float R = a_meta.x;

    vec2 ab = b - a;
    float L = length(ab);
    vec2 d = L > 1e-5 ? ab / L : vec2(1.0, 0.0);
    vec2 n = vec2(-d.y, d.x);

    // 쿼드 범위
    float along = (a_corner.x * 0.5 + 0.5) * (L + 2.0 * R) - R;
    vec2 p = a + d * along + n * a_corner.y * R;

    v_px = p;
    v_seg = a_seg;
    v_meta = a_meta.xyz;
    v_kind = a_meta.w;
    // 길이 가중
    v_w = KERNEL_NORM * (L / max(R, 1e-5));

    // NDC 변환
    gl_Position = vec4(p.x / u_cssSize.x * 2.0 - 1.0, 1.0 - p.y / u_cssSize.y * 2.0, 0.0, 1.0);
}
