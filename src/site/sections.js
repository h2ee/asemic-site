// 섹션
import { soundToggle } from './sound-toggle.js';
import myceliumOut from './assets/web/render-mycelium.png'; // 수신자 그림
import soraOut from './assets/img/sora-output.webp';
import signalOut from './assets/img/signal-output.webp';
import dandelionOut from './assets/img/dandelion-output.webp';
// 라이브 배율
const LIVE_SCALE = { signal: 1.5, sora: 1.5, dandelion: 1.25 };

// 예문
const RCV_EXAMPLE = '안녕하세요';
const ORDER = ['mycelium', 'sora', 'signal', 'dandelion']; // 순서
const OUT_IMG = { mycelium: myceliumOut, sora: soraOut, signal: signalOut, dandelion: dandelionOut };

let rcvSentence = RCV_EXAMPLE;

// 음절
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
function syllables(text) {
    const out = [];
    for (const ch of text) {
        const c = ch.charCodeAt(0) - 0xac00;
        if (c < 0 || c > 11171) continue;
        out.push({
            ch,
            cho: CHO[Math.floor(c / 588)],
            jung: JUNG[Math.floor((c % 588) / 28)],
            jong: JONG[c % 28].trim(),
        });
    }
    return out;
}

// 수신자 탭
const rcvSec = document.getElementById('receivers');
const rcvStage = rcvSec?.querySelector('.rcv-stage');
const rcvRect = rcvSec?.querySelector('.rcv-rect');
const rcvTags = rcvSec?.querySelector('.w-rcv-tags');
const TABS = ['mycelium', 'signal', 'sora', 'dandelion']; // 탭 순서
const CYCLE_MS = 8000; // 예문 시간
// 전환 바
const SENTENCES = ['안녕', '아세믹 한글', '사랑해', '다람쥐 헌 쳇바퀴에 타고파'];
let sentIdx = 0;
const cycleMs = () => Math.max(CYCLE_MS, 4000 + syllables(rcvSentence).length * 700);
const hasGL2 = (() => {
    try {
        return !!document.createElement('canvas').getContext('webgl2');
    } catch {
        return false;
    }
})();
const STATIC =
    !hasGL2 ||
    innerWidth < 1024 ||
    matchMedia('(hover: none) and (pointer: coarse)').matches;
let live = null;
// 소리 버튼
const rcvSound = soundToggle(document.querySelector('#receivers .w-vol'));
let liveLoading = null;
let liveInside = false;
let current = null;
let cycleT0 = 0;
// 써 보기
let writing = false;
let writeText = '';

