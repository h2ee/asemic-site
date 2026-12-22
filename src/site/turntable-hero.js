// 첫 화면 원판
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import installationUrl from './assets/models/installation.glb?url';
import { renderDpr } from '../js/renderRes.js';

// 판
const SIDE = { w: 398, h: 717 };
const DISC = { cx: 36 + 686.5 / 2, cy: 543 + 87.5 / 2, rx: 686.5 / 2, ry: 87.5 / 2 };
const OBJ_R = 0.65; // 사물 반지름
const OBJ_SCALE = 0.8; // 사물 크기
// 회전 순서
const TURN_ORDER = ['mycelium', 'signal', 'dandelion', 'sora'];
// 왼쪽 앞
const FRONT_LEFT = (-30 * Math.PI) / 180; // 앞쪽 각도
const INK = 0x000000;

// 바깥 윤곽선
function outline(geo) {
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const size = bb.getSize(new THREE.Vector3()).toArray();
    const t = size.indexOf(Math.min(...size)); // 두께 축
    const [ax, bx] = [0, 1, 2].filter(i => i !== t);
    const pos = geo.getAttribute('position');
    const idx = geo.index ? geo.index.array : [...Array(pos.count).keys()];
    const P = i => [pos.getX(i), pos.getY(i), pos.getZ(i)];
    // 칸 크기
    const coords = [...new Set([...Array(pos.count).keys()].map(i => P(i)[ax].toFixed(5)))].map(Number).sort((x, y) => x - y);
    let cell = Infinity;
    for (let i = 1; i < coords.length; i++) if (coords[i] - coords[i - 1] > 1e-5) cell = Math.min(cell, coords[i] - coords[i - 1]);
    const a0 = bb.min.getComponent(ax);
    const b0 = bb.min.getComponent(bx);
    const na = Math.round(size[ax] / cell);
    const nb = Math.round(size[bx] / cell);
    const tMax = bb.max.getComponent(t);
    const tMin = bb.min.getComponent(t);
    // 앞면
    const front = [];
    for (let i = 0; i < idx.length; i += 3) {
        const v = [P(idx[i]), P(idx[i + 1]), P(idx[i + 2])];
        if (v.every(p => Math.abs(p[t] - tMax) < 1e-5)) front.push(v.map(p => [p[ax], p[bx]]));
    }
    const inTri = (x, y, [p, q, r]) => {
        const d = (u, v, w) => (u[0] - w[0]) * (v[1] - w[1]) - (v[0] - w[0]) * (u[1] - w[1]);
        const d1 = d([x, y], p, q);
        const d2 = d([x, y], q, r);
        const d3 = d([x, y], r, p);
        return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
    };
    const on = (i, j) => i >= 0 && j >= 0 && i < na && j < nb && filled[i * nb + j];
    const filled = new Uint8Array(na * nb);
    for (let i = 0; i < na; i++)
        for (let j = 0; j < nb; j++) {
            const x = a0 + (i + 0.5) * cell;
            const y = b0 + (j + 0.5) * cell;
            filled[i * nb + j] = front.some(tri => inTri(x, y, tri)) ? 1 : 0;
        }
    const out = [];
    const pt = (i, j, tv) => {
        const v = [0, 0, 0];
        v[ax] = a0 + i * cell;
        v[bx] = b0 + j * cell;
        v[t] = tv;
        return v;
    };
    const seg = (p, q) => out.push(...p, ...q);
    for (let i = 0; i < na; i++)
        for (let j = 0; j < nb; j++) {
            if (!on(i, j)) continue;
            const sides = [
                [on(i - 1, j), [i, j], [i, j + 1]],
                [on(i + 1, j), [i + 1, j], [i + 1, j + 1]],
                [on(i, j - 1), [i, j], [i + 1, j]],
                [on(i, j + 1), [i, j + 1], [i + 1, j + 1]],
            ];
            for (const [n, p, q] of sides) if (!n) for (const tv of [tMin, tMax]) seg(pt(...p, tv), pt(...q, tv));
        }
    // 꺾이는 꼭짓점
    for (let i = 0; i <= na; i++)
        for (let j = 0; j <= nb; j++) {
            const c = [on(i - 1, j - 1), on(i, j - 1), on(i - 1, j), on(i, j)];
            const n = c.filter(Boolean).length;
            if (n === 1 || n === 3 || (n === 2 && c[0] === c[3])) seg(pt(i, j, tMin), pt(i, j, tMax));
        }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    return g;
}

