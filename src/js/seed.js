// 문장 시드
import { makeRng, hashSeed } from './receivers/trail/path.js';

const fresh = () => (Math.random() * 0x100000000) >>> 0;
let _seed = fresh();

export const turnSeed = () => _seed;
// 시드 뽑기
export function nextSeed() {
    _seed = fresh();
    return _seed;
}
// 시드 난수열
export const seededRng = (...keys) => makeRng(hashSeed(_seed, ...keys));