function loadLive() {
    liveLoading ??= import('./receivers-live.js').then(
        m => (live = m.mountLive(rcvStage, rcvRect, { tape: true, sizeScale: LIVE_SCALE, onSyllable: (syl, name) => rcvSound.play(syl, name) })),
    );
    return liveLoading;
}
function rcvVisible() {
    const r = rcvSec.getBoundingClientRect();
    const v = rcvSec.querySelector('.w-rcv-view').getBoundingClientRect();
    return { section: r.bottom > 1 && r.top < innerHeight - 1, view: v.bottom > 0 && v.top < innerHeight };
}
async function liveSync(restart = false) {
    if (!rcvSec || STATIC) return;
    if (!rcvVisible().section) {
        if (liveInside) {
            liveInside = false;
            live?.dispose();
            rcvTags.replaceChildren();
        }
        return;
    }
    liveInside = true;
    await loadLive();
    if (!liveInside) return;
    if (restart || live.name !== current) {
        rcvTags.replaceChildren();
        if (writing) live.write(current, writeText);
        else live.show(current, rcvSentence);
    }
}
function select(name) {
    if (!rcvSec || name === current) return;
    current = name;
    cycleT0 = performance.now();
    const items = [...rcvSec.querySelectorAll('.w-rcv-item')];
    const item = items.find(e => e.dataset.receiver === name);
    const no = TABS.indexOf(name) + 1;
    rcvSec.querySelector('[data-rcv-title]').textContent = item.dataset.title;
    rcvSec.querySelector('[data-rcv-no]').textContent = `Receiver ${no}`;
    rcvSec.querySelector('[data-rcv-method]').textContent = item.dataset.method;
    rcvSec.querySelector('[data-rcv-key]').innerHTML = item.querySelector('.w-key').innerHTML;
    // 칸 배치
    rcvSec.querySelector('.w-rcv-current').replaceChildren(item);
    const list = rcvSec.querySelector('.w-rcv-list');
    for (const n of ORDER) if (n !== name) list.append(items.find(e => e.dataset.receiver === n));
    rcvSec.querySelectorAll('[data-tab]').forEach(b => {
        const on = b.dataset.tab === name;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
    });
    if (STATIC) rcvRect.innerHTML = `<img src="${OUT_IMG[name]}" alt="${item.dataset.title} 출력 예시" />`;
    liveSync();
}
// 음절 네모
function tagLoop() {
    requestAnimationFrame(tagLoop);
    if (!liveInside || !live || !rcvVisible().view) return;
    const tags = live.tags?.() ?? [];
    while (rcvTags.children.length > tags.length) rcvTags.lastChild.remove();
    // 칸 아래끝
    const vr = rcvSec.querySelector('.w-rcv-view').getBoundingClientRect();
    const vb = vr.bottom - (TAG_FLOOR_GAP * vr.width) / 1885 - rcvStage.getBoundingClientRect().top;
    tags.forEach((t, i) => {
        let el = rcvTags.children[i];
        if (!el) {
            el = document.createElement('span');
            el.className = 't';
            rcvTags.append(el);
        }
        if (el.textContent !== t.ch) el.textContent = t.ch;
        el.style.left = `${t.x}px`;
        el.style.top = `${Math.min(t.y, vb - el.offsetHeight - 4)}px`;
    });
}
const TAG_FLOOR_GAP = 112; // 바닥 여백
// 스크롤바
const rcvScroll = rcvSec?.querySelector('[data-rcv-scroll]');
function scrollBar() {
    if (!rcvScroll) return;
    rcvScroll.hidden = !writing;
    if (!writing) return;
    const t = live?.tape;
    const over = !!t && t.scroll > 0.5 && t.content > 0;
    rcvScroll.classList.toggle('over', over);
    const i = rcvScroll.firstElementChild;
    i.style.setProperty('--t', over ? (t.view / t.content).toFixed(4) : '1');
    i.style.setProperty('--l', over ? (t.scroll / t.content).toFixed(4) : '0');
}
function pickSentence(i) {
    sentIdx = i;
    cycleT0 = performance.now();
    rcvSentence = SENTENCES[i];
    rcvSec.querySelectorAll('[data-rcv-pager] button').forEach((b, k) => {
        b.classList.toggle('on', k === i);
        if (k !== i) b.style.removeProperty('--p');
    });
    liveSync(true);
}
// 페이저
function pagerLoop(now) {
    requestAnimationFrame(pagerLoop);
    scrollBar();
    const bar = rcvSec.querySelector('[data-rcv-pager] button.on');
    if (!rcvVisible().view) {
        cycleT0 = now - (bar ? parseFloat(bar.style.getPropertyValue('--p') || 0) * cycleMs() : 0);
        return;
    }
    if (writing) {
        // 써 보는 중
        cycleT0 = now - (bar ? parseFloat(bar.style.getPropertyValue('--p') || 0) * cycleMs() : 0);
        return;
    }
    const p = Math.min(1, (now - cycleT0) / cycleMs());
    bar?.style.setProperty('--p', p.toFixed(4));
    if (p >= 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        pickSentence((sentIdx + 1) % SENTENCES.length);
}
if (rcvSec) {
    rcvSec.classList.toggle('static', STATIC);
    const pager = rcvSec.querySelector('[data-rcv-pager]');
    pager.innerHTML = SENTENCES.map(
        (t, i) => `<button type="button" data-go="${i}" aria-label="예문 ${t}"></button>`,
    ).join('');
    pager.querySelectorAll('button').forEach(b => (b.onclick = () => pickSentence(+b.dataset.go)));
    rcvSec.querySelectorAll('[data-tab]').forEach(b => (b.onclick = () => select(b.dataset.tab)));
    select(TABS[0]);
    pager.querySelector('button')?.classList.add('on');
    if (!STATIC) {
        new IntersectionObserver(([e]) => e.isIntersecting && loadLive(), { rootMargin: '100% 0px' }).observe(rcvSec);
        requestAnimationFrame(tagLoop);
    }
    requestAnimationFrame(pagerLoop);
    setupMode();
}

// 모드
function setupMode() {
    const btns = [...rcvSec.querySelectorAll('[data-mode]')];
    const input = rcvSec.querySelector('[data-try-in]');
    const knobs = [...rcvSec.querySelectorAll('[data-try-k]')]; // 크기 · 자간
    const clearX = rcvSec.querySelector('[data-try-x]');
    if (!btns.length || !input || !knobs.length) return;
    if (STATIC) {
        btns[0].closest('.w-mode').hidden = true; // 라이브 불가
        rcvSec.querySelector('[data-mode]')?.closest('.w-mode')?.previousElementSibling?.setAttribute('hidden', '');
        return;
    }
    const redraw = () => live && liveInside && live.write(current, writeText);
    const setMode = async on => {
        if (on === writing) return;
        writing = on;
        btns.forEach(b => b.setAttribute('aria-pressed', String((b.dataset.mode === 'input') === on)));
        rcvSec.classList.toggle('writing', on);
        input.hidden = !on;
        if (clearX) clearX.hidden = !on;
        knobs.forEach(k => (k.hidden = !on));
        await loadLive();
        live.setWrap(false);
        rcvTags.replaceChildren();
        if (on) {
            if (!input.value) input.value = rcvSentence; // 예문 채우기
            writeText = input.value;
            input.focus();
            input.setSelectionRange(input.value.length, input.value.length);
            redraw();
        } else {
            pickSentence(sentIdx);
        }
    };
    btns.forEach(b => (b.onclick = () => setMode(b.dataset.mode === 'input')));
    // 페이저
    rcvSec.querySelectorAll('[data-rcv-pager] button').forEach(b => b.addEventListener('click', () => setMode(false)));
    // 전체 지우기
    clearX?.addEventListener('click', () => {
        input.value = '';
        writeText = '';
        redraw();
        input.focus();
    });
    // 스크롤바 끌기
    if (rcvScroll) {
        let grab = null; // 잡은 자리
        const seek = e => {
            const t = live?.tape;
            if (!t || !(t.max > 0.5)) return;
            const b = rcvScroll.getBoundingClientRect();
            const thumb = t.view / t.content;
            const l = Math.max(0, Math.min(1 - thumb, (e.clientX - b.left) / b.width - grab));
            const x = (l / (1 - thumb)) * t.max;
            live.setTapeScroll(x >= t.max - 0.5 ? null : x);
        };
        rcvScroll.addEventListener('pointerdown', e => {
            const t = live?.tape;
            if (!t || !(t.max > 0.5)) return;
            const b = rcvScroll.getBoundingClientRect();
            const p = (e.clientX - b.left) / b.width;
            const l = t.scroll / t.content;
            const w = t.view / t.content;
            grab = p >= l && p <= l + w ? p - l : w / 2; // 막대 밖
            rcvScroll.setPointerCapture(e.pointerId);
            rcvScroll.classList.add('drag');
            seek(e);
        });
        rcvScroll.addEventListener('pointermove', e => grab != null && seek(e));
        const end = () => {
            grab = null;
            rcvScroll.classList.remove('drag');
        };
        rcvScroll.addEventListener('pointerup', end);
        rcvScroll.addEventListener('pointercancel', end);
    }
    // 조합 중 그리기
    input.addEventListener('input', () => {
        writeText = input.value;
        redraw();
    });
    for (const knob of knobs) {
        const r = knob.querySelector('[data-knob]');
        const out = knob.querySelector('output');
        r.addEventListener('input', async () => {
            await loadLive();
            const m = live.setKnob(r.dataset.knob, +r.value);
            out.textContent = `x ${m.toFixed(2)}`;
        });
        r.addEventListener('dblclick', () => {
            r.value = '0.5';
            r.dispatchEvent(new Event('input'));
        });
    }
}

// 설명 그림
document.querySelectorAll('.w-fig-flip').forEach(fig => {
    const FOLD_MS = 400;
    let t = 0;
    fig.addEventListener('pointerleave', () => {
        if (fig.classList.contains('folding')) return;
        fig.classList.add('folding');
        clearTimeout(t);
        setTimeout(() => fig.classList.toggle('b'), FOLD_MS / 2); // 그림 전환
        t = setTimeout(() => fig.classList.remove('folding'), FOLD_MS);
    });
});

// 스크롤
addEventListener('scroll', () => liveSync(), { passive: true });
addEventListener('resize', () => {
    liveSync();
    live?.redraw();
});
liveSync();
