// 방향 커서
import arrow from './assets/cursor/e.svg';
import hand from './assets/cursor/hand-outline.svg'; // 손 아이콘
// 화살표 크기

const LONG = 34; // 화살표 크기
const SHORT = (34 * 58) / 131;
const HAND_W = 30; // 손 아이콘 폭
const HAND_H = (30 * 152) / 156;
const HAND_OUT = 0.8; // 흰 테두리
const HAND_TIP_X = 0.375; // 손끝 위치
const CLICKABLE = 'a[href], button:not(:disabled), [role="tab"], [data-say]:not(:disabled), [data-go]';
const STEP = 45; // 8방향
const TRAVEL = 14; // 방향 갱신 거리
const TURN_MS = 160; // 돌아가는 시간

if (matchMedia('(pointer: fine)').matches && matchMedia('(hover: hover)').matches) {
    const box = document.createElement('div'); // 커서 상자
    Object.assign(box.style, {
        position: 'fixed',
        left: '0',
        top: '0',
        width: `${LONG}px`,
        height: `${LONG}px`,
        zIndex: '2147483647',
        pointerEvents: 'none',
        opacity: '0',
        transition: 'opacity 0.15s',
        willChange: 'transform',
        display: 'grid',
        placeItems: 'center',
    });
    const img = new Image(); // 화살표
    img.alt = '';
    img.draggable = false;
    img.src = arrow;
    Object.assign(img.style, {
        width: `${LONG}px`,
        height: `${SHORT}px`,
        transition: `rotate ${TURN_MS}ms ease-out`,
    });
    const fing = new Image(); // 손가락
    fing.alt = '';
    fing.draggable = false;
    fing.src = hand;
    Object.assign(fing.style, {
        position: 'absolute',
        left: `${LONG / 2 - HAND_W * HAND_TIP_X - HAND_OUT}px`,
        top: `${LONG / 2 - HAND_OUT}px`,
        width: `${HAND_W + 2 * HAND_OUT}px`,
        height: `${HAND_H + 2 * HAND_OUT}px`,
        display: 'none',
    });
    // 흰 테두리
    box.append(img, fing);
    document.body.append(box);

    let ax = 0; // 방향을 재는 기준점
    let ay = 0;
    let rot = -135; // 처음 방향
    img.style.rotate = `${rot}deg`;
    let have = false;

    function turnTo(deg) {
        // 최단 회전
        let d = ((((deg - rot) % 360) + 540) % 360) - 180;
        rot += d;
        img.style.rotate = `${rot}deg`;
    }
    addEventListener(
        'pointermove',
        ev => {
            if (ev.pointerType && ev.pointerType !== 'mouse') return;
            box.style.transform = `translate(${ev.clientX - LONG / 2}px, ${ev.clientY - LONG / 2}px)`;
            if (!have) {
                have = true;
                ax = ev.clientX;
                ay = ev.clientY;
                box.style.opacity = '1';
                document.documentElement.classList.add('dir-cursor');
                return;
            }
            const dx = ev.clientX - ax;
            const dy = ev.clientY - ay;
            if (Math.hypot(dx, dy) < TRAVEL) return;
            turnTo(Math.round((Math.atan2(dy, dx) * 180) / Math.PI / STEP) * STEP);
            ax = ev.clientX;
            ay = ev.clientY;
        },
        { passive: true },
    );
    addEventListener('pointerover', ev => {
        // 자체 커서 칸
        box.style.visibility = ev.target.closest?.('[data-own-cursor]') ? 'hidden' : '';
        const on = !!ev.target.closest?.(CLICKABLE);
        fing.style.display = on ? 'block' : 'none';
        img.style.display = on ? 'none' : '';
    });
    document.documentElement.addEventListener('pointerleave', () => (box.style.opacity = '0'));
    document.documentElement.addEventListener('pointerenter', () => have && (box.style.opacity = '1'));
}
