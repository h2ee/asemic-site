// 자모 궤적

const F1_LO = 250,
    F1_HI = 900;
const F2_LO = 580,
    F2_HI = 2600;

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

// 종성 엔트리
export function jongEntry(JAMO, jong) {
    if (!jong) return null;
    const e = JAMO[jong + '_jong'];
    if (!e) return null;
    if (e.pos) return e;
    if (e.cluster_front) return JAMO[e.cluster_front + '_jong'] ?? null;
    return null;
}

// 곡률 설계
const ARC_MIN = 2.2; // 이동 거리
const ARC_MAX = 5.0; // F1 최대
const MEANDER_AMP = [1.25, 2.1]; // 사행 진폭
const MEANDER_N = [2.5, 5.0]; // 사행 파장
const DC_TURNS = [0.1, 0.35]; // 전체 curl
const AC_TURN = 3.5; // 질감 회전량
const STEPS = 420; // 스텝 수

const lerp = (a, b, t) => a + (b - a) * t;

const bell = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

// 곡률 프로그램
function curvatureProgram(JAMO, syl) {
    const choE = JAMO[syl.cho]?.cho;
    const jungE = JAMO[syl.jung];
    if (!choE?.pos || !jungE?.pos) return null;

    const [choX, choY, choZ] = choE.pos;
    const [f1, f2] = jungE.pos;
    const f1n = clamp01((f1 - F1_LO) / (F1_HI - F1_LO));
    const f2n = clamp01((f2 - F2_LO) / (F2_HI - F2_LO));
    const yang = jungE.yang ? 1 : -1;
    const diph = jungE.diphthong ? 1 : 0;

    const jE = jongEntry(JAMO, syl.jong);
    const jongY = jE?.pos?.[1] ?? 0.5;
    const jongZ = jE?.pos?.[2] ?? 0.33;

    const L = ARC_MIN + f1n * (ARC_MAX - ARC_MIN); // 획 길이
    const mAmp = lerp(MEANDER_AMP[0], MEANDER_AMP[1], choZ); // 사행 깊이
    const mN = lerp(MEANDER_N[0], MEANDER_N[1], f2n); // 사행 파장
    const dcTurns = lerp(DC_TURNS[0], DC_TURNS[1], f1n); // 전체 curl
    const N = STEPS;
    const ds = L / N;
    const kDC = (dcTurns * Math.PI * 2) / L; // DC 곡률
    // 사행
    const kMeanderGain = (mAmp * 2 * Math.PI * mN) / L;

    // 곡률 프로파일
    const shape = new Float64Array(N);
    for (let i = 0; i < N; i++) {
        const s = i / (N - 1);
        const imp = bell(s, 0.34, 0.045) - bell(s, 0.68, 0.045); // 파열
        const jit = Math.sin(s * Math.PI * 2 * 11) * 0.8; // 마찰
        const arc = 1.0; // 비음
        const wav = Math.sin(s * Math.PI * 2 * 2.2); // 유음
        shape[i] =
            bell(choY, 0.0, 0.3) * imp +
            bell(choY, 0.5, 0.22) * jit +
            bell(choY, 0.78, 0.26) * arc +
            bell(choY, 1.0, 0.22) * wav;
    }
    // 회전량 정규화
    let absSum = 0;
    for (let i = 0; i < N; i++) absSum += Math.abs(shape[i]);
    const normAC = absSum > 1e-9 ? AC_TURN / (absSum * ds) : 0;

    return {
        N,
        ds,
        theta0: -Math.PI * 0.15 + (choX - 0.5) * Math.PI * 0.7, // 출발 방향
        // 스텝 곡률
        k(i) {
            const s = i / (N - 1);
            // 이중모음 위상
            const phase = diph && s > 0.5 ? Math.PI : 0;
            const meander = kMeanderGain * Math.cos(2 * Math.PI * mN * s + phase);
            let k = (kDC + meander) * yang + shape[i] * normAC;
            if (jE && s > 0.85) {
                // 종성
                const t = (s - 0.85) / 0.15;
                k += (jongY >= 0.5 ? 1 : -1) * (6 + jongZ * 18) * Math.sin(t * Math.PI);
            }
            return k;
        },
        // 스텝 길이
        step(i) {
            return ds * (1 + choZ * 0.35 * Math.sin(i * 2.399));
        },
    };
}

// 걷기
function walkProgram(prog, theta) {
    let x = 0,
        y = 0;
    const pts = [{ x, y }];
    for (let i = 0; i < prog.N; i++) {
        theta += prog.k(i) * prog.ds;
        const st = prog.step(i);
        x += Math.cos(theta) * st;
        y += Math.sin(theta) * st;
        pts.push({ x, y });
    }
    return { pts, theta };
}

// 솎아내기
function decimate(pts, stepPx, keptIdx = null) {
    const out = [];
    let last = null;
    for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= stepPx) {
            out.push(p);
            keptIdx?.push(i);
            last = p;
        }
    }
    // 끝점 유지
    return out;
}

const JOIN_STEER = 0.35; // 초성 방향 추종
// 가로 당기기
const LINE_PULL = 1.0;
// 전진 하한
const NET_FLOOR = 0.4;

const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));

// 음절 배열
export function jamoWordTrail(JAMO, syls, ax, ay, advancePx, stepPx = 5, meta = null, stretchX = 1) {
    let theta = null;
    let penX = 0,
        penY = 0; // 걷기 단위
    const walk = [{ x: 0, y: 0 }];
    const starts = [];

    for (const syl of syls) {
        const prog = curvatureProgram(JAMO, syl);
        if (!prog) continue;
        starts.push({ walkIdx: walk.length - 1, syl });

        // 방향 이어받기
        theta = theta === null ? prog.theta0 : theta + wrapPi(prog.theta0 - theta) * JOIN_STEER;

        const { pts, theta: endTheta } = walkProgram(prog, theta);
        theta = endTheta;

        // 전진 정규화
        const end = pts[pts.length - 1];
        const netLen = Math.hypot(end.x, end.y);
        if (netLen < 1e-6) continue;
        let minX = Infinity,
            maxX = -Infinity,
            minY = Infinity,
            maxY = -Infinity;
        for (const p of pts) {
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
        }
        const netDir = Math.atan2(end.y, end.x);
        const rot = -wrapPi(netDir) * LINE_PULL;
        const cs = Math.cos(rot),
            sn = Math.sin(rot),
            sc = 1 / Math.max(netLen, Math.max(maxX - minX, maxY - minY) * NET_FLOOR);

        for (let i = 1; i < pts.length; i++) {
            const px = pts[i].x * sc,
                py = pts[i].y * sc;
            walk.push({ x: penX + (px * cs - py * sn), y: penY + (px * sn + py * cs) });
        }
        const last = walk[walk.length - 1];
        penX = last.x;
        penY = last.y;
        theta += rot; // 방향 보정
    }

    if (walk.length < 2) {
        if (meta) meta.starts = [];
        return [];
    }
    // px 변환
    const kept = [];
    const out = decimate(
        walk.map(p => ({ x: ax + p.x * advancePx * stretchX, y: ay + p.y * advancePx })),
        stepPx,
        kept,
    );
    if (meta) {
        // 호길이 누적
        const cum = [0];
        for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + Math.hypot(out[i].x - out[i - 1].x, out[i].y - out[i - 1].y));
        let m = 0;
        meta.starts = starts.map(({ walkIdx, syl }) => {
            while (m < kept.length - 1 && kept[m] < walkIdx) m++;
            return { px0: cum[m], syl };
        });
    }
    return out;
}
