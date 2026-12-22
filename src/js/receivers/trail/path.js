// 경로 생성

export const TWO_PI = Math.PI * 2;

// 시드 난수

// PRNG
export function makeRng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// 해시 시드
export function hashSeed(...parts) {
    let h = 2166136261 >>> 0;
    for (const part of parts) {
        const s = String(part);
        for (let i = 0; i < s.length; i++) {
            h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
        }
        h = Math.imul(h ^ 0x2c, 16777619) >>> 0; // 구분자
    }
    return h >>> 0;
}

// 스트림에서 [a,b) 뽑기
const rnd = (rng, a, b) => a + rng() * (b - a);

// 1D 노이즈
export function makeNoise(seed = 1) {
    const h = i => {
        const x = Math.sin((i + seed) * 127.1) * 43758.5453;
        return x - Math.floor(x);
    };
    return x => {
        const i = Math.floor(x);
        const f = x - i;
        const u = f * f * (3 - 2 * f);
        return h(i) * (1 - u) + h(i + 1) * u;
    };
}

// 폴리라인 유틸

// 등간격 리샘플
export function resample(pts, spacing) {
    if (pts.length < 2) return pts.map(p => ({ x: p.x, y: p.y }));
    const out = [{ x: pts[0].x, y: pts[0].y }];
    let prev = out[0],
        acc = 0;
    for (let i = 1; i < pts.length; i++) {
        let cx = pts[i].x,
            cy = pts[i].y,
            d = Math.hypot(cx - prev.x, cy - prev.y);
        while (acc + d >= spacing) {
            const t = (spacing - acc) / d;
            prev = { x: prev.x + (cx - prev.x) * t, y: prev.y + (cy - prev.y) * t };
            out.push(prev);
            d = Math.hypot(cx - prev.x, cy - prev.y);
            acc = 0;
        }
        acc += d;
        prev = { x: cx, y: cy };
    }
    return out;
}

// 이동평균
export function smooth(pts, passes) {
    let p = pts;
    for (let k = 0; k < passes; k++) {
        if (p.length < 3) break;
        const out = [p[0]];
        for (let i = 1; i < p.length - 1; i++)
            out.push({
                x: (p[i - 1].x + p[i].x + p[i + 1].x) / 3,
                y: (p[i - 1].y + p[i].y + p[i + 1].y) / 3,
            });
        out.push(p[p.length - 1]);
        p = out;
    }
    return p;
}

// 스무딩 패스 수
const passesFor = (px, spacing) => Math.max(0, Math.round(px / spacing));

// 접선·법선
export function computeFrames(p) {
    for (let i = 0; i < p.length; i++) {
        const a = p[Math.max(0, i - 1)];
        const b = p[Math.min(p.length - 1, i + 1)];
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        p[i].angle = ang;
        p[i].nx = Math.cos(ang + Math.PI / 2);
        p[i].ny = Math.sin(ang + Math.PI / 2);
    }
    return p;
}

// 경로 샘플
export function sample(s, poly) {
    if (!poly || poly.length === 0) return null;
    if (poly.length === 1) return { ...poly[0] };
    s = Math.max(0, Math.min(poly.length - 1, s));
    const i = Math.floor(s),
        f = s - i;
    const a = poly[i],
        b = poly[Math.min(poly.length - 1, i + 1)];
    let da = b.angle - a.angle;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    const ang = a.angle + da * f;
    return {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        angle: ang,
        nx: Math.cos(ang + Math.PI / 2),
        ny: Math.sin(ang + Math.PI / 2),
    };
}

// 구간 계획

export function defaultPlan(seed) {
    return [{ px0: 0, seed }];
}

function segIndexAt(plan, px) {
    let j = 0;
    while (j + 1 < plan.length && plan[j + 1].px0 <= px) j++;
    return j;
}

const smooth01 = t => t * t * (3 - 2 * t);

// 구간 함수
function blendSeg(plan, px, blend, f) {
    const j = segIndexAt(plan, px);
    const local = px - plan[j].px0;
    const v = f(j, local);
    if (j > 0 && blend > 0 && local < blend) {
        const vp = f(j - 1, px - plan[j - 1].px0);
        return vp + (v - vp) * smooth01(local / blend);
    }
    return v;
}

// 구간 범위
const segLimit = (plan, j, headPx) => Math.min(j + 1 < plan.length ? plan[j + 1].px0 : Infinity, headPx);

// 노이즈 시드
const smallSeed = seed => (seed >>> 0) % 9973;

// 격자 해시
function hash1(seed, k) {
    const x = Math.sin(k * 12.9898 + smallSeed(seed) * 78.233) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
}

// 획

