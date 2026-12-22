// 사이트 빌드 설정
import { defineConfig } from 'vite';
import glsl from 'vite-plugin-glsl';
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve('src/site');

// Draco 디코더
const DRACO_DIR = path.resolve('node_modules/three/examples/jsm/libs/draco/gltf');
const DRACO_FILES = ['draco_wasm_wrapper.js', 'draco_decoder.wasm', 'draco_decoder.js'];
function dracoDecoder() {
    return {
        name: 'site-draco-decoder',
        configureServer(server) {
            server.middlewares.use(`${BASE}draco`, (req, res, next) => {
                const name = path.basename(req.url.split('?')[0]);
                if (!DRACO_FILES.includes(name)) return next();
                res.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
                res.end(fs.readFileSync(path.join(DRACO_DIR, name)));
            });
        },
        generateBundle() {
            for (const name of DRACO_FILES)
                this.emitFile({ type: 'asset', fileName: `draco/${name}`, source: fs.readFileSync(path.join(DRACO_DIR, name)) });
        },
    };
}

// 배포 주소
const BASE = '/asemic-site/';

export default defineConfig({
    root,
    base: BASE,
    publicDir: path.resolve('public'),
    plugins: [glsl(), dracoDecoder()], // GLSL 플러그인
    assetsInclude: ['**/*.glb'],
    server: {
        host: 'localhost',
        port: 5174,
        // 파일 접근 허용
        fs: { allow: [path.resolve('.')] },
    },
    build: {
        target: 'esnext', // 빌드 대상
        outDir: path.resolve('dist'),
        emptyOutDir: true,
        // 페이지 입력
        rollupOptions: {
            input: {
                index: path.join(root, 'index.html'),
                concept: path.join(root, 'concept.html'),
                design: path.join(root, 'design.html'),
                interaction: path.join(root, 'interaction.html'),
            },
        },
    },
});
