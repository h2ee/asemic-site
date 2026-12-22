// 궤적 엔진

import { createStroke, pushPoint, growStroke, hashSeed, makeRng, sample, reachAt } from './path.js';
import { createField, FLOATS_PER_SEG } from './field.js';
import { createGrowth } from './growth.js';
import { createParticles } from './particles.js';
import { makeQuadBuffer } from './glutil.js';
import { renderDpr } from '../../renderRes.js';
import { wordOutline, wordCells, densityGrid, densitySampler, addCapsules, capsuleDensity, contourGrid } from './marchingSquares.js';

const BIRTH_SCALE = 60; // birth 단위
const DPR_CAP = 2; // 해상도 상한

const hex2rgb = h => [
    parseInt(h.slice(1, 3), 16) / 255,
    parseInt(h.slice(3, 5), 16) / 255,
    parseInt(h.slice(5, 7), 16) / 255,
];

// 옵션
export function createTrail(opts = {}) {
    // 설정
    const CFG = {
        // 세션 시드
        seed: (Math.random() * 0xffffffff) >>> 0,

        // 경로
        spacing: 6, // 리샘플 간격
        spineSmooth: 12, // 실선 스무딩
        minDist: 4, // 최소 이동
        maxRaw: 12000,

        // 동반 곡선
        companions: [1, 1], // 동반 곡선 수
        wanderAmp: [6, 18], // 드리프트 진폭
        wanderLen: [500, 950], // 드리프트 파장
        weaveAmp: [16, 32], // 교차 진폭
        weaveLen: [340, 560], // 교차 파장
        noSwirlChance: 0.1,
        maxSwirls: 40,
        eventGap: [210, 450], // 루프 간격
        eventProb: 0.8,
        swirlSpan: [66, 78], // 루프 호 길이
        swirlRadius: [35, 45], // 루프 반경
        swirlTurns: [1, 1.7],
        compBaseSmooth: 96, // 기준 경로 스무딩
        compStep: 3.6, // 샘플 간격
        compSmooth: 11, // 동반 곡선 스무딩
        headLag: 12, // 끝 지연
        // 구간 블렌딩
        segBlend: 24,

        // 실선 효과
        spineFx: {
            target: 'ink', // 효과 대상
            roughen: { on: false, size: 2, gap: 8, mode: 'smooth' }, // 거칠기
            puckerBloat: { on: false, amount: 4, gap: 24 }, // 부풀리기
        },

        // 비드
        bead: {
            on: false,
            gap: [40, 90], // 비드 간격
            radius: [1.5, 3.5],
            speed: 30, // 속도
            fill: 'rgb(0, 0, 0)',
            stroke: null, // 테두리 색
            lineWidth: 0.75,
            // 비드 모양
            shape: 'circle',
            star: { arms: 6, scale: 1.6, width: 1, turn: 0 },
            glyph: { kinds: ['sparkle', 'teardrop', 'balloon'], scale: 2.4, turn: 0 },
            // 뭉침
            cluster: { on: false, size: [2, 5], gap: [6, 14] },
            // 도장 비드
            walker: {
                on: false,
                speed: 35, // 속도
                size: 7, // 크기
                fill: 'rgb(0, 0, 0)',
                morph: 2.4, // 왕복 시간
                every: 2, // 판정 간격
                prob: 0.6,
                count: [2, 5],
                gap: 14, // 발자국 간격
                max: 12, // 단어당 도장 상한
                turn: 0,
            },
            // 메인 비드
            main: {
                on: false,
                radius: 4, // 반경
                speed: 40,
                fill: 'rgb(0, 0, 0)',
                stroke: null,
                lineWidth: 0.75,
                // 그라데이션
                glow: { on: false, core: 0.45, falloff: 1.4 },
                // 끊기는 움직임
                fps: 0,
                // 입력 중 대기
                waitLive: false,
            },
        },

        // 오브
        orb: {
            on: false,
            gap: [90, 200], // 후보 간격
            prob: 0.7, // 생성 확률
            radius: [6, 22],
            spread: 26, // 흩뿌림
            fill: '#ffe83d',
            ring: null, // 테두리 색
            ringWidth: 0.6,
            // 부풀기
            bulge: 0,
            // 오브 모양
            style: 'disc',
            // 부채
            fan: { rays: 13, width: 2, len: 2, near: 40, far: 320, min: 0.06, cap: 'butt', reach: 8, budget: 2,
                // 중심 색
                heart: { on: false, tint: 'rgb(200, 40, 10)', amount: 0.5, extent: 0.8 } },
            // 가시
            spike: { on: false, spread: 1.35, depth: 0.16, jitter: 0.7, fill: 'rgb(255, 255, 255)', border: 'rgb(0, 0, 0)', borderWidth: 1 },
            flow: {
                cell: 2.6, // 대시 간격
                dash: 2.2, // 대시 길이
                scale: 0.05, // 노이즈 주파수
                turns: 1, // 각도 범위
                follow: 0.85, // 진행 방향 추종
                falloff: 220, // 추종 거리
                drift: 0.6, // 흐름 비율
                style: 'rgba(60, 45, 0, 0.7)',
                width: 0.5,
            },
        },

        // 점진 생성
        growPx: 14,

        // 잉크
        lineWidth: 0.5,
        baseStyle: 'rgb(0, 0, 0)',
        // 실선 테두리
        spineCasing: { on: false, width: 2.5, borderWidth: 1, fill: 'rgb(255, 255, 255)', border: 'rgb(0, 0, 0)' },
        companionStyle: 'rgb(0, 0, 0)',
        companionDash: [3, 4],
        arrowSize: 7, // 화살촉
        decor: true,
        decorGap: [20, 80], // 장식 간격
        decorSpread: 30, // 흩뿌림
        decorRadius: [1.5, 4], // 장식 크기
        decorStyle: 'rgb(0, 0, 0)', // 테두리 색
        decorLineWidth: 0.75,
        decorFill: null, // 채움 색

        // 단어 윤곽선
        outline: {
            on: true,
            reach: 30, // 윤곽 커널 반경
            th: 0.55, // 밀도 임계
            cell: 4, // 샘플 간격
            style: 'rgba(0,0,0,0.45)',
            width: 0.6,
            dash: [], // 점선 윤곽
            // 윤곽 애니메이션
            anim: { on: false, speed: 450 }, // 속도
            // 실시간 윤곽
            live: { on: false, interval: 60 },
            // 윤곽 번짐
            glow: { on: false, color: 'rgb(120, 190, 180)', width: 14, edge: 0.9, steps: 8 },
            // 스티플
            stipple: { on: false, color: 'rgb(120, 190, 180)', width: 18, gap: 0, edge: 1, gamma: 1.6, cell: 2.6, size: [0.5, 1.5], stretch: [1, 1.9], interval: 100, px: 0 },
        },

        // 바탕 채움
        base: { on: false, fill: 'rgb(255, 255, 255)', pad: null, shape: 'outline', offset: [0, 0], gradient: null },

        // 픽셀 블록
        halo: {
            on: false,
            cell: 10,
            reach: null,
            th: null,
            fill: 'rgb(214, 212, 208)',
            opacity: 1,
            // 외곽선
            edge: { on: false, color: 'rgb(76, 159, 76)', width: 1.5 },
            ox: 0,
            oy: 0,
            interval: 60,
            // 그라데이션
            gradient: { on: false, whole: false, perSyl: false, angle: 90, stops: [[0, 'rgb(214, 212, 208)'], [1, 'rgb(180, 178, 172)']] },
        },

        // goo
        goo: {
            reach: 18, // 커널 반경
            reachLen: 140, // 도달 거리 파장
            // 동반 곡선 상한
            compCap: 0,
            th: 1.3, // 밀도 임계
            // 임계 기준
            edge: 0.005, // 전이 폭
            // 밀도장 대상
            spine: true, // 실선
            companion: false, // 점선
            fieldScale: 1.5, // 필드 해상도
            // 픽셀화
            pixel: 0,
            // 칸 크기 변화
            pixelVar: { block: 12, scale: 0.02 },
            // 결
            grain: { amount: 0, freq: 1.2, warp: 0.6, scale: 0.035, width: 0.35 },
        },

        // 셰이딩
        paper: '#ffffff',
        ink: '#0a0a0a',
        shade: 2, // 음영 방식
        light: [-0.45, 0.6, 0.66],
        normalZ: 34, // 노멀 스케일
        amb: 0.55,
        diff: 0.75,
        spec: 0.5,
        specPow: 28,
        fres: 0.22,
        bands: 3, // toon 계단 수

        // 성장 레이어
        grow: {
            on: false,
            scale: 0.75, // 성장장 해상도
            decay: 0.965, // 감쇠
            outward: 26, // 바깥 속도
            curlAmp: 55, // 바람 세기
            curlScale: 0.006, // 바람 주파수
            curlSpeed: 0.06,
            source: 1.0, // 발아 세기
            bandLo: 0.35, // 아래 밴드
            bandHi: 0.12, // 위 밴드
            ageDelay: 0.02, // 성장 지연
            ink: '#6e6e66',
            gain: 1.4, // 성장장 불투명도
            opacity: 0.5,
        },

        // 파티클 레이어
        part: {
            on: false,
            side: 128, // 파티클 수
            spawnTol: 0.08, // 경계 허용오차
            spawnRate: 0.04, // 부활 확률
            // 수명
            lifespan: 4.5, // 초
            lifeVar: 0.5, // 수명 개체차
            curlAmp: 34, // 바람
            curlScale: 0.0075,
            curlSpeed: 0.09,
            flow: 26, // 경계 흐름
            repel: 14, // 밀어내기
            size: 2.6, // 크기
            ink: '#141414',
            opacity: 0.55,
        },
    };

    // 설정 병합
    const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
    const deepMerge = (dst, src) => {
        for (const [k, v] of Object.entries(src)) {
            if (isObj(v) && isObj(dst[k])) deepMerge(dst[k], v);
            else dst[k] = v;
        }
    };
    if (opts.cfg) deepMerge(CFG, opts.cfg);

    // 캔버스 3장
    const glCanvas = opts.canvas;
    // 바탕 캔버스
    const underlay = document.createElement('canvas');
    if (glCanvas.parentNode) glCanvas.parentNode.insertBefore(underlay, glCanvas);
    else document.body.prepend(underlay);
    const overlay = document.createElement('canvas');
    document.body.appendChild(overlay);
    for (const cv of [underlay, glCanvas, overlay]) {
        cv.style.position = 'fixed';
        cv.style.left = '0';
        cv.style.top = '0';
    }
    // 종이색
    underlay.style.background = 'transparent';
    glCanvas.style.background = 'transparent';
    underlay.style.pointerEvents = 'none';
    overlay.style.touchAction = 'none';
    // 클릭 통과
    overlay.style.pointerEvents = 'none';

    const gl = glCanvas.getContext('webgl2', {
        antialias: false,
        alpha: true, // 투명 캡처
        premultipliedAlpha: false, // 알파 방식
        preserveDrawingBuffer: true, // 버퍼 보존
    });
    if (!gl) {
        console.error('WebGL2 를 쓸 수 없습니다');
        return;
    }
    // 쿼드 공유
    const quadBuf = makeQuadBuffer(gl);
    const field = createField(gl, quadBuf);
    const growth = createGrowth(gl, quadBuf);
    const particles = createParticles(gl, quadBuf, CFG.part.side);

    const ink2d = document.createElement('canvas'); // 누적 잉크
    const ictx = ink2d.getContext('2d');
    const glow2d = document.createElement('canvas'); // 윤곽 띠
    const gctx = glow2d.getContext('2d');
    const halo2d = document.createElement('canvas'); // 블록 누적
    const hctx = halo2d.getContext('2d');
    const haloTmp = document.createElement('canvas'); // 블록 합치기
    const tctx = haloTmp.getContext('2d');
    const edge2d = document.createElement('canvas'); // 외곽선
    const ectx = edge2d.getContext('2d');
    const octx = overlay.getContext('2d');
    const uctx = underlay.getContext('2d'); // 오브 그리기

    let W = 0,
        H = 0,
        dpr = 1;

    function resize() {
        // 최소 크기
        W = Math.max(1, Math.round(window.innerWidth * (opts.widthScale ?? 1)));
        H = Math.max(1, window.innerHeight);
        // 해상도
        dpr = renderDpr(DPR_CAP, W, H);
        for (const cv of [glCanvas, overlay, ink2d, underlay, halo2d, haloTmp, glow2d, edge2d]) {
            cv.width = Math.round(W * dpr);
            cv.height = Math.round(H * dpr);
        }
        for (const cv of [underlay, glCanvas, overlay]) {
            cv.style.width = W + 'px';
            cv.style.height = H + 'px';
        }
        for (const c of [ictx, octx, uctx, hctx, tctx, gctx, ectx]) c.setTransform(dpr, 0, 0, dpr, 0, 0);
        field.resize(W, H, Math.round(W * dpr * CFG.goo.fieldScale), Math.round(H * dpr * CFG.goo.fieldScale));
        growth.resize(W, H, Math.round(W * dpr * CFG.grow.scale), Math.round(H * dpr * CFG.grow.scale));
        particles.resize(W, H);
        replayAll(); // 다시 그리기
    }

    // 세그먼트
    function addPoly(out, poly, Rat, step, id, birth, kind) {
        for (let i = 1; i < poly.length; i++) {
            const a = poly[i - 1],
                b = poly[i];
            out.push(a.x, a.y, b.x, b.y, Rat((i - 0.5) * step), id, birth, kind);
        }
    }

    // 밀도용 실선
    const gooSpine = stroke => (CFG.spineFx?.target === 'all' && stroke.spineInk) || stroke.spine;

    function collectSegs(stroke, out) {
        const fixed = !Array.isArray(CFG.goo.reach);
        const R = which => (fixed ? () => CFG.goo.reach : px => reachAt(stroke, which, px, CFG));
        const compKind = CFG.goo.compCap > 0 ? 1 : 0;
        if (CFG.goo.companion)
            for (const poly of stroke.compPolys)
                addPoly(out, poly, R('comp'), CFG.compStep, stroke.id, stroke.birth, compKind);
        const sp = gooSpine(stroke);
        if (CFG.goo.spine && sp) addPoly(out, sp, R('spine'), CFG.spacing, stroke.id, stroke.birth, 0);
    }

    // Canvas2D 잉크
    function strokePolyline(c, pts, style, w, dash) {
        if (pts.length < 2) return;
        c.strokeStyle = style;
        c.lineWidth = w;
        c.lineJoin = 'round';
        c.lineCap = 'round';
        c.setLineDash(dash || []);
        c.beginPath();
        c.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
        c.stroke();
        c.setLineDash([]);
    }

    function drawArrowhead(c, tip, prev, size) {
        if (!tip || !prev || !(size > 0)) return;
        const a = Math.atan2(tip.y - prev.y, tip.x - prev.x);
        c.fillStyle = 'rgb(0, 0, 0)';
        c.beginPath();
        c.moveTo(tip.x, tip.y);
        c.lineTo(tip.x - Math.cos(a - 0.4) * size, tip.y - Math.sin(a - 0.4) * size);
        c.lineTo(tip.x - Math.cos(a + 0.4) * size, tip.y - Math.sin(a + 0.4) * size);
        c.closePath();
        c.fill();
    }

    // 윤곽선 경로
    function outlinePath(stroke) {
        if (!stroke?.outline?.length) return null;
        if (stroke._olSrc === stroke.outline) return stroke._olPath;
        const p = new Path2D();
        for (const poly of stroke.outline) {
            if (poly.length < 2) continue;
            p.moveTo(poly[0].x, poly[0].y);
            for (let i = 1; i < poly.length; i++) p.lineTo(poly[i].x, poly[i].y);
        }
        stroke._olSrc = stroke.outline;
        stroke._olPath = p;
        return p;
    }

    // 바탕 채움
    function basePad() {
        const B = CFG.base;
        if (B.pad != null) return B.pad;
        const O = CFG.outline;
        if (O.stipple?.on) return (O.stipple.gap ?? 0) + O.stipple.width;
        if (O.glow?.on) return O.glow.width;
        return 0;
    }
    function drawBase(c, stroke) {
        const [dx, dy] = CFG.base.offset ?? [0, 0];
        if (CFG.base.shape === 'halo') {
            const cells = stroke?.halo;
            if (!cells?.length) return;
            const { cell, ox, oy } = CFG.halo;
            const BG = CFG.base.gradient;
            c.save();
            c.translate(dx, dy); // 패턴 이동
            c.fillStyle = BG?.on ? haloFill(c, null, BG.angle ?? 90, null, BG) : CFG.base.fill;
            c.beginPath();
            for (let i = 0; i < cells.length; i += 2) c.rect(ox + cells[i] * cell, oy + cells[i + 1] * cell, cell, cell);
            c.fill();
            c.restore();
            return;
        }
        if (!stroke?.outline?.length) return;
        if (stroke._baseSrc !== stroke.outline) {
            stroke._baseSrc = stroke.outline;
            stroke._basePaths = stroke.outline
                .filter(poly => poly.length > 2)
                .map(poly => {
                    const p = new Path2D();
                    p.moveTo(poly[0].x, poly[0].y);
                    for (let i = 1; i < poly.length; i++) p.lineTo(poly[i].x, poly[i].y);
                    p.closePath();
                    return p;
                });
        }
        const pad = basePad();
        c.save();
        c.translate(dx, dy);
        c.fillStyle = c.strokeStyle = CFG.base.fill;
        c.lineJoin = 'round';
        c.lineWidth = 2 * pad;
        for (const p of stroke._basePaths) {
            c.fill(p);
            if (pad > 0) c.stroke(p);
        }
        c.restore();
    }

    // 스티플 점
    const hashCell = (ix, iy, k) => {
        let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(k + 1, 0x9e3779b9);
        h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
        h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    // 스티플 캐시
    function stippleDot(x, ox, oy, ix, iy, S, salt) {
        const c = S.cell;
        const cx = ox + (ix + hashCell(ix, iy, 1 + salt)) * c,
            cy = oy + (iy + hashCell(ix, iy, 2 + salt)) * c;
        const r = S.size[0] + (S.size[1] - S.size[0]) * hashCell(ix, iy, 3 + salt);
        const e = S.stretch[0] + (S.stretch[1] - S.stretch[0]) * hashCell(ix, iy, 4 + salt);
        const rot = hashCell(ix, iy, 5 + salt) * Math.PI;
        const ex = Math.cos(rot) * (e - 1) * r * 0.5,
            ey = Math.sin(rot) * (e - 1) * r * 0.5;
        x.moveTo(cx + ex + r, cy + ey);
        x.arc(cx + ex, cy + ey, r, 0, Math.PI * 2);
        if (e > 1.05) {
            x.moveTo(cx - ex + r, cy - ey);
            x.arc(cx - ex, cy - ey, r, 0, Math.PI * 2);
        }
    }
    // 알파 이진화
    function binarizeAlpha(x, cv) {
        const img = x.getImageData(0, 0, cv.width, cv.height);
        const a = img.data;
        for (let k = 3; k < a.length; k += 4) a[k] = a[k] >= 110 ? 255 : 0;
        x.putImageData(img, 0, 0);
    }

    function buildStipple(stroke) {
        const S = CFG.outline.stipple;
        const gap = S.gap ?? 0;
        const c = S.cell,
            w = S.width + gap, // 격자 범위
            ox = CFG.halo.ox ?? 0,
            oy = CFG.halo.oy ?? 0;
        let x0 = Infinity,
            y0 = Infinity,
            x1 = -Infinity,
            y1 = -Infinity;
        for (const poly of stroke.outline)
            for (const q of poly) {
                if (q.x < x0) x0 = q.x;
                if (q.x > x1) x1 = q.x;
                if (q.y < y0) y0 = q.y;
                if (q.y > y1) y1 = q.y;
            }
        const gx0 = Math.floor((x0 - w - ox) / c),
            gy0 = Math.floor((y0 - w - oy) / c);
        const nx = Math.floor((x1 + w - ox) / c) - gx0 + 1,
            ny = Math.floor((y1 + w - oy) / c) - gy0 + 1;
        if (nx * ny > 4e6) return;
        // 칸마다 윤곽까지 최단거리
        const dist = new Float32Array(nx * ny).fill(w);
        for (const poly of stroke.outline)
            for (let i = 1; i < poly.length; i++) {
                const a = poly[i - 1],
                    b = poly[i];
                const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - w - ox) / c) - gx0),
                    i1 = Math.min(nx - 1, Math.floor((Math.max(a.x, b.x) + w - ox) / c) - gx0),
                    j0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - w - oy) / c) - gy0),
                    j1 = Math.min(ny - 1, Math.floor((Math.max(a.y, b.y) + w - oy) / c) - gy0);
                const bx = b.x - a.x,
                    by = b.y - a.y,
                    bb = bx * bx + by * by || 1e-9;
                for (let j = j0; j <= j1; j++) {
                    const py = oy + (gy0 + j + 0.5) * c - a.y;
                    for (let i = i0; i <= i1; i++) {
                        const px = ox + (gx0 + i + 0.5) * c - a.x;
                        const h = Math.max(0, Math.min(1, (px * bx + py * by) / bb));
                        const dx = px - bx * h,
                            dy = py - by * h;
                        const d2 = dx * dx + dy * dy;
                        const k = j * nx + i;
                        if (d2 < dist[k] * dist[k]) dist[k] = Math.sqrt(d2);
                    }
                }
            }
        // 안쪽 판정
        const inside = new Uint8Array(nx * ny);
        const cross = Array.from({ length: ny }, () => []);
        for (const poly of stroke.outline)
            for (let i = 1; i < poly.length; i++) {
                const a = poly[i - 1],
                    b = poly[i];
                if (a.y === b.y) continue;
                const lo = Math.min(a.y, b.y),
                    hi = Math.max(a.y, b.y);
                const j0 = Math.max(0, Math.ceil((lo - oy) / c - 0.5) - gy0),
                    j1 = Math.min(ny - 1, Math.ceil((hi - oy) / c - 0.5) - gy0 - 1);
                for (let j = j0; j <= j1; j++) {
                    const y = oy + (gy0 + j + 0.5) * c;
                    if (y < lo || y >= hi) continue;
                    cross[j].push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
                }
            }
        for (let j = 0; j < ny; j++) {
            const xs = cross[j].sort((p, q) => p - q);
            for (let k = 0; k + 1 < xs.length; k += 2) {
                const i0 = Math.max(0, Math.ceil((xs[k] - ox) / c - 0.5) - gx0),
                    i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - ox) / c - 0.5) - gx0);
                for (let i = i0; i <= i1; i++) inside[j * nx + i] = 1;
            }
        }
        // 캔버스 범위
        const pad = S.size[1] * S.stretch[1] + 1;
        const px = S.px > 0 ? S.px : 0;
        const snap = v => (px ? Math.floor(v / px) * px : v);
        const X = snap(ox + gx0 * c - pad),
            Y = snap(oy + gy0 * c - pad);
        const cw = Math.ceil((nx * c + pad * 2) / (px || 1)) * (px || 1),
            ch = Math.ceil((ny * c + pad * 2) / (px || 1)) * (px || 1);
        const res = px ? 1 / px : dpr;
        const st = stroke._st ?? { cv: document.createElement('canvas') };
        st.cv.width = Math.max(1, Math.round(cw * res));
        st.cv.height = Math.max(1, Math.round(ch * res));
        const x = st.cv.getContext('2d', { willReadFrequently: !!px });
        x.setTransform(res, 0, 0, res, -X * res, -Y * res);
        x.fillStyle = S.color;
        x.beginPath();
        for (let j = 0; j < ny; j++)
            for (let i = 0; i < nx; i++) {
                const d = dist[j * nx + i];
                if (d >= w || d < gap || inside[j * nx + i]) continue;
                const ix = gx0 + i,
                    iy = gy0 + j;
                if (hashCell(ix, iy, 0) >= S.edge * Math.pow(1 - (d - gap) / S.width, S.gamma)) continue;
                stippleDot(x, ox, oy, ix, iy, S, 0);
            }
        x.fill();
        if (px) binarizeAlpha(x, st.cv);
        Object.assign(st, { x: X, y: Y, w: cw, h: ch, src: stroke.outline, t: performance.now() });
        stroke._st = st;
    }

    // 윤곽선 그리기
    function drawOutlines(c, list) {
        const G = CFG.outline.glow;
        const S = CFG.outline.stipple;
        if (S?.on) {
            if (!list.some(st => st?.outline?.length)) return;
            gctx.clearRect(0, 0, W, H);
            gctx.save();
            gctx.imageSmoothingEnabled = !(S.px > 0);
            // 갱신 예산
            let budget = 1;
            const now = performance.now();
            for (const st of list) {
                if (!st.outline?.length) continue;
                const stale = st._st?.src !== st.outline;
                if (!st._st || (stale && budget > 0 && now - st._st.t >= (S.interval ?? 100))) {
                    if (st._st) budget--;
                    buildStipple(st);
                }
                if (st._st) gctx.drawImage(st._st.cv, st._st.x, st._st.y, st._st.w, st._st.h);
            }
            // 안쪽 유지
            gctx.restore();
            c.drawImage(glow2d, 0, 0, W, H);
            return;
        }
        const paths = list.map(outlinePath).filter(Boolean);
        if (!paths.length) return;
        if (!G?.on) {
            c.strokeStyle = CFG.outline.style;
            c.lineWidth = CFG.outline.width;
            c.lineJoin = 'round';
            c.setLineDash(CFG.outline.dash || []);
            for (const p of paths) c.stroke(p);
            c.setLineDash([]);
            return;
        }
        const n = Math.max(1, Math.round(G.steps));
        // 번짐 겹
        const O = k => (k > n ? 0 : G.edge * (1 - (k - 1) / n));
        gctx.clearRect(0, 0, W, H);
        gctx.save();
        gctx.strokeStyle = G.color;
        gctx.lineJoin = 'round';
        gctx.lineCap = 'round';
        for (let k = n; k >= 1; k--) {
            gctx.globalAlpha = 1 - (1 - O(k)) / (1 - O(k + 1));
            gctx.lineWidth = (2 * G.width * k) / n;
            for (const p of paths) gctx.stroke(p);
        }
        gctx.globalAlpha = 1;
        gctx.globalCompositeOperation = 'destination-out';
        for (const p of paths) gctx.fill(p, 'evenodd');
        gctx.restore();
        c.drawImage(glow2d, 0, 0, W, H);
    }

    // 성게 가시
    function spikePaths(stroke, line) {
        const S = CFG.orb.spike;
        if (!S?.on || !CFG.orb.on) return [];
        const out = [];
        const sp = CFG.spacing;
        for (const o of stroke.orbs) {
            if (!o.spikes) continue;
            const p = sample(Math.min(o.px, (line.length - 1) * sp) / sp, line);
            if (!p) continue;
            const side = o.off >= 0 ? -1 : 1; // 반대편
            const a0 = Math.atan2(p.ny * side, p.nx * side);
            const rng = makeRng(hashSeed(o.seed, 'spike'));
            const n = Math.max(3, Math.round(o.spikes.n));
            const L = o.spikes.len;
            const step = (2 * S.spread) / n;
            const path = new Path2D();
            path.moveTo(p.x, p.y);
            for (let i = 0; i < n; i++) {
                const a = a0 - S.spread + step * (i + 0.5) + (rng() - 0.5) * step * S.jitter;
                const r = L * (1 - S.jitter * 0.6 * rng()) * (rng() < 0.2 ? 1.35 : 1); // 긴 가시
                const va = a0 - S.spread + step * i;
                const vr = L * S.depth * (0.6 + 0.8 * rng());
                path.lineTo(p.x + Math.cos(va) * vr, p.y + Math.sin(va) * vr);
                path.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
            }
            const va = a0 + S.spread;
            path.lineTo(p.x + Math.cos(va) * L * S.depth, p.y + Math.sin(va) * L * S.depth);
            path.closePath();
            out.push(path);
        }
        return out;
    }

    // 윤곽선 포함
    function drawStrokeInk(c, stroke, withOutline = true) {
        if (withOutline) drawOutlines(c, [stroke]);
        const line = stroke.spineInk ?? stroke.spine;
        if (line) {
            const K = CFG.spineCasing;
            const spikes = spikePaths(stroke, line);
            // 테두리·몸통
            const border = K?.on ? K.border : CFG.orb.spike.border;
            const bw = K?.on ? K.borderWidth : CFG.orb.spike.borderWidth;
            const fill = K?.on ? K.fill : CFG.orb.spike.fill;
            if (spikes.length) {
                c.lineJoin = 'miter';
                c.miterLimit = 30;
                c.fillStyle = c.strokeStyle = border;
                c.lineWidth = 2 * bw;
                for (const p of spikes) (c.fill(p), c.stroke(p));
            }
            if (K?.on) {
                strokePolyline(c, line, K.border, K.width + 2 * K.borderWidth);
                strokePolyline(c, line, K.fill, K.width);
            } else strokePolyline(c, line, CFG.baseStyle, CFG.lineWidth);
            if (spikes.length) {
                c.fillStyle = fill;
                for (const p of spikes) c.fill(p);
            }
        }
        for (const d of stroke.decor) {
            if (CFG.decorFill) {
                c.fillStyle = CFG.decorFill;
                c.fillRect(d.x - d.r, d.y - d.r, d.r * 2, d.r * 2);
            }
            if (CFG.decorStyle && CFG.decorLineWidth > 0) {
                c.strokeStyle = CFG.decorStyle;
                c.lineWidth = CFG.decorLineWidth;
                c.strokeRect(d.x - d.r, d.y - d.r, d.r * 2, d.r * 2);
            }
        }
        for (const poly of stroke.compPolys) {
            strokePolyline(c, poly, CFG.companionStyle, CFG.lineWidth, CFG.companionDash);
            drawArrowhead(c, poly.at(-1), poly.at(-3) || poly.at(-2), CFG.arrowSize);
        }
    }

    // 메인 비드
    let frameNo = 0;
    const mainEpochs = new Map(); // 완결 시각
    function mainBead(stroke, time) {
        if (stroke._mainFrame === frameNo) return stroke._main;
        stroke._mainFrame = frameNo;
        stroke._main = null;
        const M = CFG.bead.main;
        const line = stroke.spineInk ?? stroke.spine;
        if (!M?.on || !line || line.length < 2) return null;
        const sp = CFG.spacing;
        const len = (line.length - 1) * sp;
        if (M.waitLive) {
            let pos = len;
            if (stroke !== liveStroke) {
                const idx = strokes.indexOf(stroke);
                let occ = 0;
                for (let i = 0; i < idx; i++) if (strokes[i].seed === stroke.seed) occ++;
                const key = stroke.seed + '#' + occ + '#' + Math.round(len);
                let t0 = mainEpochs.get(key);
                if (t0 === undefined) {
                    mainEpochs.set(key, (t0 = time));
                    if (mainEpochs.size > 600) mainEpochs.delete(mainEpochs.keys().next().value);
                }
                const dt = M.fps > 0 ? Math.floor((time - t0) * M.fps) / M.fps : time - t0;
                const u = (M.speed * dt + len) % (2 * len); // 되돌아오기
                pos = u < len ? u : 2 * len - u;
                const p = sample(pos / sp, line);
                if (!p) return null;
                stroke._main = { x: p.x, y: p.y, ang: p.angle };
                return stroke._main;
            }
            const p = sample(pos / sp, line);
            if (!p) return null;
            stroke._main = { x: p.x, y: p.y, ang: p.angle };
            return stroke._main;
        }
        // 출발 위상
        const phase = makeRng(hashSeed(stroke.seed, 'main'))() * 2 * len;
        // 박자 어긋남
        const t = M.fps > 0 ? (Math.floor(time * M.fps + phase) - phase) / M.fps : time;
        const u = (M.speed * t + phase) % (2 * len);
        const pos = u < len ? u : 2 * len - u;
        const p = sample(pos / sp, line);
        if (!p) return null;
        stroke._main = { x: p.x, y: p.y, ang: p.angle };
        return stroke._main;
    }

    // 색 파싱
    const colorCtx = document.createElement('canvas').getContext('2d');
    const colorCache = new Map();
    function rgbOf(css) {
        if (colorCache.has(css)) return colorCache.get(css);
        colorCtx.fillStyle = '#000';
        colorCtx.fillStyle = css;
        const v = colorCtx.fillStyle; // 색 형식
        const rgb = v.startsWith('#')
            ? [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16))
            : v
                  .match(/[\d.]+/g)
                  .slice(0, 3)
                  .map(Number);
        colorCache.set(css, rgb);
        return rgb;
    }

    // 비드 스티플
    let mainSprites = null;
    function mainStippleSprites() {
        const M = CFG.bead.main;
        const S = { ...CFG.outline.stipple, ...(M.stipple ?? {}) };
        const key = JSON.stringify([M.radius, M.fill, M.glow, S, dpr]);
        if (mainSprites?.key === key) return mainSprites;
        const R = M.radius;
        const core = Math.min(Math.max(M.glow?.core ?? 0.45, 0), 0.99);
        const px = S.px > 0 ? S.px : 0;
        const pad = S.size[1] * S.stretch[1] + 1;
        const half = Math.ceil((R + pad) / (px || 1)) * (px || 1); // 스프라이트 크기
        const res = px ? 1 / px : dpr;
        const n = Math.max(-Math.ceil(R / S.cell), -1e4);
        const frames = [];
        for (let f = 0; f < Math.max(1, S.frames ?? 1); f++) {
            const cv = document.createElement('canvas');
            cv.width = cv.height = Math.max(1, Math.round(half * 2 * res));
            const x = cv.getContext('2d', { willReadFrequently: !!px });
            x.setTransform(res, 0, 0, res, half * res, half * res);
            x.fillStyle = M.fill;
            x.beginPath();
            const salt = f * 7;
            for (let iy = n - 1; iy <= -n; iy++)
                for (let ix = n - 1; ix <= -n; ix++) {
                    const d = Math.hypot((ix + 0.5) * S.cell, (iy + 0.5) * S.cell) / R;
                    if (d >= 1) continue;
                    const pr = d <= core ? 1 : Math.pow(1 - (d - core) / (1 - core), M.glow?.falloff ?? 1.4);
                    if (hashCell(ix, iy, salt) >= (S.edge ?? 1) * pr) continue;
                    stippleDot(x, 0, 0, ix, iy, S, salt);
                }
            x.fill();
            if (px) binarizeAlpha(x, cv);
            frames.push(cv);
        }
        mainSprites = { key, frames, half, px };
        return mainSprites;
    }

    function drawMainBead(c, stroke, time) {
        const m = mainBead(stroke, time);
        if (!m) return;
        const M = CFG.bead.main;
        if (M.stipple?.on && M.fill) {
            const sp = mainStippleSprites();
            const fps = M.stipple.fps ?? 6;
            const k = (Math.floor(time * fps) + (stroke.seed >>> 0)) % sp.frames.length;
            const snap = v => (sp.px ? Math.round(v / sp.px) * sp.px : v);
            const smooth = c.imageSmoothingEnabled;
            c.imageSmoothingEnabled = !sp.px;
            c.drawImage(sp.frames[k], snap(m.x) - sp.half, snap(m.y) - sp.half, sp.half * 2, sp.half * 2);
            c.imageSmoothingEnabled = smooth;
            return;
        }
        if (M.glow?.on && M.fill) {
            // 방사형 그라데이션
            const [r, g, b] = rgbOf(M.fill);
            const core = Math.min(Math.max(M.glow.core, 0), 0.99);
            const grad = c.createRadialGradient(m.x, m.y, 0, m.x, m.y, M.radius);
            grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
            grad.addColorStop(core, `rgba(${r},${g},${b},1)`);
            const N = 8; // 중간 단계
            for (let k = 1; k <= N; k++) {
                const s = k / N;
                const a = Math.pow(1 - s, M.glow.falloff);
                grad.addColorStop(core + (1 - core) * s, `rgba(${r},${g},${b},${a.toFixed(4)})`);
            }
            c.beginPath();
            c.arc(m.x, m.y, M.radius, 0, Math.PI * 2);
            c.fillStyle = grad;
            c.fill();
            return;
        }
        c.beginPath();
        c.arc(m.x, m.y, M.radius, 0, Math.PI * 2);
        if (M.fill) {
            c.fillStyle = M.fill;
            c.fill();
        }
        if (M.stroke) {
            c.strokeStyle = M.stroke;
            c.lineWidth = M.lineWidth;
            c.stroke();
        }
    }

    // 오브

    // 2D 노이즈
    function makeNoise2(seed) {
        const s = (seed >>> 0) % 9973;
        const h = (i, j) => {
            const x = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453;
            return x - Math.floor(x);
        };
        return (x, y) => {
            const i = Math.floor(x),
                j = Math.floor(y);
            const fx = x - i,
                fy = y - j;
            const ux = fx * fx * (3 - 2 * fx),
                uy = fy * fy * (3 - 2 * fy);
            const a = h(i, j) + (h(i + 1, j) - h(i, j)) * ux;
            const b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * ux;
            return a + (b - a) * uy;
        };
    }

    // 각도 접기
    const halfTurn = a => a - Math.PI * Math.round(a / Math.PI);

    // 부채
    const fanMode = () => CFG.orb.on && CFG.orb.style === 'fan';
    function fanGeom(stroke, time) {
        if (stroke._fanFrame === frameNo) return stroke._fan;
        stroke._fanFrame = frameNo;
        const O = CFG.orb;
        const F = O.fan;
        const m = mainBead(stroke, time);
        const out = [];
        for (const orb of stroke.orbs) {
            if (orb.ang === undefined) continue;
            const side = orb.off < 0 ? -1 : 1;
            const nx = Math.cos(orb.ang + Math.PI / 2) * side,
                ny = Math.sin(orb.ang + Math.PI / 2) * side;
            const px = orb.x - nx * orb.r,
                py = orb.y - ny * orb.r;
            let open = F.min;
            if (m) {
                const d = Math.hypot(px - m.x, py - m.y);
                const t = Math.min(1, Math.max(0, (F.far - d) / Math.max(F.far - F.near, 1e-6)));
                open = F.min + (1 - F.min) * t * t * (3 - 2 * t);
            }
            const n = Math.max(2, Math.round(orb.rays ?? F.rays));
            const step = Math.PI / (n - 1);
            const L = orb.r * F.len;
            const tips = [];
            let last = -1;
            for (let i = 0; i < n; i++) {
                const th = Math.min(i * step, open * Math.PI);
                if (th === last) continue; // 겹친 살
                last = th;
                const a = orb.ang + Math.PI - side * th;
                tips.push({ x: px + Math.cos(a) * L, y: py + Math.sin(a) * L });
            }
            out.push({ px, py, L, open, tips, width: orb.width ?? F.width, fill: orb.fill ?? O.fill });
        }
        stroke._fan = out;
        return out;
    }

    function drawFans(c, stroke, time) {
        c.lineCap = CFG.orb.fan.cap;
        for (const f of fanGeom(stroke, time)) {
            c.beginPath();
            for (const t of f.tips) {
                c.moveTo(f.px, f.py);
                c.lineTo(t.x, t.y);
            }
            c.strokeStyle = fanStroke(c, f);
            c.lineWidth = f.width;
            c.stroke();
        }
    }

    // 살 색
    function fanStroke(c, f) {
        const K = CFG.orb.fan.heart;
        if (!K?.on || !f.tips.length) return f.fill;
        let R = 0;
        for (const t of f.tips) R = Math.max(R, Math.hypot(t.x - f.px, t.y - f.py));
        if (!(R > 0)) return f.fill;
        const a = rgbOf(f.fill),
            b = rgbOf(K.tint);
        const m = a.map((v, i) => Math.round(v + (b[i] - v) * K.amount));
        const g = c.createRadialGradient(f.px, f.py, 0, f.px, f.py, R);
        g.addColorStop(0, `rgb(${m[0]}, ${m[1]}, ${m[2]})`);
        g.addColorStop(Math.min(1, Math.max(0, K.extent)), f.fill);
        return g;
    }

    // 살 캡슐
    function fanCaps(stroke, time) {
        const caps = [];
        for (const f of fanGeom(stroke, time))
            for (const t of f.tips)
                caps.push({ ax: f.px, ay: f.py, bx: t.x, by: t.y, r: f.width / 2, w: CFG.orb.bulge, reach: CFG.orb.fan.reach });
        return caps;
    }
    // 부채 범위
    function fanExtent(stroke, reach) {
        let b = null;
        for (const orb of stroke.orbs) {
            const L = orb.r * CFG.orb.fan.len + (orb.width ?? CFG.orb.fan.width) + reach + orb.r;
            const e = [orb.x - L, orb.y - L, orb.x + L, orb.y + L];
            b = b ? [Math.min(b[0], e[0]), Math.min(b[1], e[1]), Math.max(b[2], e[2]), Math.max(b[3], e[3])] : e;
        }
        return b;
    }
    const fanKey = stroke => (stroke._fan ?? []).map(f => Math.round(f.open * 240)).join(',');

    // 부채 윤곽선
    function fanOutline(stroke, time) {
        if (!stroke._grid) {
            stroke._grid = densityGrid(outlineSegs(stroke), {
                ...CFG.outline,
                compCap: CFG.goo.compCap,
                extra: fanExtent(stroke, CFG.outline.reach),
            });
        }
        if (!stroke._grid) return;
        fanGeom(stroke, time);
        stroke._fanKey = fanKey(stroke);
        stroke.outline = contourGrid(addCapsules(stroke._grid, fanCaps(stroke, time)), CFG.outline.th);
    }

    // 윤곽 갱신
    let fanCursor = 0;
    function updateFanOutlines(time) {
        if (!fanMode() || !CFG.outline.on) return;
        const list = strokes.filter(s => s.orbs.length && s._grid);
        if (liveStroke?.orbs.length && liveStroke._grid) list.push(liveStroke);
        let done = 0;
        for (let k = 0; k < list.length && done < CFG.orb.fan.budget; k++) {
            const s = list[(fanCursor + k) % list.length];
            fanGeom(s, time);
            if (fanKey(s) === s._fanKey) continue;
            fanOutline(s, time);
            done++;
        }
        fanCursor = list.length ? (fanCursor + 1) % list.length : 0;
    }

    // halo
    function drawFanHalo(c, stroke, time) {
        if (!stroke.orbs.length) return;
        const H = haloOpts();
        if (!stroke._haloSample) stroke._haloSample = densitySampler(outlineSegs(stroke), H);
        const caps = fanCaps(stroke, time);
        if (!caps.length) return;
        const { cell, ox, oy } = H;
        let x0 = Infinity,
            y0 = Infinity,
            x1 = -Infinity,
            y1 = -Infinity;
        for (const k of caps) {
            const pad = (k.reach ?? H.reach) + k.r;
            x0 = Math.min(x0, k.ax - pad, k.bx - pad);
            y0 = Math.min(y0, k.ay - pad, k.by - pad);
            x1 = Math.max(x1, k.ax + pad, k.bx + pad);
            y1 = Math.max(y1, k.ay + pad, k.by + pad);
        }
        const per = perSylHalo(stroke);
        const xy = [];
        if (!per) {
            c.fillStyle = haloFill(c, cellsBox(stroke.halo)); // 단어 그라데이션
            c.beginPath();
        }
        for (let gy = Math.floor((y0 - oy) / cell); gy <= Math.floor((y1 - oy) / cell); gy++)
            for (let gx = Math.floor((x0 - ox) / cell); gx <= Math.floor((x1 - ox) / cell); gx++) {
                const cx = ox + (gx + 0.5) * cell,
                    cy = oy + (gy + 0.5) * cell;
                if (stroke._haloSample(cx, cy) + capsuleDensity(caps, H.reach, cx, cy) > H.th) {
                    if (per) xy.push(ox + gx * cell, oy + gy * cell);
                    else c.rect(ox + gx * cell, oy + gy * cell, cell, cell);
                }
            }
        if (per) fillGroups(c, stroke, groupCellsByAngle(stroke, xy));
        else c.fill();
    }

    function drawOrbs(c, stroke, time) {
        if (!CFG.orb.on || !stroke.orbs.length) return;
        if (CFG.orb.style === 'fan') return drawFans(c, stroke, time);
        const O = CFG.orb;
        const F = O.flow;
        const m = mainBead(stroke, time);
        for (const orb of stroke.orbs) {
            if (!orb._nz) orb._nz = makeNoise2(orb.seed);
            const nz = orb._nz;
            // 추종 정도
            const d = m ? Math.hypot(orb.x - m.x, orb.y - m.y) : 0;
            const w = m ? F.follow * (F.falloff > 0 ? Math.exp(-d / F.falloff) : 1) : 0;
            // 노이즈 이동
            const ox = m ? m.x * F.drift : 0,
                oy = m ? m.y * F.drift : 0;

            c.save();
            c.translate(orb.x, orb.y);
            c.beginPath();
            c.arc(0, 0, orb.r, 0, Math.PI * 2);
            c.fillStyle = orb.fill ?? O.fill;
            c.fill();
            c.clip();

            c.beginPath();
            const r = orb.r;
            const half = F.dash * 0.5;
            const rIn = r + half; // 가장자리 대시
            let row = 0;
            for (let y = -r; y <= r; y += F.cell, row++) {
                // 엇갈림
                const x0 = -r + (row % 2 ? F.cell * 0.5 : 0);
                for (let x = x0; x <= r; x += F.cell) {
                    if (x * x + y * y > rIn * rIn) continue;
                    const base = nz((x - ox) * F.scale + 17.3, (y - oy) * F.scale - 5.1) * Math.PI * 2 * F.turns;
                    const a = m ? base + w * halfTurn(m.ang - base) : base;
                    const dx = Math.cos(a) * half,
                        dy = Math.sin(a) * half;
                    c.moveTo(x - dx, y - dy);
                    c.lineTo(x + dx, y + dy);
                }
            }
            c.strokeStyle = F.style;
            c.lineWidth = F.width;
            c.lineCap = 'butt';
            c.stroke();
            c.restore();

            if (O.ring) {
                c.beginPath();
                c.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
                c.strokeStyle = O.ring;
                c.lineWidth = O.ringWidth;
                c.stroke();
            }
        }
    }

    // 비드
    function drawBeads(c, stroke, time) {
        const B = CFG.bead;
        const line = stroke.spineInk ?? stroke.spine;
        if (!line || line.length < 2) return;
        const sp = CFG.spacing;
        const len = (line.length - 1) * sp;
        const rng = makeRng(hashSeed(stroke.seed, 'bead'));
        const kindRng = makeRng(hashSeed(stroke.seed, 'beadKind')); // 기호 종류
        const shift = (B.speed * time) % Math.max(len, 1);
        let cursor = rnd2(rng, B.gap);
        const C = B.cluster?.on ? B.cluster : null;
        let left = C ? Math.round(rnd2(rng, C.size)) : 0; // 무리 남은 수
        c.fillStyle = B.fill;
        if (B.stroke) {
            c.strokeStyle = B.stroke;
            c.lineWidth = B.lineWidth;
        }
        while (cursor < len) {
            const r0 = rnd2(rng, B.radius);
            const pos = (cursor + shift) % len;
            // 양 끝 페이드
            const fade = Math.min(1, pos / (r0 * 4), (len - pos) / (r0 * 4));
            const p = sample(pos / sp, line);
            if (p && fade > 0.05) {
                if (B.shape === 'star') {
                    // 별 모양
                    const S = B.star ?? {};
                    const n = Math.max(2, Math.round(S.arms ?? 6));
                    const R = r0 * fade * (S.scale ?? 1.6);
                    c.beginPath();
                    for (let k = 0; k < n; k++) {
                        const a = p.angle + (S.turn ?? 0) + (k * Math.PI * 2) / n;
                        c.moveTo(p.x, p.y);
                        c.lineTo(p.x + Math.cos(a) * R, p.y + Math.sin(a) * R);
                    }
                    c.strokeStyle = B.fill;
                    c.lineWidth = S.width ?? 1;
                    c.lineCap = 'butt';
                    c.stroke();
                } else if (B.shape === 'glyph') {
                    const G = B.glyph ?? {};
                    const kinds = G.kinds?.length ? G.kinds : ['sparkle'];
                    const kind = kinds[Math.floor(kindRng() * kinds.length) % kinds.length];
                    drawBeadGlyph(c, kind, p.x, p.y, p.angle + (G.turn ?? 0), r0 * fade * (G.scale ?? 2.4));
                    c.fillStyle = B.fill;
                    c.fill();
                } else {
                    c.beginPath();
                    c.arc(p.x, p.y, r0 * fade, 0, Math.PI * 2);
                    if (B.fill) c.fill();
                    if (B.stroke) c.stroke();
                }
            }
            if (C && --left > 0) cursor += rnd2(rng, C.gap);
            else {
                cursor += rnd2(rng, B.gap);
                if (C) left = Math.round(rnd2(rng, C.size));
            }
        }
    }
    // 도장 비드
    const MORPH_A = [0.28, -0.28, 0.45, -0.12, 0.78, -0.03, 1, 0]; // ✦ 모양
    const MORPH_B = [0.05, -0.05, 0.3, -0.02, 1.0, -0.8, 1, 0]; // ✤ 모양
    function drawMorphGlyph(c, x, y, a, R, m) {
        const q = MORPH_A.map((v, i) => v + (MORPH_B[i] - v) * m);
        c.beginPath();
        for (let k = 0; k < 4; k++) {
            const t = a + (k * Math.PI) / 2;
            const cs = Math.cos(t),
                sn = Math.sin(t);
            const P = (u, v) => [x + (cs * u - sn * v) * R, y + (sn * u + cs * v) * R];
            if (k === 0) c.moveTo(...P(q[0], q[1]));
            c.bezierCurveTo(...P(q[2], q[3]), ...P(q[4], q[5]), ...P(q[6], q[7]));
            c.bezierCurveTo(...P(q[4], -q[5]), ...P(q[2], -q[3]), ...P(q[0], -q[1]));
        }
        c.closePath();
    }
    const stampEpochs = new Map(); // 처음 보인 시각
    const walkerMorph = (W, seed, tau) => {
        const ph = makeRng(hashSeed(seed, 'morph'))() * Math.PI * 2;
        return 0.5 - 0.5 * Math.cos((tau / W.morph) * Math.PI * 2 + ph);
    };
    // 단어 키
    function drawWalker(c, stroke, time, key) {
        const W = CFG.bead.walker;
        const line = stroke.spineInk ?? stroke.spine;
        if (!line || line.length < 2) return;
        const sp = CFG.spacing;
        const len = (line.length - 1) * sp;
        key += '#' + Math.round(len);
        let epoch = stampEpochs.get(key);
        if (epoch === undefined) {
            stampEpochs.set(key, (epoch = time));
            if (stampEpochs.size > 600) stampEpochs.delete(stampEpochs.keys().next().value);
        }
        const phase = makeRng(hashSeed(stroke.seed, 'walker'))() * 2 * len;
        const { plan } = stroke;
        const at = tau => {
            const u = (W.speed * tau + phase) % (2 * len);
            const pos = u < len ? u : 2 * len - u;
            const p = sample(pos / sp, line);
            if (!p) return null;
            let j = 0;
            while (j + 1 < plan.length && plan[j + 1].px0 <= pos) j++;
            return { x: p.x, y: p.y, angle: p.angle, R: plan[j]?.walkerSize ?? W.size };
        };
        const turn = W.turn ?? 0;
        c.fillStyle = W.fill;
        // 발자국
        const dt = W.gap / Math.max(W.speed, 1e-3);
        const stamps = [];
        for (let i = Math.floor(time / W.every), guard = 0; stamps.length < W.max && (i + 1) * W.every >= epoch && guard < 4000; i--, guard++) {
            const rng = makeRng(hashSeed(stroke.seed, 'stamp', i));
            if (rng() >= W.prob) continue;
            const t0s = (i + rng() * 0.6) * W.every;
            const n = Math.round(rnd2(rng, W.count));
            for (let j = n - 1; j >= 0 && stamps.length < W.max; j--) {
                const tau = t0s + j * dt;
                if (tau <= time && tau >= epoch) stamps.push(tau);
            }
        }
        for (const tau of stamps) {
            const p = at(tau);
            if (!p) continue;
            drawMorphGlyph(c, p.x, p.y, p.angle + turn, p.R, walkerMorph(W, stroke.seed, tau));
            c.fill();
        }
        const p = at(time);
        if (p) {
            drawMorphGlyph(c, p.x, p.y, p.angle + turn, p.R, walkerMorph(W, stroke.seed, time));
            c.fill();
        }
    }

    // 기호 경로
    function drawBeadGlyph(c, kind, x, y, a, R) {
        c.beginPath();
        for (let k = 0; k < 4; k++) {
            const t = a + (k * Math.PI) / 2;
            const cs = Math.cos(t),
                sn = Math.sin(t);
            // 국소 좌표
            const P = (u, v) => [x + cs * u * R - sn * v * R, y + sn * u * R + cs * v * R];
            if (kind === 'sparkle') {
                // ✦
                const t2 = t + Math.PI / 2;
                const [ax, ay] = [x + cs * R, y + sn * R];
                const [bx, by] = [x + Math.cos(t2) * R, y + Math.sin(t2) * R];
                const mx = x + Math.cos(t + Math.PI / 4) * R * 0.12,
                    my = y + Math.sin(t + Math.PI / 4) * R * 0.12;
                if (k === 0) c.moveTo(ax, ay);
                c.quadraticCurveTo(mx, my, bx, by);
            } else if (kind === 'teardrop') {
                // ✢
                c.moveTo(x, y);
                c.bezierCurveTo(...P(0.3, -0.36), ...P(1, -0.32), ...P(1, 0));
                c.bezierCurveTo(...P(1, 0.32), ...P(0.3, 0.36), x, y);
            } else {
                // ✤
                c.moveTo(x, y);
                c.bezierCurveTo(...P(0.25, -0.07), ...P(0.4, -0.34), ...P(0.7, -0.3));
                c.bezierCurveTo(...P(1.02, -0.26), ...P(1.02, 0.26), ...P(0.7, 0.3));
                c.bezierCurveTo(...P(0.4, 0.34), ...P(0.25, 0.07), x, y);
            }
        }
        if (kind === 'sparkle') c.closePath();
    }
    const rnd2 = (rng, [a, b]) => a + rng() * (b - a);

    // 획 관리
    const strokes = []; // 확정 획
    let nextId = 1;
    let liveStroke = null; // 자라는 획
    const t0 = performance.now();
    const nowBirth = () => (performance.now() - t0) / 1000 / BIRTH_SCALE;

    // 윤곽선 세그먼트
    function outlineSegs(stroke) {
        const out = [];
        const push = (poly, c) => {
            for (let i = 1; i < poly.length; i++)
                out.push({ ax: poly[i - 1].x, ay: poly[i - 1].y, bx: poly[i].x, by: poly[i].y, c });
        };
        const sp = gooSpine(stroke);
        if (CFG.goo.companion) for (const poly of stroke.compPolys) push(poly, true);
        if (CFG.goo.spine && sp) push(sp, false);
        if (!out.length && sp) push(sp, false); // 보험
        if (CFG.orb.on && CFG.orb.bulge > 0 && CFG.orb.style !== 'fan')
            for (const o of stroke.orbs) out.push({ ax: o.x, ay: o.y, bx: o.x, by: o.y, r: o.r, w: CFG.orb.bulge });
        return out;
    }

    // 윤곽선 계산
    function ensureOutline(stroke) {
        if (!CFG.outline.on || stroke.outline) return;
        if (fanMode() && stroke.orbs.length) return fanOutline(stroke, (performance.now() - t0) / 1000);
        stroke.outline = wordOutline(outlineSegs(stroke), { ...CFG.outline, compCap: CFG.goo.compCap });
    }
    // 부채 모드
    const outlineBaked = () => !(fanMode() && CFG.outline.on);

    // 픽셀 블록
    const haloOpts = () => {
        const H = CFG.halo;
        return { ...H, reach: H.reach ?? CFG.outline.reach, th: H.th ?? CFG.outline.th, compCap: CFG.goo.compCap };
    };

    function ensureHalo(stroke) {
        if (CFG.halo.on && !stroke.halo) stroke.halo = wordCells(outlineSegs(stroke), haloOpts());
    }

    // 칸 채우기
    const haloPats = new Map(); // 패턴 캐시
    // 범위
    function haloFill(c, box, deg, tone = null, G = CFG.halo.gradient) {
        const H = CFG.halo;
        if (!G?.on) return H.fill;
        if (deg == null) deg = G.angle ?? 90;
        if (G.whole && box) {
            const a = ((G.angle ?? 90) * Math.PI) / 180;
            const cx = (box[0] + box[2]) / 2,
                cy = (box[1] + box[3]) / 2;
            const L = (Math.abs(Math.cos(a)) * (box[2] - box[0]) + Math.abs(Math.sin(a)) * (box[3] - box[1])) / 2;
            const g = c.createLinearGradient(cx - Math.cos(a) * L, cy - Math.sin(a) * L, cx + Math.cos(a) * L, cy + Math.sin(a) * L);
            for (const [p, col] of G.stops) g.addColorStop(p, col);
            return g;
        }
        const key = JSON.stringify([H.cell, G, dpr]);
        const pk = (G === H.gradient ? '' : 'g:' + JSON.stringify(G.stops) + '|') + (tone ? `${deg}|${tone.h ?? 0}|${tone.s ?? 0}|${tone.l ?? 0}` : deg);
        let haloPat = haloPats.get(pk);
        if (haloPat?.key !== key) {
            const n = Math.max(1, Math.round(H.cell * dpr));
            const tile = document.createElement('canvas');
            tile.width = tile.height = n;
            const t = tile.getContext('2d');
            const a = (deg * Math.PI) / 180;
            // 칸 선분
            const L = ((Math.abs(Math.cos(a)) + Math.abs(Math.sin(a))) * n) / 2;
            const g = t.createLinearGradient(n / 2 - Math.cos(a) * L, n / 2 - Math.sin(a) * L, n / 2 + Math.cos(a) * L, n / 2 + Math.sin(a) * L);
            for (const [p, col] of G.stops) g.addColorStop(p, tone ? toneColor(col, tone) : col);
            t.fillStyle = g;
            t.fillRect(0, 0, n, n);
            haloPat = { key, tile, n };
            haloPats.set(pk, haloPat);
        }
        const pat = c.createPattern(haloPat.tile, 'repeat');
        // 패턴 변환
        pat.setTransform(new DOMMatrix().translate(H.ox ?? 0, H.oy ?? 0).scale(H.cell / haloPat.n));
        return pat;
    }

    // 톤 조정
    function toneColor(css, { h = 0, s = 0, l = 0 }) {
        const [r, g, b] = rgbOf(css).map(v => v / 255);
        const mx = Math.max(r, g, b),
            mn = Math.min(r, g, b);
        const L = (mx + mn) / 2;
        const d = mx - mn;
        let H = 0,
            S = 0;
        if (d > 0) {
            S = d / (1 - Math.abs(2 * L - 1));
            H = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
            H *= 60;
        }
        const cl = v => Math.min(100, Math.max(0, v));
        return `hsl(${(((H + h) % 360) + 360) % 360}, ${cl(S * 100 + s)}%, ${cl(L * 100 + l)}%)`;
    }

    // 칸 범위
    function cellsBox(cells) {
        if (!cells?.length) return null;
        const { cell, ox, oy } = CFG.halo;
        let x0 = Infinity,
            y0 = Infinity,
            x1 = -Infinity,
            y1 = -Infinity;
        for (let i = 0; i < cells.length; i += 2) {
            if (cells[i] < x0) x0 = cells[i];
            if (cells[i] > x1) x1 = cells[i];
            if (cells[i + 1] < y0) y0 = cells[i + 1];
            if (cells[i + 1] > y1) y1 = cells[i + 1];
        }
        return [ox + x0 * cell, oy + y0 * cell, ox + (x1 + 1) * cell, oy + (y1 + 1) * cell];
    }

    // 칸 방향
    const perSylHalo = stroke => {
        const G = CFG.halo.gradient;
        return G?.on && !G.whole && G.perSyl && stroke?.plan?.some(p => p.haloAngle != null || p.haloTone);
    };
    function sylAnglePts(stroke) {
        const sp = stroke.spine;
        if (!sp?.length) return null;
        if (stroke._angPts?.n === sp.length && stroke._angPts.plan === stroke.plan) return stroke._angPts.pts;
        const { plan } = stroke;
        const pts = [];
        let j = 0;
        for (let i = 0; i < sp.length; i += 2) {
            const px = i * CFG.spacing;
            while (j + 1 < plan.length && plan[j + 1].px0 <= px) j++;
            pts.push(sp[i].x, sp[i].y, j); // 구간 번호
        }
        stroke._angPts = { n: sp.length, plan: stroke.plan, pts };
        return pts;
    }
    function sylAngleAt(pts, x, y) {
        let best = Infinity,
            a = pts[2];
        for (let k = 0; k < pts.length; k += 3) {
            const d = (pts[k] - x) ** 2 + (pts[k + 1] - y) ** 2;
            if (d < best) {
                best = d;
                a = pts[k + 2];
            }
        }
        return a;
    }
    // 음절별 묶음
    function groupCellsByAngle(stroke, xy) {
        const groups = new Map();
        const pts = sylAnglePts(stroke);
        const h = CFG.halo.cell / 2;
        for (let i = 0; i < xy.length; i += 2) {
            const a = pts ? sylAngleAt(pts, xy[i] + h, xy[i + 1] + h) : -1;
            let g = groups.get(a);
            if (!g) groups.set(a, (g = []));
            g.push(xy[i], xy[i + 1]);
        }
        return groups;
    }
    function fillGroups(c, stroke, groups) {
        const { cell } = CFG.halo;
        for (const [j, g] of groups) {
            const seg = stroke.plan[j];
            c.fillStyle = haloFill(c, null, seg?.haloAngle ?? CFG.halo.gradient.angle ?? 90, seg?.haloTone ?? null);
            c.beginPath();
            for (let i = 0; i < g.length; i += 2) c.rect(g[i], g[i + 1], cell, cell);
            c.fill();
        }
    }

    function drawHalo(c, cells, stroke = null) {
        if (!cells?.length) return;
        const { cell, ox, oy } = CFG.halo;
        if (perSylHalo(stroke)) {
            // 묶음 캐시
            if (stroke._haloGroups?.src !== cells || stroke._haloGroups.ox !== ox || stroke._haloGroups.oy !== oy) {
                const xy = new Float32Array(cells.length);
                for (let i = 0; i < cells.length; i += 2) {
                    xy[i] = ox + cells[i] * cell;
                    xy[i + 1] = oy + cells[i + 1] * cell;
                }
                stroke._haloGroups = { src: cells, ox, oy, groups: groupCellsByAngle(stroke, xy) };
            }
            return fillGroups(c, stroke, stroke._haloGroups.groups);
        }
        c.fillStyle = haloFill(c, cellsBox(cells));
        c.beginPath();
        for (let i = 0; i < cells.length; i += 2) c.rect(ox + cells[i] * cell, oy + cells[i + 1] * cell, cell, cell);
        c.fill();
    }

    // 자라는 획
    function refreshLive(stroke, now) {
        const wantOutline = CFG.outline.on && CFG.outline.live?.on;
        const wantHalo = CFG.halo.on;
        if (!wantOutline && !wantHalo) return;
        if (wantOutline && now - (stroke._outT ?? -Infinity) >= CFG.outline.live.interval) {
            stroke._outT = now;
            if (fanMode() && stroke.orbs.length) {
                stroke._grid = null; // 격자 초기화
                stroke._haloSample = null;
                fanOutline(stroke, (now - t0) / 1000);
            } else stroke.outline = wordOutline(outlineSegs(stroke), { ...CFG.outline, compCap: CFG.goo.compCap });
        }
        if (wantHalo && now - (stroke._haloT ?? -Infinity) >= CFG.halo.interval) {
            stroke._haloT = now;
            stroke.halo = wordCells(outlineSegs(stroke), haloOpts());
        }
    }

    // 근사 캐시 버리기
    function dropLiveCache(stroke) {
        stroke.outline = null;
        stroke.halo = null;
        stroke._grid = null;
        stroke._haloSample = null;
        stroke._fanKey = null;
    }

    // 윤곽선 애니메이션
    const outlineAnims = [];

    // 출발점
    function fromNearest(poly, from) {
        const near = p => Math.hypot(p.x - from.x, p.y - from.y);
        const closed =
            poly.length > 3 && Math.hypot(poly[0].x - poly.at(-1).x, poly[0].y - poly.at(-1).y) <= CFG.outline.cell;
        let pts;
        if (closed) {
            const ring = poly.slice(0, -1);
            let k = 0;
            for (let i = 1; i < ring.length; i++) if (near(ring[i]) < near(ring[k])) k = i;
            pts = ring.slice(k).concat(ring.slice(0, k));
            pts.push(pts[0]);
        } else {
            pts = near(poly.at(-1)) < near(poly[0]) ? poly.slice().reverse() : poly;
        }
        const cum = [0];
        for (let i = 1; i < pts.length; i++)
            cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
        return { pts, cum, total: cum.at(-1) };
    }

    function startOutlineAnim(stroke) {
        const from = stroke.spine?.[0] ?? stroke.raw[0];
        outlineAnims.push({ stroke, polys: stroke.outline.map(p => fromNearest(p, from)), drawn: 0 });
    }

    function strokePartial(c, P, L) {
        if (L <= 0 || P.pts.length < 2) return;
        if (L >= P.total) return strokePolyline(c, P.pts, CFG.outline.style, CFG.outline.width, CFG.outline.dash);
        let i = 1;
        while (i < P.pts.length && P.cum[i] < L) i++;
        const a = P.pts[i - 1],
            b = P.pts[i];
        const t = (L - P.cum[i - 1]) / Math.max(P.cum[i] - P.cum[i - 1], 1e-6);
        const part = P.pts.slice(0, i);
        part.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        strokePolyline(c, part, CFG.outline.style, CFG.outline.width, CFG.outline.dash);
    }

    function commitOutline(A) {
        drawOutlines(ictx, [A.stroke]);
    }

    // 애니메이션 진행
    function advanceOutlineAnims(dt) {
        for (let k = outlineAnims.length - 1; k >= 0; k--) {
            const A = outlineAnims[k];
            A.drawn += CFG.outline.anim.speed * dt;
            if (A.polys.every(P => A.drawn >= P.total)) {
                commitOutline(A);
                outlineAnims.splice(k, 1);
            } else for (const P of A.polys) strokePartial(octx, P, A.drawn);
        }
    }

    function finishOutlineAnims() {
        for (const A of outlineAnims) commitOutline(A);
        outlineAnims.length = 0;
    }

    function bakeStroke(stroke) {
        ensureOutline(stroke);
        ensureHalo(stroke);
        drawHalo(hctx, stroke.halo, stroke);
        // 즉시 확정
        const animate = outlineBaked() && CFG.outline.anim?.on && !CFG.outline.live?.on && stroke.outline?.length > 0;
        drawStrokeInk(ictx, stroke, !animate && outlineBaked());
        if (animate) startOutlineAnim(stroke);
        const segs = [];
        collectSegs(stroke, segs);
        field.stamp('baked', new Float32Array(segs), segs.length / FLOATS_PER_SEG);
    }

    // 대기 획 버리기
    function dropPending() {
        queue.length = 0;
        growing = null;
        liveStroke = null;
        field.clear('live');
    }

    // 전부 다시 그리기
    function replayAll() {
        outlineAnims.length = 0;
        ictx.clearRect(0, 0, W, H);
        hctx.clearRect(0, 0, W, H);
        for (const s of strokes) dropLiveCache(s); // 재계산
        field.clear('baked');
        field.clear('live');
        growth.clear(); // 성장장 지우기
        const segs = [];
        for (const s of strokes) {
            ensureOutline(s);
            ensureHalo(s);
            drawHalo(hctx, s.halo, s);
            drawStrokeInk(ictx, s, outlineBaked());
            collectSegs(s, segs);
        }
        field.stamp('baked', new Float32Array(segs), segs.length / FLOATS_PER_SEG);
    }

    // 점진 생성 큐

    const queue = []; // 대기 획
    let growing = null; // 자라는 획 상태

    // 누적 호길이
    function cumLength(pts) {
        const cum = [0];
        for (let i = 1; i < pts.length; i++)
            cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
        return cum;
    }

    // 대기
    function queueStroke(pts, seed, { hold = false, plan = null, at = 0, stretch = null } = {}) {
        if (!pts || pts.length < 2) return;
        queue.push({ pts, cum: cumLength(pts), seed, hold, plan, at, stretch });
        if (at > 0 && !growing && queue.length === 1) startNext();
    }

    // 점 이어붙이기
    function extendGrowing(pts) {
        if (!growing || !pts?.length) return false;
        const g = growing;
        // 빈 점
        let prev = g.pts.length ? g.pts[g.pts.length - 1] : null;
        for (const p of pts) {
            const d = prev ? Math.hypot(p.x - prev.x, p.y - prev.y) : 0;
            g.pts.push(p);
            g.cum.push((g.cum.length ? g.cum[g.cum.length - 1] : 0) + d);
            prev = p;
        }
        return true;
    }

    function startNext() {
        const q = queue.shift();
        if (!q) return false;
        liveStroke = createStroke(CFG, nextId++, nowBirth(), q.seed, q.plan);
        liveStroke.stretch = q.stretch;
        growing = { pts: q.pts, cum: q.cum, i: 0, walked: 0, hold: !!q.hold, plan: q.plan };
        if (q.at > 0) {
            const g = growing;
            g.walked = Math.min(q.at, g.cum[g.cum.length - 1]);
            while (g.i < g.pts.length && g.cum[g.i] <= g.walked) {
                pushPoint(liveStroke, CFG, g.pts[g.i].x, g.pts[g.i].y);
                g.i++;
            }
        }
        return true;
    }

    function finalizeGrowing() {
        if (!liveStroke) return;
        const s = liveStroke;
        liveStroke = null;
        growing = null;
        growStroke(s, CFG); // 최종 기하
        dropLiveCache(s);
        field.clear('live');
        if (s.spine && (s.compPolys.length || s.decor.length)) {
            strokes.push(s);
            bakeStroke(s);
        }
    }

    // 프레임 전진
    function advanceGrowing() {
        if (!growing && !startNext()) return;
        const g = growing;
        const total = g.cum[g.cum.length - 1];
        g.walked = Math.min(g.walked + CFG.growPx, total); // 성장 속도
        while (g.i < g.pts.length && g.cum[g.i] <= g.walked) {
            pushPoint(liveStroke, CFG, g.pts[g.i].x, g.pts[g.i].y);
            g.i++;
        }
        // 완성 판정
        if (g.i >= g.pts.length && g.walked >= total && !g.hold) finalizeGrowing();
    }

    // 뒤쪽 교체
    function replaceTail(k, tail, plan = undefined) {
        // 대기 중 단어
        const q = queue[queue.length - 1];
        if (q) {
            if (plan !== undefined) q.plan = plan;
            q.pts = q.pts.slice(0, Math.max(0, Math.min(k, q.pts.length))).concat(tail || []);
            q.cum = cumLength(q.pts);
            return;
        }
        if (!growing || !liveStroke) return;
        const g = growing;
        if (plan !== undefined) g.plan = plan;
        k = Math.max(0, Math.min(k, g.pts.length));
        g.pts.length = k;
        g.cum.length = k;
        let prev = k ? g.pts[k - 1] : null;
        for (const p of tail || []) {
            const d = prev ? Math.hypot(p.x - prev.x, p.y - prev.y) : 0;
            g.pts.push(p);
            g.cum.push((g.cum.length ? g.cum[g.cum.length - 1] : 0) + d);
            prev = p;
        }
        const total = g.pts.length;
        const consumed = Math.min(g.i, total);
        // 속성 유지
        const was = liveStroke;
        const { id, birth, seed } = was;
        liveStroke = createStroke(CFG, id, birth, seed, g.plan);
        liveStroke.stretch = was.stretch;
        // 예전 윤곽 유지
        liveStroke.outline = was.outline;
        liveStroke.halo = was.halo;
        liveStroke._outT = was._outT;
        liveStroke._haloT = was._haloT;
        for (let j = 0; j < consumed; j++) pushPoint(liveStroke, CFG, g.pts[j].x, g.pts[j].y);
        growStroke(liveStroke, CFG);
        g.i = consumed;
        g.walked = total ? Math.min(g.walked, g.cum[total - 1]) : 0;
    }

    // 즉시 완성
    function finishGrowing() {
        if (!growing) return;
        const g = growing;
        g.hold = false;
        while (g.i < g.pts.length) {
            pushPoint(liveStroke, CFG, g.pts[g.i].x, g.pts[g.i].y);
            g.i++;
        }
        finalizeGrowing();
    }

    // 대기 풀기
    function releaseHold() {
        if (growing) growing.hold = false;
        for (const q of queue) q.hold = false;
    }

    // 큐 비우기
    async function flushQueue() {
        finishGrowing();
        while (startNext()) finishGrowing();
        finishOutlineAnims(); // 윤곽 완성
    }

    // 외부 경로 주입
    function addStroke(pts, seed, { step = Infinity, plan = null, stretch = null } = {}) {
        const s = createStroke(CFG, nextId++, nowBirth(), seed, plan);
        s.stretch = stretch;
        for (let i = 0; i < pts.length; i++) {
            pushPoint(s, CFG, pts[i].x, pts[i].y);
            if ((i + 1) % step === 0) growStroke(s, CFG);
        }
        growStroke(s, CFG); // 최종 기하
        if (s.spine && (s.compPolys.length || s.decor.length)) {
            strokes.push(s);
            bakeStroke(s);
        }
        return s;
    }

    // 입력
    const listeners = [];
    const on = (target, type, fn, opt) => {
        target.addEventListener(type, fn, opt);
        listeners.push([target, type, fn, opt]);
    };

    // 레이어 합성
    function compositeCanvas() {
        const out = document.createElement('canvas');
        out.width = glCanvas.width;
        out.height = glCanvas.height;
        const c = out.getContext('2d');
        c.drawImage(underlay, 0, 0); // 오브
        c.drawImage(glCanvas, 0, 0);
        c.drawImage(overlay, 0, 0);
        return out;
    }

    // 렌더 루프
    const liveSegs = [];
    const lightN = (() => {
        const [x, y, z] = CFG.light;
        const l = Math.hypot(x, y, z) || 1;
        return [x / l, y / l, z / l];
    })();

    let lastT = performance.now();

    function frame(now) {
        requestAnimationFrame(frame);

        // dt 상한
        const dt = Math.min((now - lastT) / 1000, 1 / 20);
        lastT = now;
        const time = (now - t0) / 1000;

        // 큐 전진
        advanceGrowing();

        // 그리는 획
        if (liveStroke) {
            growStroke(liveStroke, CFG);
            liveSegs.length = 0;
            collectSegs(liveStroke, liveSegs);
            field.clear('live');
            field.stamp('live', new Float32Array(liveSegs), liveSegs.length / FLOATS_PER_SEG);
            refreshLive(liveStroke, now);
        }

        const tex = field.textures();
        const fieldTexel = field.texel();
        const sim = {
            bakedTex: tex.baked,
            liveTex: tex.live,
            fieldTexel,
            th: CFG.goo.th,
            compCap: CFG.goo.compCap,
            time,
            dt,
        };

        // 성장장 갱신
        if (CFG.grow.on)
            growth.step({
                ...sim,
                nowMin: nowBirth(),
                decay: CFG.grow.decay,
                outward: CFG.grow.outward,
                curlAmp: CFG.grow.curlAmp,
                curlScale: CFG.grow.curlScale,
                curlSpeed: CFG.grow.curlSpeed,
                source: CFG.grow.source,
                bandLo: CFG.grow.bandLo,
                bandHi: CFG.grow.bandHi,
                ageDelay: CFG.grow.ageDelay,
            });

        // 아래 레이어
        field.composite(
            {
                th: CFG.goo.th,
                compCap: CFG.goo.compCap,
                edge: CFG.goo.edge,
                paper: hex2rgb(CFG.paper),
                ink: hex2rgb(CFG.ink),
                shade: CFG.shade,
                light: lightN,
                normalZ: CFG.normalZ,
                amb: CFG.amb,
                diff: CFG.diff,
                spec: CFG.spec,
                specPow: CFG.specPow,
                fres: CFG.fres,
                bands: CFG.bands,
                growthTex: growth.texture(),
                growInk: hex2rgb(CFG.grow.ink),
                growGain: CFG.grow.on ? CFG.grow.gain : 0,
                growOpacity: CFG.grow.opacity,
                pixel: CFG.goo.pixel ?? 0,
                pixelVar: CFG.goo.pixelVar,
                origin: [CFG.halo.ox ?? 0, CFG.halo.oy ?? 0],
                grain: CFG.goo.grain,
            },
            glCanvas.width,
            glCanvas.height,
        );

        // 파티클
        if (CFG.part.on) {
            particles.step({
                ...sim,
                spawnTol: CFG.part.spawnTol,
                spawnRate: CFG.part.spawnRate,
                lifespan: CFG.part.lifespan,
                lifeVar: CFG.part.lifeVar,
                curlAmp: CFG.part.curlAmp,
                curlScale: CFG.part.curlScale,
                curlSpeed: CFG.part.curlSpeed,
                flow: CFG.part.flow,
                repel: CFG.part.repel,
            });
            particles.draw(
                { size: CFG.part.size, ink: hex2rgb(CFG.part.ink), opacity: CFG.part.opacity },
                glCanvas.width,
                glCanvas.height,
                dpr,
            );
        }

        frameNo++; // 프레임 번호
        updateFanOutlines(time);

        // 맨 아래
        if (CFG.orb.on || CFG.halo.on || CFG.base?.on || underDirty) {
            uctx.clearRect(0, 0, W, H);
            if (CFG.base?.on) {
                for (const s of strokes) drawBase(uctx, s);
                if (liveStroke) drawBase(uctx, liveStroke);
            }
            if (CFG.halo.on) {
                let src = halo2d;
                const fans = fanMode();
                if (liveStroke?.halo?.length || fans) {
                    tctx.clearRect(0, 0, W, H);
                    tctx.drawImage(halo2d, 0, 0, W, H);
                    if (liveStroke) drawHalo(tctx, liveStroke.halo, liveStroke);
                    if (fans) {
                        for (const s of strokes) drawFanHalo(tctx, s, time);
                        if (liveStroke) drawFanHalo(tctx, liveStroke, time);
                    }
                    src = haloTmp;
                }
                uctx.globalAlpha = CFG.halo.opacity;
                const E = CFG.halo.edge;
                if (E?.on && E.width > 0) {
                    // 외곽선
                    ectx.clearRect(0, 0, W, H);
                    ectx.drawImage(src, 0, 0, W, H);
                    ectx.globalCompositeOperation = 'source-in';
                    ectx.fillStyle = E.color;
                    ectx.fillRect(0, 0, W, H);
                    ectx.globalCompositeOperation = 'source-over';
                    const w = E.width;
                    for (const [dx, dy] of [[w, 0], [-w, 0], [0, w], [0, -w], [w, w], [w, -w], [-w, w], [-w, -w]])
                        uctx.drawImage(edge2d, dx, dy, W, H);
                }
                uctx.drawImage(src, 0, 0, W, H);
                uctx.globalAlpha = 1;
            }
            for (const s of strokes) drawOrbs(uctx, s, time);
            if (liveStroke) drawOrbs(uctx, liveStroke, time);
            underDirty = CFG.orb.on || CFG.halo.on || !!CFG.base?.on; // 잔상 지우기
        }

        // 위 레이어
        octx.clearRect(0, 0, W, H);
        // 부채 모드
        if (!outlineBaked()) drawOutlines(octx, liveStroke ? [...strokes, liveStroke] : strokes);
        octx.drawImage(ink2d, 0, 0, W, H);
        if (liveStroke) drawStrokeInk(octx, liveStroke, outlineBaked());
        advanceOutlineAnims(dt);
        if (CFG.bead.on) {
            for (const s of strokes) drawBeads(octx, s, time);
            if (liveStroke) drawBeads(octx, liveStroke, time);
        }
        if (CFG.bead.walker?.on) {
            const occ = new Map(); // 같은 단어 순번
            const keyOf = s => {
                const n = occ.get(s.seed) ?? 0;
                occ.set(s.seed, n + 1);
                return s.seed + '#' + n;
            };
            for (const s of strokes) drawWalker(octx, s, time, keyOf(s));
            // 자란 뒤부터
            if (liveStroke && (!growing || growing.i >= growing.pts.length - 1)) drawWalker(octx, liveStroke, time, keyOf(liveStroke));
        }
        if (CFG.bead.main?.on) {
            for (const s of strokes) drawMainBead(octx, s, time);
            if (liveStroke) drawMainBead(octx, liveStroke, time);
        }
    }
    let underDirty = true;

    on(window, 'resize', resize);
    resize();
    let raf = requestAnimationFrame(frame);

    function dispose() {
        cancelAnimationFrame(raf);
        raf = 0;
        for (const [t, type, fn, opt] of listeners) t.removeEventListener(type, fn, opt);
        listeners.length = 0;
        dropPending();
        strokes.length = 0;
        overlay.remove();
        underlay.remove();
    }

    // 엔진 API
    const api = {
        CFG,
        dispose,
        canvases: { gl: glCanvas, overlay, ink2d, underlay },
        captureCanvas: () => compositeCanvas(), // 캡처용 합성
        clear: () => (dropPending(), (strokes.length = 0), replayAll(), particles.reset()),
        resetStamps: () => (stampEpochs.clear(), mainEpochs.clear()), // 발자국 초기화

        // receiver API
        hashSeed, // 자모 시드
        addStroke, // 즉시 완성
        queueStroke, // 큐에 넣기
        extendGrowing, // 점 이어붙이기
        replaceTail, // 뒤쪽 교체
        finishGrowing, // 즉시 완성
        releaseHold, // 대기 풀기
        flushQueue, // 큐까지 완성
        pending: () => ({
            queued: queue.length,
            growing: growing ? growing.i : null,
            points: growing ? growing.pts.length : 0,
            hold: growing ? !!growing.hold : false,
            walked: growing ? growing.walked : 0, // 진행 거리
            total: growing ? growing.cum[growing.cum.length - 1] : 0,
        }),
        // 수동 전진
        step: (n = 1) => {
            for (let k = 0; k < n; k++) advanceGrowing();
        },
    };
    return api;
}
