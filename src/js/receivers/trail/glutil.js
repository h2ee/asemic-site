// GL 유틸

export function compile(gl, type, src, label) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
        console.error(`[${label}] ${gl.getShaderInfoLog(sh)}`);
    return sh;
}

export function link(gl, vertSrc, fragSrc, label) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vertSrc, label + '.vert'));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fragSrc, label + '.frag'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
        console.error(`[${label}] ${gl.getProgramInfoLog(p)}`);
    return p;
}

// location 캐시
export function uniforms(gl, prog) {
    const cache = new Map();
    return name => {
        if (!cache.has(name)) cache.set(name, gl.getUniformLocation(prog, name));
        return cache.get(name);
    };
}

// 렌더타겟
export function makeTarget(gl, w, h, opts = {}) {
    const internal = opts.internal ?? gl.RGBA16F;
    const type = opts.type ?? gl.HALF_FLOAT;
    const filter = opts.filter ?? gl.LINEAR;
    const data = opts.data ?? null;

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        console.error(`[glutil] FBO incomplete (${w}x${h})`);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    return { tex, fbo, w, h };
}

export function dropTarget(gl, t) {
    if (!t) return;
    gl.deleteTexture(t.tex);
    gl.deleteFramebuffer(t.fbo);
}

// 전체 화면 쿼드
export const QUAD_VERTS = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);

export function makeQuadBuffer(gl) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, QUAD_VERTS, gl.STATIC_DRAW);
    return buf;
}

export function makeQuadVAO(gl, quadBuf) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return vao;
}

// ping-pong
export function makePingPong(gl, w, h, opts) {
    let a = makeTarget(gl, w, h, opts);
    let b = makeTarget(gl, w, h, opts);
    return {
        get read() {
            return a;
        },
        get write() {
            return b;
        },
        swap() {
            const t = a;
            a = b;
            b = t;
        },
        drop() {
            dropTarget(gl, a);
            dropTarget(gl, b);
        },
    };
}
