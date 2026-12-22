// 민들레 receiver

import { createTrail } from './trail/trailgl.js';
import { jamoWordTrail, jongEntry } from './trail/jamoTrail.js';

// 미확정 음절 수
const UNSTABLE_TAIL = 2;

const SYL_SIZE = 110;
const WRAP_STEP = 100; // 음절 보폭
const LINE_HEIGHT_RATIO = 1.8;
// 스크롤 따라가기
const SCROLL_EASE = 0.12;
// 노브 미리보기
// 미리보기 사용
// 크기 노브
const CANVAS_W_SCALE = 1.25;
const SLIDE_MAX_DT = 1000 / 30; // 미끄러짐 최대 시간

// 음절별 장식
const ORB_JAMO = {
    at: 0.93, // 장식 위치
    // 법선 오프셋
    off: 22,
    f1: [250, 900],
    radius: [7, 22],
    hue: [44, 60], // 색상 범위
    sat: [78, 100],
    light: [68, 56],
    // 부채
    rays: [5, 15],
    // 도장 비드
    walkerSize: [3, 7],
    // 성게 가시
    spikeN: [12, 20],
    spikeLen: [18, 38],
    width: [2, 7], // 가시 굵기
};

// halo 방향
const HALO_VOWEL_DIR = {
    ㅏ: 0,
    ㅑ: 0,
    ㅐ: 0,
    ㅒ: 0,
    ㅓ: 180,
    ㅕ: 180,
    ㅔ: 180,
    ㅖ: 180,
    ㅗ: 270,
    ㅛ: 270,
    ㅘ: 270,
    ㅙ: 270,
    ㅚ: 270,
    ㅜ: 90,
    ㅠ: 90,
    ㅝ: 90,
    ㅞ: 90,
    ㅟ: 90,
};
const HALO_CHO_DIR = [0, 90, 180, 270];
// halo 톤
const HALO_TONE = { hue: [-24, 24], sat: [-6, 6], light: [4, -5] };

