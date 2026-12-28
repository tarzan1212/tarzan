// 문제에 붙는 내장 도식. 문제의 image_path가 'svg:이름' 이면 여기서 그림을 만들어 보여줍니다.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const wrap = (w, h, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="'Noto Sans KR','Malgun Gothic',sans-serif" font-size="13"><rect width="${w}" height="${h}" fill="#fff"/>${inner}</svg>`;
const text = (x, y, t, o = '') => `<text x="${x}" y="${y}" ${/fill=/.test(o) ? '' : 'fill="#151A24"'} ${o}>${esc(t)}</text>`;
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


// ---- 학습 화면용 개념도 ----
const box = (x, y, w, h, t, fill = '#E8EEFF', stroke = '#2F5BE0', o = '') => {
  const ls = String(t).split('\n'), y0 = y + h / 2 - (ls.length - 1) * 8 + 5;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`
    + ls.map((l, i) => text(x + w / 2, y0 + i * 16, l, `text-anchor="middle" ${o}`)).join('');
};
const arrow = (x1, y1, x2, y2, c = '#5A6478') => {
  const a = Math.atan2(y2 - y1, x2 - x1), d = 8, p = (k) => `${(x2 - d * Math.cos(a + k)).toFixed(1)},${(y2 - d * Math.sin(a + k)).toFixed(1)}`;
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="1.5"/><polygon points="${x2},${y2} ${p(0.4)} ${p(-0.4)}" fill="${c}"/>`;
};
const GR = '#E5F6EE', GS = '#0B8A5C', YE = '#FFF4D6', YS = '#B7791F', RD = '#FDECEE', RS = '#D32F3C';

D.ls_ea = () => wrap(560, 250, text(20, 22, '전사아키텍처(EA)의 4개 영역', 'font-weight="700"')
  + box(150, 36, 260, 40, '비즈니스 아키텍처 (BA)\n업무 기능·프로세스·조직') + box(150, 90, 260, 40, '데이터 아키텍처 (DA)\n주제영역·데이터 모델·표준', GR, GS, 'font-weight="700"')
  + box(150, 144, 260, 40, '애플리케이션 아키텍처 (AA)\n업무 시스템·인터페이스') + box(150, 198, 260, 40, '기술 아키텍처 (TA)\nHW·SW·네트워크·보안')
  + arrow(280, 76, 280, 90) + arrow(280, 130, 280, 144) + arrow(280, 184, 280, 198)
  + text(430, 114, '← DAP가 다루는 영역', `fill="${GS}" font-weight="700"`));

D.ls_matrix = () => {
  const g = grid(20, 40, [110, 130, 150, 130], ['관점', '개괄적(계획자)', '개념적(책임자)', '논리적(설계자)'], [['데이터 영역', '주제영역 목록', '개념 데이터 모델', '논리 데이터 모델'], ['핵심 질문', '무슨 데이터가 있나', '핵심 엔터티·관계', '상세 속성·식별자']]);
  return wrap(620, 190, text(20, 24, '데이터 아키텍처 매트릭스 (위 → 아래로 갈수록 구체화)', 'font-weight="700"') + g.svg
    + box(20, g.bottom + 14, 140, 30, '물리적: 물리 모델', YE, YS) + text(176, g.bottom + 34, '← DBMS 테이블·컬럼·인덱스. 각 단계 산출물은 위 단계와 추적 가능'));
};

