// 핵심 로직

import * as THREE from 'three';
import { loadJamo } from './jamo_loader.js';

export const JAMO = await loadJamo();

// 컨트롤 표
export * from './controls.js';

// prettier-ignore
export const CHO  = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
// prettier-ignore
export const JUNG = ['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅘ','ㅙ','ㅚ','ㅛ','ㅜ','ㅝ','ㅞ','ㅟ','ㅠ','ㅡ','ㅢ','ㅣ'];
// prettier-ignore
export const JONG = ['','ㄱ','ㄲ','ㄳ','ㄴ','ㄵ','ㄶ','ㄷ','ㄹ','ㄺ','ㄻ','ㄼ','ㄽ','ㄾ','ㄿ','ㅀ','ㅁ','ㅂ','ㅄ','ㅅ','ㅆ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];

export const MAX_SYL = 50;

// 음절 분해
export function decomposeSyllables(text) {
    const result = [];
    let wordId = 0;
    for (const ch of text) {
        if (ch === ' ') {
            result.push({ isSpace: true, wordId });
            wordId++;
            continue;
        }
        const code = ch.charCodeAt(0);
        if (code >= 0xac00 && code <= 0xd7a3) {
            const offset = code - 0xac00;
            result.push({
                cho: CHO[Math.floor(offset / (21 * 28))],
                jung: JUNG[Math.floor((offset % (21 * 28)) / 28)],
                jong: JONG[offset % 28] || null,
                wordId,
                isSpace: false,
            });
        }
    }
    return result;
}

// 음절 합치기
export function composeChar(syl) {
    const c = CHO.indexOf(syl.cho);
    const v = JUNG.indexOf(syl.jung);
    const t = syl.jong ? JONG.indexOf(syl.jong) : 0;
    if (c < 0 || v < 0) return '';
    return String.fromCharCode(0xac00 + (c * 21 + v) * 28 + t);
}

// analyzer 데이터
export function syllableData(syl) {
    const choPos = JAMO[syl.cho]?.cho?.pos ?? [0.5, 0.5, 0.5];
    const jungE = JAMO[syl.jung] ?? {};
    const jungPos = jungE.pos ?? [500, 1000, 2000];
    const jongE = syl.jong ? JAMO[syl.jong + '_jong'] : null;
    const jongPos = jongE?.pos ?? (jongE?.cluster_front ? JAMO[jongE.cluster_front + '_jong']?.pos : null) ?? null;
    return {
        char: composeChar(syl),
        cho: { jamo: syl.cho, x: choPos[0], y: choPos[1], z: choPos[2] },
        jung: {
            jamo: syl.jung,
            f1: jungPos[0],
            f2: jungPos[1],
            f3: jungPos[2],
            yang: jungE.yang ?? 0,
            diph: jungE.diphthong ?? 0,
        },
        jong: syl.jong
            ? { jamo: syl.jong, x: jongPos?.[0] ?? null, y: jongPos?.[1] ?? null, z: jongPos?.[2] ?? null }
            : null,
    };
}

// 사운드
const ONSET_CENTER = [900, 4500, 3200, 1800, 1500]; // 자음 좌표
function onsetCenter(x) {
    const t = Math.min(Math.max(x, 0), 1) * 4;
    const i = Math.min(Math.floor(t), 3);
    return ONSET_CENTER[i] + (ONSET_CENTER[i + 1] - ONSET_CENTER[i]) * (t - i);
}
const mannerOf = y => (y < 0.15 ? 'stop' : y < 0.4 ? 'affricate' : y < 0.6 ? 'fric' : y < 0.9 ? 'nasal' : 'liquid');
const tensionOf = z => (z < 0.15 ? 'sonorant' : z < 0.5 ? 'lax' : z < 0.85 ? 'tense' : 'asp');

// 재질
export const TIMBRE = {
    // 균사
    mycelium: {
        scale: 0.5,
        ratios: [1, 1.73],
        ratioAmp: [1, 0.3],
        formantAmp: [0.35, 0, 0],
        tau: 0.09,
        wave: 'sine',
        level: 0.93, // 노이즈 비율
        fm: { ratio: 0.71, index: 3, decay: 0.025, sustain: 0.05 },
        drop: { from: 1.3, dur: 0.03 },
        train: { n: [2, 5], gap: [0.06, 0.14], accel: 0.85, jitter: 0.3, decay: 0.6 },
        click: { gain: 2, dur: 0.01, q: 0.7, first: true }, // 펄스 노이즈
        crush: 5,
        drive: 2.5,
        grains: {
            kind: 'noise',
            shape: 0,
            src: 'formants',
            n: [16, 40],
            spread: 0.6,
            dur: [0.003, 0.012],
            amp: 4,
            q: 1.2,
            pan: 0.7,
            harm: [1, 1.5, 2, 3],
        },
        pan: 0.4,
        fx: { delay: { time: 0.17, feedback: 0.3, tone: 1200, pingpong: true }, reverb: { time: 0.9, tone: 1500 } },
        send: { delay: 0.18, reverb: 0.2 },
        link: 2,
    },
    // 소라
    sora: {
        scale: 2.0,
        ratios: [1, 10.76, 5.4],
        ratioAmp: [1, 0.4, 0.15],
        formantAmp: [0.4, 0, 0],
        tau: 0.01,
        wave: 'sine',
        detune: 1.5,
        detuneRange: [0.8, 3],
        level: 1.8,
        toneAttack: 0.005, // 파도 차오름
        fm: { ratio: 3.01, index: 0.03, decay: 0.25, sustain: 0.05 },
        wash: {
            gain: 0.4,
            fb: 0.15,
            div: 8,
            q: 0.9,
            sweep: [500, 2400, 700],
            peakFrom: 'f2',
            peakMul: 2.2,
            dur: 2.2,
            damp: 7000,
            keep: true,
            chokeDur: 0.6,
            sing: { q: 0.4, amt: 3 },
        },
        grains: {
            kind: 'noise',
            shape: 0,
            band: [3500, 9000],
            delay: 0.45,
            n: [24, 50],
            spread: 1.3,
            dur: [0.004, 0.02],
            amp: 0.3,
            q: 1.5,
            pan: 0.9,
        },
        pan: 0.2,
        panLfo: { rate: 0.18, depth: 0.7 },
        fx: { delay: { time: 0.42, feedback: 0.25, tone: 6000, pingpong: true }, reverb: { time: 3.5, tone: 9000 } },
        send: { delay: 0.08, reverb: 0.45 },
    },
    // 민들레
    dandelion: {
        scale: 1.2,
        ratios: [1],
        ratioAmp: [1],
        formantAmp: [0.8, 0, 0],
        tau: 0.25,
        wave: 'breath',
        q: 25,
        level: 2.0,
        wash: {
            gain: 0.4 * Math.sqrt(100 / 0.9),
            fb: 0.15,
            div: 8,
            q: 100,
            sweep: [500, 2400, 700], // 휘파람 음
            toneSweep: [1, 1.4],
            peakFrom: 'f2',
            peakMul: 2.2 * (2.0 / 1.2),
            dur: 1.2,
            damp: 7000,
            chokeDur: 0.6,
            chokeTau: 0.05,
            tenseRise: 0.12,
            sing: { q: 0.4, amt: 1.5 },
        },
        pan: 0.2,
        panLfo: { rate: 0.18, depth: 0.7 },
        fx: { delay: { time: 0.42, feedback: 0.25, tone: 6000, pingpong: true }, reverb: { time: 2.0, tone: 9000 } },
        send: { delay: 0.08, reverb: 0.3 },
    },
    signal: {
        scale: 2.0,
        ratios: [1],
        ratioAmp: [1],
        formantAmp: [1, 0.5, 0],
        tau: 0.09,
        wave: 'square',
        quantize: true,
        gate: true,
        level: 0.7,
    }, // 신호등 장난감 삑
};

// 음절 시드
function sylRand(d) {
    let h = 2166136261;
    for (const ch of `${d.cho.jamo}|${d.jung.jamo}|${d.jong?.jamo ?? ''}`)
        h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => {
        h = (h + 0x6d2b79f5) | 0;
        let t = Math.imul(h ^ (h >>> 15), h | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const lerp = (a, b, t) => a + (b - a) * Math.min(Math.max(t, 0), 1);
const FORMANT_AMP = [1.0, 0.5, 0.25];

// 초성 방식
function onsetFor(cho) {
    // ㅇ 초성
    if (cho.jamo === 'ㅇ') return { attack: 0.008, boost: 0.8, soft: 1, glide: null, noise: [] };
    const manner = mannerOf(cho.y);
    const tense = tensionOf(cho.z);
    const center = onsetCenter(cho.x);
    const o = { attack: 0.002, boost: 1, soft: 0, glide: null, noise: [] };
    if (tense === 'tense') o.boost = 1.3; // 된소리
    if (manner === 'stop') {
        // 치기
        o.attack = tense === 'tense' ? 0.0005 : 0.001;
        o.noise.push({ center, q: 1.5, at: 0, dur: 0.006, gain: 0.5 * o.boost });
        if (tense === 'asp') o.noise.push({ center, q: 0.8, at: 0.006, dur: 0.08, gain: 0.12 });
    } else if (manner === 'affricate') {
        // 치고 긁기
        o.attack = 0.002;
        o.noise.push({ center, q: 1.5, at: 0, dur: 0.006, gain: 0.45 });
        o.noise.push({ center, q: 2.5, at: 0.006, dur: tense === 'asp' ? 0.09 : 0.04, gain: 0.15 });
    } else if (manner === 'fric') {
        // 문지르기
        const glottal = cho.x > 0.9;
        const dur = glottal ? 0.08 : tense === 'tense' ? 0.13 : 0.1;
        o.attack = dur;
        o.noise.push({ center, q: glottal ? 0.5 : 3, at: 0, dur, gain: glottal ? 0.12 : 0.18 * o.boost });
    } else if (manner === 'nasal') {
        // 누르기
        o.attack = 0.015;
        o.soft = 1;
    } else {
        // 휘기
        o.attack = 0.005;
        o.glide = { from: 0.85, dur: 0.06 };
    }
    return o;
}

// 종성 방식
function endingFor(jong) {
    if (!jong || jong.x == null) return null;
    const manner = mannerOf(jong.y);
    const tense = tensionOf(jong.z);
    const at = 0.14; // 끝맺기 시점
    if (manner === 'nasal') return { type: 'hum', at, stretch: 2.5 };
    if (manner === 'liquid') return { type: 'bend', at, ratio: 0.94, dur: 0.15 };
    // 막기
    return {
        type: 'choke',
        at,
        tau: tense === 'tense' || tense === 'asp' ? 0.006 : 0.018,
        hiss: manner === 'fric' ? { center: onsetCenter(jong.x), q: 3, dur: 0.05, gain: 0.12 } : null,
    };
}

// 사운드 대체 트리거
export function addedSyllable(items, prevCount) {
    const syls = items.filter(it => !it.isSpace);
    return { count: syls.length, added: syls.length > prevCount ? syls[syls.length - 1] : null };
}

// 늦은 받침
export function lateEnding(played, items) {
    if (!played || played.jong) return null;
    const last = [...items].reverse().find(it => !it.isSpace);
    if (!last?.jong || last.cho !== played.cho || last.jung !== played.jung) return null;
    const ending = endingFor(syllableData(last).jong);
    return ending ? { jong: last.jong, ending } : null;
}

export function voiceFor(syl, receiverName = 'mycelium') {
    const d = syllableData(syl);
    const tbKey = TIMBRE[receiverName] ? receiverName : 'mycelium';
    const tb = TIMBRE[tbKey];
    const onset = onsetFor(d.cho);
    const ending = endingFor(d.jong);
    const brighten = d.jung.yang > 0 ? 1.03 : 1; // 양성모음 밝기

    const modes = [];
    [d.jung.f1, d.jung.f2, d.jung.f3].forEach((F, k) => {
        tb.ratios.forEach((r, j) => {
            let freq = F * tb.scale * r * brighten;
            if (tb.quantize) freq = 440 * 2 ** (Math.round(12 * Math.log2(freq / 440)) / 12); // 반음 격자
            if (freq > 12000 || !(tb.formantAmp ?? FORMANT_AMP)[k]) return;
            // 비음 접촉
            const amp = (tb.formantAmp ?? FORMANT_AMP)[k] * tb.ratioAmp[j] * (onset.soft ? 1 / (1 + k + j) : 1);
            // 감쇠 시간
            const tau = tb.tau / (1 + freq / 3000);
            modes.push({ freq, amp, tau });
        });
    });
    if (tb.sub)
        modes.push({ freq: d.jung.f1 * tb.scale * tb.sub.ratio, amp: tb.sub.amp, tau: tb.sub.tau, sub: true });

    let ring = Math.max(...modes.map(m => m.tau)) * 5;
    if (ending?.type === 'hum') ring *= ending.stretch;
    if (tb.gate) ring = ending?.type === 'hum' ? 0.35 : 0.2;
    if (ending?.type === 'choke') ring = Math.min(ring, ending.at + 0.1);
    const v = {
        wave: tb.wave,
        q: tb.q ?? 25,
        // 맥놀이
        detune: tb.detuneRange ? lerp(...tb.detuneRange, (d.jung.f3 - 2080) / 1120) : (tb.detune ?? 0),
        gate: !!tb.gate,
        modes,
        attack: onset.attack,
        toneAttack: tb.toneAttack,
        glide: onset.glide,
        noise: onset.noise,
        ending,
        gain: 0.3 * onset.boost * (tb.level ?? 1),
        length: Math.min(onset.attack + ring, 4),
    };

    // 전자음 층
    const rnd = sylRand(d);
    if (tb.fm) v.fm = tb.fm;
    if (tb.drop && !onset.glide) v.drop = tb.drop;
    if (tb.drive) v.drive = tb.drive;
    if (tb.pan) v.pan = (rnd() * 2 - 1) * tb.pan;
    if (tb.panLfo) v.panLfo = tb.panLfo;
    if (tb.flutter) v.flutter = { rate: lerp(...tb.flutter.rate, (d.jung.f2 - 580) / 2020), depth: tb.flutter.depth };
    // 막기 파도
    if (tb.wash && (ending?.type !== 'choke' || tb.wash.chokeDur)) {
        const dur = tb.wash.dur * (ending?.type === 'choke' ? tb.wash.chokeDur : 1);
        v.wash = { ...tb.wash, dur, f0: Math.min((d.jung.f1 * tb.scale) / tb.wash.div, 300) };
        if (tb.wash.peakFrom === 'f2')
            v.wash.sweep = [
                tb.wash.sweep[0],
                Math.min(d.jung.f2 * tb.scale * (tb.wash.peakMul ?? 1), 10000),
                tb.wash.sweep[2],
            ]; // 파도 꼭대기
        if (tb.wash.toneSweep) {
            // 바람 음높이
            const f = d.jung.f1 * tb.scale * brighten;
            v.wash.sweep = [f * tb.wash.toneSweep[0], v.wash.sweep[1], f * tb.wash.toneSweep[1]];
        }
        if (tb.wash.tenseRise && tensionOf(d.cho.z) === 'tense') v.wash.rise = tb.wash.tenseRise; // 된소리 돌풍
        v.length = Math.min(Math.max(v.length, dur * 1.8), 4);
    }
    if (tb.grains) {
        const G = tb.grains;
        const n = Math.round(lerp(...G.n, d.cho.z));
        const base =
            G.src === 'formants'
                ? [d.jung.f1, d.jung.f2, d.jung.f3].map(F => ({ freq: F * tb.scale }))
                : modes.filter(m => !m.sub);
        v.grains = [];
        for (let i = 0; i < n; i++) {
            // 씨앗 흩어짐
            const at =
                onset.attack +
                (G.delay ?? 0) +
                G.spread * (G.shape === 0 ? rnd() : ((i + rnd() * 0.6) / n) ** (G.shape ?? 1.6));
            const m = base[Math.floor(rnd() * base.length)];
            const harm = G.harm ? G.harm[Math.floor(rnd() * G.harm.length)] : 1;
            // 알갱이 주파수
            const freq = G.band ? G.band[0] * (G.band[1] / G.band[0]) ** rnd() : Math.min(m.freq * harm, 9000);
            const dur = lerp(...G.dur, rnd());
            const amp = G.amp * (1 - i / n) ** 1.2 * (0.6 + 0.4 * rnd());
            v.grains.push({
                at,
                freq,
                dur,
                amp,
                lift: G.lift ?? 1,
                pan: (rnd() * 2 - 1) * G.pan,
                kind: G.kind,
                q: G.q,
            });
        }
        const lastG = Math.max(...v.grains.map(g => g.at + g.dur * 3));
        v.length = Math.min(Math.max(v.length, lastG), 4);
    }
    if (tb.crush) v.crush = tb.crush;
    if (tb.train) {
        // 스파이크 열
        const T = tb.train;
        const n = Math.round(lerp(...T.n, d.cho.z));
        let gap = lerp(T.gap[1], T.gap[0], (d.jung.f2 - 580) / 2020);
        let at = 0;
        v.pulses = [];
        for (let i = 0; i < n; i++) {
            if (ending?.type === 'choke' && at > ending.at) break;
            v.pulses.push({ at, amp: T.decay ** i * (0.7 + 0.3 * rnd()) });
            at += gap * (1 + (rnd() * 2 - 1) * T.jitter);
            gap *= T.accel;
        }
        if (tb.click) v.click = { ...tb.click, center: onsetCenter(d.cho.x) };
        const maxTau = Math.max(...modes.map(m => m.tau));
        const last = v.pulses[v.pulses.length - 1].at;
        v.length = Math.min(v.attack + last + maxTau * 5 * (ending?.type === 'hum' ? ending.stretch : 1) + 0.05, 4);
    }
    if (tb.fx) {
        v.fx = { key: tbKey, ...tb.fx };
        v.send = { ...tb.send };
        if (tb.link) {
            v.sendLinked = { ...v.send, delay: v.send.delay * tb.link };
            if (d.cho.z >= 0.65 || d.jong) v.send = v.sendLinked;
        }
    }
    return v;
}

// 텍스트박스 레이아웃
export function calcTextboxLayout(
    items,
    sylSize,
    W,
    H,
    lineHeightRatio = 1.3,
    offsetY = 0,
    wrapStep = sylSize * 2,
    wrapMargin = sylSize,
) {
    const PAD_X = sylSize * 0.5;
    const PAD_Y = 40;
    const lineH = sylSize * lineHeightRatio;

    let curX = PAD_X;
    let curY = PAD_Y + sylSize + offsetY;

    const positions = [];
    const sylItems = [];

    for (const item of items) {
        if (item.isSpace) {
            curX += wrapStep * 0.2; // 띄어쓰기 폭
            if (curX > W - PAD_X) {
                curX = PAD_X;
                curY += lineH;
            }
            continue;
        }
        if (curX + wrapMargin > W - PAD_X) {
            curX = PAD_X;
            curY += lineH;
        }
        positions.push([curX / W, curY / H]);
        sylItems.push(item);
        curX += wrapStep;
    }

    const lastY = sylItems.length > 0 ? curY : PAD_Y + sylSize + offsetY;
    // 스택 정보
    return {
        positions,
        sylItems,
        lastY,
        firstY: PAD_Y + sylSize + offsetY,
        topY: PAD_Y + offsetY,
        padBottom: sylSize * 0.5,
    };
}

// signal 레이아웃

// F1 정규화
export function calcSignalLatticeSize(syl, sylSizeBase) {
    const jungEntry = JAMO[syl.jung];
    const F1 = jungEntry?.pos?.[0] ?? 500;
    const w = Math.max(0, Math.min(1, (F1 - 250) / 600));
    const yang = jungEntry?.yang ? 1 : -1;
    const diph = jungEntry?.diphthong ?? 0;
    const scaleX = 1 + yang * 0.5 * w; // 크기 다양성
    // 이중모음 비율
    return {
        width: sylSizeBase * scaleX,
        height: diph ? sylSizeBase : sylSizeBase * scaleX,
    };
}

// 반환값
const SHELF_WORD_GAP = 0.6;
export function calcShelfLayout(
    items,
    sylSize,
    W,
    H,
    lineHeightRatio = 1.0,
    offsetY = 0,
    wrapStep = sylSize,
    wrapMargin = 0,
    letterGap = 0,
) {
    const PAD_X = sylSize * 0.5;
    const PAD_Y = 40;
    const LINE_GAP = sylSize * Math.max(0, lineHeightRatio - 1); // 줄 여백

    // 줄 나누기
    const rows = [];
    let row = [];
    const rightLimit = W - PAD_X;
    let curX = PAD_X;
    const newRow = () => {
        rows.push(row);
        row = [];
        curX = PAD_X;
    };

    for (const item of items) {
        if (item.isSpace) {
            curX += sylSize * SHELF_WORD_GAP; // 띄어쓰기
            if (curX > rightLimit) newRow();
            continue;
        }
        const { width, height } = calcSignalLatticeSize(item, sylSize);
        if (curX + width > rightLimit && curX > PAD_X) newRow();
        row.push({ item, x: curX, width, height });
        curX += width + letterGap;
    }
    if (row.length) rows.push(row);

    // 세로 위치
    const positions = [];
    const sylItems = [];
    const widths = [];
    const heights = [];
    let rowTop = PAD_Y + offsetY;
    let lastY = rowTop;
    let firstY = null;
    for (const r of rows) {
        const wordH = new Map();
        for (const s of r) wordH.set(s.item.wordId, Math.max(wordH.get(s.item.wordId) ?? 0, s.height));
        const rowMaxH = Math.max(...wordH.values());
        for (const s of r) {
            const top = rowTop + (rowMaxH - wordH.get(s.item.wordId)) * 0.5;
            positions.push([(s.x + s.width * 0.5) / W, (top + s.height * 0.5) / H]);
            sylItems.push(s.item);
            widths.push(s.width);
            heights.push(s.height);
        }
        lastY = rowTop + rowMaxH;
        firstY ??= lastY;
        rowTop += rowMaxH + LINE_GAP;
    }

    // 스택 정보
    return {
        positions,
        sylItems,
        widths,
        heights,
        lastY,
        firstY: firstY ?? lastY,
        topY: PAD_Y + offsetY,
        padBottom: PAD_Y,
    };
}

// 자모 3D 좌표
export function jamoToVec3(key, type, scale, offset = new THREE.Vector3()) {
    let rawPos;
    if (type === 'jong') {
        const entry = JAMO[key + '_jong'];
        rawPos = entry?.pos ??
            (entry?.cluster_front ? JAMO[entry.cluster_front + '_jong']?.pos : null) ?? [0.5, 0.5, 0.5];
    } else {
        rawPos = JAMO[key]?.cho?.pos ?? [0.5, 0.5, 0.5];
    }
    return new THREE.Vector3(
        (rawPos[0] - 0.5) * scale * 2,
        (rawPos[1] - 0.5) * scale * 2,
        (rawPos[2] - 0.5) * scale * 2,
    ).add(offset);
}

// mycelium uniform
export function syllablesToUniforms(
    sylItems,
    positions,
    sylSize,
    layoutScale = { x: 1, y: 1 },
    project = null,
    glyphScale = 1,
    viewH = null,
) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const sceneH = 2.07 * 2;
    const sceneW = sceneH * (W / H);
    const sylSize3D = (sylSize / (viewH ?? H)) * sceneH * 6.0;
    const AMP_RATIO = 0.35;

    // 종성 확정
    const confirmed = sylItems.map((_, i) => i < sylItems.length - 1);

    const starts = [],
        centers = [],
        chos = [],
        ends = [],
        jungs = [];
    const amps = [],
        yangseong = [],
        diphthong = [];

    for (let i = 0; i < MAX_SYL; i++) {
        const syl = sylItems[i];
        const pos = positions[i];

        if (!syl || !pos) {
            starts.push(new THREE.Vector3());
            centers.push(new THREE.Vector3());
            chos.push(new THREE.Vector3());
            ends.push(new THREE.Vector3());
            jungs.push(new THREE.Vector3());
            amps.push(0);
            yangseong.push(0);
            diphthong.push(0);
            continue;
        }

        let offset;
        if (project) {
            // 음절 중심
            offset = project(pos[0], pos[1]);
        } else {
            let startOffsetX = 1.0;
            if (sylSize3D > 3.5) startOffsetX = sylSize3D * 0.32;
            else if (sylSize3D < 3.0) startOffsetX = sylSize3D * 0.3;

            const wx = (pos[0] - 0.5) * sceneW * layoutScale.x + startOffsetX;
            const wy = -(pos[1] - 0.5) * sceneH * layoutScale.y + 0.5;
            offset = new THREE.Vector3(wx, wy, 0);
        }
        const scale = sylSize3D * 0.5;

        const cellCenter = offset.clone();
        const start = jamoToVec3(syl.cho, 'cho', scale, offset);
        const jungEntry = JAMO[syl.jung];
        const jungPos = jungEntry?.pos ?? [500, 1000, 2000];

        const f1Normpos = (jungPos[0] - 250) / (900 - 250);
        const f2Normpos = (jungPos[1] - 580) / (2600 - 580);
        const f3Normpos = (jungPos[2] - 2080) / (3200 - 2080);
        const end = syl.jong
            ? jamoToVec3(syl.jong, 'jong', scale * 0.5, new THREE.Vector3())
            : new THREE.Vector3(f1Normpos - 0.5, f2Normpos - 0.5, f3Normpos - 0.5).multiplyScalar(scale * 0.5);

        const yang = jungEntry?.yang ?? 0;
        const diph = jungEntry?.diphthong ?? 0;
        const choPos = JAMO[syl.cho]?.cho?.pos ?? [0.5, 0.5, 0.5];
        const f1Norm = (jungPos[0] - 250) / 600;
        const f1Boost = 0.55 + f1Norm * 0.4;

        starts.push(start);
        centers.push(cellCenter);
        chos.push(new THREE.Vector3(choPos[0], choPos[1], choPos[2]));
        ends.push(end);
        jungs.push(new THREE.Vector3(jungPos[0], jungPos[1], jungPos[2]));
        amps.push(sylSize3D * AMP_RATIO * f1Boost);
        yangseong.push(yang);
        diphthong.push(diph);
    }
    return {
        starts,
        centers,
        chos,
        ends,
        jungs,
        amps,
        yangseong,
        diphthong,
        confirmed,
        count: Math.min(sylItems.length, MAX_SYL),
        scale: glyphScale,
    };
}

// 한글 구조 6종

const VERTICAL_JUNG = new Set(['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅣ']);
const HORIZONTAL_JUNG = new Set(['ㅗ', 'ㅛ', 'ㅜ', 'ㅠ', 'ㅡ']);
// 섞임

export function getPatternType(jung, jong) {
    if (!jung) return 'vertical';
    const shape = VERTICAL_JUNG.has(jung) ? 0 : HORIZONTAL_JUNG.has(jung) ? 1 : 2;
    return (jong ? ['right_click', 'hamburger', 'bed'] : ['vertical', 'horizontal', 'per75'])[shape];
}

// 레이아웃 분기
const FIT_LINES_SAFETY = 12;
const LINE_TAPE_W = 1e6; // 테이프 폭

// 광학 배치 끝
const BOX_JUNG = { ㅘ: 'ㅗ', ㅙ: 'ㅗ', ㅚ: 'ㅗ', ㅝ: 'ㅜ', ㅞ: 'ㅜ', ㅟ: 'ㅜ', ㅢ: 'ㅡ' };
const _boxCache = new WeakMap();
function glyphBoxRatio(r, syl, refSyl) {
    let cache = _boxCache.get(r);
    if (!cache) _boxCache.set(r, (cache = new Map()));
    const H = window.innerHeight;
    const item = { ...syl, jung: BOX_JUNG[syl.jung] ?? syl.jung, jong: null };
    const key = `${item.cho}${item.jung}|${(refSyl / H).toFixed(5)}`;
    let box = cache.get(key);
    if (!box) {
        const project = r.screenToWorld ? (u, v) => r.screenToWorld(u, v) : null;
        const U = syllablesToUniforms([item], [[0.5, 0.5]], refSyl, r.layoutScale, project, 1, r.viewHeight);
        const px = r.pathBox({
            center: U.centers[0],
            cho: U.chos[0],
            jung: U.jungs[0],
            amp: U.amps[0],
            yang: U.yangseong[0],
            diph: U.diphthong[0],
            end: U.ends[0],
        });
        box = { l: px.l / refSyl, r: px.r / refSyl, t: px.t / refSyl, b: px.b / refSyl };
        cache.set(key, box);
    }
    return box;
}

export function layoutFor(rm, items, W, H, offsetY, rect = null, opts = {}) {
    const r = rm.current;
    const refH = r?.refHeight;
    const k = refH ? (r?.viewHeight ?? H) / refH : 1; // 화면 높이
    const ext = r?.glyphExtent;
    const ds = r?.displayScale ?? 1;
    const line = !!(opts.line && rect && ext);
    // 스택 배치
    const stack = !line && !!(opts.stack && rect && (ext || typeof r?.scrollTo === 'function'));
    const layoutFn = rm.name === 'signal' ? calcShelfLayout : calcTextboxLayout;
    const boxW = rect ? rect.w : W;
    const boxH = rect ? rect.h : H;

    // 크기 노브
    const rawSyl = r?.sylSize ?? 55;
    const baseSize = ext ? (r?._ctlBase?.sylSize ?? rawSyl) : rawSyl;
    const knob = rawSyl / baseSize;

    // 광학 배치
    const optical = !!(ext && r?.pathBox);
    const opticalAt = (sylSize, z, wrapStep) => {
        const refSyl = baseSize * k; // 기준 크기
        const sylList = items.filter(it => !it.isSpace);
        const boxes = sylList.map(it => {
            const b = glyphBoxRatio(r, it, refSyl);
            return { l: b.l * sylSize, r: b.r * sylSize, t: b.t * sylSize, b: b.b * sylSize };
        });
        const baseStep = (r._ctlBase?.wrapStep ?? r.wrapStep) * z;
        const baseLhr = r._ctlBase?.lineHeightRatio ?? r.lineHeightRatio;
        const gapX = (r.opticalGap ?? 0) * sylSize + (wrapStep - baseStep);
        const gapY = (r.opticalLineGap ?? 0) * sylSize + (r.lineHeightRatio - baseLhr) * sylSize;
        const nomTop = (r.opticalTop ?? 1) * sylSize;
        const spaceW = wrapStep * 0.2; // 띄어쓰기
        const innerW = line ? LINE_TAPE_W : boxW;
        const e = ext * sylSize;
        // 첫 줄 중심
        const y0 = line ? boxH / 2 : stack ? boxH - e : e + offsetY;
        const positions = [];
        const sylOut = [];
        let cur = { y: y0, t: 0, b: 0 };
        const lines = [cur];
        let x = null; // 줄 끝
        let pend = 0; // 쌓인 띄어쓰기
        let j = 0;
        for (const it of items) {
            if (it.isSpace) {
                if (x !== null) pend += spaceW;
                continue;
            }
            const bx = boxes[j++];
            let cx = x === null ? bx.l : x + gapX + pend + bx.l;
            if (x !== null && cx + bx.r > innerW) {
                // 세로 끝 배율
                cur = { y: cur.y + (cur.b + nomTop) * knob + gapY, t: 0, b: 0 };
                lines.push(cur);
                cx = bx.l;
            }
            pend = 0;
            positions.push([cx, cur.y]);
            sylOut.push(it);
            x = cx + bx.r;
            cur.t = Math.max(cur.t, bx.t);
            cur.b = Math.max(cur.b, bx.b);
        }
        const ox = rect ? rect.x : 0;
        const oy = rect ? rect.y : 0;
        const n = positions.length;
        const last = lines[lines.length - 1];
        const out = {
            positions: positions.map(([px, py]) => [(ox + px) / W, (oy + py) / H]),
            sylItems: sylOut,
            lastY: last.y,
        };
        const meta = { sylSize, lineHeightRatio: r.lineHeightRatio * knob, wrapStep };
        const bottom = n ? last.y + last.b * knob - offsetY : 0;
        if (stack) {
            const scrollY = n ? last.y - y0 : 0;
            // 윗변
            const top0 = (lines[0].t || e) * knob;
            const lineH = lines.length > 1 ? (last.y - y0) / (lines.length - 1) : sylSize * r.lineHeightRatio;
            return {
                ...out,
                ...meta,
                bottom,
                scrollY,
                lines: lines.length,
                lineH,
                extent: (e * (1 + knob)) / 2,
                top: oy + y0 - top0 - scrollY,
            };
        }
        return { ...out, ...meta, bottom, scrollX: n ? Math.max(0, x - boxW) : 0 };
    };

    // 행간 노브
    const layoutAt = scale => {
        const z = scale * ds;
        const sylSize = baseSize * z;
        const lineHeightRatio = (r?.lineHeightRatio ?? 1.3) * knob;
        const wrapStep = (r?.wrapStep ?? baseSize * 2) * z;
        const wrapMargin = (r?.wrapMargin ?? baseSize) * z;
        const meta = { sylSize, lineHeightRatio, wrapStep, wrapMargin };
        // signal 배치
        const baseStep = r?._ctlBase?.wrapStep ?? r?.wrapStep ?? 0;
        const step = Math.max(r?.wrapStep ?? 0, baseStep * (r?.minSpacing ?? 0));
        const letterGap = (step - baseStep) * z;

        if (!ext) {
            const out = layoutFn(items, sylSize, boxW, boxH, lineHeightRatio, offsetY, wrapStep, wrapMargin, letterGap);
            // 스택 배치
            const dy = stack ? boxH - out.padBottom - out.firstY : 0;
            if (rect) {
                out.positions = out.positions.map(([u, v]) => [
                    (rect.x + u * rect.w) / W,
                    (rect.y + v * rect.h + dy) / H,
                ]);
            }
            if (stack) {
                const scrollY = out.sylItems.length ? Math.max(0, out.lastY - out.firstY) : 0;
                // 윗변
                return { ...out, ...meta, bottom: 0, scrollY, top: rect.y + dy + out.topY - scrollY };
            }
            return { ...out, ...meta, bottom: 0 };
        }

        if (optical) return opticalAt(sylSize, z, wrapStep);

        // 첫 슬롯 이동
        const e = ext * sylSize;
        const dx = e - sylSize * 0.5;
        // 세로 정렬
        const dy = (line ? boxH / 2 : stack ? boxH - e : e) - (40 + sylSize);
        const innerW = line ? LINE_TAPE_W : boxW - 2 * dx;
        const out = layoutFn(items, sylSize, innerW, boxH, lineHeightRatio, offsetY, wrapStep, wrapMargin);
        const ox = rect ? rect.x : 0;
        const oy = rect ? rect.y : 0;
        const n = out.positions.length;
        const lastX = n ? out.positions[n - 1][0] * innerW + dx : 0; // 마지막 음절 중심
        const scrollX = n ? Math.max(0, lastX + e - boxW) : 0;
        out.positions = out.positions.map(([u, v]) => [(ox + u * innerW + dx) / W, (oy + v * boxH + dy) / H]);
        const lineH = sylSize * lineHeightRatio;
        // 마지막 줄 번호
        const lastLine = stack && n ? Math.round((out.lastY - (40 + sylSize + offsetY)) / lineH) : 0;
        out.lastY += dy;
        const bottom = out.sylItems.length ? out.lastY + e - offsetY : 0;
        // 배치 높이
        if (stack)
            return {
                ...out,
                ...meta,
                bottom,
                scrollY: lastLine * lineH,
                lines: lastLine + 1,
                lineH,
                extent: (e * (1 + knob)) / 2,
            };
        return { ...out, ...meta, bottom, scrollX };
    };

    // 글자 배율
    const refSyl = (r?._ctlBase?.sylSize ?? r?.sylSize ?? 55) * k;
    const finish = (res, fitLines) => {
        delete res.bottom;
        // 노브 반영 크기
        return { ...res, fitLines, sylSize: res.sylSize * knob, glyphScale: (res.sylSize / refSyl) * knob };
    };

    if (!(rect && ext)) return finish(layoutAt(k), 0);
    // N줄 높이
    const lhr = (r?.lineHeightRatio ?? 1.3) * knob;
    const baseSyl = baseSize * k * ds;
    if (line || stack) return finish(layoutAt(k * Math.min(1, boxH / (baseSyl * 2 * ext))), 1);
    let res;
    for (let n = 1; n <= FIT_LINES_SAFETY; n++) {
        const s = Math.min(1, boxH / (baseSyl * (2 * ext + (n - 1) * lhr)));
        res = layoutAt(k * s);
        res.fitLines = n;
        if (res.bottom <= boxH + 0.5) break;
    }
    return finish(res, res.fitLines);
}

// 페이지 나누기
export function paginate(items, size) {
    const pages = [[]];
    let n = 0;
    for (const it of items) {
        if (!it.isSpace && n === size) {
            pages.push([]);
            n = 0;
        }
        const page = pages[pages.length - 1];
        if (it.isSpace && page.length === 0) continue;
        page.push(it);
        if (!it.isSpace) n++;
    }
    return pages;
}

// 제출 계약
export function canSubmit(receiver) {
    return !!(receiver?.flushQueue && receiver?.captureFrame && receiver?.clearAccum);
}

// receiver별 update
export function dispatchToReceiver(rm, sylItems, positions, sylSize, widths, heights, glyphScale = 1) {
    if (!sylItems.length) return;
    const layoutScale = rm.current?.layoutScale ?? { x: 1, y: 1 };
    if (rm.name === 'mycelium') {
        const project = rm.current?.screenToWorld ? (u, v) => rm.current.screenToWorld(u, v) : null;
        const gs = project ? glyphScale : 1; // 예전 경로
        rm.update(
            syllablesToUniforms(sylItems, positions, sylSize / gs, layoutScale, project, gs, rm.current?.viewHeight),
            sylItems.length,
            sylItems,
        );
    } else if (rm.name === 'sora') {
        rm.update(sylItems, positions, JAMO);
    } else if (rm.name === 'signal') {
        rm.update(sylItems, positions, JAMO, sylSize, widths, heights);
    } else if (rm.name === 'dandelion') {
        rm.update(sylItems, positions, JAMO);
    }
}
