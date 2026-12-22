// 소리 엔진

export function createSound() {
    let ctx = null;
    let master = null;

    function ensure() {
        if (ctx) return ctx;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        // 컴프레서
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.ratio.value = 4;
        master = ctx.createGain();
        master.gain.value = 0.6;
        master.connect(comp).connect(ctx.destination);
        return ctx;
    }

    function unlock() {
        const c = ensure();
        if (c && c.state !== 'running') c.resume().catch(() => {});
    }

    // 마지막 음절
    let last = null;

    function play(v, syl = null) {
        if (!v) return;
        const c = ensure();
        if (!c || c.state !== 'running') return;
        last = { h: schedule(c, master, v, c.currentTime), syl };
    }

    // 늦은 받침
    function endLast(late) {
        if (!last || !late) return;
        applyEnding(last.h, late.ending);
        last.syl = { ...last.syl, jong: late.jong }; // 중복 방지
    }

    return {
        play,
        endLast,
        unlock,
        get lastSyl() {
            return last?.syl ?? null;
        },
        get state() {
            return ctx?.state ?? 'none';
        },
    };
}

// 음절 예약
function schedule(c, dest, v, t0) {
    const out = c.createGain();
    const tStop = t0 + v.length + 0.05;
    // 끝 페이드
    out.gain.setValueAtTime(v.gain, t0);
    out.gain.setValueAtTime(v.gain, tStop - 0.1);
    out.gain.linearRampToValueAtTime(0, tStop);
    const end = v.ending;
    // 덧소리
    const h = { c, out, v, t0, tStop, modes: [], srcs: [], extras: [], nodes: [out], sends: {} };

    // 뒷단
    let post = out;
    if (v.crush) {
        const ws = c.createWaveShaper();
        ws.curve = crushCurve(v.crush);
        post = post.connect(ws);
        h.nodes.push(ws);
    }
    if (v.drive) {
        const ws = c.createWaveShaper();
        ws.curve = driveCurve(v.drive);
        ws.oversample = '2x';
        post = post.connect(ws);
        h.nodes.push(ws);
    }
    if (v.pan != null || v.panLfo) {
        const p = c.createStereoPanner();
        p.pan.value = v.pan ?? 0;
        if (v.panLfo) h.srcs.push(lfo(c, p.pan, v.panLfo.rate, v.panLfo.depth, t0, tStop, h));
        post = post.connect(p);
        h.nodes.push(p);
    }
    post.connect(dest);
    if (v.fx) {
        const bus = fxBus(c, dest, v.fx);
        for (const k of ['delay', 'reverb']) {
            if (!v.send?.[k] || !bus[k]) continue;
            const g = c.createGain();
            g.gain.value = v.send[k];
            post.connect(g).connect(bus[k]);
            h.nodes.push(g);
            h.sends[k] = g;
        }
    }

    // 접촉 노이즈
    const noises = [...(v.noise ?? [])];
    if (end?.hiss) noises.push({ ...end.hiss, at: end.at - end.hiss.dur });
    for (const n of noises) playNoise(c, out, n.center, n.q, t0 + n.at, n.dur, n.gain);
    // 펄스 딸깍
    if (v.click) for (const p of v.pulses.slice(v.click.first ? 0 : 1)) playNoise(c, out, v.click.center, v.click.q ?? 1, t0 + p.at, v.click.dur, v.click.gain * p.amp);

    // 주파수 자동화
    function pitch(param, f) {
        if (v.pulses && v.drop) {
            // 펄스 낙하
            for (const p of v.pulses) {
                const ff = end?.type === 'bend' && p.at >= end.at ? f * end.ratio : f;
                param.setValueAtTime(ff * v.drop.from, t0 + p.at);
                param.exponentialRampToValueAtTime(ff, t0 + p.at + v.drop.dur);
            }
            return;
        }
        if (v.glide) {
            param.setValueAtTime(f * v.glide.from, t0);
            param.linearRampToValueAtTime(f, t0 + v.glide.dur);
        } else if (v.drop) {
            param.setValueAtTime(f * v.drop.from, t0);
            param.exponentialRampToValueAtTime(f, t0 + v.drop.dur);
        } else param.setValueAtTime(f, t0);
        if (end?.type === 'bend') {
            param.setValueAtTime(f, t0 + end.at);
            param.linearRampToValueAtTime(f * end.ratio, t0 + end.at + end.dur);
        }
    }

    // 모드
    for (const m of v.modes) {
        const voices = v.detune && !m.sub ? [-v.detune / 2, v.detune / 2] : [0];
        for (const dt of voices) {
            const env = c.createGain();
            const amp = m.amp / voices.length;
            const tA = t0 + Math.max(v.attack, m.sub ? 0 : v.toneAttack ?? 0); // 음 차오름
            env.gain.setValueAtTime(0, t0);
            env.gain.linearRampToValueAtTime(amp, tA);
            if (v.pulses) {
                // 스파이크 열
                env.gain.setTargetAtTime(0, tA, m.tau);
                for (const p of v.pulses.slice(1)) {
                    const t = t0 + p.at;
                    const tau = m.tau * (end?.type === 'hum' && p.at >= end.at ? end.stretch : 1);
                    env.gain.setValueAtTime(0, t);
                    env.gain.linearRampToValueAtTime(amp * p.amp, t + 0.002);
                    env.gain.setTargetAtTime(0, t + 0.002, tau);
                }
            } else if (v.gate) {
                // 삑
                const hold = end?.type === 'hum' ? 0.3 : end?.type === 'choke' ? 0.07 : 0.12;
                const tOff = t0 + Math.max(v.attack + 0.05, hold);
                env.gain.setValueAtTime(amp, tOff);
                env.gain.linearRampToValueAtTime(0, tOff + 0.01);
            } else {
                env.gain.setTargetAtTime(0, tA, m.tau);
                if (end?.type === 'choke') env.gain.setTargetAtTime(0, t0 + end.at, end.tau);
                if (end?.type === 'hum') env.gain.setTargetAtTime(0, t0 + end.at, m.tau * end.stretch);
            }
            env.connect(out);

            const freq = m.freq + dt;
            let src, fParam;
            const fParams = [];
            const wave = m.wave ?? v.wave; // 파형
            if (wave === 'breath' && !m.sub) {
                src = c.createBufferSource();
                src.buffer = noiseBuffer(c);
                src.loop = true;
                const bp = c.createBiquadFilter();
                bp.type = 'bandpass';
                bp.Q.value = v.q;
                fParam = bp.frequency;
                src.connect(bp);
                const g = c.createGain();
                g.gain.value = Math.sqrt(v.q) * 1.5; // 밴드 보정
                bp.connect(g).connect(env);
                // 바람 떨림
                if (v.flutter) h.srcs.push(lfo(c, bp.frequency, v.flutter.rate, freq * v.flutter.depth, t0, tStop, h));
            } else {
                src = c.createOscillator();
                src.type = m.sub ? 'sine' : wave === 'square' ? 'square' : wave === 'saw' ? 'sawtooth' : 'sine';
                fParam = src.frequency;
                if (wave === 'square' || wave === 'saw') {
                    // 저역 통과
                    const lp = c.createBiquadFilter();
                    lp.type = 'lowpass';
                    lp.frequency.value = Math.min(freq * 4, 12000);
                    src.connect(lp).connect(env);
                } else src.connect(env);
                // FM
                if (v.fm && !m.sub) {
                    const mod = c.createOscillator();
                    const mf = freq * v.fm.ratio;
                    const mg = c.createGain();
                    const idx = freq * v.fm.index;
                    mg.gain.setValueAtTime(idx, t0);
                    mg.gain.setTargetAtTime(idx * (v.fm.sustain ?? 0), t0 + v.attack, v.fm.decay);
                    mod.connect(mg).connect(src.frequency);
                    pitch(mod.frequency, mf);
                    mod.start(t0);
                    mod.stop(tStop);
                    h.srcs.push(mod);
                    fParams.push({ p: mod.frequency, f: mf });
                }
            }
            pitch(fParam, freq);
            fParams.push({ p: fParam, f: freq });
            src.start(t0);
            src.stop(tStop);
            h.srcs.push(src);
            h.modes.push({ env, tau: m.tau, fParams, freq });
        }
    }

    // 파도
    if (v.wash) {
        const w = v.wash;
        const src = c.createBufferSource();
        src.buffer = noiseBuffer(c);
        src.loop = true;
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = w.q ?? 0.9;
        const rise = w.rise ?? 0.35; // 꼭대기 시점
        bp.frequency.setValueAtTime(w.sweep[0], t0);
        bp.frequency.exponentialRampToValueAtTime(w.sweep[1], t0 + w.dur * rise);
        bp.frequency.exponentialRampToValueAtTime(w.sweep[2], t0 + w.dur);
        const sum = c.createGain();
        const dl = c.createDelay(0.05);
        dl.delayTime.value = 1 / w.f0; // 지연 최소값
        const damp = c.createBiquadFilter();
        damp.type = 'lowpass';
        damp.frequency.value = w.damp;
        damp.Q.value = -3.01; // 버터워스
        const fb = c.createGain();
        fb.gain.value = w.fb;
        src.connect(bp).connect(sum);
        sum.connect(dl).connect(damp).connect(fb).connect(sum);
        const env = c.createGain();
        const tPeak = t0 + w.dur * rise;
        env.gain.setValueAtTime(0, t0);
        env.gain.linearRampToValueAtTime(w.gain, tPeak);
        env.gain.setTargetAtTime(0, tPeak, w.dur * 0.3);
        sum.connect(env).connect(out);
        // 유리 공명
        if (w.sing) {
            for (const m of v.modes) {
                if (m.sub) continue;
                const rb = c.createBiquadFilter();
                rb.type = 'bandpass';
                rb.frequency.value = m.freq;
                rb.Q.value = w.sing.q;
                const rg = c.createGain();
                rg.gain.value = m.amp * w.sing.amt * Math.sqrt(w.sing.q); // 밴드 보정
                sum.connect(rb).connect(rg).connect(env);
                h.nodes.push(rb, rg);
            }
        }
        src.start(t0);
        src.stop(tStop);
        h.srcs.push(src);
        if (!w.keep) h.extras.push(env); // 파도 유지
        h.nodes.push(sum, dl, damp, fb, env);
    }

    // 씨앗 알갱이
    for (const g of v.grains ?? []) {
        const ts = t0 + g.at;
        const p = c.createStereoPanner();
        p.pan.value = g.pan;
        p.connect(out);
        if (g.kind === 'noise') {
            // 크래클
            playNoise(c, p, g.freq, g.q ?? 4, ts, g.dur, g.amp);
            continue;
        }
        const o = c.createOscillator();
        o.frequency.setValueAtTime(g.freq, ts);
        o.frequency.exponentialRampToValueAtTime(g.freq * g.lift, ts + g.dur * 2);
        const e = c.createGain();
        e.gain.setValueAtTime(0, ts);
        e.gain.linearRampToValueAtTime(g.amp, ts + 0.002);
        e.gain.setTargetAtTime(0, ts + 0.002, g.dur / 3);
        o.connect(e).connect(p);
        o.start(ts);
        o.stop(Math.min(ts + g.dur * 2 + 0.01, tStop));
        h.srcs.push(o);
    }

    h.timer = setTimeout(() => h.nodes.forEach(n => n.disconnect()), (tStop - c.currentTime + 0.2) * 1000);
    return h;
}

