// receiver 관리

import { SoraReceiver } from './sora.js';
import { SignalReceiver } from './signal.js';
import { DandelionReceiver } from './dandelion.js';
import { MyceliumReceiver } from './mycelium.js';

const REGISTRY = {
    sora:            SoraReceiver,
    signal:          SignalReceiver,
    dandelion:       DandelionReceiver,
    mycelium:        MyceliumReceiver,
};

export class ReceiverManager {
    constructor(canvas = null) {
        this._canvas = canvas;
        this._current = null;
        this._name = null;
    }

    // receiver 설정
    async setReceiver(name, opts = {}) {
        if (this._name === name) return;
        if (this._current) {
            this._current.dispose();
            this._current = null;
        }
        const Cls = REGISTRY[name];
        if (!Cls) throw new Error(`Unknown receiver: ${name}`);
        // 캔버스 교체
        if (this._canvas?.parentNode) {
            // 컨텍스트 해제
            try {
                this._canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
            } catch {
                // 해제 실패
            }
            const fresh = document.createElement('canvas');
            fresh.id = this._canvas.id;
            fresh.className = this._canvas.className;
            fresh.style.cssText = this._canvas.style.cssText;
            this._canvas.parentNode.replaceChild(fresh, this._canvas);
            this._canvas = fresh;
        }
        this._current = new Cls(opts);
        this._name = name;
        // 사운드 핸들러
        this._current.onSyllableStart = syl => this.onSyllableStart?.(syl, name);
        await this._current.init(this._canvas);
    }

    update(...args) {
        this._current?.update(...args);
    }

    get name() {
        return this._name;
    }
    get current() {
        return this._current;
    }

    dispose() {
        this._current?.dispose();
        this._current = null;
        this._name = null;
    }
}
