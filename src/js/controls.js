// 컨트롤 매핑

export const CONTROLS = [
    { id: 'size', kind: 'knob', label: '크기', min: 0.8, max: 1.2, cc: null }, // 크기 범위
    { id: 'spacing', kind: 'knob', ui: 'slider', label: '자간', min: 0.8, max: 1.3, cc: null }, // 자간 범위
    { id: 'leading', kind: 'knob', ui: 'slider', label: '행간', min: 0.85, max: 1.8, cc: null }, // 행간 범위

    { id: 'weather', kind: 'button', label: '날씨', text: '오늘 날씨 어때?', cc: null }, // 날씨 문장
    { id: 'meal', kind: 'button', label: '밥', text: '밥 먹었어?', cc: null },
    {
        id: 'hello',
        kind: 'button',
        label: '안녕',
        text: '안녕',
        flip: 'bye',
        hints: [
            '상대는 방금 너를 만나 "안녕"이라고 인사했다. 만남의 인사로 받아들이고 대답한다.',
            '상대는 지금 떠나면서 "안녕"이라고 작별 인사를 했다. 떠나는 사람에게 하는 말로 대답한다.',
        ],
        cc: null,
    },
    { id: 'bye', kind: 'toggle', group: 'preset', label: 'hi ↔ bye', cc: null }, // 스위치 극성

    { id: 'joke', kind: 'toggle', label: '농담', cc: null },
    { id: 'question', kind: 'toggle', label: '질문', cc: null },

    { id: 'send', kind: 'button', label: '보내기', cc: null },

    { id: 'paging', kind: 'toggle', label: '5자씩', hidden: true, cc: null }, // 페이지 토글
    { id: 'glyphmode', kind: 'button', label: '표시 모드', hidden: true, cc: null }, // 모드 순환
    { id: 'clear', kind: 'button', label: '지우기', hidden: true, cc: null },
];

// 컨트롤 찾기
export function resolveControl(m) {
    if (m.id != null) return CONTROLS.find(c => c.id === m.id) ?? null;
    if (m.cc != null) return CONTROLS.find(c => c.cc === m.cc) ?? null;
    return null;
}

// 노브 배율
export function knobToMult(c, v, range = null, anchor = 0.5) {
    v = Math.max(0, Math.min(1, v));
    const [min, max] = range ?? [c.min, c.max];
    const a = Math.max(0, Math.min(1, anchor));
    if (v <= a) return a > 0 ? min + (1 - min) * (v / a) : 1;
    return 1 + (max - 1) * ((v - a) / (1 - a));
}

// 상대 노브
const KNOB_CONVERGE = 1.5;
// 노브 상태
export function moveKnob(st, v) {
    if (!st) return { v, a: v };
    st.a += (0.5 - st.a) * Math.min(1, KNOB_CONVERGE * Math.abs(v - st.v));
    st.v = v;
    return st;
}
export function rebaseKnob(st) {
    st.a = st.v;
}

// 노브 필드
const KNOB_FIELD = { size: 'sylSize', spacing: 'wrapStep', leading: 'lineHeightRatio' };

// 노브 범위
export function knobSnapshot(receiver) {
    const out = {};
    for (const id of Object.keys(KNOB_FIELD)) {
        const field = receiver?.knobFields?.[id] ?? KNOB_FIELD[id];
        const value = receiver?.[field];
        if (typeof value !== 'number') continue;
        out[id] = { field, value: +value.toFixed(4), base: +(receiver._ctlBase?.[field] ?? value).toFixed(4) };
    }
    return out;
}

export function applyKnob(receiver, c, v, anchor = 0.5) {
    const field = receiver?.knobFields?.[c.id] ?? KNOB_FIELD[c.id];
    if (!receiver || !field || typeof receiver[field] !== 'number') return false;
    receiver._ctlBase ??= {};
    receiver._ctlBase[field] ??= receiver[field];
    receiver[field] = receiver._ctlBase[field] * knobToMult(c, v, receiver.knobRange?.[c.id], anchor);
    return true;
}