const CFG_OVERRIDE = {
    // 잉크 색
    ink: '#ffffff',
    shade: 0,
    spacing: 4,
    spineSmooth: -8,

    wanderAmp: [1, 100],
    wanderLen: [120, 240],
    weaveAmp: [6, 14],
    weaveLen: [80, 500],
    eventGap: [55, 60], // 루프 간격
    swirlSpan: [18, 26],
    swirlRadius: [6, 24],
    compBaseSmooth: 28,
    compStep: 2.5,
    compSmooth: 2,
    headLag: 5,

    decorGap: [5, 70],
    decorSpread: 12,
    decorRadius: [2, 5], // 장식 크기
    decorLineWidth: 0.75, // 윤곽선 굵기
    decorStyle: null, // 테두리 없음
    decorFill: 'rgb(255, 253, 222)', // 흰 채움
    arrowSize: 0, // 화살촉 없음
    companionStyle: 'rgb(255, 255, 255)', // 점선 색
    // 메인 실선
    spineCasing: { on: true, width: 8.0, borderWidth: 0.3, fill: 'rgb(255, 255, 255)', border: 'rgb(0, 0, 0)' },

    growPx: 14,

    // 밀도 임계값
    goo: {
        reach: [3, 10], // 도달 거리
        reachLen: 140,
        th: 1.8,
        edge: 0.004,
        spine: true,
        companion: true,
        fieldScale: 1.5,
        // 점선 겹침 억제
        compCap: 0,
        // 픽셀화
        pixel: [1, 3],
        pixelVar: { block: 12, scale: 0.02 },
        // 결
        grain: { amount: 8.9, freq: 1.2, warp: 0.6, scale: 0.035, width: 0.55 },
    },
    grow: { on: false },
    part: { on: false },

    // 윤곽선
    outline: {
        anim: { on: true, speed: 850 },
        live: { on: true, interval: 60 },
        // 윤곽 번짐
        glow: { on: true, color: 'rgb(196, 140, 140)', width: 14, edge: 0.9, steps: 8 },
        // 스티플
        stipple: {
            on: true,
            color: 'rgb(76, 159, 76)',
            width: 22,
            gap: 10,
            edge: 1,
            gamma: 2.6, // 감마
            cell: 2.6,
            size: [0.3, 1.2],
            stretch: [1, 1.9],
            px: 0.5,
        }, // 간격
    },

    // 바탕 채움
    base: { on: true, fill: 'rgb(255, 255, 255)', pad: 0, shape: 'halo', offset: [7, 7] },

    // halo 블록
    halo: {
        on: true,
        cell: 9,
        reach: null,
        th: null,
        fill: 'rgb(211, 221, 209)',
        opacity: 1,
        interval: 60,
        // 칸 그라데이션
        gradient: {
            on: true,
            whole: false, // 단어별 그라데이션
            perSyl: true, // 음절별 방향
            angle: 180,
            // 색
            stops: [
                [0, 'rgb(121, 211, 121)'],
                [1, 'rgb(76, 159, 76)'],
            ],
        },
    },

    // 실선 효과
    spineFx: {
        target: 'ink',
        roughen: { on: true, size: 6, gap: 6, mode: 'smooth' }, // 거칠기
        puckerBloat: { on: true, amount: 12, gap: 2 }, // 부풀리기
    },

    // 비드
    bead: {
        on: false, // 걷는 비드
        // 간격
        gap: [140, 260], // 뭉침
        radius: [1.5, 3.5],
        speed: 30,
        fill: 'rgb(0, 0, 0)',
        stroke: null,
        // 비드 모양
        star: { arms: 4, scale: 1.8, width: 2.5, turn: 0 },
        // 비드 기호
        shape: 'glyph',
        glyph: { kinds: ['sparkle', 'teardrop', 'balloon'], scale: 2.4, turn: 0 },
        // 뭉침
        cluster: { on: true, size: [2, 5], gap: [6, 14] },
        // 도장 비드
        walker: { on: false, speed: 35, size: 9, morph: 2.4, every: 2, prob: 0.5, count: [2, 5], gap: 20, max: 12 },
        // 메인 비드
        main: {
            on: true,
            radius: 32,
            speed: 30,
            fill: 'hsl(59, 100%, 81%)',
            stroke: null,
            glow: { on: true, core: 0.15, falloff: 6.4 },
            // 스티플
            fps: 2,
            // 입력 중 대기
            waitLive: true,
            stipple: { on: true, frames: 4, fps: 6, size: [0.3, 1.0], cell: 1.2 },
        },
    },

    // 원 장식
    orb: {
        on: true,
        // 성게 가시
        spike: { on: true, spread: 1.55, depth: 0.4, jitter: 0.7 },
        // 무작위 배치
        gap: [90, 200],
        prob: 0.7,
        radius: [10, 22],
        spread: 26,
        fill: '#fff07e',
        bulge: 3, // 부풀기
        // 부채
        style: 'fan',
        // 도달 거리
        fan: {
            len: 2,
            near: 40,
            far: 320,
            min: 0.06,
            cap: 'butt',
            reach: 8,
            // 중심 색
            heart: { on: true, tint: 'rgb(228, 102, 80)', amount: 0.5, extent: 0.3 },
        },
        flow: {
            cell: 8.6, // 대시 간격
            dash: 8.2, // 대시 길이
            scale: 0.05, // 노이즈 주파수
            turns: 1, // 각도 범위
            follow: 0.85, // 진행 방향 추종
            falloff: 220, // 추종 거리
            drift: 0.6, // 흐름 비율
            style: 'rgba(60, 45, 0, 0.7)',
            width: 0.75,
        },
    },
};

export class DandelionReceiver {
    constructor(opts = {}) {
        this._opts = opts;
        this._trail = null;
        this._canvas = null;
        this._ownCanvas = false;
        this._JAMO = null;
        this._groups = []; // 단어 획
        this._holdingIdx = -1; // 입력 중 그룹
        this._sampleStep = Math.max(CFG_OVERRIDE.spacing + 1, 5);

        // 음절 크기
        this.sylSize = SYL_SIZE;
        // 음절 보폭
        this._step = WRAP_STEP;
        this.knobFields = { spacing: '_step' }; // 노브 필드
        this.wrapMargin = SYL_SIZE * 0.6;
        this.lineHeightRatio = LINE_HEIGHT_RATIO;

        // 세로 스크롤
        this._sylDrop = []; // 실선 아래끝

        this._scrollAxis = 'y';
        this._scrollBase = 0;
        this._scrollBaseRef = 0; // 기준 스크롤
        this._slide = 0;
        this._slideRaf = 0;
        this._scrollJump = true;

    }

