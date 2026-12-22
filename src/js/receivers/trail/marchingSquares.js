// 마칭 스퀘어

const KERNEL_NORM = 1.55; // 커널 정규화

function distToSeg(px, py, ax, ay, bx, by) {
    const pax = px - ax,
        pay = py - ay,
        bax = bx - ax,
        bay = by - ay;
    const bb = bax * bax + bay * bay;
    const h = bb > 1e-9 ? Math.max(0, Math.min(1, (pax * bax + pay * bay) / bb)) : 0;
    const dx = pax - bax * h,
        dy = pay - bay * h;
    return Math.sqrt(dx * dx + dy * dy);
}

// 밀도 상한
function capComp(c, cap) {
    if (!(cap > 0)) return c;
    const r = c / cap;
    return c / Math.pow(1 + r * r * r * r, 0.25);
}

// 밀도 샘플러
function makeDensity(segs, reach, compCap, x0, y0, x1, y1) {
    // 공간 해시
    const bw = Math.max(1, Math.ceil((x1 - x0) / reach));
    const bh = Math.max(1, Math.ceil((y1 - y0) / reach));
    const buckets = Array.from({ length: bw * bh }, () => []);
    const bi = (gx, gy) => gy * bw + gx;
    for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const pad = reach + (s.r ?? 0);
        const gx0 = Math.max(0, Math.floor((Math.min(s.ax, s.bx) - pad - x0) / reach));
        const gx1 = Math.min(bw - 1, Math.floor((Math.max(s.ax, s.bx) + pad - x0) / reach));
        const gy0 = Math.max(0, Math.floor((Math.min(s.ay, s.by) - pad - y0) / reach));
        const gy1 = Math.min(bh - 1, Math.floor((Math.max(s.ay, s.by) + pad - y0) / reach));
        for (let gy = gy0; gy <= gy1; gy++)
            for (let gx = gx0; gx <= gx1; gx++) buckets[bi(gx, gy)].push(i);
    }
    return (px, py) => {
        const gx = Math.max(0, Math.min(bw - 1, Math.floor((px - x0) / reach)));
        const gy = Math.max(0, Math.min(bh - 1, Math.floor((py - y0) / reach)));
        let sum = 0,
            comp = 0;
        for (const si of buckets[bi(gx, gy)]) {
            const s = segs[si];
            let d = distToSeg(px, py, s.ax, s.ay, s.bx, s.by);
            if (s.r) {
                d = Math.max(0, d - s.r);
                if (d >= reach) continue;
                const q = 1 - d / reach;
                sum += q * q * q * s.w;
                continue;
            }
            if (d >= reach) continue;
            const q = 1 - d / reach;
            const len = Math.hypot(s.bx - s.ax, s.by - s.ay);
            const k = q * q * q * ((KERNEL_NORM * len) / reach);
            if (s.c && compCap > 0) comp += k;
            else sum += k;
        }
        return sum + capComp(comp, compCap);
    };
}

function segBounds(segs, pad) {
    let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;
    for (const s of segs) {
        const r = s.r ?? 0;
        x0 = Math.min(x0, s.ax - r, s.bx - r);
        x1 = Math.max(x1, s.ax + r, s.bx + r);
        y0 = Math.min(y0, s.ay - r, s.by - r);
        y1 = Math.max(y1, s.ay + r, s.by + r);
    }
    return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}

// 픽셀 블록
export function wordCells(segs, { reach = 28, th = 0.5, cell = 10, compCap = 0, ox = 0, oy = 0 } = {}) {
    if (!segs || segs.length === 0) return new Int32Array(0);
    const [x0, y0, x1, y1] = segBounds(segs, reach);
    const density = makeDensity(segs, reach, compCap, x0, y0, x1, y1);
    const gx0 = Math.floor((x0 - ox) / cell),
        gx1 = Math.floor((x1 - ox) / cell),
        gy0 = Math.floor((y0 - oy) / cell),
        gy1 = Math.floor((y1 - oy) / cell);
    if ((gx1 - gx0 + 1) * (gy1 - gy0 + 1) > 4e6) return new Int32Array(0);
    const out = [];
    for (let gy = gy0; gy <= gy1; gy++)
        for (let gx = gx0; gx <= gx1; gx++)
            if (density(ox + (gx + 0.5) * cell, oy + (gy + 0.5) * cell) > th) out.push(gx, gy);
    return new Int32Array(out);
}

// 세그먼트
export function wordOutline(segs, { reach = 28, th = 0.5, cell = 4, compCap = 0 } = {}) {
    const grid = densityGrid(segs, { reach, cell, compCap });
    return grid ? contourGrid(grid, th) : [];
}

// 밀도 샘플러
export function densitySampler(segs, { reach = 28, compCap = 0 } = {}) {
    if (!segs || segs.length === 0) return () => 0;
    const [x0, y0, x1, y1] = segBounds(segs, reach);
    return makeDensity(segs, reach, compCap, x0, y0, x1, y1);
}

