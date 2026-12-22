// 자산 경로
export const asset = path => `${import.meta.env.BASE_URL}${path}`;

// 폰트 등록
let _injected = false;
export function injectFonts() {
    if (_injected) return;
    _injected = true;
    const style = document.createElement('style');
    style.textContent = `
@font-face {
    font-family: 'Inconsolata';
    src: url('${asset('fonts/Inconsolata.otf')}') format('opentype');
    font-display: block;
}
@font-face {
    font-family: 'MonoplexKR';
    src: url('${asset('fonts/MonoplexKR-Regular.ttf')}') format('truetype');
    font-display: block;
}`;
    document.head.appendChild(style);
}