    async init(canvas) {
        if (canvas) {
            this._canvas = canvas;
        } else {
            this._canvas = document.createElement('canvas');
            this._ownCanvas = true;
            document.body.appendChild(this._canvas);
        }
        this._trail = createTrail({
            canvas: this._canvas,
            mouse: false, // 자모 입력이 대체
            keys: false, // 키 입력 끔
            global: false,
            cfg: CFG_OVERRIDE,
            // 투명 합성
            bodyBg: false,
            paperBg: false,
            dprCap: this._opts.dprCap, // 고해상도
            widthScale: CANVAS_W_SCALE, // 전시 노브
        });
        // 오버레이 위치
        const { gl, overlay } = this._trail?.canvases ?? {};
        if (gl?.parentNode && overlay && overlay.parentNode !== gl.parentNode)
            gl.parentNode.insertBefore(overlay, gl.nextSibling);
    }

    // 노브
    _sizeMult() {
        return this.sylSize / (this._ctlBase?.sylSize ?? this.sylSize);
    }
    _spacingMult() {
        return this._step / (this._ctlBase?._step ?? this._step);
    }
    get wrapStep() {
        return this._step * this._sizeMult();
    }
    // 자간 직접 설정
    set wrapStep(v) {
        this._step = v / this._sizeMult();
    }

    // 세로 스크롤
    setScrollAxis(axis) {
        if (axis === this._scrollAxis) return;
        this._scrollAxis = axis;
        this._resetScroll();
    }
    scrollTo(t) {
        t = Math.max(0, t);
        // 노브 높이 보정
        const k = this._sizeMult();
        const d = (t / k - this._scrollBaseRef) * k;
        this._scrollBaseRef = t / k;
        // 즉시 이동
        if (this._scrollJump || d < 0) this._slide = 0;
        else this._slide += d;
        this._scrollJump = false;
        this._scrollBase = t;
        this._applySlide();
        if (this._slide && !this._slideRaf) {
            let last = performance.now();
            const step = now => {
                // 프레임 시간 상한
                this._slide *= Math.pow(1 - SCROLL_EASE, (Math.min(now - last, SLIDE_MAX_DT) * 24) / 1000);
                last = now;
                if (Math.abs(this._slide) < 0.3) this._slide = 0;
                this._applySlide();
                this._slideRaf = this._slide ? requestAnimationFrame(step) : 0;
            };
            this._slideRaf = requestAnimationFrame(step);
        }
    }
    get scrollBase() {
        return this._scrollBase;
    }
    // 음절 네모 높이
    sylDrop(i) {
        const d = this._sylDrop[i];
        return Number.isFinite(d) ? d * this._sizeMult() : null; // 화면 배율
    }
    // 글자 영역
    setRect(rect) {
        this._rect = rect;
    }
    // 노브 고정점
    _sizeOrigin() {
        const r = this._rect;
        return r ? [r.x, r.y + r.h] : [0, window.innerHeight];
    }
    // 보이는 스크롤
    get shownScrollBase() {
        return this._scrollBase - this._slide;
    }
    // 캔버스 변환
    _applySlide() {
        const v = this._slide ? `translate${this._scrollAxis === 'x' ? 'X' : 'Y'}(${this._slide.toFixed(1)}px)` : '';
        const k = this._sizeMult();
        for (const cv of Object.values(this._trail?.canvases ?? {})) {
            if (!cv.parentNode) continue;
            if (k === 1) {
                cv.style.transform = v;
                cv.style.transformOrigin = '';
                continue;
            }
            // 변환 초기화
            cv.style.transform = '';
            const r = cv.getBoundingClientRect();
            const about = (x, y, sx, sy) =>
                `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)}) translate(${(-x).toFixed(1)}px, ${(-y).toFixed(1)}px)`;
            const [ox, oy] = this._sizeOrigin();
            cv.style.transformOrigin = '0 0';
            cv.style.transform = [v, k !== 1 ? about(ox - r.left, oy - r.top, k, k) : ''].filter(Boolean).join(' ');
        }
    }
    _resetScroll() {
        cancelAnimationFrame(this._slideRaf);
        this._slideRaf = 0;
        this._scrollBase = this._slide = this._scrollBaseRef = 0;
        this._scrollJump = true;
        this._applySlide();
    }

