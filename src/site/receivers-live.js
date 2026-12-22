// 수신자 라이브

import { ReceiverManager } from '../js/receivers/ReceiverManager.js';
import { MAX_SYL, decomposeSyllables, composeChar, layoutFor, dispatchToReceiver, calcShelfLayout, calcTextboxLayout, getPatternType } from '../js/core.js';
import { nextSeed } from '../js/seed.js';
import { setPixelBudget } from '../js/renderRes.js';
import { CONTROLS, applyKnob, knobToMult } from '../js/controls.js';

const OPTS = { transparentOutput: true };
const REVEAL_MS = 280; // 한 음절씩
// 해상도 상한
const PIXEL_BUDGET = 3840 * 2160;
// 음절 네모 자리
const TAG_Y = 0.6;
const TAG_DROP_GAP = 24;
const SIGNAL_TAG_GROW = 0.8;
const SORA_TAG_Y = 1.05;

// 가로 테이프
const TAPE_W = 1e5;
const NATIVE_SCALE = new Set(['dandelion']); // 기본 크기 배율
const TAPE_SLIDE_MAX = 24; // 미끄러짐 상한
function tapeLayoutPlain(rm, items, r, rect, fullItems = items) {
    const cur = rm.current;
    const sylSize = cur.sylSize;
    const lhr = cur.lineHeightRatio ?? 1.3;
    const wrapStep = cur.wrapStep ?? sylSize * 2;
    const wrapMargin = cur.wrapMargin ?? sylSize;
    const baseStep = cur._ctlBase?.wrapStep ?? cur.wrapStep ?? 0;
    const letterGap = Math.max(cur.wrapStep ?? 0, baseStep * (cur.minSpacing ?? 0)) - baseStep;
    const fn = rm.name === 'signal' ? calcShelfLayout : calcTextboxLayout;
    const run = its => {
        const o = fn(its, sylSize, TAPE_W, rect.h, lhr, 0, wrapStep, wrapMargin, letterGap);
        const p = o.positions.map(([u, v]) => [u * TAPE_W, v * rect.h]);
        return { o, p, h: i => (o.widths?.[i] ?? sylSize) / 2 };
    };
    const { o: out, p: px, h: half } = run(items);
    if (!px.length) return { ...out, positions: [], sylSize };
    const left = px[0][0] - half(0);
    let dx = sylSize * 0.2 - left; // 왼쪽 여백
    // 가운데 시작
    const f = run(fullItems);
    if (f.p.length) {
        const fullW = Math.max(...f.p.map((p, i) => p[0] + f.h(i))) - (f.p[0][0] - f.h(0));
        if (fullW + sylSize * 0.4 <= rect.w) dx += (rect.w - fullW) / 2 - sylSize * 0.2;
    }
    const signal = rm.name === 'signal';
    // 세로 정렬
    const dy = signal ? rect.h / 2 - px[0][1] : rect.h / 2 + sylSize * 0.1 - out.firstY;
    const right = Math.max(...px.map((p, i) => p[0] + dx + half(i)));
    const scrollX = Math.max(0, right + sylSize * 0.2 - rect.w);
    return {
        ...out,
        sylSize,
        positions: px.map(([x, y]) => [(rect.x + x + dx) / innerWidth, (rect.y + y + dy) / innerHeight]),
        scrollX,
    };
}

// 앞부분
function prefix(items, n) {
    const out = [];
    let k = 0;
    for (const it of items) {
        if (!it.isSpace) {
            if (k >= n) break;
            k++;
        }
        out.push(it);
    }
    return out;
}

