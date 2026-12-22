// 신호 receiver

import { Delaunay } from 'd3-delaunay';
import { getPatternType } from '../core.js';
import { renderDpr } from '../renderRes.js';
import { seededRng } from '../seed.js';

const BLANK = 0,
    CHO = 1,
    JUNG = 2,
    JONG = 3;

// 조절 상수
const DEFAULT_SYL_SIZE = 180;

// 셀 간격
const MIN_DIST = 12;
// 셀 배율

// 지터
const JITTER = 0.02;

// 패턴 비율
const HIGH_R = 0.6;
const LOW_R = 0.4;
const OFFSET_R = 0.2;

// 패턴 구분

// state별 셀 크기
const CHO_SCALE = 1.4;
const JUNG_SCALE = 0.8;
const JONG_SCALE = 1.0;
const SIGNAL_SCALE = 0.8; // 신호등 랜덤 셀
const BLANK_SCALE = 0.9;
const STATE_SCALE = { [CHO]: CHO_SCALE, [JUNG]: JUNG_SCALE, [JONG]: JONG_SCALE, [BLANK]: BLANK_SCALE };

const SCALE_EASE = 0.08; // 보간 계수

// 셀 weight
const WEIGHT_SCALE = MIN_DIST * MIN_DIST;

const GAP_PX = 0.5; // 셀 틈

// 모서리 라운딩
const CORNER_ROUND = 2.2; // 라운딩 반경
const EDGE_CUTOFF = MIN_DIST * 2.2; // 모서리 거리 제한
const MAX_PTS = 2048; // 최대 포인트 수

// 구체 왜곡

// 음절 배경 그라데이션
const BG_GRAY = 0.25; // 배경 회색
const SYL_GRADIENT_STRENGTH = 0.94; // 그라데이션 세기
const SYL_GRADIENT_RADIUS_RATIO = 0.45; // 그라데이션 반경
const SYL_GRADIENT_FALLOFF = 1.6; // 페이드 곡선
// 투명 출력
const SYL_HALO_ALPHA = 1.0;
// light 룩
const LIGHT_BLANK_IN = 240 / 255; // 빈 셀 중심색
const LIGHT_BLANK_OUT = 400 / 255; // 빈 셀 가장자리색
const LIGHT_BORDER_PX = 0.2; // 테두리 굵기
const LIGHT_BORDER_DARKEN = 0.75; // 테두리 색
const LIGHT_WHITE_MIN = 0.0; // 흰 셀 기준
// halo 색
const LIGHT_HALO_COLOR = {
    [CHO]: [0.839, 1, 0.49],
    [JUNG]: [1.0, 0.984, 0.471],
    [JONG]: [1.0, 0.529, 0.345],
};
// 색 곡선
const LIGHT_ASCII_BLANK_GRAY = 0.35;
// CMYK 곡선
const LIGHT_CMYK_LUT = 'imgs/signal_cmyk_lut.png';
let _lightCurveMode = 'rgb';
// 곡선 설정
export function setLightCurve(mode) {
    _lightCurveMode = mode === 'cmyk' ? 'cmyk' : 'rgb';
    return _lightCurveMode;
}
export const getLightCurve = () => _lightCurveMode;
const LIGHT_CURVE = [[0, 0], [21, 255], [112, 109], [209, 191], [255, 255]];
// 스플라인 LUT
function curveLUT(pts) {
    const n = pts.length, x = pts.map(p => p[0]), y = pts.map(p => p[1]);
    const h = x.slice(1).map((v, i) => v - x[i]);
    const m = new Array(n).fill(0); // 2계 도함수
    if (n > 2) {
        const a = [], b = [], c = [], d = [];
        for (let i = 1; i < n - 1; i++) {
            a.push(h[i - 1]); b.push(2 * (h[i - 1] + h[i])); c.push(h[i]);
            d.push(6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1]));
        }
        for (let i = 1; i < b.length; i++) { const w = a[i] / b[i - 1]; b[i] -= w * c[i - 1]; d[i] -= w * d[i - 1]; }
        for (let i = b.length - 1; i >= 0; i--) m[i + 1] = (d[i] - (i + 1 < b.length ? c[i] * m[i + 2] : 0)) / b[i];
    }
    const lut = [];
    for (let t = 0; t < 256; t++) {
        let v;
        if (t <= x[0]) v = y[0];
        else if (t >= x[n - 1]) v = y[n - 1];
        else {
            let i = 0;
            while (t >= x[i + 1]) i++;
            const dx = t - x[i], hi = h[i];
            v = y[i] + ((y[i + 1] - y[i]) / hi - (hi * (2 * m[i] + m[i + 1])) / 6) * dx + (m[i] / 2) * dx * dx + ((m[i + 1] - m[i]) / (6 * hi)) * dx * dx * dx;
        }
        lut.push(Math.min(255, Math.max(0, Math.floor(v + 0.5))));
    }
    return lut;
}
const NAVY_HALO_RADIUS_RATIO = 0.55; // halo 반경
const NAVY_HALO_FALLOFF = 2.2; // 페이드 곡선

// 셀 그라데이션
const CELL_GRADIENT_SAT = 10.85; // 채도 변화
const CELL_GRADIENT_DEPTH = 0.0; // 명도 변화
const CELL_GRADIENT_RADIUS_RATIO = 1.2; // 변화 반경
const CELL_GRADIENT_FALLOFF = 1.5; // 곡선 지수

// squircle 실루엣
const RADIAL_MAX_R = 1.25; // 최대 반경
const RADIAL_EXP_NEAR = 0.99; // 중심 지수
const RADIAL_EXP_FAR = 0.01; // 바깥 지수
const RADIAL_SCALE_OUT = 1.05; // 확대 배율

const SQUIRCLE_T1 = 0.16; // gain 임계값
const SQUIRCLE_GAIN_K = 3.0; // gain 기울기

// 축별 압축
function radialWarp(cx, cy) {
    const rg = Math.sqrt(cx * cx + cy * cy);
    if (rg < 1e-6) return [0, 0];
    const t = Math.min(1, rg / RADIAL_MAX_R);
    const dynamicExp = RADIAL_EXP_NEAR + (RADIAL_EXP_FAR - RADIAL_EXP_NEAR) * t;
    const factor = Math.pow(rg, dynamicExp) * RADIAL_SCALE_OUT;
    const scale = factor / rg;
    return [cx * scale, cy * scale];
}

// gain 함수
function gain(x, k) {
    const p = 0.12;
    const a = p * Math.pow(2 * (x < p ? x : 1 - x), k);
    return x < p ? a : 1 - a;
}

const SCROLL_EASE = 0.12; // 스크롤 따라가기

// CA 규칙 상수
const CHO_TO_JUNG_ALL_THRESHOLD = 3;
const CHO_TO_JUNG_DIR_THRESHOLD = 1; // 동+남 방향
const JUNG_TO_JONG_ALL_THRESHOLD = 2;
const JUNG_TO_JONG_DIR_THRESHOLD = 1; // 남 방향
const JONG_TO_CHO_ALL_THRESHOLD = 3;
const JONG_TO_CHO_DIR_THRESHOLD = 1; // 동+북 방향

// 빈칸 확산
const BLANK_SPREAD_THRESHOLD_FROM_BLANK = 2;
const BLANK_SPREAD_THRESHOLD_FROM_ACTIVE = 4;
const BLANK_SPREAD_TARGET_COUNT = 2; // 확산 개수

// 빈칸 부활
const BLANK_REVIVE_STREAK_LENGTH = 5;
const BLANK_REVIVE_NEIGHBOR_THRESHOLD = 3;

// 신호등 밀도
const SIGNAL_DENSITY_MIN = 2;
const SIGNAL_DENSITY_MAX = 3;

// 신호등 사이클
const CYCLE_NORMAL_MS = 5000; // 초록 시간
const CYCLE_BLINK_MS = 1200; // 노랑 시간
const CYCLE_FREEZE_MS = 3000; // 빨강 시간
const CYCLE_TOTAL_MS = CYCLE_NORMAL_MS + CYCLE_BLINK_MS + CYCLE_FREEZE_MS;
const CYCLE_PHASE_STEP_MS = 400; // 사이클 지연
const CYCLE_BLINK_RATE_MS = 1200; // 깜박임 주기
// 모노 표시 시간
const CYCLE_BLINK_MONO_MS = 1000;

// 유휴 전환 시간
const IDLE_PAUSE_MS = 30000;
// 유휴 프레임
const IDLE_FPS = 7;

const PHASE_NORMAL = 0,
    PHASE_BLINK = 1,
    PHASE_FREEZE = 2;

// 모노 도형
const MONO_LINE_THICKNESS_RATIO = 0.04; // 선 두께
const MONO_DOT_RADIUS_RATIO = 0.04; // 점 반경
const MONO_BORDER_THICKNESS_RATIO = 0.08; // 테두리 두께