// 획 시드
export function createStroke(CFG, id, birth, seed = 0, plan = null) {
    const [lo, hi] = CFG.companions;
    const nc = lo + Math.floor(makeRng(hashSeed(seed, 'comp'))() * (hi - lo + 1));
    return {
        id,
        birth, // 시간 단위
        seed,
        plan: plan?.length ? plan : defaultPlan(seed),
        nc,
        raw: [], // 원본 포인터 좌표
        spine: null, // 리샘플+스무딩된 실선
        spineInk: null, // 효과 실선
        compPolys: [], // 동반 곡선
        compPlan: null, // 동반 곡선 계획
        decor: [],
        orbs: [],
        segCache: null, // 구간 캐시
    };
}

export function pushPoint(stroke, CFG, x, y) {
    const last = stroke.raw[stroke.raw.length - 1];
    if (last && Math.hypot(x - last.x, y - last.y) < CFG.minDist) return false;
    if (stroke.raw.length >= CFG.maxRaw) return false; // shift 없음
    stroke.raw.push({ x, y });
    return true;
}

export function buildSpine(rawPts, CFG) {
    const rs = resample(rawPts, CFG.spacing);
    return computeFrames(smooth(rs, passesFor(CFG.spineSmooth, CFG.spacing)));
}

// 구간 동반 곡선
function segComps(seg, nc, CFG) {
    const rng = makeRng(hashSeed(seg.seed, 'comp'));
    rng(); // 곡선 개수
    const out = [];
    for (let i = 0; i < nc; i++) {
        out.push({
            amp: rnd(rng, CFG.wanderAmp[0], CFG.wanderAmp[1]),
            wanderLen: rnd(rng, CFG.wanderLen[0], CFG.wanderLen[1]),
            weaveAmp: rnd(rng, CFG.weaveAmp[0], CFG.weaveAmp[1]),
            weaveLen: rnd(rng, CFG.weaveLen[0], CFG.weaveLen[1]),
            weavePhase: rnd(rng, 0, TWO_PI),
            nz: makeNoise(rnd(rng, 0, 999)),
            swirly: rng() >= CFG.noSwirlChance,
        });
    }
    return out;
}

// 루프 이벤트
function planEvents(stroke, i, headPx, CFG) {
    const { plan } = stroke;
    const events = [];
    for (let j = 0; j < plan.length && events.length < CFG.maxSwirls; j++) {
        if (!stroke.segCache.comps[j][i].swirly) continue;
        const rng = makeRng(hashSeed(plan[j].seed, 'event', i));
        const limit = segLimit(plan, j, headPx);
        let cursor = plan[j].px0;
        let gap = rnd(rng, CFG.eventGap[0], CFG.eventGap[1]);
        while (events.length < CFG.maxSwirls && cursor + gap <= limit) {
            cursor += gap;
            gap = rnd(rng, CFG.eventGap[0], CFG.eventGap[1]);
            if (rng() > CFG.eventProb) continue;
            const span = rnd(rng, CFG.swirlSpan[0], CFG.swirlSpan[1]);
            events.push({
                // 루프 위치
                c: cursor + span + rnd(rng, 0, CFG.spacing * 6),
                span,
                R: rnd(rng, CFG.swirlRadius[0], CFG.swirlRadius[1]),
                turns: rnd(rng, CFG.swirlTurns[0], CFG.swirlTurns[1]),
                dir: rng() < 0.5 ? 1 : -1,
                phase: rnd(rng, 0, TWO_PI),
            });
        }
    }
    return events;
}

// 장식 사각형
function planDecor(stroke, headPx, CFG) {
    if (!CFG.decor) return [];
    const { plan } = stroke;
    const out = [];
    for (let j = 0; j < plan.length; j++) {
        const rng = makeRng(hashSeed(plan[j].seed, 'decor'));
        const limit = segLimit(plan, j, headPx);
        let cursor = plan[j].px0;
        let gap = rnd(rng, CFG.decorGap[0], CFG.decorGap[1]);
        while (cursor + gap <= limit) {
            cursor += gap;
            gap = rnd(rng, CFG.decorGap[0], CFG.decorGap[1]);
            out.push({
                px: cursor, // 호 위치
                off: rnd(rng, -CFG.decorSpread, CFG.decorSpread), // 법선 방향 오프셋
                jx: rnd(rng, -4, 4),
                jy: rnd(rng, -4, 4),
                r: rnd(rng, CFG.decorRadius[0], CFG.decorRadius[1]),
                x: 0,
                y: 0,
            });
        }
    }
    return out;
}

