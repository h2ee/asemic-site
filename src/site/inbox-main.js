// 첫 화면
import { injectFonts, asset } from '../dev/assets.js';
import { loremKo } from './lorem.js';
// 프로필 아이콘
import icMycelium from './assets/web/icon-mycelium.svg';
import icSora from './assets/web/icon-sora.svg';
import icSignal from './assets/web/icon-signal.svg';
import icDandelion from './assets/web/icon-dandelion.svg';
import icMe from './assets/web/person.svg';
// 패널 버튼
import btnHello from './assets/web/btn-hello.svg?raw';
import btnMeal from './assets/web/btn-meal.svg?raw';
import btnWeather from './assets/web/btn-weather.svg?raw';
const BTN_SVG = { 'btn-hello': btnHello, 'btn-meal': btnMeal, 'btn-weather': btnWeather };
import toggleSvg from './assets/web/toggle.svg?raw'; // 토글
import { soundToggle } from './sound-toggle.js'; // 소리 버튼
import ledLampSvg from './assets/web/led-lamp.svg?raw'; // LED
// 글자 속도
const REVEAL_MS_HOME = 400;
const ICON = { mycelium: icMycelium, sora: icSora, signal: icSignal, dandelion: icDandelion, me: icMe };

const params = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);

const ROWS = [
    ['mycelium', 'Mycelium'],
    ['sora', 'Sea Shell'],
    ['signal', 'Traffic Light'],
    ['dandelion', 'Dandelion'],
];
const MAX_ROWS = 4;
const SYL_RANGE = { mycelium: [2, 7], signal: [3, 7], default: [9, 14] }; // 음절 수
const GLYPH_SCALE = { sora: 1.8, dandelion: 1.0 }; // 글자 배율
const FIXED_W = new Set(['sora']); // 고정 크기
const FIXED_FIELD = new Set(['sora']);
const GLYPH_PAD = { signal: { r: 110, l: 30 }, dandelion: { r: 120, y: 24 } };
const ME_GLYPH_PAD = { r: 0 }; // 관람객 말

start();