// 모노 방식
const MONO_STYLE = 'ascii';
// ascii 격자
const ASCII_PITCH = [1.0, 1.0]; // 칸 비율
// 글자 채움
const ASCII_FILL = 0.95;
// 셀 크기 하한
const ASCII_MIN_SIZE = 0.2;
// 글자 크기
const ASCII_GLYPH_SCALE = [0.45, 1.0];
// 글자 분할
const ASCII_SPLIT = [0.9, 0.5];
// 글자 기준
const ASCII_PICK = 'distance';
// 거리 정규화
const ASCII_DIST_RANGE = [0.0, 0.95];
const ASCII_DIST_CURVE = 1.0;
const ASCII_GLYPHS = {
    [CHO]: [...'$%#&+÷-'],
    [JUNG]: [...'8965023471'],
    [JONG]: [...'WBRNSCXLI'],
    [BLANK]: [...'?!:·'],
};
const ASCII_MAX_GLYPHS = Math.max(...Object.values(ASCII_GLYPHS).map(g => g.length));
const ASCII_FONT_WEIGHTS = [300, 400, 500, 600, 700];
// 굵기 기준
const ASCII_WEIGHT_BY = 'pick';
const ASCII_FONT_FAMILY = 'Zalando Sans Expanded';
const ASCII_FONT_FILE = 'fonts/ZalandoSansExpanded-VariableFont_wght.ttf'; // 폰트 경로
const ASCII_FONT = `'${ASCII_FONT_FAMILY}', sans-serif`;
// 폰트 맞춤
const ASCII_FONT_FIT = 1.1;
const ASCII_FONT_RATIO = 1.4; // 폰트 비율
// 그런지 변위
const ASCII_DISPLACE = {
    on: true,
    px: 0.2, // 최대 이동
    tile: 256, // 타일 크기
    img: 'imgs/grunge.jpg', // 콘크리트 사진
    imgScale: 0.5, // 이미지 배율
    // 기준값
    gOffset: [0.37, 0.61],
    // 컬러 모드
    colorPx: 0.3,
};
// 글자 선명도
const ASCII_INK_SHARP = 0.3;
const ASCII_INK_LOD = 0.7;
const ASCII_TILE_H = 64; // 아틀라스 칸 높이

// 최대 음절 수
const MAX_SYL_UNIFORM = 48;

// 패턴 선택

// 연속 좌표 패턴
function patternState(type, nx, ny) {
    let st = BLANK;
    if (type === 'vertical') {
        if (ny < HIGH_R && nx >= OFFSET_R && nx < OFFSET_R + HIGH_R) st = CHO;
        if (nx >= HIGH_R) st = JUNG;
    } else if (type === 'horizontal') {
        if (ny >= OFFSET_R && ny < OFFSET_R + HIGH_R && nx < HIGH_R) st = CHO;
        if (ny >= HIGH_R) st = JUNG;
    } else if (type === 'per75') {
        if (ny < HIGH_R && nx < HIGH_R) st = CHO;
        if (st !== CHO) st = JUNG;
    } else if (type === 'right_click') {
        if (ny < HIGH_R && nx < HIGH_R) st = CHO;
        if (ny >= HIGH_R) st = JONG;
        if (ny < HIGH_R && nx >= HIGH_R) st = JUNG;
    } else if (type === 'hamburger') {
        if (ny < LOW_R && nx >= OFFSET_R && nx < OFFSET_R + HIGH_R) st = CHO;
        if (ny >= LOW_R && ny < 1 - LOW_R) st = JUNG;
        if (ny >= 1 - LOW_R) st = JONG;
    } else if (type === 'bed') {
        if (ny < LOW_R && nx < HIGH_R) st = CHO;
        if (ny >= 1 - LOW_R) st = JONG;
        if (st === BLANK) st = JUNG;
    }
    return st;
}

function cellColor(state, jamoEntry) {
    if (state === BLANK) return [255, 255, 255];

    const pos = jamoEntry?.pos ?? [0.5, 0.5, 0.5];
    let r, g, b;
    if (jamoEntry?.type === 'jung') {
        r = Math.round(((pos[0] - 250) / 650) * 200 + 30);
        g = Math.round(((pos[1] - 580) / 2020) * 200 + 30);
        b = Math.round(((pos[2] - 2080) / 1120) * 200 + 30);
    } else {
        r = Math.round(pos[0] * 200 + 30);
        g = Math.round(pos[1] * 200 + 30);
        b = Math.round(pos[2] * 200 + 30);
    }

    if (state === CHO) g = Math.min(255, Math.round(g * 1.7));
    if (state === JUNG) {
        r = Math.min(255, Math.round(r * 1.7));
        g = Math.min(255, Math.round(g * 1.7));
    }
    if (state === JONG) r = Math.min(255, Math.round(r * 1.7));

    return [r, g, b];
}

const SIGNAL_COLORS = [
    [0xff, 0x31, 0x1e],
    [0x19, 0xf8, 0x00],
    [0xff, 0xf2, 0x00],
];

// 색-state 매핑
const SIGNAL_STATE_FOR_COLOR = [JONG, CHO, JUNG];

// 셀 색
function pointColor(p) {
    if (p.isSignal) return p.signalColor;
    const jamoEntry = jamoEntryFor(p);
    const [rv, gv, bv] = cellColor(p.state, jamoEntry);
    const br = Math.min(p.brightness, 2.5);
    return [
        Math.min(255, Math.round(rv * br)),
        Math.min(255, Math.round(gv * br)),
        Math.min(255, Math.round(bv * br)),
    ];
}

function jamoEntryFor(p) {
    const meta = p.sylMeta;
    if (!meta) return null;
    if (p.state === CHO) return meta.choEntry;
    if (p.state === JUNG) return meta.jungEntry;
    if (p.state === JONG) return meta.jongEntry ?? meta.choEntry; // 종성 없음
    return null;
}

// 지터드 그리드
function jitteredGridSample(w, h, cellSize, jitter, rand = Math.random) {
    const cols = Math.max(1, Math.round(w / cellSize));
    const rows = Math.max(1, Math.round(h / cellSize));
    const cw = w / cols,
        ch = h / rows;
    const points = [];
    for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
            const cx = (i + 0.5) * cw;
            const cy = (j + 0.5) * ch;
            const ox = (rand() - 0.5) * jitter * cw;
            const oy = (rand() - 0.5) * jitter * ch;
            points.push([cx + ox, cy + oy]);
        }
    }
    return points;
}

// 단어 상태
function createWordState() {
    return {
        syllables: [],
        points: [], // 포인트 목록
        delaunay: null,
        cols: 0,
        _glTex: null, // 포인트 텍스처
        _needsUpload: true, // 업로드 필요
        _sylPhaseStart: new Float32Array(MAX_SYL_UNIFORM), // 사이클 시작
        _sylCount: 0,
    };
}

// 음절 폭 누적
function wordWidth(wordState) {
    let w = 0;
    for (const s of wordState.syllables) w = Math.max(w, s.x + s.w);
    return w;
}
function wordHeight(wordState) {
    let h = 0;
    for (const s of wordState.syllables) if (s.h > h) h = s.h;
    return h;
}
// 음절 추가
function appendSyllable(wordState, syl, sylIndex, JAMO, sylSize, sylW, sylH, sylX) {
    sylW = sylW ?? sylSize;
    sylH = sylH ?? sylSize;
    const jungEntry = JAMO[syl.jung];
    const choEntry = JAMO[syl.cho]?.cho ?? JAMO[syl.cho];
    const jongEntry = syl.jong ? (JAMO[syl.jong + '_jong'] ?? JAMO[syl.jong]) : null;
    const type = getPatternType(syl.jung, syl.jong);
    const sylMeta = {
        choEntry,
        jungEntry,
        jongEntry,
        type,
        cho: syl.cho,
        jung: syl.jung,
        jong: syl.jong,
        w: sylW,
        h: sylH,
    };
    // 사이클 시작
    sylMeta.cyclePhaseStart = performance.now() + sylIndex * CYCLE_PHASE_STEP_MS;

    const offsetX = sylX ?? wordWidth(wordState);
    sylMeta.x = offsetX;
    wordState.syllables.push(sylMeta);

    // 시드 난수
    const rand = seededRng('signal', wordState.seedKey ?? 0, sylIndex, syl.cho, syl.jung, syl.jong ?? '');
    const cell = wordState.cell ?? MIN_DIST; // 셀 크기
    const raw = jitteredGridSample(sylW, sylH, cell, JITTER, rand);

    // 최소 거리
    const newLocal = [];
    for (const [lx, ly] of raw) {
        const x = lx + offsetX,
            y = ly;
        let ok = true;
        for (const p of wordState.points) {
            const dx = p.localX - x,
                dy = p.localY - y;
            if (dx * dx + dy * dy < cell * cell) {
                ok = false;
                break;
            }
        }
        if (ok) newLocal.push([x, y]);
    }

    // 신호등 셀
    const densityRange = SIGNAL_DENSITY_MAX - SIGNAL_DENSITY_MIN + 1;
    const signalCount = Math.min(SIGNAL_DENSITY_MIN + Math.floor(rand() * densityRange), newLocal.length);
    const signalIdx = new Set();
    while (signalIdx.size < signalCount) signalIdx.add(Math.floor(rand() * newLocal.length));

    newLocal.forEach(([x, y], i) => {
        const nx = (x - offsetX) / sylW;
        const ny = y / sylH;
        // 원래 상태
        const originalState = patternState(type, nx, ny); // 패턴 배정
        // 배경 점
        const isBackground = originalState === BLANK;
        const isSignal = signalIdx.has(i);

        // 신호등 셀
        let state = originalState;
        let signalColor = null;
        if (isSignal) {
            const colorIdx = Math.floor(rand() * SIGNAL_COLORS.length);
            signalColor = SIGNAL_COLORS[colorIdx];
            state = SIGNAL_STATE_FOR_COLOR[colorIdx];
        }

        const targetScale = isSignal ? SIGNAL_SCALE : (STATE_SCALE[state] ?? BLANK_SCALE);

        // squircle 압축
        const gx = nx * 2 - 1,
            gy = ny * 2 - 1;
        // 압축 전 좌표
        const tX = Math.max(0, (Math.abs(gx) - SQUIRCLE_T1) / (1 - SQUIRCLE_T1));
        const tY = Math.max(0, (Math.abs(gy) - SQUIRCLE_T1) / (1 - SQUIRCLE_T1));
        const cellCx = 1 - gain(Math.min(1, tX), SQUIRCLE_GAIN_K);
        const cellCy = 1 - gain(Math.min(1, tY), SQUIRCLE_GAIN_K);

        const [wx, wy] = radialWarp(gx, gy);
        // 비율 늘이기
        const px = offsetX + ((wx + 1) / 2) * sylW;
        const py = ((wy + 1) / 2) * sylH;

        wordState.points.push({
            localX: px,
            localY: py,
            cellCx,
            cellCy,
            sylIndex,
            sylMeta,
            state,
            originalState,
            isBackground,
            blankStreak: 0, // 연속 스텝
            changedThisStep: false, // 전이 여부
            isSignal,
            signalColor,
            brightness: 1.0,
            currentScale: targetScale,
            targetScale,
            neighbors: null,
        });
    });
}

