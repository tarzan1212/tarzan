const yt = (q) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
const blog = (q) => 'https://search.naver.com/search.naver?ssc=tab.blog.all&query=' + encodeURIComponent(q);

const ALIAS = [[/DAP/i, 'DAP 데이터아키텍처 전문가']];

export function resourcesFor(cert, lines) {
  const base = (ALIAS.find(([re]) => re.test(cert.name)) || [null, cert.full_name || cert.name])[1];
  const topics = ['강의', '기출문제 풀이', '합격 후기'];
  return {
    base,
    topics: topics.map((t) => ({ label: t, yt: yt(`${base} ${t}`), blog: blog(`${base} ${t}`) })),
    subjects: lines.map((l) => ({ label: l.name, yt: yt(`${base} ${l.name}`), blog: blog(`${base} ${l.name}`) }))
  };
}