// LFO
function lfo(c, param, rate, depth, t0, tStop, h) {
    const o = c.createOscillator();
    o.frequency.value = rate;
    const g = c.createGain();
    g.gain.value = depth;
    o.connect(g).connect(param);
    o.start(t0);
    o.stop(tStop);
    h.nodes.push(g);
    return o;
}

// 비트크러시
function crushCurve(bits) {
    const key = 'crush' + bits;
    let cv = _curves.get(key);
    if (!cv) {
        const L = 2 ** (bits - 1);
        cv = new Float32Array(8192);
        for (let i = 0; i < cv.length; i++) cv[i] = Math.round(((i / (cv.length - 1)) * 2 - 1) * L) / L;
        _curves.set(key, cv);
    }
    return cv;
}

// 포화 곡선
const _curves = new Map();
function driveCurve(k) {
    let cv = _curves.get(k);
    if (!cv) {
        cv = new Float32Array(1024);
        for (let i = 0; i < cv.length; i++) {
            const x = (i / (cv.length - 1)) * 2 - 1;
            cv[i] = Math.tanh(k * x) / Math.tanh(k);
        }
        _curves.set(k, cv);
    }
    return cv;
}

// 이펙트 버스
const _fx = new WeakMap();
function fxBus(c, dest, spec) {
    let byKey = _fx.get(dest);
    if (!byKey) _fx.set(dest, (byKey = new Map()));
    let bus = byKey.get(spec.key);
    if (bus) return bus;
    bus = {};
    if (spec.delay) {
        // 핑퐁
        const D = spec.delay;
        const input = c.createGain();
        const tone = () => {
            const f = c.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.value = D.tone;
            f.Q.value = -3.01; // 되먹임 필터
            return f;
        };
        const dL = c.createDelay(2);
        dL.delayTime.value = D.time;
        const lpL = tone();
        const fb = c.createGain();
        fb.gain.value = D.feedback;
        input.connect(dL).connect(lpL);
        if (D.pingpong) {
            const merge = c.createChannelMerger(2);
            const dR = c.createDelay(2);
            dR.delayTime.value = D.time;
            const lpR = tone();
            lpL.connect(merge, 0, 0);
            lpL.connect(dR).connect(lpR);
            lpR.connect(merge, 0, 1);
            lpR.connect(fb).connect(dL);
            merge.connect(dest);
        } else {
            lpL.connect(dest);
            lpL.connect(fb).connect(dL);
        }
        bus.delay = input;
    }
    if (spec.reverb) {
        const conv = c.createConvolver();
        conv.buffer = impulse(c, spec.reverb.time, spec.reverb.tone);
        conv.connect(dest);
        bus.reverb = conv;
    }
    byKey.set(spec.key, bus);
    return bus;
}