// 인접 재계산
function recomputeAdjacency(wordState, sylSize) {
    const pts = wordState.points;
    if (pts.length === 0) {
        wordState.delaunay = null;
        return;
    }
    const cols = wordWidth(wordState); // 음절 폭 누적
    const delaunay = Delaunay.from(
        pts,
        p => p.localX,
        p => p.localY,
    );
    wordState.delaunay = delaunay;
    wordState.cols = cols;

    for (let i = 0; i < pts.length; i++) {
        pts[i].neighbors = Array.from(delaunay.neighbors(i));
    }
    wordState._needsUpload = true;
}

// 캐시 비교
const GEOM_EPS = 0.5; // 기하 허용오차
function syncWord(cache, wordId, wordItems, JAMO, sylSize, cell = MIN_DIST) {
    let entry = cache.get(wordId);
    const newCount = wordItems.length;
    let phases = null;

    if (entry) {
        let matchLen = 0;
        const maxCheck = Math.min(entry.syllables.length, newCount);
        for (; matchLen < maxCheck; matchLen++) {
            const a = entry.syllables[matchLen];
            const b = wordItems[matchLen].syl;
            if (a.cho !== b.cho || a.jung !== b.jung || a.jong !== b.jong) break;
        }
        phases = entry.syllables.slice(0, matchLen).map(m => m.cyclePhaseStart);
        // 다시 만들기
        for (let i = 0; i < matchLen; i++) {
            const a = entry.syllables[i];
            const b = wordItems[i];
            if (Math.abs(a.w - b.w) > GEOM_EPS || Math.abs(a.h - b.h) > GEOM_EPS || Math.abs(a.x - b.x) > GEOM_EPS) {
                matchLen = -1;
                break;
            }
        }

        if (matchLen === entry.syllables.length) {
            // 이어붙이기
            if (newCount > matchLen) {
                for (let i = matchLen; i < newCount; i++)
                    appendSyllable(
                        entry,
                        wordItems[i].syl,
                        i,
                        JAMO,
                        sylSize,
                        wordItems[i].w,
                        wordItems[i].h,
                        wordItems[i].x,
                    );
                recomputeAdjacency(entry, sylSize);
            }
            return entry;
        }
        // 전체 재구성
    }

    // 텍스처 재사용
    const tex = entry?._glTex ?? null;
    entry = createWordState();
    entry.seedKey = wordId; // 난수 이름
    entry.cell = cell; // 셀 크기
    entry._glTex = tex;
    for (let i = 0; i < newCount; i++) {
        appendSyllable(entry, wordItems[i].syl, i, JAMO, sylSize, wordItems[i].w, wordItems[i].h, wordItems[i].x);
        if (phases?.[i] !== undefined) entry.syllables[i].cyclePhaseStart = phases[i];
    }
    recomputeAdjacency(entry, sylSize);
    cache.set(wordId, entry);
    return entry;
}

// 방향 근사
function inDirection(p, q, dirs) {
    return dirs.some(d => {
        if (d === 'E') return q.localX > p.localX;
        if (d === 'W') return q.localX < p.localX;
        if (d === 'S') return q.localY > p.localY;
        if (d === 'N') return q.localY < p.localY;
        return false;
    });
}

// 사이클 위상
function getCyclePhase(now, cycleStart) {
    const elapsed = Math.max(0, now - cycleStart);
    const t = elapsed % CYCLE_TOTAL_MS;
    if (t < CYCLE_NORMAL_MS) return PHASE_NORMAL;
    if (t < CYCLE_NORMAL_MS + CYCLE_BLINK_MS) return PHASE_BLINK;
    return PHASE_FREEZE;
}

function isFrozen(sylMeta, now) {
    return !!sylMeta && getCyclePhase(now, sylMeta.cyclePhaseStart) === PHASE_FREEZE;
}

// CA step
function stepWord(wordState, now) {
    const pts = wordState.points;
    const n = pts.length;
    if (n === 0) return;

    const nextState = new Array(n);

    // 1차 패스
    for (let i = 0; i < n; i++) {
        const p = pts[i];
        nextState[i] = p.state;
        p.changedThisStep = false; // 매 스텝 리셋

        // 정지 음절
        if (isFrozen(p.sylMeta, now)) continue;

        const nbIdx = p.neighbors ?? [];
        const st = p.state;

        // 규칙6
        if (st !== BLANK) {
            const hasBlank = nbIdx.some(j => pts[j].state === BLANK);
            if (hasBlank) p.brightness = Math.min(p.brightness * 1.1, 2.5);
        }

        if (p.isSignal) continue; // 신호등 제외

        if (st === CHO) {
            let all = 0,
                dir = 0;
            for (const j of nbIdx) {
                const q = pts[j];
                if (q.state === JUNG) {
                    all++;
                    if (inDirection(p, q, ['E', 'S'])) dir++;
                }
            }
            if (all >= CHO_TO_JUNG_ALL_THRESHOLD || dir >= CHO_TO_JUNG_DIR_THRESHOLD) {
                nextState[i] = JUNG;
                p.changedThisStep = true;
            }
        } else if (st === JUNG) {
            const hasJong = !!p.sylMeta?.jongEntry; // 종성 없음
            let allJong = 0,
                dirJong = 0;
            if (hasJong) {
                for (const j of nbIdx) {
                    const q = pts[j];
                    if (q.state === JONG) {
                        allJong++;
                        if (inDirection(p, q, ['S'])) dirJong++;
                    }
                }
            }
            if (hasJong && (allJong >= JUNG_TO_JONG_ALL_THRESHOLD || dirJong >= JUNG_TO_JONG_DIR_THRESHOLD)) {
                nextState[i] = JONG;
                p.changedThisStep = true;
            } else {
                // CHO 전이
                let toCho = false;
                for (const j of nbIdx) {
                    const q = pts[j];
                    if ((q.state === CHO || q.state === BLANK) && inDirection(p, q, ['E'])) {
                        toCho = true;
                        break;
                    }
                }
                if (toCho) {
                    nextState[i] = CHO;
                    p.changedThisStep = true;
                }
            }
        } else if (st === JONG) {
            let all = 0,
                dir = 0;
            for (const j of nbIdx) {
                const q = pts[j];
                if (q.state === CHO) {
                    all++;
                    if (inDirection(p, q, ['E', 'N'])) dir++;
                }
            }
            if (all >= JONG_TO_CHO_ALL_THRESHOLD || dir >= JONG_TO_CHO_DIR_THRESHOLD) {
                nextState[i] = CHO;
                p.changedThisStep = true;
            }
        } else if (st === BLANK && !p.isBackground) {
            // 규칙B
            const blankCount = nbIdx.reduce((c, j) => c + (pts[j].state === BLANK ? 1 : 0), 0);
            p.blankStreak = blankCount >= BLANK_REVIVE_NEIGHBOR_THRESHOLD ? p.blankStreak + 1 : 0;
            if (p.blankStreak >= BLANK_REVIVE_STREAK_LENGTH) {
                nextState[i] = p.originalState;
                p.changedThisStep = true;
                p.blankStreak = 0;
            }
        }
    }

    // 2차 패스
    for (let i = 0; i < n; i++) {
        const p = pts[i];
        // 트리거 제외
        if (p.isSignal || p.isBackground || isFrozen(p.sylMeta, now)) continue;

        const nbIdx = p.neighbors ?? [];
        const st = p.state; // 시작 상태
        const blankCount = nbIdx.reduce((c, j) => c + (pts[j].state === BLANK ? 1 : 0), 0);
        const threshold = st === BLANK ? BLANK_SPREAD_THRESHOLD_FROM_BLANK : BLANK_SPREAD_THRESHOLD_FROM_ACTIVE;
        if (blankCount < threshold) continue;

        // 이웃 선택
        const preferred = [];
        const rest = [];
        for (const j of nbIdx) {
            if (pts[j].isSignal || isFrozen(pts[j].sylMeta, now)) continue; // 불변 셀
            if (inDirection(p, pts[j], ['W', 'N'])) preferred.push(j);
            else rest.push(j);
        }
        const targets = preferred.concat(rest).slice(0, BLANK_SPREAD_TARGET_COUNT);
        for (const j of targets) {
            if (pts[j].changedThisStep) continue; // 우선순위
            nextState[j] = BLANK;
        }
        // 자기 복귀
        if (st === BLANK) nextState[i] = p.originalState;
    }

    // 적용
    for (let i = 0; i < n; i++) {
        const p = pts[i];
        if (isFrozen(p.sylMeta, now)) continue; // 정지 중 감쇠 없음
        if (p.state !== nextState[i]) {
            p.state = nextState[i];
            p.targetScale = p.isSignal ? SIGNAL_SCALE : (STATE_SCALE[p.state] ?? BLANK_SCALE);
        }
        if (p.state !== BLANK) p.blankStreak = 0; // 카운터 리셋
        // 밝기 감쇠
        p.brightness += (1.0 - p.brightness) * 0.05;
    }
    // 업로드 표시
    wordState._needsUpload = true;
}

