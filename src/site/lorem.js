// 한글 로렘
const LOREM_WORDS = (
    '바람 물결 그늘 소리 이슬 뿌리 저녁 안개 모래 나무 기억 조각 숨결 마음 하늘 별빛 계절 구름 ' +
    '빗방울 들판 골목 창문 노을 새벽 강물 돌담 언덕 손끝 발자국 이야기 천천히 조용히 멀리 가끔 ' +
    '어느새 다시 함께 오래 흘러가는 머무는 떨리는 번지는 스며드는 깊은 작은 낮은 둥근 투명한 ' +
    '흩어지고 이어지고 남아 있다 지나간다 기다린다 돌아온다 흔들린다 피어난다 잠긴다'
).split(' ');

export function loremKo(sylCount = 30) {
    const out = [];
    let n = 0;
    while (n < sylCount) {
        let w = LOREM_WORDS[Math.floor(Math.random() * LOREM_WORDS.length)];
        const room = sylCount - n;
        if ([...w].length > room) w = [...w].slice(0, room).join('');
        out.push(w);
        n += [...w].length;
    }
    return out.join(' ') + '.';
}
