// 따옴표·줄바꿈을 지원하는 CSV 파서
export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const rows = []; let row = [], cur = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows;
}

const ALIASES = {
  line: ['노선', '과목', 'line'], station: ['역', '주제', 'station'],
  body: ['문제', '문제본문', '본문', 'question', 'body'],
  o1: ['보기1', '1번', 'option1', 'o1'], o2: ['보기2', '2번', 'option2', 'o2'],
  o3: ['보기3', '3번', 'option3', 'o3'], o4: ['보기4', '4번', 'option4', 'o4'],
  answer: ['정답', '정답번호', 'answer'], explanation: ['해설', 'explanation'], difficulty: ['난이도', 'difficulty']
};

// 헤더를 인식해 문제 객체 배열로 변환. 오류가 있는 행은 errors에 담는다.
export function mapRows(rows) {
  if (!rows.length) return { items: [], errors: ['빈 파일입니다.'], missing: ['문제'] };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const idx = {};
  for (const k of Object.keys(ALIASES)) idx[k] = head.findIndex((h) => ALIASES[k].some((a) => a.toLowerCase() === h));
  const missing = ['body', 'o1', 'o2', 'o3', 'o4', 'answer'].filter((k) => idx[k] < 0);
  const items = [], errors = [];
  if (missing.length) return { items, errors, missing };
  rows.slice(1).forEach((r, n) => {
    const g = (k) => (idx[k] >= 0 ? (r[idx[k]] || '').trim() : '');
    const ans = parseInt(g('answer'), 10);
    const opts = [g('o1'), g('o2'), g('o3'), g('o4')];
    if (!g('body')) { errors.push(`${n + 2}행: 문제 본문이 비어 있어요.`); return; }
    if (opts.some((o) => !o)) { errors.push(`${n + 2}행: 보기가 4개가 아니에요.`); return; }
    if (!(ans >= 1 && ans <= 4)) { errors.push(`${n + 2}행: 정답은 1~4 숫자여야 해요.`); return; }
    const d = parseInt(g('difficulty'), 10);
    items.push({ line: g('line'), station: g('station'), body: g('body'), options: opts, answer: ans, explanation: g('explanation'), difficulty: d >= 1 && d <= 5 ? d : 3 });
  });
  return { items, errors, missing: [] };
}