// GLSL 셰이더
const vertSrc = `#version 300 es
in vec2 a_pos;
uniform vec2 u_resolution;
uniform vec2 u_origin; // 단어 원점
uniform vec2 u_size; // 단어 크기
out vec2 v_local; // 로컬 좌표
void main() {
    v_local = a_pos * u_size;
    vec2 screenPx = u_origin + v_local;
    vec2 clip = (screenPx / u_resolution) * 2.0 - 1.0;
    clip.y = -clip.y;
    gl_Position = vec4(clip, 0.0, 1.0);
}
`;

const fragSrc = `#version 300 es
precision highp float;
in vec2 v_local;
uniform sampler2D u_data;
uniform sampler2D u_ascii; // ascii 아틀라스
uniform sampler2D u_grunge; // 변위 맵
uniform vec2 u_grungeTile; // 맵 타일 크기
uniform vec2 u_grungeMid; // 변위 기준값
uniform vec2 u_origin; // 단어 원점
uniform vec2 u_size; // 단어 크기
uniform int u_count;
uniform float u_gapPx;
uniform float u_corner; // 라운딩 반경
uniform float u_cutoff; // 모서리 거리 제한
uniform float u_sylSize; // 음절 기준 크기
// 음절 기하
uniform float u_sylOffsetX[${MAX_SYL_UNIFORM}]; // 음절 왼쪽 경계
uniform float u_sylWidth[${MAX_SYL_UNIFORM}];
uniform float u_sylHeight[${MAX_SYL_UNIFORM}];
uniform float u_cellSize; // squircle 클리핑
uniform float u_time; // 시계
// 사이클 시작
uniform float u_sylPhaseStart[${MAX_SYL_UNIFORM}];
uniform vec3 u_sylHalo[${MAX_SYL_UNIFORM}]; // halo 색
uniform int u_sylCount;
// 배경 알파
uniform float u_bgAlpha;
uniform highp sampler3D u_cmykLut; // CMYK LUT
uniform float u_curveMode; // 곡선 방식
#define HALO_ALPHA ${SYL_HALO_ALPHA.toFixed(4)}
out vec4 outColor;

#define MAX_PTS ${MAX_PTS}
#define MAX_SYL_UNIFORM ${MAX_SYL_UNIFORM}
// 사이클 상수
#define CYCLE_NORMAL ${CYCLE_NORMAL_MS.toFixed(1)}
#define CYCLE_BLINK ${CYCLE_BLINK_MS.toFixed(1)}
#define CYCLE_TOTAL ${CYCLE_TOTAL_MS.toFixed(1)}
#define CYCLE_BLINK_RATE ${CYCLE_BLINK_RATE_MS.toFixed(1)}
#define CYCLE_BLINK_MONO ${CYCLE_BLINK_MONO_MS.toFixed(1)}
#define MONO_LINE_RATIO ${MONO_LINE_THICKNESS_RATIO.toFixed(3)}
#define MONO_DOT_RATIO ${MONO_DOT_RADIUS_RATIO.toFixed(3)}
#define MONO_BORDER_RATIO ${MONO_BORDER_THICKNESS_RATIO.toFixed(3)}
#define MONO_ASCII ${MONO_STYLE === 'ascii' ? 1 : 0}
#define ASCII_PITCH vec2(${ASCII_PITCH[0].toFixed(3)}, ${ASCII_PITCH[1].toFixed(3)})
#define ASCII_LEVELS ${ASCII_FONT_WEIGHTS.length.toFixed(1)}
#define ASCII_FILL ${ASCII_FILL.toFixed(3)}
#define ASCII_MIN_SIZE ${ASCII_MIN_SIZE.toFixed(3)}
#define ASCII_WEIGHT_PICK ${ASCII_WEIGHT_BY === 'pick' ? 1 : 0}
#define ASCII_INK_SHARP ${ASCII_INK_SHARP.toFixed(3)}
#define ASCII_INK_LOD ${ASCII_INK_LOD.toFixed(3)}
#define ASCII_DISPLACE_ON ${ASCII_DISPLACE.on ? 1 : 0}
#define ASCII_DISPLACE_PX ${ASCII_DISPLACE.px.toFixed(3)}
#define COLOR_DISPLACE_ON ${ASCII_DISPLACE.colorPx > 0 ? 1 : 0}
#define COLOR_DISPLACE_PX ${ASCII_DISPLACE.colorPx.toFixed(3)}
#define ASCII_DISPLACE_GOFF vec2(${ASCII_DISPLACE.gOffset.map(v => v.toFixed(3)).join(', ')})
#define ASCII_PICK_DIST ${ASCII_PICK === 'distance' ? 1 : 0}
#define ASCII_DIST_LO ${ASCII_DIST_RANGE[0].toFixed(3)}
#define ASCII_DIST_HI ${ASCII_DIST_RANGE[1].toFixed(3)}
#define ASCII_DIST_CURVE ${ASCII_DIST_CURVE.toFixed(3)}
#define ASCII_SPLIT_AT ${ASCII_SPLIT[0].toFixed(3)}
#define ASCII_SPLIT_SHARE ${ASCII_SPLIT[1].toFixed(3)}
#define ASCII_SCALE_OUT ${ASCII_GLYPH_SCALE[0].toFixed(3)}
#define ASCII_SCALE_IN ${ASCII_GLYPH_SCALE[1].toFixed(3)}
#define ASCII_MAX_GLYPHS ${ASCII_MAX_GLYPHS.toFixed(1)}
// state 상수
#define ASCII_COUNTS vec4(${[BLANK, CHO, JUNG, JONG].map(st => ASCII_GLYPHS[st].length.toFixed(1)).join(', ')})
// 배경 그라데이션 상수
#define BG_GRAY ${BG_GRAY.toFixed(4)}
#define SYL_GRAD_STRENGTH ${SYL_GRADIENT_STRENGTH.toFixed(4)}
#define SYL_GRAD_RADIUS_RATIO ${SYL_GRADIENT_RADIUS_RATIO.toFixed(4)}
#define SYL_GRAD_FALLOFF ${SYL_GRADIENT_FALLOFF.toFixed(4)}
#define LIGHT_BLANK_IN ${LIGHT_BLANK_IN.toFixed(4)}
#define LIGHT_BLANK_OUT ${LIGHT_BLANK_OUT.toFixed(4)}
#define LIGHT_BORDER_PX ${LIGHT_BORDER_PX.toFixed(4)}
#define LIGHT_BORDER_DARKEN ${LIGHT_BORDER_DARKEN.toFixed(4)}
#define LIGHT_WHITE_MIN ${LIGHT_WHITE_MIN.toFixed(4)}
#define LIGHT_ASCII_BLANK_GRAY ${LIGHT_ASCII_BLANK_GRAY.toFixed(4)}
const float LIGHT_CURVE_LUT[256] = float[256](${curveLUT(LIGHT_CURVE).map(v => (v / 255).toFixed(6)).join(', ')});
// 색 곡선
vec3 lightCurve(vec3 c) {
    if (u_curveMode > 0.5) return texture(u_cmykLut, clamp(c, 0.0, 1.0) * (63.0 / 64.0) + 0.5 / 64.0).rgb;
    ivec3 ci = ivec3(clamp(floor(c * 255.0 + 0.5), 0.0, 255.0));
    return vec3(LIGHT_CURVE_LUT[ci.r], LIGHT_CURVE_LUT[ci.g], LIGHT_CURVE_LUT[ci.b]);
}
#define NAVY_RADIUS_RATIO ${NAVY_HALO_RADIUS_RATIO.toFixed(4)}
#define NAVY_FALLOFF ${NAVY_HALO_FALLOFF.toFixed(4)}
// 셀 그라데이션 상수
#define CELL_GRAD_SAT ${CELL_GRADIENT_SAT.toFixed(4)}
#define CELL_GRAD_DEPTH ${CELL_GRADIENT_DEPTH.toFixed(4)}
#define CELL_GRAD_RADIUS_RATIO ${CELL_GRADIENT_RADIUS_RATIO.toFixed(4)}
#define CELL_GRAD_FALLOFF ${CELL_GRADIENT_FALLOFF.toFixed(4)}
// 가장 어두운 색
vec3 lightCellDarkest(vec3 c, float st) {
    if (st < 0.5) return vec3(LIGHT_ASCII_BLANK_GRAY);
    float tMax = pow(min(1.0, 0.7071 / CELL_GRAD_RADIUS_RATIO), CELL_GRAD_FALLOFF);
    float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    vec3 best = vec3(1.0);
    float bestL = 2.0;
    for (int k = 0; k <= 12; k++) {
        float t = tMax * float(k) / 12.0;
        vec3 v = clamp(mix(vec3(luma), c, 1.0 + CELL_GRAD_SAT * t) * (1.0 - CELL_GRAD_DEPTH * t), 0.0, 1.0);
        v = lightCurve(v);
        float l = dot(v, vec3(0.2126, 0.7152, 0.0722));
        if (l < bestL) { bestL = l; best = v; }
    }
    return best;
}

// smooth-min
float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
}

// smooth-max
float smax(float a, float b, float k) {
    return -smin(-a, -b, k);
}

// gain 함수
float gain(float x, float k) {
    float p = 0.16;
    float a = p * pow(2.0 * ((x < p) ? x : 1.0 - x), k);
    return (x < p) ? a : 1.0 - a;
}

// 음절 찾기
int sylIndexAt(float x) {
    int sylI = 0;
    for (int s = 0; s < MAX_SYL_UNIFORM; s++) {
        if (s >= u_sylCount) break;
        if (x >= u_sylOffsetX[s]) sylI = s;
    }
    return sylI;
}

// 모노 차례
bool monoAt(int sylI) {
    int i = clamp(sylI, 0, u_sylCount - 1);
    float ph = mod(max(0.0, u_time - u_sylPhaseStart[i]), CYCLE_TOTAL);
    return ph >= CYCLE_NORMAL && ph < CYCLE_NORMAL + CYCLE_BLINK && ph - CYCLE_NORMAL < CYCLE_BLINK_MONO;
}

void main() {
    // 변위
#if COLOR_DISPLACE_ON
    vec2 cGUV = (u_origin + v_local) / u_grungeTile;
    vec2 cL = v_local + (vec2(texture(u_grunge, cGUV).r, texture(u_grunge, cGUV + ASCII_DISPLACE_GOFF).g) - u_grungeMid)
        * 2.0 * COLOR_DISPLACE_PX;
#else
    vec2 cL = v_local;
#endif
    // 음절 찾기
    int sylI = 0;
    for (int s = 0; s < MAX_SYL_UNIFORM; s++) {
        if (s >= u_sylCount) break;
        if (cL.x >= u_sylOffsetX[s]) sylI = s;
    }
    float sylIdx = float(sylI);
    float sylW_i = u_sylWidth[sylI] > 0.0 ? u_sylWidth[sylI] : u_sylSize;
    float sylH_i = u_sylHeight[sylI] > 0.0 ? u_sylHeight[sylI] : u_sylSize;
    // 음절 중심
    vec2 sylCenter = vec2(u_sylOffsetX[sylI] + sylW_i * 0.5, sylH_i * 0.5);

    // 배경 그라데이션
    // halo 색
    vec3 haloCol = u_sylHalo[sylI];
    float gradR = max(min(sylW_i, sylH_i) * NAVY_RADIUS_RATIO, 1.0);
    float gradT = pow(clamp(1.0 - length(cL - sylCenter) / gradR, 0.0, 1.0), NAVY_FALLOFF);
    vec3 bg = mix(vec3(BG_GRAY), haloCol, gradT);
    vec3 bgCol = mix(haloCol, bg, u_bgAlpha);

    // 1차 패스
    float best = 1e12;
    int bestIdx = 0;
    vec2 bestPos = vec2(0.0);
    float bestW = 0.0;
    for (int i = 0; i < MAX_PTS; i++) {
        if (i >= u_count) break;
        vec3 pw = texelFetch(u_data, ivec2(i, 0), 0).xyz; // 위치·weight
        vec2 d = cL - pw.xy;
        float dist = dot(d, d) - pw.z; // 파워 거리
        if (dist < best) {
            best = dist;
            bestIdx = i;
            bestPos = pw.xy;
            bestW = pw.z;
        }
    }

    // 2차 패스
    float edgeDist = 1e12;
    for (int i = 0; i < MAX_PTS; i++) {
        if (i >= u_count) break;
        if (i == bestIdx) continue;
        vec3 pw = texelFetch(u_data, ivec2(i, 0), 0).xyz;
        if (length(pw.xy - texelFetch(u_data, ivec2(bestIdx, 0), 0).xy) > u_cutoff) continue;
        vec2 n = pw.xy - bestPos;
        float nlen = length(n);
        if (nlen < 1e-4) continue;
        vec2 nHat = n / nlen;
        vec2 mid = 0.5 * (bestPos + pw.xy);
        float d = dot(mid - cL, nHat) - (pw.z - bestW) / (2.0 * nlen);
        edgeDist = smin(edgeDist, d, u_corner);
    }

    // 단어 경계
    edgeDist = smin(edgeDist, cL.x, u_corner);
    edgeDist = smin(edgeDist, u_size.x - cL.x, u_corner);
    edgeDist = smin(edgeDist, cL.y, u_corner);
    edgeDist = smin(edgeDist, u_size.y - cL.y, u_corner);

    vec4 bestRow0 = texelFetch(u_data, ivec2(bestIdx, 0), 0);
    vec4 bestRow1 = texelFetch(u_data, ivec2(bestIdx, 1), 0);
    vec3 color = bestRow1.rgb;

    // squircle 실루엣
    float Cx = bestRow0.w * 1.4;
    float Cy = bestRow1.w * 1.4;
    float halfW = u_cellSize * 0.5 * Cx;
    float halfH = u_cellSize * 0.5 * Cy;
    float boxClipX = halfW - abs(cL.x - bestPos.x);
    float boxClipY = halfH - abs(cL.y - bestPos.y);
    edgeDist = smin(edgeDist, boxClipX, u_corner);
    edgeDist = smin(edgeDist, boxClipY, u_corner);

    // 경계 페이드
    float edge = smoothstep(0.0, u_gapPx, edgeDist);
    // 셀 그라데이션
    float cellRef = max(sqrt(max(bestW, 1.0)) * CELL_GRAD_RADIUS_RATIO, 1.0);
    float cellT = pow(clamp(length(cL - bestPos) / cellRef, 0.0, 1.0), CELL_GRAD_FALLOFF);
    // 채도·명도
    float cellLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    vec3 cellShaded = mix(vec3(cellLuma), color, 1.0 + CELL_GRAD_SAT * cellT);
    cellShaded *= (1.0 - CELL_GRAD_DEPTH * cellT);
    // 흰 셀 테두리
    float borderAA = max(fwidth(edgeDist), 1e-3);
    float border = 1.0 - smoothstep(u_gapPx + LIGHT_BORDER_PX - borderAA, u_gapPx + LIGHT_BORDER_PX + borderAA, edgeDist);
    // 흰 셀 판정
    if (texelFetch(u_data, ivec2(bestIdx, 2), 0).x < 0.5)
        cellShaded = vec3(mix(mix(LIGHT_BLANK_IN, LIGHT_BLANK_OUT, cellT), LIGHT_BLANK_IN * LIGHT_BORDER_DARKEN, border));
    else if (min(color.r, min(color.g, color.b)) >= LIGHT_WHITE_MIN)
        cellShaded = mix(cellShaded, color * LIGHT_BORDER_DARKEN, border);
    cellShaded = clamp(cellShaded, 0.0, 1.0);

    vec3 finalColor = mix(bgCol, cellShaded, edge); // 배경색

    // 신호등 플래싱
    int sylIdxI = clamp(int(sylIdx), 0, u_sylCount - 1);
    float elapsed = max(0.0, u_time - u_sylPhaseStart[sylIdxI]);
    float cyclePhase = mod(elapsed, CYCLE_TOTAL);
    bool isBlink = cyclePhase >= CYCLE_NORMAL && cyclePhase < CYCLE_NORMAL + CYCLE_BLINK;
    bool showMono = isBlink && cyclePhase - CYCLE_NORMAL < CYCLE_BLINK_MONO;
#if MONO_ASCII
    // 모노 판정
    vec2 asciiPitch = u_cellSize * ASCII_PITCH;
    // 그런지 변위
#if ASCII_DISPLACE_ON
    vec2 gUV = (u_origin + v_local) / u_grungeTile;
    vec2 gDisp = vec2(texture(u_grunge, gUV).r, texture(u_grunge, gUV + ASCII_DISPLACE_GOFF).g) - u_grungeMid;
    vec2 aP = v_local + gDisp * 2.0 * ASCII_DISPLACE_PX;
#else
    vec2 aP = v_local;
#endif
    vec2 asciiC = (floor(aP / asciiPitch) + 0.5) * asciiPitch;
    showMono = monoAt(sylIndexAt(asciiC.x));
#endif

    bool skipCurve = false; // 곡선 건너뛰기
#if MONO_ASCII
    if (showMono) {
        // ASCII 격자
        float aBest = 1e12;
        int aIdx = 0;
        float aNear = 1e12; // 최근접 거리
        for (int i = 0; i < MAX_PTS; i++) {
            if (i >= u_count) break;
            vec3 pw = texelFetch(u_data, ivec2(i, 0), 0).xyz;
            vec2 d = asciiC - pw.xy;
            float d2 = dot(d, d);
            float dist = d2 - pw.z;
            if (dist < aBest) {
                aBest = dist;
                aIdx = i;
            }
            aNear = min(aNear, d2);
        }
        vec4 a0 = texelFetch(u_data, ivec2(aIdx, 0), 0);
        vec4 a1 = texelFetch(u_data, ivec2(aIdx, 1), 0);
        vec4 a2 = texelFetch(u_data, ivec2(aIdx, 2), 0);
        // 실루엣 판정
        bool inside = aNear < pow(ASCII_FILL * u_cellSize, 2.0)
            && asciiC.x > 0.0 && asciiC.y > 0.0 && asciiC.x < u_size.x && asciiC.y < u_size.y;
        float st = clamp(floor(a2.x + 0.5), 0.0, 3.0);
        float lv = clamp(floor(a2.y * ASCII_LEVELS), 0.0, ASCII_LEVELS - 1.0);
        // 셀 크기
        float cellM = sqrt(clamp(a0.w * 1.4, 0.0, 1.0) * clamp(a1.w * 1.4, 0.0, 1.0));
        float nG = ASCII_COUNTS[int(st)];
        float gu = cellM >= ASCII_SPLIT_AT
            ? (1.0 - cellM) / (1.0 - ASCII_SPLIT_AT) * ASCII_SPLIT_SHARE
            : ASCII_SPLIT_SHARE + (ASCII_SPLIT_AT - cellM) / (ASCII_SPLIT_AT - ASCII_MIN_SIZE) * (1.0 - ASCII_SPLIT_SHARE);
#if ASCII_PICK_DIST
        // 거리 기준
        int dI = sylIndexAt(a0.x);
        float dW = u_sylWidth[dI] > 0.0 ? u_sylWidth[dI] : u_sylSize;
        float dH = u_sylHeight[dI] > 0.0 ? u_sylHeight[dI] : u_sylSize;
        float dR = length((a0.xy - vec2(u_sylOffsetX[dI] + dW * 0.5, dH * 0.5)) / (0.5 * vec2(dW, dH)));
        gu = pow(clamp((dR - ASCII_DIST_LO) / (ASCII_DIST_HI - ASCII_DIST_LO), 0.0, 1.0), ASCII_DIST_CURVE);
#endif
        float gi = clamp(floor(gu * nG), 0.0, nG - 1.0);
#if ASCII_WEIGHT_PICK
        lv = clamp(floor((1.0 - gu) * ASCII_LEVELS), 0.0, ASCII_LEVELS - 1.0); // 안쪽
#endif
        inside = inside && cellM >= ASCII_MIN_SIZE; // 작은 셀
        vec2 atlasN = vec2(ASCII_LEVELS * ASCII_MAX_GLYPHS, 4.0);
        vec2 cellUV = aP / asciiPitch;
        vec2 cellD = v_local / asciiPitch; // mip 선택
        // mip 미분
        float gs = mix(ASCII_SCALE_OUT, ASCII_SCALE_IN, clamp((cellM - ASCII_MIN_SIZE) / (1.0 - ASCII_MIN_SIZE), 0.0, 1.0));
        vec2 inUV = (fract(cellUV) - 0.5) / gs + 0.5;
        float inTile = step(0.0, inUV.x) * step(inUV.x, 1.0) * step(0.0, inUV.y) * step(inUV.y, 1.0);
        float ink = inTile * textureGrad(u_ascii, (vec2(gi * ASCII_LEVELS + lv, st) + clamp(inUV, 0.0, 1.0)) / atlasN,
                                         ASCII_INK_LOD * dFdx(cellD) / (gs * atlasN), ASCII_INK_LOD * dFdy(cellD) / (gs * atlasN)).a;
        // 선명도
        ink = smoothstep(0.5 * ASCII_INK_SHARP, 1.0 - 0.5 * ASCII_INK_SHARP, ink);
        edge = inside ? ink : 0.0; // 알파
        // halo 끄기
        gradT = 0.0;
        finalColor = mix(mix(vec3(1.0), vec3(BG_GRAY), u_bgAlpha), vec3(1.0), edge);
        // 글자 색
        finalColor = mix(mix(vec3(1.0), vec3(BG_GRAY), u_bgAlpha), lightCellDarkest(a1.rgb, st), edge);
        skipCurve = true;
    }
#else
    if (showMono) {
        // 모노 도형
        vec3 stateRow = texelFetch(u_data, ivec2(bestIdx, 2), 0).xyz;
        float st = stateRow.x;
        vec2 local = cL - bestPos;
        float linePx = MONO_LINE_RATIO * u_cellSize;
        float shape;
        if (st < 0.5) {
            shape = length(local) - MONO_DOT_RATIO * u_cellSize;
        } else if (st < 1.5) {
            shape = abs(dot(local, normalize(vec2(1.0, -1.0))));
        } else if (st < 2.5) {
            shape = abs(dot(local, normalize(vec2(1.0, 1.0))));
        } else {
            float d1 = abs(dot(local, normalize(vec2(1.0, 1.0))));
            float d2 = abs(dot(local, normalize(vec2(1.0, -1.0))));
            shape = min(d1, d2);
        }
        float shapeMask = 1.0 - smoothstep(0.0, linePx, shape);
        float borderPx = MONO_BORDER_RATIO * u_cellSize;
        float borderMask = 1.0 - smoothstep(0.0, borderPx, abs(edgeDist));
        vec3 cellBG = vec3(1.0);
        vec3 cellMono = mix(cellBG, vec3(0.0), max(shapeMask, borderMask));
        finalColor = mix(bgCol, cellMono, edge); // gap 블렌딩
    }
#endif

    // 알파
    float bgA = max(u_bgAlpha, clamp(gradT * HALO_ALPHA, 0.0, 1.0));
    float alpha = mix(bgA, 1.0, edge);
    // 색 곡선
    if (u_bgAlpha < 1.0 && !skipCurve) finalColor = lightCurve(finalColor);
    outColor = vec4(finalColor * alpha, alpha);
}
`;