D.ls_p2p = () => {
  const pts = [[60, 60], [200, 40], [320, 90], [250, 190], [110, 190], [30, 130]];
  let l = '';
  pts.forEach((a, i) => pts.forEach((b, j) => { if (j > i) l += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#94A3B8"/>`; }));
  const hub = pts.map((a) => `<line x1="${a[0] + 330}" y1="${a[1]}" x2="${510}" y2="${115}" stroke="#2F5BE0" stroke-width="1.5"/>`).join('');
  const n1 = pts.map((a) => `<circle cx="${a[0]}" cy="${a[1]}" r="14" fill="#fff" stroke="#2F5BE0" stroke-width="1.5"/>`).join('');
  const n2 = pts.map((a) => `<circle cx="${a[0] + 330}" cy="${a[1]}" r="14" fill="#fff" stroke="#2F5BE0" stroke-width="1.5"/>`).join('');
  return wrap(700, 250, text(20, 20, '점대점: 6개 시스템 → 연결 15개', 'font-weight="700"') + l + n1
    + text(380, 20, '허브(EAI): 6개 시스템 → 연결 6개', 'font-weight="700"') + hub + n2 + `<circle cx="510" cy="115" r="22" fill="#E8EEFF" stroke="#2F5BE0" stroke-width="2"/>` + text(510, 120, '허브', 'text-anchor="middle" font-weight="700"')
    + text(20, 236, 'N(N-1)/2 로 폭증') + text(380, 236, 'N 개로 선형 증가'));
};

D.ls_mdm = () => {
  const g = grid(14, 36, [86, 150, 110, 100, 110], ['방식', '데이터 위치', '허브 → 원천 반영', '정합성', '도입 난이도'],
    [['레지스트리', '원천(허브는 키 매핑만)', '없음', '낮음', '쉬움'], ['통합', '허브에 모음(분석용)', '없음', '중간', '중간'], ['공존', '원천 + 허브 동기화', '있음(양방향)', '높음', '어려움'], ['중앙집중', '허브에서만 생성·변경', '전부 허브 기준', '최고', '가장 어려움']]);
  return wrap(580, 210, text(14, 24, 'MDM 구현 방식 비교', 'font-weight="700"') + g.svg);
};

D.ls_steps = () => wrap(600, 200, text(20, 22, '데이터 모델링 3단계', 'font-weight="700"')
  + box(14, 40, 170, 90, '개념 데이터 모델\n주제영역 · 핵심 엔터티\n관계(큰 그림)') + box(214, 40, 170, 90, '논리 데이터 모델\n속성 · 식별자 · 정규화\nM:N 해소 · 이력', GR, GS) + box(414, 40, 170, 90, '물리 데이터 모델\n테이블 · 컬럼 · 인덱스\n반정규화 · 성능', YE, YS)
  + arrow(184, 85, 214, 85) + arrow(384, 85, 414, 85)
  + text(20, 160, '구체성 ↑, DBMS 독립성 ↓ →', 'font-weight="700"') + text(20, 184, '개념·논리: 업무 관점(DBMS 무관) / 물리: DBMS 제약과 성능을 반영'));

D.ls_btree = () => {
  const lf = [[20, 'AAA→RID'], [165, 'CCC→RID'], [310, 'FFF→RID'], [455, 'KKK→RID']];
  return wrap(600, 250, text(20, 20, 'B-Tree 인덱스: 수직 탐색 후 리프에서 수평 탐색', 'font-weight="700"')
    + box(220, 34, 160, 34, 'Root') + box(90, 100, 130, 34, 'Branch') + box(380, 100, 130, 34, 'Branch', '#E8EEFF')
    + arrow(280, 68, 170, 100) + arrow(320, 68, 440, 100)
    + lf.map(([x, t]) => box(x, 170, 125, 34, t, GR, GS)).join('') + arrow(155, 134, 80, 170) + arrow(175, 134, 225, 170) + arrow(440, 134, 370, 170) + arrow(460, 134, 515, 170)
    + lf.slice(0, 3).map(([x], i) => arrow(x + 125, 187, lf[i + 1][0], 187, GS)).join('')
    + text(20, 232, '수직 탐색(Root→Leaf)은 Random Access, 리프 간 이동은 Sequential Access (리프는 양방향 연결)'));
};

D.ls_mm = () => wrap(640, 330, text(20, 22, '해소 전: 학생과 과목은 M:N (RDB로 바로 구현 불가)', `font-weight="700" fill="${RS}"`)
  + entity(30, 36, 130, '학생', ['학번 (PK)', '이름']) + entity(480, 36, 130, '과목', ['과목코드 (PK)', '과목명'])
  + line(160, 72, 480, 72) + text(166, 64, 'M', 'font-weight="700"') + text(464, 64, 'N', 'font-weight="700"')
  + `<line x1="20" y1="146" x2="620" y2="146" stroke="#C9D0DF" stroke-dasharray="5 4"/>`
  + text(20, 170, '해소 후: 교차 엔터티(수강)를 두어 1:N, N:1 두 관계로 분해', `font-weight="700" fill="${GS}"`)
  + entity(30, 186, 130, '학생', ['학번 (PK)', '이름']) + entity(480, 186, 130, '과목', ['과목코드 (PK)', '과목명'])
  + entity(235, 180, 170, '수강', ['학번 (PK, FK)', '과목코드 (PK, FK)', '수강일자'])
  + line(160, 222, 235, 222) + text(164, 214, '1', 'font-weight="700"') + text(218, 214, 'N', 'font-weight="700"')
  + line(405, 222, 480, 222) + text(408, 214, 'N', 'font-weight="700"') + text(464, 214, '1', 'font-weight="700"'));

D.ls_nf = () => wrap(620, 190, text(20, 20, '정규화 단계와 제거 대상', 'font-weight="700"')
  + box(10, 40, 100, 50, '비정규\n(반복 그룹)', RD, RS) + box(130, 40, 100, 50, '1NF\n원자값') + box(250, 40, 100, 50, '2NF\n부분종속 제거') + box(370, 40, 100, 50, '3NF\n이행종속 제거') + box(490, 40, 120, 50, 'BCNF\n결정자=후보키', GR, GS)
  + arrow(110, 65, 130, 65) + arrow(230, 65, 250, 65) + arrow(350, 65, 370, 65) + arrow(470, 65, 490, 65)
  + text(14, 125, '1NF → 자식 엔터티 생성 / 2NF → 부모 엔터티 생성 / 3NF → 참조(코드) 엔터티 생성') + text(14, 150, '이후 4NF(다치종속), 5NF(조인종속)는 심화 개념')
  + text(14, 175, '정규화의 목적: 중복 제거 · 이상 현상 방지 · 구조 안정성', `fill="${GS}" font-weight="700"`));

D.ls_join = () => wrap(660, 230, text(20, 20, '3가지 조인 방식', 'font-weight="700"')
  + box(14, 36, 200, 70, 'Nested Loop\n선행 행마다 후행을 인덱스로\n랜덤 액세스 · 소량·OLTP') + box(230, 36, 200, 70, 'Sort Merge\n양쪽 정렬 후 병합\n인덱스 무관 · 정렬 부담', YE, YS) + box(446, 36, 200, 70, 'Hash\n작은 쪽으로 해시 테이블\n큰 쪽으로 탐색 · 대량·=조인', GR, GS)
  + text(14, 135, '선행(Driving) 테이블 선택이 핵심: 조건으로 건수를 가장 많이 줄이는 테이블이 먼저') + text(14, 160, '드라이빙 100건 × 후행 인덱스 탐색 3블록 = 약 300블록 (NL 비용 개략)')
  + text(14, 185, 'Hash는 등치(=) 조인만 가능, Sort Merge·NL은 범위 조인도 가능', `fill="${RS}"`));

D.ls_quality = () => wrap(660, 150, text(20, 20, '데이터 품질 관리 순환 (PDCA)', 'font-weight="700"')
  + box(14, 40, 140, 56, '계획\n품질 기준·지표 정의') + box(174, 40, 140, 56, '진단\n프로파일링·측정', YE, YS) + box(334, 40, 140, 56, '개선\n원인분석·정제·예방', GR, GS) + box(494, 40, 150, 56, '모니터링\n지표 추적·정기 진단')
  + arrow(154, 68, 174, 68) + arrow(314, 68, 334, 68) + arrow(474, 68, 494, 68)
  + text(14, 128, '※ 일회성 정제로 끝내지 않고 진단 → 개선 → 모니터링을 반복해야 품질이 유지됩니다'));

D.ls_part = () => wrap(660, 210, text(20, 20, '파티셔닝 3종류', 'font-weight="700"')
  + box(14, 36, 200, 60, 'Range\n값의 범위 (예: 월·분기)\n이력·기간 조회에 유리') + box(230, 36, 200, 60, 'List\n불연속 값 목록 (예: 지역)\n특정 값 그룹 관리', YE, YS) + box(446, 36, 200, 60, 'Hash\n해시 함수로 균등 분산\n균등 분산·병렬 처리', GR, GS)
  + text(14, 125, '장점: 파티션 프루닝(조건에 맞는 파티션만 읽기) · 파티션 단위 백업/삭제 · 관리 편의') + text(14, 150, '주의: 파티션 키가 조건절에 없으면 전체 파티션을 읽음 / 파티션 키는 자주 쓰는 조건 컬럼으로')
  + text(14, 175, '로컬 인덱스(파티션별) vs 글로벌 인덱스(전체) 구분', `fill="${RS}"`));

D.ls_dw = () => wrap(680, 200, text(20, 20, 'DW 데이터 흐름', 'font-weight="700"')
  + box(10, 50, 110, 80, '원천 시스템\n(ERP·CRM·로그)') + box(150, 50, 100, 80, 'ETL\n추출·변환·적재', YE, YS) + box(280, 50, 110, 80, '스테이징\n(임시 정제)') + box(420, 50, 110, 80, 'DW\n주제 중심\n통합·이력', GR, GS) + box(560, 40, 110, 40, '데이터 마트') + box(560, 100, 110, 40, 'BI·리포트')
  + arrow(120, 90, 150, 90) + arrow(250, 90, 280, 90) + arrow(390, 90, 420, 90) + arrow(530, 90, 560, 60) + arrow(530, 100, 560, 120)
  + text(14, 175, 'DW 특성(Inmon): 주제 중심 · 통합 · 시계열(이력) · 비휘발성'));

D.ls_lock = () => wrap(600, 235, text(20, 20, '잠금(Lock)과 교착상태(Deadlock)', 'font-weight="700"')
  + box(40, 50, 120, 40, '트랜잭션 T1') + box(440, 50, 120, 40, '트랜잭션 T2') + box(40, 130, 120, 40, '자원 A', YE, YS) + box(440, 130, 120, 40, '자원 B', YE, YS)
  + arrow(100, 130, 100, 92, GS) + arrow(500, 130, 500, 92, GS) + arrow(160, 70, 440, 150, RS) + arrow(440, 70, 160, 150, RS)
  + text(60, 196, 'T1은 A를 잡고 B를 기다리고, T2는 B를 잡고 A를 기다림 → 서로 무한 대기', `fill="${RS}" font-weight="700"`) + text(60, 220, '해결: 접근 순서 통일 · 트랜잭션 짧게 · 타임아웃/교착 감지 후 한쪽 롤백'));

D.ls_flow = () => wrap(660, 150, text(20, 20, '데이터 요건 도출 흐름', 'font-weight="700"')
  + box(14, 40, 120, 56, '요구사항\n수집·분석') + box(154, 40, 120, 56, '데이터 요건\n식별·명세') + box(294, 40, 120, 56, '개념 데이터\n모델 작성', GR, GS) + box(434, 40, 100, 56, '검증\n(리뷰)', YE, YS) + box(554, 40, 92, 56, '추적·변경\n관리')
  + arrow(134, 68, 154, 68) + arrow(274, 68, 294, 68) + arrow(414, 68, 434, 68) + arrow(534, 68, 554, 68)
  + text(14, 128, '요건 추적 매트릭스: 요구사항 ↔ 데이터 요건 ↔ 모델 요소(엔터티·속성)를 양방향으로 연결'));

export function diagramUrl(name) {
  const f = D[name]; if (!f) return null;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(f());
}
export const DIAGRAM_NAMES = Object.keys(D);