function start() {
    injectFonts();
    const sec = $('inbox');
    const hasGL2 = (() => {
        try {
            return !!document.createElement('canvas').getContext('webgl2');
        } catch {
            return false;
        }
    })();
    const stage = $('inbox-stage');
    const log = $('chat-log');
    let live = null;
    let run = 0;
    let last = -1;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    // 말풍선 정리
    function dropGone() {
        const top = log.getBoundingClientRect().top;
        while (log.children.length > 1 && log.firstElementChild.getBoundingClientRect().bottom < top)
            log.firstElementChild.remove();
    }

    function makeRow(id, name, me = false) {
        const row = document.createElement('div');
        row.className = me ? 'chat-row me' : 'chat-row';
        row.innerHTML = `<span class="chat-av"><i class="icon"></i></span>
            <div class="chat-body"><span class="chat-name">${name}</span><div class="chat-bubble">${me ? '' : '<div class="chat-typing"><i></i><i></i><i></i></div>'}</div></div>`;
        // 아이콘
        row.querySelector('.chat-av .icon').style.setProperty('--icon', `url("${ICON[me ? 'me' : id]}")`);
        return row;
    }

    // 턴테이블
    const turntable = (() => {
        const box = document.querySelector('[data-tt]');
        let tt = null;
        let want = null;
        if (box)
            import('./turntable-hero.js')
                .then(m => m.mountTurntable(box))
                .then(t => {
                    tt = t;
                    if (want) tt.to(want);
                })
                .catch(e => console.warn('[turntable]', e));
        return {
            to(id) {
                want = id;
                tt?.to(id);
            },
        };
    })();

    let mountLiveFn = null; // 라이브 지연 로드
    const rowsArr = [];
    function kill(r) {
        r.live?.dispose();
        r.stageEl?.remove();
        r.row.remove();
        const i = rowsArr.indexOf(r);
        if (i >= 0) rowsArr.splice(i, 1);
    }
    // 말풍선 정리
    function dropGone() {
        const top = log.getBoundingClientRect().top;
        while (rowsArr.length > 1 && rowsArr[0].row.getBoundingClientRect().bottom < top) kill(rowsArr[0]);
        while (rowsArr.length > MAX_ROWS) kill(rowsArr[0]);
    }
    const FADE = 30; // 페이드
    function follow() {
        // 프레임 갱신
        const lr = log.getBoundingClientRect();
        // 기준
        const sr = stage.getBoundingClientRect();
        for (const r of rowsArr) {
            if (!r.stageEl || r.bottom0 == null) continue;
            const br = r.bubble.getBoundingClientRect();
            const dy = br.bottom - r.bottom0;
            const t = Math.max(br.top, lr.top) - dy - sr.top;
            const bt = Math.min(br.bottom, lr.bottom) - dy - sr.top;
            const l = Math.max(br.left, lr.left) - sr.left;
            const rr = sr.right - Math.min(br.right, lr.right);
            r.stageEl.style.transform = `translateY(${dy}px)`;
            r.stageEl.style.clipPath = `inset(${t}px ${rr}px ${sr.height - bt}px ${l}px)`;
            const ft = r.live?.progress.fit;
            const over = !!ft && ft.top != null && ft.top < ft.rect.y - 1; // 흐림 조건
            const m = r.atMax && over ? `linear-gradient(to bottom, transparent ${t}px, #000 ${t + FADE}px)` : 'none';
            r.stageEl.style.maskImage = r.stageEl.style.webkitMaskImage = m;
        }
    }
    let followRaf = 0;
    const followLoop = () => {
        follow();
        followRaf = requestAnimationFrame(followLoop);
    };

    // 말풍선 하나
    async function sendOne(my, id, name, text, me = false) {
        const row = makeRow(id, name, me);
        const r = {
            row,
            live: null,
            stageEl: null,
            bubble: row.querySelector('.chat-bubble'),
            bottom0: null,
            atMax: false,
        };
        log.append(row);
        rowsArr.push(r);
        if (me) {
            // 관람객 칸
            const wMax = Math.round(log.clientWidth * 0.8);
            const b = row.querySelector('.chat-body');
            b.style.flex = `0 0 ${wMax}px`;
            b.style.width = `${wMax}px`;
        }
        dropGone();
        // 끊기
        let cut = false;
        let wakeTyping = null;
        if (!me)
            cutCurrent = () => {
                cut = true;
                r.live?.halt();
                wakeTyping?.();
            };
        if (!me)
            await new Promise(res => {
                const t = setTimeout(res, 900 + Math.random() * 900); // 입력 중
                wakeTyping = () => {
                    clearTimeout(t);
                    res();
                };
            });
        if (my !== run) return false;
        if (cut) {
            cutCurrent = null;
            kill(r);
            return true;
        }
        const avatarH =
            row.querySelector('.chat-av').offsetHeight || (document.querySelector('.w').clientWidth / 1885) * 75; // 관람객 프로필 없음
        const body = row.querySelector('.chat-body');
        const bubble = r.bubble;
        const slot = document.createElement('div');
        slot.className = 'chat-slot';
        const n = [...text].filter(c => c.trim()).length;
        body.classList.add('reserve'); // 자리 잡기
        bubble.replaceChildren(slot);
        bubble.classList.add('grow');
        // 가로 늘이기
        bubble.style.width = `${avatarH * 1.5}px`;
        dropGone();
        // 말풍선 캔버스
        r.stageEl = document.createElement('div');
        r.stageEl.className = 'row-stage';
        r.stageEl.innerHTML = '<canvas class="rcv-canvas"></canvas>';
        stage.append(r.stageEl);
        const uPx = document.querySelector('.w').clientWidth / 1885;
        const GLYPH_PAD_PX = Object.fromEntries(Object.entries(me ? { ...GLYPH_PAD, [id]: ME_GLYPH_PAD } : GLYPH_PAD).map(([k, v]) => [k, { r: (v.r || 0) * uPx, y: (v.y || 0) * uPx, l: (v.l || 0) * uPx }]));
        const live = (r.live = mountLiveFn(r.stageEl, log, { stack: true, sizeScale: GLYPH_SCALE, pad: GLYPH_PAD_PX, rightAlign: me, onSyllable: playSyl, revealMs: REVEAL_MS_HOME }));
        if (me) {
            // 슬롯 위치
            const wMax = Math.round(log.clientWidth * 0.8);
            slot.style.width = `${wMax}px`;
            slot.style.marginLeft = `${Math.round(avatarH * 1.5) - wMax}px`;
        }
        live.setRectEl(slot);
        // 수신자 음절 네모
        const tagsEl = me ? null : document.createElement('div');
        if (tagsEl) {
            tagsEl.className = 'row-tags';
            r.stageEl.append(tagsEl);
        }
        const drawTags = () => {
            const list = live.tags?.() ?? [];
            const els = tagsEl.children;
            while (els.length > list.length) els[els.length - 1].remove();
            list.forEach((t, i) => {
                const key = (t.types ?? []).join(',');
                let el = els[i];
                if (el && el.dataset.key !== key) {
                    el.remove(); // 블록 갱신
                    el = null;
                }
                if (!el) {
                    el = document.createElement('span');
                    el.className = 'tag';
                    el.dataset.key = key;
                    for (const ty of t.types ?? []) {
                        const blk = document.createElement('span');
                        blk.className = 'blk';
                        blk.style.setProperty('--svg', `url('${asset(`imgs/${ty}.svg`)}')`);
                        el.append(blk);
                    }
                    tagsEl.insertBefore(el, els[i] ?? null);
                }
                el.style.transform = `translate(${t.x.toFixed(1)}px, ${t.y.toFixed(1)}px) translateX(-50%)`;
            });
        };
        r.bottom0 = bubble.getBoundingClientRect().bottom;
        follow();
        let ticking = true;
        let lastKey = '';
        let lastShown = -1;
        let seenKey = '';
        let seenAt = 0;
        const PAD_TOP = innerHeight * 0.02; // 윗 여백
        const tick = () => {
            if (!ticking) return;
            if (tagsEl) drawTags();
            // 말풍선 높이
            const { shown, total, fit } = live.progress;
            // 가로 늘이기
            if (me && fit) {
                // 가로 폭
                const wMax = Math.round(log.clientWidth * 0.8);
                const right = fit.rect.x + fit.rect.w; // 스테이지 위치
                const w = Math.round(Math.min(wMax, Math.max(avatarH * 1.5, right - fit.left + fit.extent)));
                bubble.style.width = `${w}px`;
                slot.style.width = `${wMax}px`;
                slot.style.marginLeft = `${w - wMax}px`;
            }
            if (total && shown !== lastShown && !me) {
                lastShown = shown;
                if (FIXED_W.has(id) || !fit) bubble.style.width = '100%';
                else {
                    const padR = Math.max(24, (fit.extent ?? 40) * (me ? 1.3 : 0.6)); // 오른쪽 여백
                    const minW = avatarH * 1.5;
                    const pd = live.padNow;
                    const w = Math.round(Math.min(fit.rect.w + (pd.r || 0), Math.max(minW, fit.right - fit.rect.x + padR + (pd.r || 0))));
                    bubble.style.width = `${w}px`;
                }
            }
            if (total) {
                const full = parseFloat(getComputedStyle(bubble).getPropertyValue('--chat-full')) || slot.offsetHeight;
                const base = avatarH;
                let h;
                let key;
                if (FIXED_FIELD.has(id)) {
                    // 고정 크기
                    key = 'fixed';
                    if (key !== lastKey) h = full;
                } else if (fit) {
                    // 목표 높이
                    const { rect, lines, rows, lineH, extent, top } = fit;
                    key = lines ? `${rows}` : `t${Math.round(top / 4)}`; // 줄 수 키
                    // 안정 대기
                    if (key !== seenKey) {
                        seenKey = key;
                        seenAt = performance.now();
                    }
                    if (key !== lastKey && performance.now() - seenAt >= 400) {
                        const t = top ?? rect.y + rect.h - 2 * extent - ((lines ?? 1) - 1) * lineH;
                        h = rect.y + rect.h - t + PAD_TOP + 2 * (live.padNow.y || 0);
                    }
                } else {
                    key = `p${shown}`; // 글자 수 비율
                    if (key !== lastKey) h = base + (full - base) * (shown / total);
                }
                if (h !== undefined) {
                    lastKey = key;
                    h = Math.round(Math.max(base, Math.min(full, h)));
                    r.atMax = h >= full - 2;
                    bubble.style.height = `${h}px`;
                }
            }
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        await live.show(id, text);
        if (cut) live.halt(); // 전환 중 끊기
        const t0 = performance.now();
        const hasIdle = !!live.receiver?.isIdle;
        while (my === run && !cut && performance.now() - t0 < 25000) {
            if (hasIdle ? live.finished : performance.now() - t0 > n * 330 + 3200) break;
            await sleep(200);
        }
        if (!me) cutCurrent = null;
        await sleep(600); // 대기
        ticking = false; // 다 자람
        return my === run;
    }

    // 첫 화면 흐름
    const btns = [...document.querySelectorAll('.w-btn[data-say]')];
    // 버튼 층
    btns.forEach((b, n) => {
        const img = b.querySelector('img');
        const key = img?.getAttribute('src')?.match(/(btn-[a-z]+)[^/]*\.svg/)?.[1]; // 빌드 해시 포함
        if (!img || !BTN_SVG[key]) return;
        const tmp = document.createElement('div');
        tmp.innerHTML = BTN_SVG[key];
        const svg = tmp.querySelector('svg');
        svg.removeAttribute('style');
        svg.removeAttribute('width');
        svg.removeAttribute('height');
        svg.setAttribute('aria-hidden', 'true');
        svg.style.cssText = img.style.cssText; // 크기
        const vb = svg.viewBox.baseVal;
        const id = `btn-lit-${n}`;
        const ns = 'http://www.w3.org/2000/svg';
        const defs = document.createElementNS(ns, 'defs');
        // 방사형
        defs.innerHTML = `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${vb.x + vb.width / 2}" cy="${vb.y + vb.height / 2}" r="${vb.width / 2}">
            <stop offset="0.45" stop-color="#fff"/><stop offset="0.74" stop-color="#fdfff3"/></radialGradient>`;
        svg.prepend(defs);
        const base = svg.querySelector('g') ?? svg;
        base.classList.add('btn-base');
        const lit = base.cloneNode(true);
        lit.removeAttribute('id');
        lit.classList.replace('btn-base', 'btn-lit');
        lit.querySelector('path:last-of-type')?.remove();
        for (const p of lit.querySelectorAll('path')) p.setAttribute('fill', '#fff'); // 흰 고리
        // 안쪽 원판
        const disc = document.createElementNS(ns, 'circle');
        disc.setAttribute('cx', vb.x + vb.width / 2);
        disc.setAttribute('cy', vb.y + vb.height / 2);
        disc.setAttribute('r', vb.width * 0.5); // 원판 크기
        disc.setAttribute('fill', `url(#${id})`);
        lit.prepend(disc);
        base.after(lit);
        img.replaceWith(svg);
    });
    // 버튼 힌트
    const wRoot = document.querySelector('main.w');
    const tip = document.createElement('div');
    tip.className = 'w-tip';
    tip.setAttribute('aria-hidden', 'true');
    wRoot?.append(tip);
    const moveTip = e => {
        const r = wRoot.getBoundingClientRect();
        tip.style.transform = `translate(${Math.round(e.clientX - r.left + 26)}px, ${Math.round(e.clientY - r.top + 36)}px)`; // 힌트 위치
    };
    for (const b of btns) {
        b.addEventListener('pointerenter', e => {
            tip.textContent = b.dataset.say;
            tip.classList.toggle('inv', b.dataset.say === '잘가'); // 반전 힌트
            moveTip(e);
            tip.classList.add('on');
        });
        b.addEventListener('pointermove', moveTip);
        b.addEventListener('pointerleave', () => tip.classList.remove('on'));
    }
    // 토글
    const tog = document.querySelector('.w-tog');
    const led = document.querySelector('.w-led');
    const hello = btns.find(b => b.dataset.say === '안녕');
    const TOG_TIP = 'INVERSE'; // 토글 문구
    if (tog) {
        const ns = 'http://www.w3.org/2000/svg';
        const tmp = document.createElement('div');
        tmp.innerHTML = toggleSvg;
        const svg = tmp.querySelector('svg');
        svg.removeAttribute('style');
        svg.setAttribute('aria-hidden', 'true');
        const lever = document.createElementNS(ns, 'g');
        lever.setAttribute('class', 'tog-lever');
        for (const el of [svg.querySelector('[id="Union"]'), svg.querySelector('[id="Vector 445"]')]) if (el) lever.append(el);
        svg.querySelector('g')?.append(lever); // 맨 위 층
        tog.querySelector('img')?.replaceWith(svg);
        const lampImg = led?.querySelector('.w-led-lamp');
        if (lampImg) {
            tmp.innerHTML = ledLampSvg;
            const l = tmp.querySelector('svg');
            l.removeAttribute('style');
            l.setAttribute('class', 'w-led-lamp');
            lampImg.replaceWith(l);
        }
        tog.addEventListener('click', () => {
            const on = tog.getAttribute('aria-pressed') !== 'true';
            tog.setAttribute('aria-pressed', String(on));
            led?.classList.toggle('on', on);
            if (hello) {
                hello.dataset.say = on ? '잘가' : '안녕';
                hello.setAttribute('aria-label', hello.dataset.say);
            }
        });
        tog.addEventListener('pointerenter', e => {
            tip.textContent = TOG_TIP;
            tip.classList.remove('inv'); // 흰 박스
            moveTip(e);
            tip.classList.add('on');
        });
        tog.addEventListener('pointermove', moveTip);
        tog.addEventListener('pointerleave', () => tip.classList.remove('on'));
    }
    // 소리 켜기/끄기
    const vol = soundToggle(document.querySelector('.w-vol'));
    function playSyl(syl, name) {
        vol.play(syl, name);
    }
    let greeted = false;
    function waitButton(my) {
        return new Promise(res => {
            const off = () => {
                for (const b of btns) {
                    b.classList.remove('on');
                    b.disabled = true;
                    b.onclick = null;
                }
            };
            for (const b of btns) {
                b.disabled = false;
                b.classList.add('on');
                b.onclick = () => {
                    off();
                    res(b.dataset.say);
                };
            }
            stopWait = () => {
                off();
                res(null);
            };
            if (my !== run) stopWait();
        });
    }
    let stopWait = () => {};
    // 로테이션 중 누르기
    let pendingSay = null;
    let wakeRest = null;
    let cutCurrent = null; // 끊기
    const rest = ms =>
        new Promise(res => {
            const done = () => {
                clearTimeout(t);
                wakeRest = null;
                res();
            };
            const t = setTimeout(done, ms);
            wakeRest = done;
        });
    function armButtons(my) {
        const off = () => {
            for (const b of btns) {
                b.classList.remove('on');
                b.disabled = true;
                b.onclick = null;
            }
        };
        for (const b of btns) {
            b.disabled = false;
            b.classList.add('on');
            b.onclick = () => {
                if (my !== run) return;
                pendingSay = b.dataset.say;
                cutCurrent?.();
                wakeRest?.();
            };
        }
        stopWait = () => {
            off();
            pendingSay = null;
            cutCurrent = null;
            wakeRest?.();
        };
    }
    const say = id => {
        const [nMin, nMax] = SYL_RANGE[id] ?? SYL_RANGE.default;
        return loremKo(nMin + Math.floor(Math.random() * (nMax - nMin + 1)));
    };

    async function growLoop() {
        const my = ++run;
        const { mountLive } = await import('./receivers-live.js');
        if (my !== run) return;
        mountLiveFn = mountLive;
        cancelAnimationFrame(followRaf);
        followLoop();
        if (!greeted && btns.length) {
            turntable.to('mycelium');
            if (!(await sendOne(my, 'mycelium', 'Mycelium', say('mycelium')))) return;
            await sleep(500);
            // 버튼 LED
            for (const b of btns) b.classList.add('lit');
            await sleep(750);
            for (const b of btns) b.classList.remove('lit');
            await sleep(650);
            if (my !== run) return;
            const text = await waitButton(my);
            if (my !== run || text == null) return;
            greeted = true;
            armButtons(my); // 미리 받기
            if (!(await sendOne(my, 'mycelium', 'Me', text, true))) return;
            last = 0;
            await sleep(900 + Math.random() * 700);
        }
        if (greeted) armButtons(my);
        while (my === run) {
            if (pendingSay != null) {
                // 관람객 차례
                const text = pendingSay;
                pendingSay = null;
                if (!(await sendOne(my, ROWS[last]?.[0] ?? 'mycelium', 'Me', text, true))) return;
                await rest(900 + Math.random() * 700);
                continue;
            }
            let k;
            do k = Math.floor(Math.random() * ROWS.length);
            while (k === last);
            last = k;
            const [id, name] = ROWS[k];
            turntable.to(id);
            if (!(await sendOne(my, id, name, say(id)))) return;
            await rest(700 + Math.random() * 900); // 대기
        }
    }
    function stopGrow() {
        run++;
        stopWait();
        cancelAnimationFrame(followRaf);
        [...rowsArr].forEach(kill);
        live = null;
    }
    let running = false;
    if (hasGL2)
        new IntersectionObserver(
            ([e]) => {
                if (e.isIntersecting && !running) {
                    running = true;
                    log.replaceChildren();
                    growLoop();
                } else if (!e.isIntersecting && running) {
                    running = false;
                    stopGrow();
                }
            },
            { threshold: 0.5 },
        ).observe(sec);
}