function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error('signal shader compile error: ' + log);
    }
    return sh;
}

function createProgram(gl) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(prog);
        throw new Error('signal program link error: ' + log);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
}

// 그런지 캔버스
function buildGrungeCanvas(size = 256) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(size, size);
    const hash = (x, y, s) => {
        const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
        return h - Math.floor(h);
    };
    // 타일 노이즈
    const vnoise = (u, v, n, s) => {
        const x = u * n,
            y = v * n;
        const x0 = Math.floor(x),
            y0 = Math.floor(y);
        const fx = x - x0,
            fy = y - y0;
        const sx = fx * fx * (3 - 2 * fx),
            sy = fy * fy * (3 - 2 * fy);
        const g = (i, j) => hash(((i % n) + n) % n, ((j % n) + n) % n, s);
        const a = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * sx;
        const b = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * sx;
        return a + (b - a) * sy;
    };
    const fbm = (u, v, s) => 0.45 * vnoise(u, v, 4, s) + 0.3 * vnoise(u, v, 16, s + 1) + 0.25 * vnoise(u, v, 64, s + 2);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const u = x / size,
                v = y / size;
            const speck = hash(x, y, 9) > 0.985 ? (hash(x, y, 3) - 0.5) * 0.8 : 0; // 긁힘 점
            const i = (y * size + x) * 4;
            img.data[i] = Math.round(255 * Math.min(1, Math.max(0, fbm(u, v, 0) + speck)));
            img.data[i + 1] = Math.round(255 * Math.min(1, Math.max(0, fbm(u, v, 5) + speck)));
            img.data[i + 2] = 128;
            img.data[i + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
    return cv;
}

