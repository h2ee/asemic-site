// 한글 인터랙션

const zone = document.querySelector('.w-han');
const BOX_DX = 18; // 상자 위치
const BOX_DY = 22;
const LABEL = { cho: '초성 (자음)', jung: '중성 (모음)', jong: '종성 (자음)' };
const BG = { cho: '#fff586', jung: '#c7eaff', jong: '#ffc7d2' };
const ROT = { cho: -5.75, jung: 5.04, jong: 0 }; // 기울기
const MARK = { cho: '#ffea00', jung: '#3493ff', jong: '#ff001e' }; // 커서 테두리
// 블록 위치
const BLK = [
    { key: 'mono', dx: 236.27, dy: 99, w: 71.19, h: 48, r: 18.83, k: 0.1 }, // 블록 순서
    { key: 'yang', dx: 209.78, dy: 65.51, w: 55, h: 48, r: -4.71, k: 0.16 },
];
const SVGNS = 'http://www.w3.org/2000/svg';
// 십자 커서
function drawMark(svg, color) {
    const dpr = devicePixelRatio || 1;
    const w = Math.max(0.5, 1 / dpr); // 선 굵기
    const c = 16; // 픽셀 맞춤
    const m = c + w / 2; // 선 가운데
    const parts = [];
    if (color) {
        parts.push(
            `<rect x="${c - 2}" y="0" width="${w + 4}" height="33" fill="${color}"/>`,
            `<rect x="0" y="${c - 2}" width="33" height="${w + 4}" fill="${color}"/>`,
            `<circle cx="${m}" cy="${m}" r="7.25" fill="none" stroke="${color}" stroke-width="${w + 4}"/>`,
        );
    }
    parts.push(
        `<rect x="${c}" y="2" width="${w}" height="29" fill="#000"/>`,
        `<rect x="2" y="${c}" width="29" height="${w}" fill="#000"/>`,
        `<circle cx="${m}" cy="${m}" r="7.25" fill="none" stroke="#000" stroke-width="${w}"/>`,
    );
    svg.innerHTML = parts.join('');
    svg.dataset.m = m;
}

if (zone) {
    const wEl = zone.closest('.w');
    const layer = document.createElement('div'); // 레이어
    layer.className = 'w-dlayer';
    layer.setAttribute('aria-hidden', 'true');
    // 그리는 순서
    const blks = BLK.map(b => {
        const el = document.createElement('div');
        el.className = 'w-dblk';
        el.style.cssText = `width: calc(${b.w} * var(--u)); height: calc(${b.h} * var(--u))`;
        layer.appendChild(el);
        return { ...b, el, x: 0, y: 0 };
    });
    for (const b of blks) {
        b.tx = document.createElement('div');
        b.tx.className = 'w-dblk w-dblk-t';
        b.tx.style.cssText = b.el.style.cssText;
        layer.appendChild(b.tx);
    }
    const box = document.createElement('p');
    box.className = 'w-dbox';
    box.innerHTML = '<b></b><span></span>';
    layer.appendChild(box);
    const cur = document.createElementNS(SVGNS, 'svg');
    cur.setAttribute('class', 'w-dcur');
    cur.setAttribute('viewBox', '0 0 33 33');
    layer.appendChild(cur);
    document.body.appendChild(layer);

    let u = 1;
    const setU = () => {
        u = (wEl?.clientWidth ?? innerWidth) / 1885;
        layer.style.setProperty('--u', `${u}px`);
    };
    setU();
    addEventListener('resize', setU);

    let mx = 0;
    let my = 0;
    let inZone = false;
    let hot = null; // 마우스가 올라간 자모
    let raf = 0;
    let blkOn = false;

    let curKey = null;
    const setCursor = role => {
        const key = `${role ?? ''}@${devicePixelRatio}`;
        if (key === curKey) return;
        curKey = key;
        drawMark(cur, MARK[role]);
    };
    setCursor(null);
    const snap = v => Math.round(v * devicePixelRatio) / devicePixelRatio;

    function place() {
        const m = +cur.dataset.m; // 커서 위치
        cur.style.transform = `translate(${snap(mx - m)}px, ${snap(my - m)}px)`;
        box.style.transform = `translate(${mx + BOX_DX}px, ${my + BOX_DY}px) rotate(${ROT[hot?.dataset.role] ?? 0}deg)`;
    }
    function tick() {
        raf = 0;
        let moving = false;
        for (const b of blks) {
            const tx = mx + BOX_DX + b.dx * u;
            const ty = my + BOX_DY + b.dy * u;
            b.x += (tx - b.x) * b.k;
            b.y += (ty - b.y) * b.k;
            if (Math.abs(tx - b.x) + Math.abs(ty - b.y) > 0.3) moving = true;
            b.el.style.transform = b.tx.style.transform = `translate(${b.x}px, ${b.y}px) rotate(${b.r}deg)`;
        }
        if (moving && blkOn) raf = requestAnimationFrame(tick);
    }
    const kick = () => blkOn && !raf && (raf = requestAnimationFrame(tick));

    function setHot(el) {
        if (el === hot) return;
        hot?.classList.remove('on');
        hot = el;
        const role = el?.dataset.role;
        setCursor(role);
        layer.classList.toggle('show-box', !!el);
        if (!el) {
            blkOn = false;
            layer.classList.remove('show-blk');
            return;
        }
        el.classList.add('on');
        box.style.background = BG[role];
        box.querySelector('b').textContent = LABEL[role];
        box.querySelector('span').textContent = el.dataset.val;
        const jung = role === 'jung';
        if (jung && !blkOn) {
            // 처음 위치
            for (const b of blks) {
                b.x = mx + BOX_DX;
                b.y = my + BOX_DY;
            }
        }
        blkOn = jung;
        layer.classList.toggle('show-blk', jung);
        if (jung) {
            for (const b of blks) b.tx.textContent = el.dataset[b.key] ?? '';
            kick();
        }
        place();
    }

    zone.addEventListener('pointerenter', ev => {
        if (ev.pointerType && ev.pointerType !== 'mouse') return;
        inZone = true;
        layer.classList.add('in');
    });
    zone.addEventListener('pointerleave', () => {
        inZone = false;
        layer.classList.remove('in');
        setHot(null);
    });
    zone.addEventListener(
        'pointermove',
        ev => {
            if (ev.pointerType && ev.pointerType !== 'mouse') return;
            mx = ev.clientX;
            my = ev.clientY;
            if (!inZone) {
                inZone = true;
                layer.classList.add('in');
            }
            setHot(ev.target.closest?.('.w-ph') ?? null);
            place();
            kick();
        },
        { passive: true },
    );
    // 스크롤 시 숨김
    addEventListener('scroll', () => inZone && setHot(null), { passive: true });
}
