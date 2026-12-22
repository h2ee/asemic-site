// 자모 로더

// 범위 변환
function remapPos(pos, from, to) {
    if (!pos || pos.every(v => v === null || v === undefined || isNaN(v))) return null;
    return pos.map(v => to[0] + ((v - from[0]) / (from[1] - from[0])) * (to[1] - to[0]));
}

// CSV 파싱
function parseCSV(text) {
    const lines = text.trim().split('\n');
    const headers = lines[0].split(',').map(h => h.trim());
    return lines.slice(1).map(line => {
        const values = line.split(',').map(v => v.trim());
        const row = {};
        headers.forEach((h, i) => {
            row[h] = values[i] ?? '';
        });
        return row;
    });
}

// 자모 로드
export async function loadJamo(options = {}) {
    const {
        // CSV 경로
        csvPath = `${import.meta.env.BASE_URL}jamo_data.csv`,
        choRange = [0, 1], // 자음 범위
    } = options;

    const res = await fetch(csvPath);
    if (!res.ok) throw new Error(`loadJamo: CSV 로드 실패 ${res.status} @ ${csvPath}`);
    const text = await res.text();
    const rows = parseCSV(text);
    if (!rows.length || !rows[0].jamo) {
        throw new Error(`loadJamo: CSV 파싱 실패 @ ${csvPath} — 응답이 CSV가 아님(HTML 폴백?)`);
    }
    const JAMO = {};

    for (const row of rows) {
        const { jamo, type } = row;
        if (!jamo) continue;

        const hasPos = row.x !== '' && row.y !== '' && row.z !== '';
        const rawPos = hasPos ? [parseFloat(row.x), parseFloat(row.y), parseFloat(row.z)] : null;

        if (type === 'cho') {
            // 초성
            JAMO[jamo] = JAMO[jamo] || {};
            JAMO[jamo].cho = {
                type: 'cho',
                pos: rawPos ? remapPos(rawPos, [0, 1], choRange) : null,
                tense: parseInt(row.tense) || 0,
                cluster: 0,
                cluster_front: null,
            };
        } else if (type === 'jong') {
            // 종성
            const key = jamo + '_jong';
            JAMO[key] = {
                type: 'jong',
                pos: rawPos ? remapPos(rawPos, [0, 1], choRange) : null,
                tense: parseInt(row.tense) || 0,
                cluster: parseInt(row.cluster) || 0,
                cluster_front: row.cluster_front || null,
            };
        } else if (type === 'jung') {
            // 모음
            JAMO[jamo] = {
                type: 'jung',
                pos: rawPos, // F1·F2·F3 Hz
                yang: parseInt(row.yang) || 0,
                diphthong: parseInt(row.diphthong) || 0,
            };
        }
    }

    return JAMO;
}