export function mountLive(stage, rectEl0, { stack = false, tape = false, sizeScale = {}, pad = {}, rightAlign = false, onSyllable = null, revealMs = REVEAL_MS } = {}) {
    let rectEl = rectEl0; // 글자 자리
    setPixelBudget(PIXEL_BUDGET);
    const rm = new ReceiverManager(stage.querySelector('.rcv-canvas'));
    // 음절 소리
    rm.onSyllableStart = (syl, name) => onSyllable?.(syl, name);
    let items = [];
    let total = 0;
    let shown = 0;
    let timer = 0;
    let token = 0;
    let chain = Promise.resolve(); // 전환 직렬화
    let want = null; // 대상 receiver
    // 써 보기
    let wrap = false;
    const knobs = { size: 0.5, spacing: 0.5, leading: 0.5 };
    // 크기 노브
    function fixCssOrigin(cur) {
        for (const cv of Object.values(cur?._trail?.canvases ?? {})) {
            if (!cv || cv._stageRect) continue;
            cv._stageRect = true;
            cv.getBoundingClientRect = function () {
                const r = HTMLElement.prototype.getBoundingClientRect.call(this);
                const st = stage.getBoundingClientRect();
                return new DOMRect(r.x - st.x, r.y - st.y, r.width, r.height);
            };
        }
    }
    // 셀 배율
    const optsFor = name => (name === 'signal' && sizeScale.signal ? { ...OPTS, cellScale: sizeScale.signal } : OPTS);
    function tune(name) {
        const cur = rm.current;
        if (!cur) return;
        const k = sizeScale[name];
        // CSS 배율
        if (k && NATIVE_SCALE.has(name)) {
            cur._ctlBase ??= {};
            cur._siteBase ??= { sylSize: cur._ctlBase.sylSize ?? cur.sylSize, _step: cur._ctlBase._step ?? cur._step };
            cur._ctlBase.sylSize = cur._siteBase.sylSize * k;
            cur._ctlBase._step = cur._siteBase._step * k;
            cur.sylSize = cur._ctlBase.sylSize;
            cur._step = cur._ctlBase._step;
        }
        fixCssOrigin(cur);
        for (const c of CONTROLS) if (c.id in knobs) applyKnob(cur, c, knobs[c.id]);
        // 글자 배율
        if (k && !NATIVE_SCALE.has(name) && typeof cur.sylSize === 'number') cur.sylSize *= k;
    }

    let tapeInfo = null; // 테이프 위치
    let tapeHold = null; // 끌어 둔 자리
    const tapeAt = max => (tapeHold == null ? max : Math.max(0, Math.min(tapeHold, max)));
    let last = null; // 마지막 배치
    let fit = null; // 스택 배치
    const rect = () => {
        const s = stage.getBoundingClientRect();
        const r = rectEl.getBoundingClientRect();
        // 안쪽 여백
        const p = pad[want] || {};
        const pr = p.r || 0;
        const py = p.y || 0;
        const pl = p.l || 0; // 왼쪽 확장
        return { x: r.left - s.left - pl, y: r.top - s.top + py, w: r.width - pr + pl, h: r.height - 2 * py };
    };
    function draw(n) {
        if (!rm.current) return;
        tapeInfo = null;
        const r = rect();
        rm.current.setRect?.(r);
        if (stack) {
            // 세로 스크롤
            rm.current.setScrollAxis?.('y');
            const st = layoutFor(rm, prefix(items, n), innerWidth, innerHeight, 0, r, { line: false, stack: true });
            // 줄 수
            const ys = st.positions.map(p => p[1] * innerHeight).sort((a, b) => a - b);
            let rows = ys.length ? 1 : 0;
            const gap = (st.lineH || st.sylSize || 40) * 0.5;
            for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] > gap) rows++;
            // 오른쪽 끝
            const right = st.positions.length ? Math.max(...st.positions.map(p => p[0] * innerWidth)) : 0;
            let xShift = 0; // 관람객 말
            let left = 0;
            if (rightAlign && st.positions.length) {
                const xs = st.positions.map(p => p[0] * innerWidth);
                const e = (st.sylSize ?? 60) * 1.5; // 글자 반폭
                xShift = r.x + r.w - e - Math.max(...xs);
                left = Math.min(...xs) + xShift;
            }
            fit = st.lines || st.top != null ? { rect: r, right: right + xShift, left, lines: st.lines, rows, lineH: st.lineH, extent: rightAlign ? (st.sylSize ?? 60) * 1.5 : st.extent, top: st.top } : null;
            if (!st.sylItems.length) return;
            let pos = xShift ? st.positions.map(([u, v]) => [u + xShift / innerWidth, v]) : st.positions;
            if (rm.current.scrollTo) {
                rm.current.scrollTo(st.scrollY ?? 0);
                const shift = (rm.current.scrollBase ?? 0) / innerHeight;
                pos = pos.map(([u, v]) => [u, v - shift]);
            }
            last = { sylItems: st.sylItems, positions: pos, sylSize: st.sylSize, heights: st.heights }; // 음절 네모
            dispatchToReceiver(rm, st.sylItems, pos, st.sylSize, st.widths, st.heights, st.glyphScale);
            return;
        }
        if (tape && !wrap && rm.current.scrollTo && !rm.current.glyphExtent && rm.name !== 'sora') {
            rm.current.setScrollAxis?.('x');
            const st = tapeLayoutPlain(rm, prefix(items, n), r, r, items);
            if (!st.sylItems.length) return;
            const at = tapeAt(st.scrollX ?? 0);
            rm.current.scrollTo(at);
            tapeInfo = { scroll: at, view: r.w, max: st.scrollX ?? 0 };
            // 스크롤 위치
            const cur = rm.current;
            if (typeof cur._slide === 'number' && cur._slide > TAPE_SLIDE_MAX) {
                cur._slide = TAPE_SLIDE_MAX;
                cur._applySlide?.();
            }
            const shift = (rm.current.scrollBase ?? 0) / innerWidth;
            last = { sylItems: st.sylItems, positions: st.positions, sylSize: st.sylSize, heights: st.heights, tape: true };
            dispatchToReceiver(rm, st.sylItems, st.positions.map(([u, v]) => [u - shift, v]), st.sylSize, st.widths, st.heights, 1);
            return;
        }
        if (tape && !wrap && rm.current.scrollTo && rm.current.glyphExtent) {
            // 가로 테이프
            rm.current.setScrollAxis?.('x');
            const st = layoutFor(rm, prefix(items, n), innerWidth, innerHeight, 0, r, { line: true });
            if (!st.sylItems.length) return;
            // 가운데 시작
            const full = layoutFor(rm, items, innerWidth, innerHeight, 0, r, { line: true });
            const fe = (rm.current.glyphExtent ?? 0.5) * full.sylSize;
            const fx = full.positions.map(p => p[0] * innerWidth);
            const fl = Math.min(...fx) - fe;
            const fw = Math.max(...fx) + fe - fl;
            const cx = fx.length && fw <= r.w ? r.x + (r.w - fw) / 2 - fl : 0;
            st.positions = st.positions.map(([u, v]) => [u + cx / innerWidth, v]);
            const at = tapeAt(st.scrollX ?? 0);
            rm.current.scrollTo(at);
            tapeInfo = { scroll: at, view: r.w, max: st.scrollX ?? 0 };
            const shift = (rm.current.scrollBase ?? 0) / innerWidth;
            last = { sylItems: st.sylItems, positions: st.positions, sylSize: st.sylSize, heights: st.heights, tape: true }; // 테이프 좌표
            dispatchToReceiver(rm, st.sylItems, st.positions.map(([u, v]) => [u - shift, v]), st.sylSize, st.widths, st.heights, st.glyphScale);
            return;
        }
        // 편지
        let full = layoutFor(rm, items, innerWidth, innerHeight, 0, r, { line: false });
        if (wrap) full = fitWrap(full, r);
        const cut = a => a && a.slice(0, n);
        const sylItems = cut(full.sylItems);
        last = { sylItems, positions: cut(full.positions), sylSize: full.sylSize, heights: cut(full.heights) };
        if (sylItems.length) dispatchToReceiver(rm, sylItems, cut(full.positions), full.sylSize, cut(full.widths), cut(full.heights), full.glyphScale);
    }
    // 써 보기 크기
    function fitWrap(full, r) {
        const cur = rm.current;
        tune(want);
        if (typeof cur?.sylSize !== 'number' || cur.glyphExtent) return full; // mycelium 크기
        const H = innerHeight;
        const bottom = st => {
            let b = -Infinity;
            st.positions.forEach((p, i) => {
                const h = st.heights?.[i] ?? (cur.glyphExtent ?? 0.6) * 2 * st.sylSize;
                b = Math.max(b, p[1] * H + h / 2);
            });
            return b;
        };
        for (let k = 0; k < 8 && full.positions.length && bottom(full) > r.y + r.h; k++) {
            cur.sylSize *= 0.85;
            full = layoutFor(rm, items, innerWidth, innerHeight, 0, r, { line: false });
        }
        return full;
    }
    function reveal() {
        clearInterval(timer);
        shown = 0;
        timer = setInterval(() => {
            draw(++shown);
            if (onSyllable && !rm.current?.emitsSyllableStart) {
                const syl = items.filter(it => !it.isSpace)[shown - 1];
                if (syl) onSyllable(syl, rm.name);
            }
            if (shown >= total) clearInterval(timer);
        }, revealMs);
    }

    return {
        // 진행률
        get padNow() {
            return pad[want] || {};
        },
        // 테이프 스크롤
        get tape() {
            return tapeInfo && { ...tapeInfo, content: tapeInfo.view + tapeInfo.max };
        },
        setTapeScroll(x) {
            tapeHold = x;
            if (shown) draw(shown);
        },
        get progress() {
            return { shown, total, fit };
        },
        setRectEl(el) {
            rectEl = el;
        },
        get name() {
            return want;
        },
        async show(name, text) {
            const t = ++token;
            want = name;
            clearInterval(timer);
            last = null;
            const all = decomposeSyllables(text);
            tapeHold = null;
            items = prefix(all, MAX_SYL);
            total = items.filter(it => !it.isSpace).length;
            if (rm.name !== name) {
                chain = chain.then(() => t === token && rm.name !== name && rm.setReceiver(name, optsFor(name))).catch(e => console.warn('[live]', e));
                await chain;
                if (t !== token) return;
            } else {
                rm.current?.clearAccum?.();
            }
            // 글자 배율
            tune(name);
            nextSeed(); // 새 시드
            reveal();
        },
        // 써 보기
        async write(name, text) {
            const t = ++token;
            want = name;
            clearInterval(timer);
            if (rm.name !== name) {
                chain = chain.then(() => t === token && rm.name !== name && rm.setReceiver(name, optsFor(name))).catch(e => console.warn('[live]', e));
                await chain;
                if (t !== token) return;
                tune(name);
            }
            const before = rm.name === name ? total : 0;
            items = prefix(decomposeSyllables(text), MAX_SYL);
            total = shown = items.filter(it => !it.isSpace).length;
            // 써 보기 소리
            if (onSyllable && total > before && !rm.current?.emitsSyllableStart) onSyllable(items.filter(it => !it.isSpace)[total - 1], name);
            tapeHold = null;
            if (!total) {
                tapeInfo = null;
                rm.current?.clearAccum?.();
                last = null;
                return;
            }
            draw(shown);
        },
        // 써 보기 토글
        setWrap(on) {
            wrap = !!on;
            rm.current?.scrollTo?.(0);
            rm.current?.clearAccum?.();
            last = null;
        },
        // 슬라이더
        setKnob(id, v) {
            if (!(id in knobs)) return 1;
            knobs[id] = v;
            tune(want);
            if (shown) draw(shown);
            const c = CONTROLS.find(x => x.id === id);
            return knobToMult(c, v, rm.current?.knobRange?.[id]);
        },
        // 음절 네모
        tags() {
            const cur = rm.current;
            if (!cur || !last || !last.sylItems.length) return [];
            const W = innerWidth;
            const H = innerHeight;
            const anchors = cur.wordAnchors?.();
            if (anchors)
                return anchors.map(a => ({
                    ch: last.sylItems.filter(it => it.wordId === a.wordId).map(composeChar).join(''),
                    // 수신자 음절 네모
                    types: last.sylItems.filter(it => it.wordId === a.wordId).map(it => getPatternType(it.jung, it.jong)),
                    x: a.x,
                    y: a.y + a.r * SORA_TAG_Y,
                }));
            const half = (cur.glyphExtent ?? 0.5) * last.sylSize;
            const signal = rm.name === 'signal';
            return last.sylItems.map((it, i) => {
                const drop = cur.sylDrop?.(i);
                const below =
                    drop != null ? drop + TAG_DROP_GAP : signal ? half * TAG_Y + Math.max(0, (last.heights?.[i] ?? 0) - last.sylSize) * SIGNAL_TAG_GROW : half * TAG_Y;
                const p = last.positions[i] ?? [0, 0];
                return { ch: composeChar(it), types: [getPatternType(it.jung, it.jong)], x: p[0] * W - (last.tape ? cur.shownScrollBase ?? cur.scrollBase ?? 0 : 0), y: p[1] * H + below };
            });
        },
        redraw() {
            if (shown) draw(shown);
        },
        // 끊기
        halt() {
            token++;
            clearInterval(timer);
            total = shown;
        },
        // 완료 여부
        get finished() {
            return total > 0 && shown >= total && !!rm.current?.isIdle?.();
        },
        get receiver() {
            return rm.current;
        },
        dispose() {
            token++;
            want = null;
            clearInterval(timer);
            rm.dispose();
            try {
                stage.querySelector('.rcv-canvas')?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
            } catch {
                // 해제 실패
            }
        },
    };
}