// 오브
function planOrbs(stroke, headPx, CFG) {
    const O = CFG.orb;
    if (!O?.on) return [];
    const { plan } = stroke;
    const out = [];
    for (let j = 0; j < plan.length; j++) {
        const limit = segLimit(plan, j, headPx);
        if (Array.isArray(plan[j].orbs)) {
            // 지정 배치
            plan[j].orbs.forEach((o, k) => {
                const px = plan[j].px0 + o.at;
                if (px > limit) return;
                out.push({ px, off: o.off ?? 0, r: o.r, fill: o.fill, auto: !!o.auto, rays: o.rays, width: o.width, spikes: o.spikes, seed: hashSeed(plan[j].seed, 'orb', k), x: 0, y: 0 });
            });
            continue;
        }
        const rng = makeRng(hashSeed(plan[j].seed, 'orb'));
        let cursor = plan[j].px0;
        let gap = rnd(rng, O.gap[0], O.gap[1]);
        let k = 0;
        while (cursor + gap <= limit) {
            cursor += gap;
            gap = rnd(rng, O.gap[0], O.gap[1]);
            const keep = rng() <= O.prob;
            const orb = {
                px: cursor,
                off: rnd(rng, -O.spread, O.spread),
                r: rnd(rng, O.radius[0], O.radius[1]),
                seed: hashSeed(plan[j].seed, 'orb', k++),
                x: 0,
                y: 0,
            };
            if (keep) out.push(orb);
        }
    }
    return out;
}

// 오브 위치
function resolveOnSpine(items, spine, CFG) {
    const lenPx = (spine.length - 1) * CFG.spacing;
    for (const d of items) {
        const p = sample(Math.min(d.px, lenPx) / CFG.spacing, spine);
        if (!p) continue;
        d.x = p.x + p.nx * d.off + (d.jx ?? 0);
        d.y = p.y + p.ny * d.off + (d.jy ?? 0);
        d.ang = p.angle; // 진행 방향
    }
}

// 자동 오브
const SETTLE_AHEAD = 40;
function settleSide(items, spine, CFG) {
    for (const d of items) {
        if (!d.auto || !d.off) continue;
        const p = sample(Math.min(d.px, (spine.length - 1) * CFG.spacing) / CFG.spacing, spine);
        if (!p) continue;
        const R = Math.abs(d.off) + d.r;
        const R2 = R * R;
        const n = Math.min(spine.length, Math.floor((d.px + SETTLE_AHEAD) / CFG.spacing) + 1);
        const crowd = sgn => {
            const cx = p.x + p.nx * d.off * sgn,
                cy = p.y + p.ny * d.off * sgn;
            let c = 0;
            for (let i = 0; i < n; i++) {
                const dx = spine[i].x - cx,
                    dy = spine[i].y - cy;
                if (dx * dx + dy * dy < R2) c++;
            }
            return c;
        };
        if (crowd(-1) < crowd(1)) {
            d.off = -d.off;
            d.x = p.x + p.nx * d.off + (d.jx ?? 0);
            d.y = p.y + p.ny * d.off + (d.jy ?? 0);
        }
    }
}

// 선 효과
function fxOffset(stroke, px, CFG) {
    const F = CFG.spineFx;
    const { plan } = stroke;
    let d = 0;
    const R = F.roughen;
    if (R?.on && R.size) {
        d += blendSeg(plan, px, CFG.segBlend, (j, local) => {
            const u = local / R.gap;
            const k = Math.floor(u);
            const t = u - k;
            const a = hash1(plan[j].seed, k),
                b = hash1(plan[j].seed, k + 1);
            const w = R.mode === 'corner' ? t : (1 - Math.cos(t * Math.PI)) * 0.5;
            return (a + (b - a) * w) * R.size;
        });
    }
    const P = F.puckerBloat;
    if (P?.on && P.amount) {
        d += blendSeg(plan, px, CFG.segBlend, (j, local) => {
            const t = (local / P.gap) % 1;
            const s = Math.sin(t * Math.PI);
            return P.amount > 0 ? P.amount * s : -P.amount * (1 - s) * (1 - s);
        });
    }
    return d;
}

function applySpineFx(stroke, spine, CFG) {
    const F = CFG.spineFx;
    if (!F || !(F.roughen?.on || F.puckerBloat?.on)) return null;
    const sp = CFG.spacing;
    const out = spine.map((p, i) => {
        const d = fxOffset(stroke, i * sp, CFG);
        return { x: p.x + p.nx * d, y: p.y + p.ny * d };
    });
    return computeFrames(out);
}

// 도달 거리 변화
export function reachAt(stroke, which, px, CFG) {
    const r = CFG.goo.reach;
    if (!Array.isArray(r)) return r;
    const plan = which === 'comp' && stroke.compPlan ? stroke.compPlan : stroke.plan;
    const nz = stroke.segCache?.reachNz;
    if (!nz) return (r[0] + r[1]) * 0.5;
    return blendSeg(plan, px, CFG.segBlend, (j, local) => r[0] + (r[1] - r[0]) * nz[j](local / CFG.goo.reachLen));
}

