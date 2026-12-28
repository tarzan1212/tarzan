const yt = (q) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
const blog = (q) => 'https://search.naver.com/search.naver?ssc=tab.blog.all&query=' + encodeURIComponent(q);

const ALIAS = [[/DAP/i, 'DAP 데이터아키텍처 전문가']];

// subject: 과목(노선) 이름에 포함되는 문자열. 없으면 자격증 전체용.
const CURATED = [{
  match: /DAP/i,
  videos: [
    { subject: '데이터 모델링', title: '[DAP] C2-3 엔터티 정의 (최용락)', url: 'https://www.youtube.com/watch?v=PzYgiF5TSOs' },
    { subject: '데이터 모델링', title: '[DAP] C2-9 논리 데이터 모델 품질 검토 (최용락)', url: 'https://www.youtube.com/watch?v=deA390WmMYY' },
    { subject: '데이터 모델링', title: '[DAP] C3-1 물리 데이터 모델링 이해 (최용락)', url: 'https://www.youtube.com/watch?v=hovD3orU848' },
    { subject: '데이터 모델링', title: '[DAP] C3-4 반정규화 (최용락)', url: 'https://www.youtube.com/watch?v=FO-WQ0q0N-k' },
    { subject: '데이터 모델링', title: '[DAP] C2 시나리오 실습 (최용락)', url: 'https://www.youtube.com/watch?v=HKH0N-4Djvs' },
    { subject: '데이터 모델링', title: 'DATAWARE DA# 모델링 가이드 (DAP 문제 풀이)', url: 'https://www.youtube.com/watch?v=mkBJF98OkCI' },
    { subject: '데이터 품질', title: '[ㄹㅇ쉬운 DATAWARE] 데이터 품질 관리의 A to Z', url: 'https://www.youtube.com/watch?v=WlmieTfTIRA' },
    { subject: '데이터 품질', title: '[2023 STEP] 데이터 품질관리 시스템', url: 'https://www.youtube.com/watch?v=ul74Jz0tZaM' },
    { subject: '심화', title: '튜닝의 시작: 실행계획, Oracle, XPLAN, 인덱스 실습', url: 'https://www.youtube.com/watch?v=fDn19xa0gWI' }
  ],
  blogs: [
    { title: 'DAP 자격증 난이도, 합격률과 준비 팁 정리 (참고용 안내 글)', url: 'https://geteduify.com/career-guidance/dap-%EC%9E%90%EA%B2%A9%EC%A6%9D-%EB%82%9C%EC%9D%B4%EB%8F%84%EB%8A%94-%ED%95%A9%EA%B2%A9%EB%A5%A0%EA%B3%BC-%EC%A4%80%EB%B9%84-%ED%8C%81%EA%B9%8C%EC%A7%80-%EC%A0%95%EB%A6%AC/' },
    { title: '데이터 아키텍처 준전문가(DAsP) 인프런 강의 (입문용, DAP와 별개)', url: 'https://www.inflearn.com/course/데이터아키텍처-준전문가dasp-자격증대비?cid=333571' }
  ]
}];

export function resourcesFor(cert, lines) {
  const base = (ALIAS.find(([re]) => re.test(cert.name)) || [null, cert.full_name || cert.name])[1];
  const cur = CURATED.find((c) => c.match.test(cert.name));
  const topics = ['강의', '기출문제 풀이', '합격 후기'];
  const subjectOf = (v) => lines.find((l) => l.name.includes(v.subject));
  return {
    base,
    videos: cur ? cur.videos.map((v) => ({ ...v, line: subjectOf(v) ? subjectOf(v).name : '' })) : [],
    blogs: cur ? cur.blogs : [],
    topics: topics.map((t) => ({ label: t, yt: yt(`${base} ${t}`), blog: blog(`${base} ${t}`) })),
    subjects: lines.map((l) => ({ label: l.name, yt: yt(`${base} ${l.name}`), blog: blog(`${base} ${l.name}`) }))
  };
}