// 폰트 등록
let _asciiFontFace = null;
function loadAsciiFont() {
    if (typeof FontFace === 'undefined' || !document.fonts) return Promise.resolve();
    if (!_asciiFontFace) {
        _asciiFontFace = new FontFace(ASCII_FONT_FAMILY, `url(${import.meta.env.BASE_URL}${ASCII_FONT_FILE})`, {
            weight: '100 900', // 가변 폰트
        });
        document.fonts.add(_asciiFontFace);
    }
    return _asciiFontFace.load();
}

function buildAsciiAtlas() {
    const th = ASCII_TILE_H;
    const tw = Math.round((th * ASCII_PITCH[0]) / ASCII_PITCH[1]);
    const levels = ASCII_FONT_WEIGHTS.length;
    const cv = document.createElement('canvas');
    cv.width = tw * levels * ASCII_MAX_GLYPHS; // 아틀라스 크기
    cv.height = th * 4;
    const ctx = cv.getContext('2d');
    // 크기 맞춤
    let px = Math.round(th * ASCII_FONT_RATIO);
    ctx.font = `${Math.max(...ASCII_FONT_WEIGHTS)} ${px}px ${ASCII_FONT}`;
    const widest = Math.max(
        ...Object.values(ASCII_GLYPHS)
            .flat()
            .map(ch => ctx.measureText(ch).width),
    );
    if (widest > tw * ASCII_FONT_FIT) px = Math.floor(px * ((tw * ASCII_FONT_FIT) / widest));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = ctx.strokeStyle = '#fff';
    ctx.lineJoin = 'round';
    for (const st of [BLANK, CHO, JUNG, JONG]) {
        for (let k = 0; k < levels * ASCII_GLYPHS[st].length; k++) {
            const lv = k % levels;
            const ch = ASCII_GLYPHS[st][Math.floor(k / levels)];
            ctx.font = `${ASCII_FONT_WEIGHTS[lv]} ${px}px ${ASCII_FONT}`;
            const m = ctx.measureText(ch);
            const x = (k + 0.5) * tw;
            const y = (st + 0.5) * th + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
            ctx.save();
            ctx.beginPath();
            ctx.rect(k * tw, st * th, tw, th); // 번짐 방지
            ctx.clip();
            ctx.fillText(ch, x, y);
            ctx.restore();
        }
    }
    return cv;
}

function uploadWordData(gl, wordState) {
    const pts = wordState.points;
    const n = pts.length;
    if (n === 0) return;
    const data = new Float32Array(n * 3 * 4); // 텍스처 행
    for (let i = 0; i < n; i++) {
        const p = pts[i];
        data[i * 4 + 0] = p.localX;
        data[i * 4 + 1] = p.localY;
        data[i * 4 + 2] = p.currentScale * (wordState.cell ? wordState.cell * wordState.cell : WEIGHT_SCALE); // 셀 배율
        data[i * 4 + 3] = p.cellCx ?? 1; // squircle 크기

        const [r, g, b] = pointColor(p);
        const base = n * 4 + i * 4;
        data[base + 0] = r / 255;
        data[base + 1] = g / 255;
        data[base + 2] = b / 255;
        data[base + 3] = p.cellCy ?? 1; // 짝 값

        // 모노 데이터
        const base2 = n * 8 + i * 4;
        data[base2 + 0] = p.state;
        data[base2 + 1] = Math.min(Math.max((p.brightness - 1) / 1.5, 0), 1); // 밝기 정규화
        data[base2 + 2] = 0;
        data[base2 + 3] = 0;
    }

    if (!wordState._glTex) wordState._glTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, wordState._glTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, n, 3, 0, gl.RGBA, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    wordState._texCount = n;

    // 사이클 타이밍
    const sylCount = Math.min(wordState.syllables.length, MAX_SYL_UNIFORM);
    wordState._sylPhaseStart = new Float32Array(MAX_SYL_UNIFORM);
    for (let i = 0; i < sylCount; i++) {
        wordState._sylPhaseStart[i] = wordState.syllables[i].cyclePhaseStart;
    }
    wordState._sylCount = sylCount;
}