// 동반 곡선
function buildCompanion(spine, stroke, i, events, CFG) {
    const sp = CFG.spacing;
    const lenPx = (spine.length - 1) * sp;
    const endPx = lenPx - CFG.headLag; // 끝 위치
    if (endPx < CFG.compStep * 4) return [];

    // 기준 경로
    const sm = smooth(
        spine.map(p => ({ x: p.x, y: p.y })),
        passesFor(CFG.compBaseSmooth, sp),
    );
    // px 변환표
    const cum = [0];
    for (let k = 1; k < sm.length; k++) cum.push(cum[k - 1] + Math.hypot(sm[k].x - sm[k - 1].x, sm[k].y - sm[k - 1].y));
    const toBase = px => {
        const f = Math.max(0, Math.min(sm.length - 1, px / sp));
        const k = Math.floor(f);
        return k >= sm.length - 1 ? cum[sm.length - 1] : cum[k] + (cum[k + 1] - cum[k]) * (f - k);
    };
    const base = computeFrames(resample(sm, sp));
    const baseLenPx = (base.length - 1) * sp;

    const plan = stroke.plan.map(s => ({ px0: toBase(s.px0), seed: s.seed }));
    stroke.compPlan = plan;
    const evs = events.map(e => ({ ...e, c: toBase(e.c) }));
    const comps = stroke.segCache.comps;

    const pts = [];
    const stop = Math.min(endPx, baseLenPx);
    for (let px = 0; px <= stop; px += CFG.compStep) {
        const p = sample(px / sp, base);

        // 드리프트
        const lateral = blendSeg(plan, px, CFG.segBlend, (j, local) => {
            const cc = comps[j][i];
            const u = local / cc.wanderLen;
            const drift = cc.amp * 1.6 * (cc.nz(u) - cc.nz(u + 111.3));
            const weave = cc.weaveAmp * Math.sin((local / cc.weaveLen) * TWO_PI + cc.weavePhase);
            return drift + weave;
        });
        let ox = p.nx * lateral,
            oy = p.ny * lateral;

        // 루프 이벤트
        for (const e of evs) {
            const d = (px - e.c) / e.span;
            if (d <= -1 || d >= 1) continue;
            const env = Math.cos((d * Math.PI) / 2) ** 2; // 포락선
            const ang = e.phase + e.dir * (d + 1) * Math.PI * e.turns;
            ox += Math.cos(ang) * e.R * env;
            oy += Math.sin(ang) * e.R * env;
        }
        pts.push({ x: p.x + ox, y: p.y + oy });
    }
    return smooth(pts, passesFor(CFG.compSmooth, CFG.compStep));
}

// 프레임 갱신
export function growStroke(stroke, CFG) {
    if (stroke.raw.length < 2) {
        stroke.spine = null;
        stroke.spineInk = null;
        stroke.compPolys = [];
        return;
    }
    const spine = buildSpine(stroke.raw, CFG);
    const headPx = (spine.length - 1) * CFG.spacing;

    // 구간 파라미터
    stroke.segCache = {
        comps: stroke.plan.map(seg => segComps(seg, stroke.nc, CFG)),
        reachNz: stroke.plan.map(seg => makeNoise(smallSeed(hashSeed(seg.seed, 'reach')))),
    };

    stroke.decor = planDecor(stroke, headPx, CFG);
    resolveOnSpine(stroke.decor, spine, CFG);
    stroke.orbs = planOrbs(stroke, headPx, CFG);
    resolveOnSpine(stroke.orbs, spine, CFG);
    settleSide(stroke.orbs, spine, CFG);

    stroke.spine = spine;
    stroke.spineInk = applySpineFx(stroke, spine, CFG);
    stroke.compPolys = [];
    for (let i = 0; i < stroke.nc; i++) {
        const poly = buildCompanion(spine, stroke, i, planEvents(stroke, i, headPx, CFG), CFG);
        if (poly.length >= 2) stroke.compPolys.push(poly);
    }
    if (stroke.stretch) applyStretch(stroke);
}

// 가로 늘임
function applyStretch(stroke) {
    const { x0, sx } = stroke.stretch;
    if (sx === 1) return;
    const X = x => x0 + (x - x0) * sx;
    const poly = pts => computeFrames(pts.map(p => ({ x: X(p.x), y: p.y })));
    stroke.spine = poly(stroke.spine);
    if (stroke.spineInk) stroke.spineInk = poly(stroke.spineInk);
    stroke.compPolys = stroke.compPolys.map(pts => pts.map(p => ({ x: X(p.x), y: p.y })));
    for (const d of [...stroke.decor, ...stroke.orbs]) {
        d.x = X(d.x);
        if (d.ang != null) d.ang = Math.atan2(Math.sin(d.ang), Math.cos(d.ang) * sx);
    }
}