// 잔향 임펄스
function impulse(c, time, tone) {
    const sr = c.sampleRate;
    const len = Math.ceil(time * sr);
    const b = c.createBuffer(2, len, sr);
    const a = Math.exp((-2 * Math.PI * tone) / sr);
    for (let ch = 0; ch < 2; ch++) {
        const d = b.getChannelData(ch);
        let y = 0;
        for (let i = 0; i < len; i++) {
            y = (1 - a) * (Math.random() * 2 - 1) + a * y;
            d[i] = y * Math.exp((-6.9 * i) / len);
        }
    }
    return b;
}

// 종성 끝맺음
function applyEnding(h, end) {
    const { c, v } = h;
    const now = c.currentTime;
    if (!end || now > h.tStop - 0.05) return;
    // 메아리 거리
    if (v.sendLinked && h.sends.delay) {
        hold(h.sends.delay.gain, now);
        h.sends.delay.gain.setTargetAtTime(v.sendLinked.delay, now, 0.01);
    }
    if (end.type === 'choke') {
        let tc = now;
        if (end.hiss) {
            playNoise(h.c, h.out, end.hiss.center, end.hiss.q, now, end.hiss.dur, end.hiss.gain);
            tc = now + end.hiss.dur;
        }
        for (const env of h.modes.map(m => m.env)) {
            hold(env.gain, tc);
            env.gain.setTargetAtTime(0, tc, end.tau);
        }
        // 파도·바람
        for (const env of h.extras) {
            hold(env.gain, tc);
            env.gain.setTargetAtTime(0, tc, v.wash?.chokeTau ?? end.tau);
        }
    } else if (end.type === 'bend') {
        for (const m of h.modes) {
            for (const { p, f } of m.fParams) {
                hold(p, now);
                p.linearRampToValueAtTime(f * end.ratio, now + end.dur);
            }
        }
    } else if (end.type === 'hum' && !v.gate && !v.pulses) { // 펄스 유지
        // 울림 늘이기
        const maxTau = Math.max(...h.modes.map(m => m.tau));
        const tStop = Math.min(now + maxTau * end.stretch * 5, h.t0 + 4) + 0.05;
        for (const m of h.modes) {
            hold(m.env.gain, now);
            m.env.gain.setTargetAtTime(0, now, m.tau * end.stretch);
        }
        if (tStop > h.tStop) {
            hold(h.out.gain, now);
            h.out.gain.setValueAtTime(v.gain, tStop - 0.1);
            h.out.gain.linearRampToValueAtTime(0, tStop);
            for (const s of h.srcs) s.stop(tStop);
            clearTimeout(h.timer);
            h.timer = setTimeout(() => h.out.disconnect(), (tStop - now + 0.2) * 1000);
            h.tStop = tStop;
        }
    }
}

// 자동화 고정
function hold(param, t) {
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
    else {
        param.cancelScheduledValues(t);
        param.setValueAtTime(param.value, t);
    }
}

function playNoise(c, dest, center, q, ts, dur, gain) {
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = center;
    bp.Q.value = q;
    const g = c.createGain();
    const fade = Math.min(0.003, dur / 3);
    g.gain.setValueAtTime(0, ts);
    g.gain.linearRampToValueAtTime(gain, ts + fade);
    g.gain.setValueAtTime(gain, ts + dur - fade);
    g.gain.linearRampToValueAtTime(0, ts + dur);
    src.connect(bp).connect(g).connect(dest);
    src.start(ts);
    src.stop(ts + dur + 0.01);
}

// 백색 노이즈
const _noise = new WeakMap();
function noiseBuffer(c) {
    let b = _noise.get(c);
    if (!b) {
        b = c.createBuffer(1, c.sampleRate, c.sampleRate);
        const d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        _noise.set(c, b);
    }
    return b;
}