// halo 색
function sylHaloColors(wordState, nSyl) {
    const counts = new Uint16Array(nSyl * 4);
    for (const p of wordState.points) if (p.sylIndex < nSyl) counts[p.sylIndex * 4 + p.state]++;
    const out = new Float32Array(MAX_SYL_UNIFORM * 3);
    for (let i = 0; i < nSyl; i++) {
        const meta = wordState.syllables[i];
        let best = meta.haloState ?? JUNG;
        for (const st of [CHO, JUNG, JONG]) if (counts[i * 4 + st] > counts[i * 4 + best]) best = st;
        meta.haloState = best;
        out.set(LIGHT_HALO_COLOR[best], i * 3);
    }
    return out;
}

// 신호 receiver
export class SignalReceiver {
    // 투명 출력
    constructor(opts = {}) {
        this._cell = MIN_DIST * (opts.cellScale ?? 1); // 셀 크기
        // 행간 비율
        this.lineHeightRatio = 1.4;
        this._canvas = null;
        this._gl = null;
        this._prog = null;
        this._quadBuf = null;
        this._uniforms = null;
        this._raf = null;
        this._rows = []; // 단어 상태
        this._wordCache = new Map(); // 단어 상태
        this._JAMO = null;
        this._sylItems = [];
        this._positions = [];
        this._sylSize = DEFAULT_SYL_SIZE;
        this._stepCount = 0;
        this._lastStep = 0;
        this._STEP_INTERVAL = 140; // CA 간격
        this._lastFrame = 0;
        this._FRAME_INTERVAL = 1000 / 24;
        this._active = false;
        this._lastActivity = 0; // 마지막 입력
        this._paused = false;
        this._pausedAt = 0;
        this._rect = null; // 글자 영역
        // 세로 스크롤
        this._scrollAxis = 'y';
        this._scrollBase = 0;
        this._slide = 0;
        this._scrollJump = true;

        // 레이아웃 값
        this.sylSize = DEFAULT_SYL_SIZE;
        this.wrapStep = DEFAULT_SYL_SIZE;
        // 자간 하한
        this.minSpacing = 0.96;
        // 노브 범위
        this.knobRange = { spacing: [this.minSpacing, 1.3], leading: [1.0 / 1.4, 1.8 / 1.4] };
        this.wrapMargin = 0;
    }

    async init(canvas) {
        this._canvas = canvas ?? document.createElement('canvas');
        this._ownCanvas = !canvas; // 캔버스 소유
        if (!canvas) {
            Object.assign(this._canvas.style, {
                position: 'fixed',
                top: '0',
                left: '0',
                width: '100vw',
                height: '100vh',
            });
            document.body.appendChild(this._canvas);
        }

        // 버퍼 보존
        const gl = this._canvas.getContext('webgl2', { preserveDrawingBuffer: true });
        if (!gl) throw new Error('signal: WebGL2 not available');
        this._gl = gl;
        this._prog = createProgram(gl);

        this._quadBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this._quadBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(this._prog, 'a_pos');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

        this._uniforms = {
            resolution: gl.getUniformLocation(this._prog, 'u_resolution'),
            origin: gl.getUniformLocation(this._prog, 'u_origin'),
            size: gl.getUniformLocation(this._prog, 'u_size'),
            data: gl.getUniformLocation(this._prog, 'u_data'),
            count: gl.getUniformLocation(this._prog, 'u_count'),
            gapPx: gl.getUniformLocation(this._prog, 'u_gapPx'),
            corner: gl.getUniformLocation(this._prog, 'u_corner'),
            cutoff: gl.getUniformLocation(this._prog, 'u_cutoff'),
            sylSize: gl.getUniformLocation(this._prog, 'u_sylSize'),
            sylOffsetX: gl.getUniformLocation(this._prog, 'u_sylOffsetX'),
            sylWidth: gl.getUniformLocation(this._prog, 'u_sylWidth'),
            sylHeight: gl.getUniformLocation(this._prog, 'u_sylHeight'),
            cellSize: gl.getUniformLocation(this._prog, 'u_cellSize'),
            time: gl.getUniformLocation(this._prog, 'u_time'),
            sylPhaseStart: gl.getUniformLocation(this._prog, 'u_sylPhaseStart'),
            sylHalo: gl.getUniformLocation(this._prog, 'u_sylHalo'),
            sylCount: gl.getUniformLocation(this._prog, 'u_sylCount'),
            bgAlpha: gl.getUniformLocation(this._prog, 'u_bgAlpha'),
            ascii: gl.getUniformLocation(this._prog, 'u_ascii'),
            grunge: gl.getUniformLocation(this._prog, 'u_grunge'),
            cmykLut: gl.getUniformLocation(this._prog, 'u_cmykLut'),
            curveMode: gl.getUniformLocation(this._prog, 'u_curveMode'),
            grungeTile: gl.getUniformLocation(this._prog, 'u_grungeTile'),
            grungeMid: gl.getUniformLocation(this._prog, 'u_grungeMid'),
        };

        // ascii 아틀라스
        this._asciiTex = gl.createTexture();
        this._uploadAscii();
        // 그런지 맵
        this._grungeTex = gl.createTexture();
        this._uploadGrunge(buildGrungeCanvas(), [ASCII_DISPLACE.tile, ASCII_DISPLACE.tile]);
        if (ASCII_DISPLACE.img) {
            const im = new Image();
            im.onload = () =>
                this._gl &&
                this._uploadGrunge(im, [
                    im.naturalWidth * ASCII_DISPLACE.imgScale,
                    im.naturalHeight * ASCII_DISPLACE.imgScale,
                ]);
            im.src = `${import.meta.env.BASE_URL}${ASCII_DISPLACE.img}`;
        }
        // CMYK LUT
        this._cmykLutTex = gl.createTexture();
        this._cmykLutReady = false;
        const im = new Image();
        im.onload = () => this._gl && this._uploadCmykLut(im);
        im.src = `${import.meta.env.BASE_URL}${LIGHT_CMYK_LUT}`;
        // 폰트 로드
        loadAsciiFont().then(
            () => this._gl && this._uploadAscii(),
            () => {},
        );

        this._resize();
        // 이벤트 핸들러
        this._onResize = () => {
            this._wake();
            this._resize();
        };
        window.addEventListener('resize', this._onResize);
        this._lastActivity = performance.now();
        this._raf = requestAnimationFrame(this._animate);
    }

    // update
    update(sylItems, positions, JAMO, sylSize, widths, heights) {
        this._wake(); // 유휴 해제
        this._JAMO = JAMO;
        this._sylItems = sylItems;
        this._positions = positions;
        this._sylSize = sylSize ?? this._estimateSylSize(positions);
        this._widths = widths ?? null;
        this._heights = heights ?? null;

        if (!JAMO || sylItems.length === 0) {
            this._rows = [];
            this._wordCache.clear();
            this._active = false;
            return;
        }

        this._syncRows(sylItems, positions, JAMO);
        this._active = true;
    }

    // 글자 영역 설정
    setRect(rect) {
        this._rect = rect ?? null;
    }

    // 스크롤
    setScrollAxis(axis) {
        if (axis === this._scrollAxis) return;
        this._scrollAxis = axis;
        this._scrollBase = this._slide = 0;
        this._scrollJump = true;
    }
    scrollTo(t) {
        t = Math.max(0, t);
        const d = t - this._scrollBase;
        // 즉시 이동
        if (this._scrollJump || d < 0) this._slide = 0;
        else this._slide += d;
        this._scrollJump = false;
        this._scrollBase = t;
        if (this._slide) this._wake();
    }
    get scrollBase() {
        return this._scrollBase;
    }
    // 보이는 스크롤
    get shownScrollBase() {
        return this._scrollBase - this._slide;
    }

    // 제출 계약

    // 큐 비우기
    async flushQueue() {
        this._wake();
        await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
    }

    // 캡처
    captureFrame() {
        if (!this._gl || !this._canvas) return null;
        // 캡처 위상 고정
        const prevTime = this._time;
        this._time = 0;
        this._draw();
        this._time = prevTime;
        return this._canvas.toDataURL('image/png');
    }

    // 누적 비우기
    clearAccum() {
        const gl = this._gl;
        if (gl) {
            for (const wordState of this._wordCache.values()) {
                if (wordState._glTex) gl.deleteTexture(wordState._glTex);
            }
        }
        this._wordCache.clear();
        this._rows = [];
        this._sylItems = [];
        this._positions = [];
        this._widths = null;
        this._heights = null;
        this._stepCount = 0;
        this._active = false;
        this._scrollBase = this._slide = 0;
        this._scrollJump = true;
        this._draw();
    }

    dispose() {
        cancelAnimationFrame(this._raf);
        window.removeEventListener('resize', this._onResize);
        const gl = this._gl;
        if (gl) {
            for (const wordState of this._wordCache.values()) {
                if (wordState._glTex) gl.deleteTexture(wordState._glTex);
            }
            if (this._quadBuf) gl.deleteBuffer(this._quadBuf);
            if (this._asciiTex) gl.deleteTexture(this._asciiTex);
            if (this._grungeTex) gl.deleteTexture(this._grungeTex);
            if (this._cmykLutTex) gl.deleteTexture(this._cmykLutTex);
            if (this._prog) gl.deleteProgram(this._prog);
        }
        if (this._ownCanvas && this._canvas?.parentNode) this._canvas.parentNode.removeChild(this._canvas);
        this._wordCache.clear();
    }

    // 내부

    _resize() {
        if (!this._canvas) return;
        // 해상도
        const dpr = renderDpr(2);
        // 논리 크기
        this._cssWidth = window.innerWidth;
        this._cssHeight = window.innerHeight;
        this._canvas.width = Math.round(this._cssWidth * dpr);
        this._canvas.height = Math.round(this._cssHeight * dpr);
        this._gl?.viewport(0, 0, this._canvas.width, this._canvas.height);
    }

