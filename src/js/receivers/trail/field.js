// 밀도장

import { link, uniforms, makeTarget, dropTarget, makeQuadVAO } from './glutil.js';
import stampVertSrc from './stamp.vert';
import stampFragSrc from './stamp.frag';
import quadVertSrc from './quad.vert';
import compositeFragSrc from './composite.frag';

export const FLOATS_PER_SEG = 8;

export function createField(gl, quadBuf) {
    // float 확장
    if (!gl.getExtension('EXT_color_buffer_half_float') && !gl.getExtension('EXT_color_buffer_float'))
        console.warn('[field] float 렌더타겟 확장이 없습니다 — 밀도 누적이 8bit 로 깎입니다');

    const stampProg = link(gl, stampVertSrc, stampFragSrc, 'stamp');
    const compProg = link(gl, quadVertSrc, compositeFragSrc, 'composite');
    const uStamp = uniforms(gl, stampProg);
    const uComp = uniforms(gl, compProg);

    const instBuf = gl.createBuffer();
    let instCapacity = 0;

    // 스탬프 VAO
    const stampVAO = gl.createVertexArray();
    gl.bindVertexArray(stampVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    const STRIDE = FLOATS_PER_SEG * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, STRIDE, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);

    const compVAO = makeQuadVAO(gl, quadBuf);

    let fw = 1,
        fh = 1,
        cssW = 1,
        cssH = 1,
        pxPerTexel = 1;
    let baked = null;
    let live = null;

    // 리사이즈
    function resize(nextCssW, nextCssH, nextFw, nextFh) {
        cssW = nextCssW;
        cssH = nextCssH;
        fw = Math.max(1, nextFw);
        fh = Math.max(1, nextFh);
        pxPerTexel = cssW / fw;
        dropTarget(gl, baked);
        dropTarget(gl, live);
        baked = makeTarget(gl, fw, fh);
        live = makeTarget(gl, fw, fh);
    }

    function clear(which) {
        const t = which === 'baked' ? baked : live;
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
        gl.viewport(0, 0, fw, fh);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // 스탬프 데이터
    function stamp(which, data, count) {
        if (!count) return;
        const t = which === 'baked' ? baked : live;

        gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
        if (data.length > instCapacity) {
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
            instCapacity = data.length;
        } else {
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
        gl.viewport(0, 0, fw, fh);
        gl.useProgram(stampProg);
        gl.bindVertexArray(stampVAO);
        gl.uniform2f(uStamp('u_cssSize'), cssW, cssH);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE); // 밀도 누적
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    function composite(p, viewW, viewH) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, viewW, viewH);
        gl.disable(gl.BLEND);
        gl.useProgram(compProg);
        gl.bindVertexArray(compVAO);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, baked.tex);
        gl.uniform1i(uComp('u_baked'), 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, live.tex);
        gl.uniform1i(uComp('u_live'), 1);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, p.growthTex ?? baked.tex);
        gl.uniform1i(uComp('u_growth'), 2);

        gl.uniform2f(uComp('u_texel'), 1 / fw, 1 / fh);
        gl.uniform1f(uComp('u_pxPerTexel'), pxPerTexel);
        gl.uniform1f(uComp('u_th'), p.th);
        gl.uniform1f(uComp('u_compCap'), p.compCap ?? 0);
        gl.uniform1f(uComp('u_edge'), p.edge);
        gl.uniform3fv(uComp('u_paper'), p.paper);
        gl.uniform3fv(uComp('u_ink'), p.ink);
        gl.uniform1i(uComp('u_shade'), p.shade);
        gl.uniform3fv(uComp('u_light'), p.light);
        gl.uniform1f(uComp('u_normalZ'), p.normalZ);
        gl.uniform1f(uComp('u_amb'), p.amb);
        gl.uniform1f(uComp('u_diff'), p.diff);
        gl.uniform1f(uComp('u_spec'), p.spec);
        gl.uniform1f(uComp('u_specPow'), p.specPow);
        gl.uniform1f(uComp('u_fres'), p.fres);
        gl.uniform1f(uComp('u_bands'), p.bands);
        gl.uniform3fv(uComp('u_growInk'), p.growInk);
        gl.uniform1f(uComp('u_growGain'), p.growGain);
        gl.uniform1f(uComp('u_growOpacity'), p.growOpacity);
        gl.uniform2f(uComp('u_cssSize'), cssW, cssH);
        const px = Array.isArray(p.pixel) ? p.pixel : [p.pixel ?? 0, p.pixel ?? 0];
        gl.uniform1f(uComp('u_pixel'), px[0]);
        gl.uniform1f(uComp('u_pixelHi'), px[1]);
        gl.uniform2f(uComp('u_pixelVar'), p.pixelVar?.block ?? 12, p.pixelVar?.scale ?? 0.02);
        gl.uniform2fv(uComp('u_origin'), p.origin ?? [0, 0]);
        const G = p.grain ?? {};
        gl.uniform4f(uComp('u_grain'), G.amount ?? 0, G.freq ?? 1, G.warp ?? 0, G.scale ?? 0.03);
        gl.uniform1f(uComp('u_grainWidth'), G.width ?? 0.35);

        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.bindVertexArray(null);
    }

    const textures = () => ({ baked: baked.tex, live: live.tex });
    const texel = () => [1 / fw, 1 / fh];

    return { resize, clear, stamp, composite, textures, texel };
}
