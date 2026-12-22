// GPU 파티클

import { link, uniforms, makeQuadVAO, makeTarget, dropTarget } from './glutil.js';
import quadVertSrc from './quad.vert';
import updateFragSrc from './pupdate.frag';
import particleVertSrc from './particle.vert';
import particleFragSrc from './particle.frag';

export function createParticles(gl, quadBuf, side = 128) {
    const canFloat = !!gl.getExtension('EXT_color_buffer_float');
    if (!canFloat)
        console.warn('[particles] EXT_color_buffer_float 없음 — 16F 로 대체(위치 정밀도 저하)');
    const fmt = canFloat
        ? { internal: gl.RGBA32F, type: gl.FLOAT, filter: gl.NEAREST }
        : { internal: gl.RGBA16F, type: gl.HALF_FLOAT, filter: gl.NEAREST };

    const updateProg = link(gl, quadVertSrc, updateFragSrc, 'pupdate');
    const drawProg = link(gl, particleVertSrc, particleFragSrc, 'particle');
    const uU = uniforms(gl, updateProg);
    const uD = uniforms(gl, drawProg);
    const quadVAO = makeQuadVAO(gl, quadBuf);
    const emptyVAO = gl.createVertexArray(); // 빈 VAO

    const count = side * side;
    let a = null,
        b = null;
    let cssW = 1,
        cssH = 1,
        frame = 0; // 해시 시간축

    // 초기 상태
    function initData() {
        const d = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) {
            d[i * 4 + 0] = 0;
            d[i * 4 + 1] = 0;
            d[i * 4 + 2] = 0; // 수명
            d[i * 4 + 3] = Math.random(); // 시드
        }
        return d;
    }

    function reset() {
        dropTarget(gl, a);
        dropTarget(gl, b);
        a = makeTarget(gl, side, side, { ...fmt, data: initData() });
        b = makeTarget(gl, side, side, fmt);
    }

    function resize(nextCssW, nextCssH) {
        cssW = nextCssW;
        cssH = nextCssH;
        if (!a) reset();
    }

    function step(p) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, b.fbo);
        gl.viewport(0, 0, side, side);
        gl.disable(gl.BLEND);
        gl.useProgram(updateProg);
        gl.bindVertexArray(quadVAO);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, a.tex);
        gl.uniform1i(uU('u_prev'), 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, p.bakedTex);
        gl.uniform1i(uU('u_baked'), 1);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, p.liveTex);
        gl.uniform1i(uU('u_live'), 2);

        gl.uniform2fv(uU('u_fieldTexel'), p.fieldTexel);
        gl.uniform2f(uU('u_cssSize'), cssW, cssH);
        gl.uniform1f(uU('u_time'), p.time);
        gl.uniform1ui(uU('u_frame'), frame++ >>> 0);
        gl.uniform1f(uU('u_dt'), p.dt);
        gl.uniform1f(uU('u_th'), p.th);
        gl.uniform1f(uU('u_compCap'), p.compCap ?? 0);
        gl.uniform1f(uU('u_spawnTol'), p.spawnTol);
        gl.uniform1f(uU('u_spawnRate'), p.spawnRate);
        gl.uniform1f(uU('u_lifespan'), p.lifespan);
        gl.uniform1f(uU('u_lifeVar'), p.lifeVar);
        gl.uniform1f(uU('u_curlAmp'), p.curlAmp);
        gl.uniform1f(uU('u_curlScale'), p.curlScale);
        gl.uniform1f(uU('u_curlSpeed'), p.curlSpeed);
        gl.uniform1f(uU('u_flow'), p.flow);
        gl.uniform1f(uU('u_repel'), p.repel);

        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        const t = a; // 교체
        a = b;
        b = t;
    }

    // 블렌딩
    function draw(p, viewW, viewH, dpr) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, viewW, viewH);
        gl.enable(gl.BLEND);
        // 알파
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(drawProg);
        gl.bindVertexArray(emptyVAO);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, a.tex);
        gl.uniform1i(uD('u_state'), 0);
        gl.uniform2i(uD('u_stateSize'), side, side);
        gl.uniform2f(uD('u_cssSize'), cssW, cssH);
        gl.uniform1f(uD('u_size'), p.size);
        gl.uniform1f(uD('u_dpr'), dpr);
        gl.uniform3fv(uD('u_ink'), p.ink);
        gl.uniform1f(uD('u_opacity'), p.opacity);

        gl.drawArrays(gl.POINTS, 0, count);
        gl.bindVertexArray(null);
        gl.disable(gl.BLEND);
    }

    return { resize, reset, step, draw };
}