    _estimateSylSize(positions) {
        if (positions.length < 2) return DEFAULT_SYL_SIZE;
        const dx = Math.abs(positions[1][0] - positions[0][0]) * window.innerWidth;
        return dx > 10 ? dx : DEFAULT_SYL_SIZE;
    }

    // 단어 그룹핑
    _syncRows(sylItems, positions, JAMO) {
        const lines = [];
        let curLine = [],
            prevX = -Infinity;
        // 음절 중심
        const W = this._cssWidth ?? window.innerWidth;
        const H = this._cssHeight ?? window.innerHeight;
        for (let i = 0; i < sylItems.length; i++) {
            const cx = positions[i][0] * W;
            if (cx <= prevX + 0.5) {
                lines.push(curLine);
                curLine = [];
            }
            const w = this._widths?.[i] ?? this._sylSize;
            const h = this._heights?.[i] ?? this._sylSize;
            // 음절 모서리
            curLine.push({ syl: sylItems[i], left: cx - w * 0.5, top: positions[i][1] * H - h * 0.5, w, h });
            prevX = cx;
        }
        if (curLine.length > 0) lines.push(curLine);

        const seenWordIds = new Set();
        this._rows = lines.map((line, li) => {
            const words = [];
            let cur = [];
            for (const item of line) {
                if (cur.length > 0 && item.syl.wordId !== cur[cur.length - 1].syl.wordId) {
                    words.push(cur);
                    cur = [];
                }
                cur.push(item);
            }
            if (cur.length > 0) words.push(cur);

            return words.map(wordItems => {
                // 단어 원점
                const ox = wordItems[0].left;
                const oy = wordItems[0].top;
                for (const it of wordItems) it.x = it.left - ox;
                // 줄별 키
                const key = `${wordItems[0].syl.wordId}:${li}`;
                seenWordIds.add(key);
                const ws = syncWord(this._wordCache, key, wordItems, JAMO, this._sylSize, this._cell);
                ws._origin = [ox, oy];
                return ws;
            });
        });

        for (const [key, wordState] of Array.from(this._wordCache.entries())) {
            if (!seenWordIds.has(key)) {
                if (wordState._glTex) this._gl?.deleteTexture(wordState._glTex);
                this._wordCache.delete(key);
            }
        }
    }

    _animate = timestamp => {
        this._raf = requestAnimationFrame(this._animate);
        // 유휴 감속
        const idle = timestamp - this._lastActivity > IDLE_PAUSE_MS;
        const interval = idle ? 1000 / IDLE_FPS : this._FRAME_INTERVAL;
        if (timestamp - this._lastFrame < interval) return;
        this._lastFrame = timestamp;
        this._time = timestamp; // 시계

        // CA step
        if (this._active && timestamp - this._lastStep >= this._STEP_INTERVAL) {
            this._lastStep = timestamp;
            this._stepCount++;
            for (const row of this._rows) for (const wordState of row) stepWord(wordState, timestamp);
        }

        // 셀 크기 보간
        for (const row of this._rows) {
            for (const wordState of row) {
                let moving = wordState._needsUpload;
                for (const p of wordState.points) {
                    const before = p.currentScale;
                    p.currentScale += (p.targetScale - p.currentScale) * SCALE_EASE;
                    if (Math.abs(p.currentScale - before) > 1e-3) moving = true;
                }
                if (moving) {
                    uploadWordData(this._gl, wordState);
                    wordState._needsUpload = false;
                }
            }
        }

        // 스크롤 따라가기
        if (this._slide) {
            this._slide *= 1 - SCROLL_EASE;
            if (Math.abs(this._slide) < 0.3) this._slide = 0;
        }

        this._draw();
    };

    // 유휴 복귀
    _wake() {
        const now = performance.now();
        if (this._paused) {
            const gap = now - this._pausedAt;
            for (const row of this._rows) {
                for (const wordState of row) {
                    for (const syl of wordState.syllables) syl.cyclePhaseStart += gap;
                    wordState._needsUpload = true;
                }
            }
            this._lastFrame = 0;
            this._lastStep = now; // 밀린 step 방지
            this._paused = false;
            this._raf = requestAnimationFrame(this._animate);
        }
        this._lastActivity = now;
    }

    // CMYK LUT 업로드
    _uploadCmykLut(im) {
        const gl = this._gl;
        const cv = document.createElement('canvas');
        cv.width = cv.height = 512;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(im, 0, 0);
        const px = ctx.getImageData(0, 0, 512, 512).data;
        const N = 64,
            vol = new Uint8Array(N * N * N * 4);
        for (let b = 0; b < N; b++)
            for (let g = 0; g < N; g++)
                for (let r = 0; r < N; r++) {
                    const src = (((b >> 3) * N + g) * 512 + (b & 7) * N + r) * 4;
                    vol.set(px.subarray(src, src + 4), ((b * N + g) * N + r) * 4);
                }
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_3D, this._cmykLutTex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, vol);
        for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.activeTexture(gl.TEXTURE0);
        this._cmykLutReady = true;
    }

    // 그런지 업로드
    _uploadGrunge(src, tile) {
        const gl = this._gl;
        this._grungeTile = tile;
        const probe = document.createElement('canvas');
        probe.width = probe.height = 64;
        const pctx = probe.getContext('2d', { willReadFrequently: true });
        pctx.drawImage(src, 0, 0, 64, 64);
        const px = pctx.getImageData(0, 0, 64, 64).data;
        let r = 0,
            g = 0;
        for (let i = 0; i < px.length; i += 4) {
            r += px[i];
            g += px[i + 1];
        }
        this._grungeMid = [r / (255 * 4096), g / (255 * 4096)];
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this._grungeTex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
        gl.generateMipmap(gl.TEXTURE_2D); // 축소 읽기
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
        gl.activeTexture(gl.TEXTURE0);
    }

    // 아틀라스 텍스처
    _uploadAscii() {
        const gl = this._gl;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this._asciiTex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, buildAsciiAtlas());
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.activeTexture(gl.TEXTURE0);
    }

    _draw() {
        const gl = this._gl;
        if (!gl) return;
        // 투명 지우기
        gl.clearColor(0, 0, 0, 0); // 배경색
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(this._prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, this._quadBuf);
        // 캔버스 크기
        gl.uniform2f(
            this._uniforms.resolution,
            this._cssWidth ?? this._canvas.width,
            this._cssHeight ?? this._canvas.height,
        );
        // gap 덮어쓰기
        gl.uniform1f(this._uniforms.gapPx, this._gapPxOverride ?? GAP_PX);
        gl.uniform1f(this._uniforms.corner, CORNER_ROUND);
        gl.uniform1f(this._uniforms.cutoff, EDGE_CUTOFF * (this._cell / MIN_DIST));
        gl.uniform1f(this._uniforms.sylSize, this._sylSize);
        gl.uniform1f(this._uniforms.cellSize, this._cell);
        gl.uniform1f(this._uniforms.time, this._time ?? 0);
        gl.uniform1f(this._uniforms.bgAlpha, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this._asciiTex);
        gl.uniform1i(this._uniforms.ascii, 1);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this._grungeTex);
        gl.uniform1i(this._uniforms.grunge, 2);
        gl.uniform2f(this._uniforms.grungeTile, ...(this._grungeTile ?? [256, 256]));
        gl.uniform2f(this._uniforms.grungeMid, ...(this._grungeMid ?? [0.5, 0.5]));
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_3D, this._cmykLutTex);
        gl.uniform1i(this._uniforms.cmykLut, 3);
        gl.uniform1f(this._uniforms.curveMode, _lightCurveMode === 'cmyk' && this._cmykLutReady ? 1 : 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform1i(this._uniforms.data, 0);

        // 단어 자리
        for (const row of this._rows) {
            for (const wordState of row) {
                const [ox, oy] = wordState._origin ?? [0, 0];
                const sx = this._scrollAxis === 'x' ? this._slide : 0;
                const sy = this._scrollAxis === 'y' ? this._slide : 0;
                this._drawWord(gl, wordState, ox + sx, oy + sy);
            }
        }
    }

    _drawWord(gl, wordState, ox, oy) {
        const n = wordState.points.length;
        if (n === 0 || !wordState._glTex) return;
        const w = wordWidth(wordState);
        const h = wordHeight(wordState);

        // 음절 메타
        const meta = wordState.syllables;
        const nSyl = Math.min(meta.length, MAX_SYL_UNIFORM);
        const offX = new Float32Array(MAX_SYL_UNIFORM);
        const wArr = new Float32Array(MAX_SYL_UNIFORM);
        const hArr = new Float32Array(MAX_SYL_UNIFORM);
        for (let i = 0; i < nSyl; i++) {
            offX[i] = meta[i].x;
            wArr[i] = meta[i].w;
            hArr[i] = meta[i].h;
        }

        gl.bindTexture(gl.TEXTURE_2D, wordState._glTex);
        gl.uniform2f(this._uniforms.origin, ox, oy);
        gl.uniform2f(this._uniforms.size, w, h);
        gl.uniform1i(this._uniforms.count, Math.min(n, MAX_PTS));
        gl.uniform1fv(this._uniforms.sylOffsetX, offX);
        gl.uniform1fv(this._uniforms.sylWidth, wArr);
        gl.uniform1fv(this._uniforms.sylHeight, hArr);
        // 사이클 타이밍
        gl.uniform1fv(this._uniforms.sylPhaseStart, wordState._sylPhaseStart);
        gl.uniform3fv(this._uniforms.sylHalo, sylHaloColors(wordState, nSyl));
        gl.uniform1i(this._uniforms.sylCount, Math.max(wordState._sylCount, 1));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
}