    // 음절 목록
    update(sylItems, positions, JAMO) {
        if (JAMO) this._JAMO = JAMO;
        if (!this._JAMO || !this._trail) return;

        if (!sylItems?.length) {
            this.clearAccum();
            return;
        }

        const W = window.innerWidth;
        const H = window.innerHeight;

        // 블록 격자 원점
        const halo = this._trail.CFG.halo;
        if (halo) {
            halo.ox = this._scrollAxis === 'x' ? -this._scrollBaseRef : 0;
            halo.oy = this._scrollAxis === 'y' ? -this._scrollBaseRef : 0;
        }

        const sz = this._sizeMult();
        const [ox, oy] = this._sizeOrigin();
        if (sz !== this._shownSize) {
            this._shownSize = sz;
            this._applySlide(); // 크기만 변경
        }

        // 단어 묶기
        const groups = [];
        for (let i = 0; i < sylItems.length; i++) {
            const s = sylItems[i];
            // 기본 크기 좌표
            const q = positions?.[i] ?? [0.5, 0.5];
            const p = [(ox + (q[0] * W - ox) / sz) / W, (oy + (q[1] * H - oy) / sz) / H];
            const prev = groups[groups.length - 1];
            if (prev && prev.wordId === s.wordId && Math.abs(prev.anchor[1] - p[1]) < 1e-4) {
                prev.syls.push(s);
                prev.keys.push(`${s.cho}${s.jung}${s.jong ?? ''}`);
            } else {
                groups.push({
                    wordId: s.wordId,
                    i0: i, // 첫 음절 번호
                    anchor: [p[0], p[1]],
                    syls: [s],
                    keys: [`${s.cho}${s.jung}${s.jong ?? ''}`],
                });
            }
        }
        // 크기 키
        const scaleKey = `${(this._step / this._spacingMult()).toFixed(4)}x${this._spacingMult().toFixed(4)}`;
        const anchorKey = g => `${g.wordId}@${g.anchor[0].toFixed(5)},${g.anchor[1].toFixed(5)}@${scaleKey}`;
        const buildPts = (g, syls = g.syls, meta = null) =>
            // 획 크기
            jamoWordTrail(this._JAMO, syls, g.anchor[0] * W, g.anchor[1] * H, this._step / this._spacingMult(), this._sampleStep, meta);
        // 구간 계획
        const sylSeed = syl => this._trail.hashSeed('syl', syl.cho, syl.jung, syl.jong ?? '');
        const buildWord = (g, syls = g.syls) => {
            const meta = {};
            const pts = buildPts(g, syls, meta);
            let total = 0;
            for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
            // 음절 네모 높이
            if (g.i0 != null) {
                let s = 0;
                let j = 0;
                const y0 = g.anchor[1] * H;
                for (let k = 0; k < meta.starts.length; k++) this._sylDrop[g.i0 + k] = -Infinity;
                for (let i = 0; i < pts.length; i++) {
                    if (i) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
                    while (j + 1 < meta.starts.length && s >= meta.starts[j + 1].px0) j++;
                    const d = pts[i].y - y0;
                    if (d > this._sylDrop[g.i0 + j]) this._sylDrop[g.i0 + j] = d;
                }
            }
            const plan = meta.starts.map((st, j) => {
                const segLen = (meta.starts[j + 1]?.px0 ?? total) - st.px0;
                return {
                    px0: st.px0,
                    seed: sylSeed(st.syl),
                    syl: st.syl, // 음절 정보
                    orbs: this._sylOrbs(st.syl, segLen),
                    haloAngle: this._sylHaloAngle(st.syl),
                    haloTone: this._sylHaloTone(st.syl),
                    walkerSize: this._sylWalkerSize(st.syl),
                };
            });
            return { pts, plan };
        };
        // 획 시드
        const seedOf = g => this._trail.hashSeed('word', ...g.keys);
        // 자간
        const stretchOf = g => (this._spacingMult() === 1 ? null : { x0: g.anchor[0] * W, sx: this._spacingMult() });

        this._sylDrop.length = sylItems.length;
        const prev = this._groups;
        // 같은 그룹 유지
        let match = 0;
        while (
            match < prev.length &&
            match < groups.length &&
            prev[match].sig === anchorKey(groups[match]) + '|' + groups[match].keys.join('')
        )
            match++;

        // 빠른 경로
        if (match === prev.length - 1 && match === groups.length - 1 && this._holdingIdx === match) {
            const a = prev[match];
            const b = groups[match];
            const nStable = Math.max(0, b.keys.length - UNSTABLE_TAIL);
            const bStable = b.keys.slice(0, nStable);
            // 이어붙이기 조건
            const canExtend =
                a.anchorKey === anchorKey(b) &&
                bStable.length <= a.keys.length &&
                a.keys.slice(0, bStable.length).join('\u0000') === bStable.join('\u0000');
            if (canExtend) {
                const stablePts = nStable > 0 ? buildPts(b, b.syls.slice(0, nStable)) : [];
                const { pts: full, plan } = buildWord(b);
                this._trail.replaceTail(stablePts.length, full.slice(stablePts.length), plan);
                a.keys = b.keys.slice();
                a.stableKeys = bStable;
                a.sig = anchorKey(b) + '|' + b.keys.join('');
                a.pointCount = full.length;
                return;
            }
        }

        // 변경 없음
        if (match === prev.length && match === groups.length) return;

        // 다시 그리기
        const rebuild = match < prev.length;
        // 이어 자라기
        let resume = null;
        if (rebuild && prev.length) {
            const pd = this._trail.pending();
            const frac = pd.queued ? 0 : pd.growing != null ? (pd.total ? pd.walked / pd.total : 0) : 1;
            const tail = prev[prev.length - 1];
            const keys = prev.filter(q => q.wordId === tail.wordId).flatMap(q => q.keys);
            resume = { wordId: tail.wordId, keys, drawn: keys.length - tail.keys.length * (1 - frac) };
        }
        if (rebuild) {
            this._trail.clear();
            this._groups = [];
        }
        const from = rebuild ? 0 : match;
        if (!rebuild) this._trail.releaseHold(); // 마지막 단어 대기
        this._holdingIdx = -1;

        for (let gi = from; gi < groups.length; gi++) {
            const g = groups[gi];
            const { pts, plan } = buildWord(g);
            if (pts.length < 2) continue;
            const isLast = gi === groups.length - 1;
            // 마지막 단어 대기
            if (rebuild && !isLast) {
                // 즉시 그리기
                const anim = this._trail.CFG.outline.anim;
                const on = anim.on;
                anim.on = false;
                this._trail.addStroke(pts, seedOf(g), { plan, stretch: stretchOf(g) });
                anim.on = on;
            } else {
                // 이어 갈 길이
                let at = 0;
                if (rebuild && isLast && resume?.wordId === g.wordId && resume.drawn > 0) {
                    const word = groups.filter(q => q.wordId === g.wordId);
                    const keys = word.flatMap(q => q.keys);
                    const before = keys.length - g.keys.length;
                    let same = 0;
                    while (same < keys.length && same < resume.keys.length && keys[same] === resume.keys[same]) same++;
                    const drawn = Math.min(g.keys.length, Math.min(resume.drawn, same) - before);
                    if (drawn > 0) {
                        const whole = Math.ceil(drawn);
                        const done = whole >= g.keys.length ? pts : buildPts(g, g.syls.slice(0, whole));
                        let len = 0;
                        for (let i = 1; i < done.length; i++) len += Math.hypot(done[i].x - done[i - 1].x, done[i].y - done[i - 1].y);
                        at = len * (drawn / whole);
                    }
                }
                this._trail.queueStroke(pts, seedOf(g), { hold: isLast, plan, at, stretch: stretchOf(g) });
            }
            if (isLast) this._holdingIdx = gi;
            this._groups.push({
                wordId: g.wordId,
                sig: anchorKey(g) + '|' + g.keys.join(''),
                anchorKey: anchorKey(g),
                keys: g.keys.slice(),
                stableKeys: g.keys.slice(0, Math.max(0, g.keys.length - UNSTABLE_TAIL)),
                pointCount: pts.length,
            });
        }
    }