export async function mountTurntable(box) {
    const canvas = document.createElement('canvas');
    box.append(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);

    const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
    const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync(installationUrl);
    draco.dispose();
    const src = gltf.scene;
    src.updateMatrixWorld(true);
    const tt = src.getObjectByName('turntable');

    // 사물
    const faces = {};
    const mkFace = () =>
        new THREE.MeshBasicMaterial({
            color: 0xffffff,
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1,
        });
    const line = new THREE.LineBasicMaterial({ color: INK });
    const ttInv = tt ? new THREE.Matrix4().copy(tt.matrixWorld).invert() : new THREE.Matrix4();
    const spin = new THREE.Group(); // 판
    const objs = [];
    let r0 = 0;
    let top0 = Infinity; // 판 윗면 높이
    for (const name of TURN_ORDER) {
        const o = src.getObjectByName(`obj_${name}`);
        if (!o) continue;
        const g = new THREE.Group();
        const face = (faces[name] = mkFace());
        o.traverse(m => {
            if (!m.isMesh) return;
            const mat = new THREE.Matrix4().multiplyMatrices(ttInv, m.matrixWorld);
            const mesh = new THREE.Mesh(m.geometry.clone().applyMatrix4(mat), face);
            mesh.add(new THREE.LineSegments(outline(m.geometry).applyMatrix4(mat), line)); // 두께 축
            g.add(mesh);
        });
        const b = new THREE.Box3().setFromObject(g);
        const c = b.getCenter(new THREE.Vector3());
        r0 = Math.max(r0, Math.hypot(c.x, c.z));
        top0 = Math.min(top0, b.min.y);
        objs.push(g);
        spin.add(g);
    }
    if (!objs.length) throw new Error('installation.glb 에 obj_* 가 없다');
    // 사물 크기
    if (OBJ_SCALE !== 1)
        for (const g of objs) {
            const b = new THREE.Box3().setFromObject(g);
            const p = new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2);
            g.position.copy(p).multiplyScalar(1 - OBJ_SCALE);
            g.scale.setScalar(OBJ_SCALE);
        }
    const k = (DISC.rx * OBJ_R) / (r0 || 1);
    spin.scale.setScalar(k);
    spin.position.y = -top0 * k;

    const scene = new THREE.Scene();
    scene.add(spin);

    // 정사영 카메라
    const elev = Math.asin(DISC.ry / DISC.rx);
    const camera = new THREE.OrthographicCamera(-DISC.cx, SIDE.w - DISC.cx, DISC.cy, -(SIDE.h - DISC.cy), 1, 5000);
    camera.position.set(0, Math.sin(elev) * 2000, Math.cos(elev) * 2000);
    camera.lookAt(0, 0, 0);

    let raf = 0;
    const render = () => renderer.render(scene, camera);
    function resize() {
        const w = box.clientWidth;
        const h = box.clientHeight;
        if (!w || !h) return;
        renderer.setPixelRatio(renderDpr(2, w, h));
        renderer.setSize(w, h, false);
        render();
    }
    new ResizeObserver(resize).observe(box);
    resize();

    const angleOf = name => -((TURN_ORDER.indexOf(name) * Math.PI) / 2) + FRONT_LEFT;
    const paint = front => {
        for (const n in faces) faces[n].color.set(n === front ? 0x000000 : 0xffffff);
    };
    paint('mycelium');
    spin.rotation.y = angleOf('mycelium');
    render();

    return {
        to(name) {
            if (!TURN_ORDER.includes(name)) return;
            paint(name);
            const from = spin.rotation.y;
            let target = angleOf(name);
            target += Math.round((from - target) / (2 * Math.PI)) * 2 * Math.PI; // 최단 회전
            cancelAnimationFrame(raf);
            if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
                spin.rotation.y = target;
                render();
                return;
            }
            const t0 = performance.now();
            const dur = 900 + Math.abs(target - from) * 500;
            const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
            const step = now => {
                const t = Math.min(1, (now - t0) / dur);
                spin.rotation.y = from + (target - from) * ease(t);
                render();
                if (t < 1) raf = requestAnimationFrame(step);
            };
            raf = requestAnimationFrame(step);
        },
    };
}
