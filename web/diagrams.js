// 문제에 붙는 내장 도식. 문제의 image_path가 'svg:이름' 이면 여기서 그림을 만들어 보여줍니다.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const wrap = (w, h, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="'Noto Sans KR','Malgun Gothic',sans-serif" font-size="13"><rect width="${w}" height="${h}" fill="#fff"/>${inner}</svg>`;
const text = (x, y, t, o = '') => `<text x="${x}" y="${y}" fill="#151A24" ${o}>${esc(t)}</text>`;
const line = (x1, y1, x2, y2, o = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#5A6478" stroke-width="1.5" ${o}/>`;
function entity(x, y, w, title, cols) {
  const h = 28 + cols.length * 20 + 6;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#fff" stroke="#2F5BE0" stroke-width="1.5"/><rect x="${x}" y="${y}" width="${w}" height="28" rx="4" fill="#E8EEFF" stroke="#2F5BE0" stroke-width="1.5"/>`
    + text(x + w / 2, y + 19, title, 'text-anchor="middle" font-weight="700"')
    + cols.map((c, i) => text(x + 10, y + 28 + 20 * i + 16, c)).join('');
}
function grid(x, y, widths, head, rows) {
  const rh = 28; let out = ''; const total = widths.reduce((a, b) => a + b, 0);
  [head, ...rows].forEach((r, ri) => {
    let cx = x;
    r.forEach((c, ci) => {
      out += `<rect x="${cx}" y="${y + ri * rh}" width="${widths[ci]}" height="${rh}" fill="${ri === 0 ? '#E8EEFF' : '#fff'}" stroke="#94A3B8"/>`
        + text(cx + widths[ci] / 2, y + ri * rh + 18, c, `text-anchor="middle" ${ri === 0 ? 'font-weight="700"' : ''}`);
      cx += widths[ci];
    });
  });
  return { svg: out, bottom: y + (rows.length + 1) * rh, right: x + total };
}

const D = {};
D.norm1 = () => {
  const g = grid(20, 36, [74, 74, 74, 74, 74, 74, 50], ['강좌번호', '강좌명', '강사번호', '강사명', '학생번호', '학생명', '점수'],
    [['C1', 'DB설계', 'P1', '김교수', 'S1', '이학생', '90'], ['C1', 'DB설계', 'P1', '김교수', 'S2', '박학생', '85'], ['C2', 'SQL', 'P2', '최교수', 'S1', '이학생', '92']]);
  return wrap(540, 250, text(20, 24, '강좌수강 릴레이션', 'font-weight="700"') + g.svg
    + text(20, g.bottom + 26, '기본키: (강좌번호, 학생번호)') + text(20, g.bottom + 46, '함수 종속: 강좌번호 → 강좌명, 강사번호  /  강사번호 → 강사명  /  학생번호 → 학생명'));
};
D.bcnf = () => {
  const g = grid(20, 36, [90, 90, 90], ['학번', '과목', '교수'], [['100', 'DB', '김'], ['100', 'SQL', '이'], ['200', 'DB', '김'], ['200', 'SQL', '박']]);
  return wrap(310, 230, text(20, 24, '수강 릴레이션', 'font-weight="700"') + g.svg + text(20, g.bottom + 26, '(학번, 과목) → 교수') + text(20, g.bottom + 46, '교수 → 과목'));
};
D.hist = () => wrap(500, 190, entity(20, 30, 150, '고객', ['고객번호', '고객명']) + entity(270, 30, 210, '고객직장이력', ['고객번호', '직장명', '시작일자', '종료일자'])
  + line(170, 70, 270, 70) + text(176, 62, '1') + text(252, 62, 'N') + text(20, 180, '예) 고객 한 명이 A사 → B사 → A사 순서로 이직할 수 있음'));
D.order = () => wrap(480, 150, entity(20, 30, 150, '주문', ['주문번호', '주문일자']) + entity(310, 30, 150, '상품', ['상품코드', '상품명'])
  + line(170, 62, 310, 62) + text(172, 54, 'M') + text(296, 54, 'N') + text(20, 138, '한 주문에 같은 상품이 옵션을 달리해 여러 번 담길 수 있음'));
D.subtype = () => wrap(500, 250, entity(150, 14, 200, '계약', ['계약번호', '계약일자', '계약금액', '상대방명'])
  + line(250, 128, 250, 160) + line(105, 160, 395, 160) + line(105, 160, 105, 176) + line(395, 160, 395, 176)
  + `<circle cx="250" cy="144" r="8" fill="#fff" stroke="#5A6478" stroke-width="1.5"/>`
  + entity(20, 176, 170, '매출계약', ['납품일자']) + entity(310, 176, 170, '구매계약', ['검수일자']));
D.excl = () => wrap(500, 230, entity(20, 14, 170, '법인고객', ['법인고객번호', '법인명']) + entity(310, 14, 170, '개인고객', ['개인고객번호', '고객명'])
  + entity(165, 140, 170, '계약', ['계약번호', '법인고객번호', '개인고객번호'])
  + line(250, 140, 105, 82) + line(250, 140, 395, 82) + `<path d="M190 112 Q250 88 310 112" fill="none" stroke="#D32F3C" stroke-width="2"/>` + `<text x="250" y="100" fill="#D32F3C" text-anchor="middle" font-weight="700">배타</text>`);
D.chain = () => wrap(510, 160, entity(10, 30, 100, '고객', ['고객번호', '고객명']) + entity(140, 30, 100, '주문', ['주문번호', '고객번호', '주문일자'])
  + entity(270, 30, 110, '주문상세', ['주문번호', '순번', '상품코드', '금액']) + entity(410, 30, 90, '상품', ['상품코드', '상품명'])
  + line(110, 62, 140, 62) + line(240, 62, 270, 62) + line(380, 62, 410, 62) + text(112, 54, '1') + text(130, 54, 'N') + text(242, 54, '1') + text(258, 54, 'N') + text(382, 54, 'N') + text(400, 54, '1'));
D.multi = () => wrap(240, 190, entity(20, 20, 200, '회원', ['회원번호', '회원명', '연락처1', '연락처2', '연락처3', '등급']));
D.crud = () => {
  const g = grid(20, 36, [120, 64, 64, 64, 64], ['프로세스', '고객', '상품', '주문', '출고'],
    [['주문접수', 'R', 'R', 'C', ''], ['주문취소', '', '', 'U', ''], ['출고처리', '', '', 'R', 'C'], ['고객등록', 'C', '', '', ''], ['상품조회', '', 'R', '', ''], ['배송조회', '', '', 'R', 'R']]);
  return wrap(400, 250, text(20, 24, 'CRUD 매트릭스', 'font-weight="700"') + g.svg + text(20, g.bottom + 24, 'C 생성 · R 조회 · U 수정 · D 삭제'));
};

export function diagramUrl(name) {
  const f = D[name]; if (!f) return null;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(f());
}
export const DIAGRAM_NAMES = Object.keys(D);
