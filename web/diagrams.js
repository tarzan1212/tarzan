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

const mono = (x, y, t, o = '') => `<text x="${x}" y="${y}" fill="#151A24" font-family="'D2Coding','Consolas',monospace" font-size="12.5" xml:space="preserve" ${o}>${esc(t)}</text>`;
D.norm2 = () => {
  const g = grid(20, 36, [80, 80, 56, 90, 66, 92], ['주문번호', '상품코드', '수량', '상품명', '단가', '주문일자'],
    [['O1', 'P10', '2', '마우스', '15000', '2026-11-02'], ['O1', 'P20', '1', '키보드', '42000', '2026-11-02'], ['O2', 'P10', '5', '마우스', '15000', '2026-11-05']]);
  return wrap(600, 240, text(20, 24, '주문상품 릴레이션', 'font-weight="700"') + g.svg
    + text(20, g.bottom + 26, '기본키: (주문번호, 상품코드)') + text(20, g.bottom + 46, '함수 종속: 주문번호 → 주문일자  /  상품코드 → 상품명, 단가  /  (주문번호, 상품코드) → 수량'));
};
D.trans = () => {
  const g = grid(20, 36, [70, 80, 80, 90, 90], ['사번', '사원명', '부서코드', '부서명', '부서위치'],
    [['E01', '김민수', 'D10', '정보전략팀', '마곡'], ['E02', '이서연', 'D10', '정보전략팀', '마곡'], ['E03', '박지훈', 'D20', '인프라팀', '광화문']]);
  return wrap(470, 230, text(20, 24, '사원 릴레이션 (기본키: 사번)', 'font-weight="700"') + g.svg
    + text(20, g.bottom + 26, '함수 종속: 사번 → 사원명, 부서코드') + text(20, g.bottom + 46, '부서코드 → 부서명, 부서위치'));
};
D.mvd = () => {
  const g = grid(20, 36, [90, 90, 100], ['강사번호', '과목', '자격증'],
    [['T1', 'DB설계', '정보관리기술사'], ['T1', 'DB설계', 'SQLP'], ['T1', 'SQL튜닝', '정보관리기술사'], ['T1', 'SQL튜닝', 'SQLP']]);
  return wrap(330, 260, text(20, 24, '강사역량 릴레이션', 'font-weight="700"') + g.svg
    + text(20, g.bottom + 26, '기본키: (강사번호, 과목, 자격증)') + text(20, g.bottom + 46, '강사가 맡는 과목과 보유 자격증은 서로 무관함'));
};
D.idx = () => wrap(560, 200, text(20, 26, '인덱스 EMP_IX1 : 사원(부서코드, 입사일자, 직급)', 'font-weight="700"')
  + mono(20, 62, "㉠ WHERE 부서코드 = 'D10' AND 입사일자 >= DATE '2025-01-01'")
  + mono(20, 92, "㉡ WHERE 부서코드 = 'D10' AND 직급 = '과장'")
  + mono(20, 122, "㉢ WHERE 입사일자 >= DATE '2025-01-01' AND 직급 = '과장'")
  + mono(20, 152, "㉣ WHERE 부서코드 IN ('D10','D20') AND 입사일자 = DATE '2025-03-02'")
  + text(20, 186, '※ 사원 테이블은 100만 건, 부서코드는 약 50종'));
D.prof = () => {
  const g = grid(14, 36, [86, 76, 80, 110, 110, 110], ['컬럼', 'NULL 비율', '유일값 수', '최솟값', '최댓값', '주요 패턴'],
    [['고객번호', '0%', '1,000,000', 'C0000001', 'C1000000', 'A9999999'],
     ['고객등급', '0%', '7', '01', '99', '99'],
     ['생년월일', '12%', '21,034', '1900-01-01', '2031-05-12', '9999-99-99'],
     ['휴대폰번호', '3%', '951,220', '010-0000-0000', '019-999-9999', '999-9999-9999'],
     ['가입일자', '0%', '3,650', '2016-12-04', '2026-12-03', '9999-99-99']]);
  return wrap(600, 260, text(14, 24, '고객 테이블 컬럼 프로파일링 결과 (100만 건)', 'font-weight="700"') + g.svg
    + text(14, g.bottom + 24, '※ 코드 정의서의 고객등급 코드: 01, 02, 03, 04, 05'));
};
D.plan = () => wrap(540, 210, text(20, 24, '실행 계획', 'font-weight="700"')
  + mono(20, 54, 'Id  Operation')
  + mono(20, 78, ' 0  SELECT STATEMENT')
  + mono(20, 100, ' 1    NESTED LOOPS')
  + mono(20, 122, ' 2      TABLE ACCESS BY INDEX ROWID  주문')
  + mono(20, 144, ' 3        INDEX RANGE SCAN           주문_IX1 (주문일자)')
  + mono(20, 166, ' 4      TABLE ACCESS BY INDEX ROWID  고객')
  + mono(20, 188, ' 5        INDEX UNIQUE SCAN          고객_PK'));
D.lock = () => {
  const g = grid(20, 36, [60, 210, 210], ['시각', '트랜잭션 T1 (출금 30)', '트랜잭션 T2 (입금 50)'],
    [['t1', '잔액 읽기 → 100', ''], ['t2', '', '잔액 읽기 → 100'], ['t3', '100 - 30 = 70 저장', ''], ['t4', 'COMMIT', ''], ['t5', '', '100 + 50 = 150 저장'], ['t6', '', 'COMMIT']]);
  return wrap(510, 260, text(20, 24, '같은 계좌(초기 잔액 100)에 대한 동시 처리', 'font-weight="700"') + g.svg);
};
D.star = () => wrap(560, 300, entity(200, 90, 160, '판매', ['일자키 (FK)', '상품키 (FK)', '매장키 (FK)', '판매수량', '판매금액'])
  + entity(20, 20, 130, '일자', ['일자키', '연월', '요일']) + entity(410, 20, 130, '매장', ['매장키', '매장명', '지역'])
  + entity(20, 200, 130, '상품', ['상품키', '상품명', '분류키 (FK)']) + entity(410, 200, 130, '상품분류', ['분류키', '분류명'])
  + line(150, 60, 200, 110) + line(410, 60, 360, 110) + line(150, 236, 200, 180) + line(150, 250, 410, 250));

export function diagramUrl(name) {
  const f = D[name]; if (!f) return null;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(f());
}
export const DIAGRAM_NAMES = Object.keys(D);
