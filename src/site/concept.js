// 개념 페이지 인터랙션

const sec = document.getElementById('concept-page');

// 카드 펼치기
const FAN = [
    { t: 'transmission', w: 143, x: 0, y: 0, r: -4.19 },
    { t: 'exchange', w: 99, x: 3, y: 21, r: 0 }, // 카드 목록
    { t: 'connection', w: 117, x: -1.6, y: 42, r: 6.71 },
];
const FAN_DX = 18; // 가로 거리
const FAN_DY = 26; // 세로 거리
const target = sec?.querySelector('[data-fan]');
if (target) {
    const fan = document.createElement('div');
    fan.className = 'w-fan';
    fan.setAttribute('aria-hidden', 'true');
    FAN.forEach((c, i) => {
        const el = document.createElement('p');
        el.className = 'w-chip';
        el.textContent = c.t;
        el.style.cssText = `width: calc(${c.w} * var(--u)); --fx: ${c.x}; --fy: ${c.y}; --fr: ${c.r}deg; --i: ${i}`;
        fan.appendChild(el);
    });
    // 레이어
    document.body.appendChild(fan);
    const wEl = sec.closest('.w');
    const setU = () => fan.style.setProperty('--u', `${(wEl?.clientWidth ?? innerWidth) / 1885}px`);
    setU();
    addEventListener('resize', setU);
    const move = e => {
        fan.style.transform = `translate(${e.clientX + FAN_DX}px, ${e.clientY + FAN_DY}px)`;
    };
    target.addEventListener('pointerenter', e => {
        move(e);
        fan.classList.add('on');
    });
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerleave', () => fan.classList.remove('on'));
    addEventListener('scroll', () => fan.classList.remove('on'), { passive: true });
}

// 스크롤 카드
const flips = sec ? [...sec.querySelectorAll('.w-flip')] : [];
const msgs = sec ? [...sec.querySelectorAll('.w-msg')] : [];
const FLIP_SPAN = 1000; // 카드 진행
const HOLD_PX = 1400; // 멈춤 거리
// 두 번 멈춤
const HOLD_AT = 0.296; // 첫 멈춤
const HOLD_AT2 = 0.156; // 두 번째 멈춤
const ease = t => t * t * (3 - 2 * t);
const hold = (d, a, b) => Math.min(1, Math.max(0, (d - a) / (b - a)));
function flipSync() {
    if (!flips.length) return;
    const u = (sec.closest('.w')?.clientWidth ?? innerWidth) / 1885;
    const design = flips[flips.length - 1];
    const cs = getComputedStyle(design);
    const dy = parseFloat(cs.getPropertyValue('--y')) || 0;
    let dh = Math.max(parseFloat(cs.getPropertyValue('--h0')) || 0, parseFloat(cs.getPropertyValue('--e0')) || 0);
    // 메시지 기준
    const last = msgs[msgs.length - 1];
    if (last) {
        const my = parseFloat(getComputedStyle(last).getPropertyValue('--y')) || 0;
        dh = Math.max(dh, my + last.offsetHeight / u - dy);
    }
    const pt = parseFloat(getComputedStyle(sec).getPropertyValue('--pt')) || 0;
    // 섹션 위치
    const top = sec.getBoundingClientRect().top + scrollY;
    void dh;
    const label = flips[0].previousElementSibling; // TOOL 이름표
    const ly = parseFloat(getComputedStyle(label).getPropertyValue('--y')) || 0;
    const start = top + (ly + pt) * u - innerHeight * HOLD_AT;
    const raw = Math.max(0, scrollY - start);
    const move = innerHeight * (HOLD_AT - HOLD_AT2); // 이동 거리
    // 멈춘 스크롤
    const d = raw < FLIP_SPAN ? raw : raw < FLIP_SPAN + move ? FLIP_SPAN : Math.min(HOLD_PX, raw - move);
    sec.style.setProperty('--hold', `${d.toFixed(1)}px`);
    // 메시지 등장
    const km = ease(hold(raw - FLIP_SPAN, 0, Math.max(1, move)));
    // 단계 비율
    let k = 0;
    flips.forEach((el, i) => {
        const t = hold(d / FLIP_SPAN, 0.1 + i * 0.45, 0.55 + i * 0.45);
        k = ease(Math.max(0, (t - 0.75) / 0.25));
        el.style.setProperty('--s', ease(Math.min(1, t / 0.75)).toFixed(4));
        el.style.setProperty('--k', k.toFixed(4));
    });
    sec.style.setProperty('--kd', km.toFixed(4));
}
flipSync();
addEventListener('scroll', flipSync, { passive: true });
addEventListener('resize', flipSync);