    // 단어 확정
    finishGrowing() {
        this._trail?.finishGrowing();
    }

    // 제출
    async flushQueue() {
        if (!this._trail) return;
        await this._trail.flushQueue();
        await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
    }

    // 캡처
    captureFrame() {
        if (!this._trail) return null;
        return this._trail.captureCanvas().toDataURL('image/png');
    }

    // 누적 비우기
    clearAccum() {
        this._trail?.clear();
        this._trail?.resetStamps();
        this._groups = [];
        this._sylDrop = [];
        this._holdingIdx = -1;
        this._resetScroll();
    }

    dispose() {
        this._resetScroll(); // 스크롤 초기화
        for (const cv of Object.values(this._trail?.canvases ?? {})) {
            cv.style.transform = ''; // 크기 배율 초기화
            cv.style.transformOrigin = '';
        }
        this._trail?.dispose(); // 정리
        this._trail = null;
        if (this._ownCanvas && this._canvas?.parentNode) this._canvas.parentNode.removeChild(this._canvas);
        this._canvas = null;
    }

    // 음절 장식
    _sylOrbs(syl, segLen) {
        const J = this._JAMO;
        const jE = jongEntry(J, syl.jong); // 후크 조건
        if (!jE) return [];
        const [x, y, z] = J[syl.cho]?.cho?.pos ?? [0.5, 0.5, 0.33];
        const f1 = J[syl.jung]?.pos?.[0] ?? 500;
        const O = ORB_JAMO;
        const t = Math.min(1, Math.max(0, (f1 - O.f1[0]) / (O.f1[1] - O.f1[0])));
        const h = O.hue[0] + (O.hue[1] - O.hue[0]) * x;
        const sat = O.sat[0] + (O.sat[1] - O.sat[0]) * y;
        const l = O.light[0] + (O.light[1] - O.light[0]) * z;
        const r = O.radius[0] + (O.radius[1] - O.radius[0]) * t;
        return [
            {
                at: segLen * O.at, // 후크
                r,
                fill: `hsl(${h.toFixed(1)}, ${sat.toFixed(1)}%, ${l.toFixed(1)}%)`,
                off: r + O.off,
                auto: true,
                rays: Math.round(O.rays[0] + (O.rays[1] - O.rays[0]) * y),
                width: O.width[0] + (O.width[1] - O.width[0]) * z,
                spikes: this._jongSpikes(jE),
            },
        ];
    }

