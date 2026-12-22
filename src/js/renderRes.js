// 해상도 상한
let _budget = Infinity;

export function setPixelBudget(px) {
    _budget = px > 0 ? px : Infinity;
}

// DPR 상한
export function renderDpr(cap = 2, w = window.innerWidth, h = window.innerHeight) {
    const dpr = Math.min(window.devicePixelRatio || 1, cap);
    if (!isFinite(_budget)) return dpr;
    return Math.min(dpr, Math.max(1, Math.sqrt(_budget / Math.max(1, w * h))));
}