// 밀도 격자
export function densityGrid(segs, { reach = 28, cell = 4, compCap = 0, extra = null } = {}) {
    if (!segs || segs.length === 0) return null;
    let [x0, y0, x1, y1] = segBounds(segs, reach);
    if (extra) {
        x0 = Math.min(x0, extra[0]);
        y0 = Math.min(y0, extra[1]);
        x1 = Math.max(x1, extra[2]);
        y1 = Math.max(y1, extra[3]);
    }
    const nx = Math.ceil((x1 - x0) / cell) + 1;
    const ny = Math.ceil((y1 - y0) / cell) + 1;
    if (nx < 2 || ny < 2 || nx * ny > 4e6) return null;

    const f = new Float32Array(nx * ny);
    const density = makeDensity(segs, reach, compCap, x0, y0, x1, y1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f[j * nx + i] = density(x0 + i * cell, y0 + j * cell);
    return { f, x0, y0, nx, ny, cell, reach };
}

// 캡슐 밀도
export function capsuleDensity(caps, reach, px, py) {
    let sum = 0;
    for (const c of caps) {
        const R = c.reach ?? reach;
        const d = Math.max(0, distToSeg(px, py, c.ax, c.ay, c.bx, c.by) - c.r);
        if (d >= R) continue;
        const q = 1 - d / R;
        sum += q * q * q * c.w;
    }
    return sum;
}

// 캡슐 더하기
export function addCapsules(grid, caps) {
    const { f, x0, y0, nx, ny, cell, reach } = grid;
    const out = f.slice();
    if (!caps.length) return { ...grid, f: out };
    let bx0 = Infinity,
        by0 = Infinity,
        bx1 = -Infinity,
        by1 = -Infinity;
    for (const c of caps) {
        const pad = (c.reach ?? reach) + c.r;
        bx0 = Math.min(bx0, c.ax - pad, c.bx - pad);
        by0 = Math.min(by0, c.ay - pad, c.by - pad);
        bx1 = Math.max(bx1, c.ax + pad, c.bx + pad);
        by1 = Math.max(by1, c.ay + pad, c.by + pad);
    }
    const i0 = Math.max(0, Math.floor((bx0 - x0) / cell)),
        i1 = Math.min(nx - 1, Math.ceil((bx1 - x0) / cell)),
        j0 = Math.max(0, Math.floor((by0 - y0) / cell)),
        j1 = Math.min(ny - 1, Math.ceil((by1 - y0) / cell));
    for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) out[j * nx + i] += capsuleDensity(caps, reach, x0 + i * cell, y0 + j * cell);
    return { ...grid, f: out };
}

// 등고선
export function contourGrid({ f, x0, y0, nx, ny, cell }, th) {
    // 마칭 스퀘어
    const at = (i, j) => f[j * nx + i];
    const lerpX = (i, j, i2) => {
        const a = at(i, j),
            b = at(i2, j);
        const t = Math.abs(b - a) < 1e-9 ? 0.5 : (th - a) / (b - a);
        return { x: x0 + (i + (i2 - i) * t) * cell, y: y0 + j * cell };
    };
    const lerpY = (i, j, j2) => {
        const a = at(i, j),
            b = at(i, j2);
        const t = Math.abs(b - a) < 1e-9 ? 0.5 : (th - a) / (b - a);
        return { x: x0 + i * cell, y: y0 + (j + (j2 - j) * t) * cell };
    };

    const out = []; // [{a, b}] 조각들
    for (let j = 0; j < ny - 1; j++) {
        for (let i = 0; i < nx - 1; i++) {
            const tl = at(i, j) > th,
                tr = at(i + 1, j) > th,
                br = at(i + 1, j + 1) > th,
                bl = at(i, j + 1) > th;
            let code = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
            if (code === 0 || code === 15) continue;

            const T = () => lerpX(i, j, i + 1); // 위 모서리
            const B = () => lerpX(i, j + 1, i + 1); // 아래 모서리
            const Lf = () => lerpY(i, j, j + 1); // 왼 모서리
            const R = () => lerpY(i + 1, j, j + 1); // 오른 모서리

            if (code === 5 || code === 10) {
                // 안장점
                const c = (at(i, j) + at(i + 1, j) + at(i + 1, j + 1) + at(i, j + 1)) * 0.25;
                const flip = c > th;
                if ((code === 5) === flip) {
                    out.push({ a: Lf(), b: T() }, { a: B(), b: R() });
                } else {
                    out.push({ a: Lf(), b: B() }, { a: T(), b: R() });
                }
                continue;
            }
            switch (code) {
                case 1: case 14: out.push({ a: Lf(), b: B() }); break;
                case 2: case 13: out.push({ a: B(), b: R() }); break;
                case 3: case 12: out.push({ a: Lf(), b: R() }); break;
                case 4: case 11: out.push({ a: T(), b: R() }); break;
                case 6: case 9:  out.push({ a: T(), b: B() }); break;
                case 7: case 8:  out.push({ a: Lf(), b: T() }); break;
            }
        }
    }

    return stitch(out, cell * 0.5);
}

// 잇기
function stitch(pieces, tol) {
    const key = p => `${Math.round(p.x / tol)},${Math.round(p.y / tol)}`;
    const ends = new Map();
    const add = (k, idx) => {
        if (!ends.has(k)) ends.set(k, []);
        ends.get(k).push(idx);
    };
    pieces.forEach((s, i) => {
        add(key(s.a), i);
        add(key(s.b), i);
    });

    const used = new Uint8Array(pieces.length);
    const polys = [];
    for (let i = 0; i < pieces.length; i++) {
        if (used[i]) continue;
        used[i] = 1;
        const poly = [pieces[i].a, pieces[i].b];
        // 양 끝 붙이기
        for (let dir = 0; dir < 2; dir++) {
            for (;;) {
                const tip = dir === 0 ? poly[poly.length - 1] : poly[0];
                const cand = (ends.get(key(tip)) || []).find(j => !used[j]);
                if (cand === undefined) break;
                used[cand] = 1;
                const s = pieces[cand];
                const near = Math.hypot(s.a.x - tip.x, s.a.y - tip.y) <= Math.hypot(s.b.x - tip.x, s.b.y - tip.y);
                const next = near ? s.b : s.a;
                if (dir === 0) poly.push(next);
                else poly.unshift(next);
            }
        }
        if (poly.length >= 3) polys.push(poly);
    }
    return polys;
}