    // 받침 가시
    _jongSpikes(jE) {
        const [jx, , jz] = jE.pos;
        if (!(jz > 0)) return null;
        const O = ORB_JAMO;
        return {
            n: O.spikeN[0] + (O.spikeN[1] - O.spikeN[0]) * jx,
            len: O.spikeLen[0] + (O.spikeLen[1] - O.spikeLen[0]) * jz,
        };
    }

    // 도장 크기
    _sylWalkerSize(syl) {
        const z = this._JAMO[syl.cho]?.cho?.pos?.[2] ?? 0.33;
        const [lo, hi] = ORB_JAMO.walkerSize;
        return lo + (hi - lo) * z;
    }

    // halo 톤
    _sylHaloTone(syl) {
        const [x, y, z] = this._JAMO[syl.cho]?.cho?.pos ?? [0.5, 0.5, 0.33];
        const T = HALO_TONE;
        const lerp = ([a, b], t) => +(a + (b - a) * t).toFixed(1);
        return { h: lerp(T.hue, x), s: lerp(T.sat, y), l: lerp(T.light, z) };
    }

    // halo 각도
    _sylHaloAngle(syl) {
        const d = HALO_VOWEL_DIR[syl.jung];
        if (d != null) return d;
        const x = this._JAMO[syl.cho]?.cho?.pos?.[0] ?? 0;
        return HALO_CHO_DIR[Math.round(x * 4) % 4];
    }
}
