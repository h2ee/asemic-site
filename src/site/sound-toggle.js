// 소리 켜기/끄기
import volOnSvg from './assets/web/volume-on.svg?raw';
import volOffSvg from './assets/web/volume-off.svg?raw';
import { createSound } from '../js/sound.js';
import { voiceFor } from '../js/core.js';

export function soundToggle(btn) {
    let sound = null;
    let on = false;
    const paint = () => {
        if (!btn) return;
        btn.innerHTML = on ? volOnSvg : volOffSvg;
        btn.querySelector('svg')?.removeAttribute('style');
        btn.setAttribute('aria-pressed', String(on));
        btn.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
    };
    paint();
    btn?.addEventListener('click', () => {
        on = !on;
        if (on) {
            sound ??= createSound();
            sound.unlock();
        }
        paint();
    });
    return {
        play(syl, name) {
            if (on) sound?.play(voiceFor(syl, name), syl);
        },
    };
}
