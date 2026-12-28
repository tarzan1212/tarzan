import { sb } from './db.js';
import { DAP_SEED } from './seed.js';
import { CPPG_SEED } from './seed-cppg.js';
import { DAP_QUESTIONS } from './dap-questions.js';
import { parseCSV, mapRows } from './csv.js';
import { diagramUrl } from './diagrams.js';
import { LESSONS } from './lessons.js';
import { resourcesFor } from './resources.js';
import { DETAIL } from './lessons-detail.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const unwrap = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
const DAY = 86400000;
const localDay = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

// ---------- 상태 ----------
const S = { session: null, certs: [], lines: [], stations: [], questions: [], attempts: [], settings: { daily_goal: 10 }, certId: null, selStation: null, run: null };

function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

async function fetchAll(table, cols, order) {
  const out = []; let from = 0;
  for (;;) {
    let q = sb.from(table).select(cols).range(from, from + 999);
    if (order) q = q.order(order);
    const rows = unwrap(await q);
    out.push(...rows);
    if (rows.length < 1000) break;
    from += 1000;
  }
  return out;
}

async function loadAll() {
  const [certs, lines, stations, questions, attempts, st, notes] = await Promise.all([
    fetchAll('certifications', '*', 'id'), fetchAll('lines', '*', 'id'), fetchAll('stations', '*', 'id'),
    fetchAll('questions', 'id,station_id,answer,difficulty,review_status,body', 'id'),
    fetchAll('attempts', 'id,question_id,correct,self_rating,seconds,created_at,next_review_at', 'id'),
    sb.from('user_settings').select('*').maybeSingle(),
    fetchAll('station_notes', '*', 'id').catch(() => [])
  ]);
  S.certs = certs.filter((c) => !c.archived).sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  S.lines = lines.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  S.stations = stations.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  S.questions = questions; S.attempts = attempts; S.notes = new Map(notes.map((n) => [n.station_id, n]));
  if (st.data) S.settings = st.data;
  else { await sb.from('user_settings').insert({}); }
  const saved = Number(localStorage.getItem('certId'));
  S.certId = S.certs.find((c) => c.id === saved) ? saved : (S.certs[0] ? S.certs[0].id : null);
}

// ---------- 계산 ----------
function stationStat(st) {
  const qs = S.questions.filter((q) => q.station_id === st.id);
  const ids = new Set(qs.map((q) => q.id));
  const tried = new Set(S.attempts.filter((a) => ids.has(a.question_id)).map((a) => a.question_id));
  const total = qs.length, solved = tried.size;
  return { total, solved, status: total > 0 && solved >= total ? 'done' : (solved > 0 ? 'now' : 'todo') };
}
function latestAttempts() {
  const m = new Map(); for (const a of S.attempts) m.set(a.question_id, a); return m;
}
function dueQuestionIds() {
  const stIds = new Set(S.stations.filter((s) => curLines().some((l) => l.id === s.line_id)).map((s) => s.id));
  const qs = new Map(S.questions.filter((q) => stIds.has(q.station_id)).map((q) => [q.id, q]));
  const now = Date.now(), out = [];
  for (const [qid, at] of latestAttempts()) if (qs.has(qid) && at.next_review_at && new Date(at.next_review_at).getTime() <= now) out.push(qid);
  return out;
}
function streakDays() {
  const days = new Set(S.attempts.map((a) => localDay(a.created_at)));
  let n = 0, d = new Date();
  if (!days.has(localDay(d))) d = new Date(d.getTime() - DAY);
  while (days.has(localDay(d))) { n++; d = new Date(d.getTime() - DAY); }
  return n;
}
const todayCount = () => S.attempts.filter((a) => localDay(a.created_at) === localDay(new Date())).length;
function dday(cert) {
  if (!cert || !cert.exam_date) return '시험일 미설정';
  const diff = Math.ceil((new Date(cert.exam_date + 'T00:00:00') - new Date(localDay(new Date()) + 'T00:00:00')) / DAY);
  return diff > 0 ? `D-${diff}` : (diff === 0 ? 'D-DAY' : `D+${-diff}`);
}
const level = () => { const xp = S.attempts.length * 5 + S.attempts.filter((a) => a.correct).length * 10; return { xp, lv: Math.floor(xp / 200) + 1, into: xp % 200 }; };
const curLines = () => S.lines.filter((l) => l.certification_id === S.certId);
const LV_XP = 200;
function bestStreak() {
  const days = [...new Set(S.attempts.map((a) => localDay(a.created_at)))].sort();
  let best = 0, run = 0, prev = null;
  for (const d of days) { const t = new Date(d + 'T00:00:00').getTime(); run = prev !== null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1; prev = t; best = Math.max(best, run); }
  return best;
}
// 학습 시간: 연속된 풀이 사이 간격을 더하되 한 번에 5분까지만 인정
function studyMinutes(list = S.attempts) {
  const ts = list.map((a) => new Date(a.created_at).getTime()).sort((a, b) => a - b);
  let ms = 0; for (let i = 1; i < ts.length; i++) ms += Math.min(ts[i] - ts[i - 1], 5 * 60000);
  return Math.round(ms / 60000) + (ts.length ? 1 : 0);
}
const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`);
const userName = () => { const e = (S.session && S.session.user.email) || ''; return e.startsWith('tarzansik') ? '타잔' : e.split('@')[0]; };
function stationLabel(id) {
  const st = S.stations.find((x) => x.id === id); if (!st) return '';
  const lines = S.lines.filter((l) => l.certification_id === (S.lines.find((l) => l.id === st.line_id) || {}).certification_id);
  const li = lines.findIndex((l) => l.id === st.line_id);
  return `${li + 1}과목 · ${st.name}`;
}
function badgeList() {
  const solvedQ = new Set(S.attempts.map((a) => a.question_id)).size, best = bestStreak();
  const allSt = S.stations.filter((s) => S.questions.some((q) => q.station_id === s.id));
  const doneSt = new Set(allSt.filter((s) => stationStat(s).status === 'done').map((s) => s.id));
  const lineDone = S.lines.some((l) => { const ss = allSt.filter((s) => s.line_id === l.id); return ss.length && ss.every((s) => doneSt.has(s.id)); });
  let perfect = false; try { perfect = localStorage.getItem('perfectRun') === '1'; } catch (e) { /* 저장소 없음 */ }
  const d7 = S.certs.some((c) => c.exam_date && S.attempts.some((a) => { const diff = (new Date(c.exam_date + 'T00:00:00') - new Date(localDay(a.created_at) + 'T00:00:00')) / DAY; return diff >= 0 && diff <= 7; }));
  return [
    ['첫', '첫 걸음', '첫 문제 풀기', S.attempts.length > 0], ['3', '3일 연속', '3일 연속 학습', best >= 3], ['7', '7일 연속', '7일 연속 학습', best >= 7],
    ['역', '첫 역 통과', '역 하나 다 풀기', doneSt.size > 0], ['30', '30일 연속', '30일 연속 학습', best >= 30], ['선', '과목 완주', '한 과목 역 전부 통과', lineDone],
    ['백', '100문제', '서로 다른 100문제 풀기', solvedQ >= 100], ['만', '만점', '5문제 이상 세트 만점', perfect], ['D', '시험 D-7', '시험 일주일 전 복습', d7],
  ].map(([mark, title, desc, on]) => ({ mark, title, desc, on }));
}
const isMine = (row) => !!row && !!S.session && row.user_id === S.session.user.id;
const curCert = () => S.certs.find((c) => c.id === S.certId);
const readOnlyNote = (what) => `<div class="card col" style="align-items:center;text-align:center;padding:40px 24px"><h2>공유받은 자격증이에요</h2><p class="mute small">${what}은(는) 소유자만 할 수 있어요. 위에서 내 자격증을 고르거나 설정에서 새 자격증을 추가하세요.</p><div class="pills"><a class="btn" href="#/">공부하러 가기</a></div></div>`;

// ---------- 공통 화면 조각 ----------
function shell(active, body) {
  const cur = S.certs && S.certs.find((c) => c.id === S.certId);
  const nav = [['#/', (cur ? cur.name : 'DAP') + ' 공부하기'], ['#/wrong', '오답노트'], ['#/stats', '통계'], ['#/register', '문제 등록'], ['#/settings', '설정']]
    .map(([h, t]) => `<a href="${h}" class="${active === h ? 'on' : ''}">${t}</a>`).join('');
  $app.innerHTML = `<header class="top"><a class="brand" href="#/">타잔의 자격증 문제은행</a><nav aria-label="메뉴">${nav}</nav><span class="tools"><button class="chip" id="themeBtn" type="button" aria-label="화면 밝기 전환">${document.documentElement.dataset.theme === 'dark' ? '밝게' : '어둡게'}</button><span class="chip">연속 ${streakDays()}일</span><a class="chip m-only" href="#/settings" aria-label="설정">설정</a></span></header><main class="wrap">${body}</main>
  <nav class="tabbar" aria-label="하단 메뉴">${[['#/', '홈'], ['#/map', '노선도'], ['#/wrong', '오답노트'], ['#/stats', '통계'], ['#/register', '문제 등록']].map(([h, t]) => `<a href="${h}" class="${(active === h || (h === '#/stats' && active === '#/badges')) ? 'on' : ''}"><i></i>${t}</a>`).join('')}</nav>`;
  document.getElementById('themeBtn').onclick = toggleTheme;
}
function toggleTheme() {
  const dark = document.documentElement.dataset.theme !== 'dark';
  if (dark) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme;
  try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch (e) { /* 저장 불가여도 현재 화면은 바뀜 */ }
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', dark ? '#0E121A' : '#F4F6FB');
  const b = document.getElementById('themeBtn'); if (b) b.textContent = dark ? '밝게' : '어둡게';
}
function certChips() {
  if (!S.certs.length) return '';
  return `<div class="pills" role="group" aria-label="자격증 선택">${S.certs.map((c) =>
    `<button class="pill ${c.id === S.certId ? 'on' : ''}" data-cert="${c.id}" aria-pressed="${c.id === S.certId}">${esc(c.name)}${isMine(c) ? '' : ' <span class="xs" style="color:var(--mute)">공유받음</span>'} <span style="color:var(--blue2)">${esc(dday(c))}</span></button>`).join('')}${S.certs.some((c) => /CPPG/i.test(c.name)) ? '' : '<button class="pill" id="addCppg">+ CPPG 추가</button>'}</div>`;
}
function bindCertChips() {
  const ac = document.getElementById('addCppg');
  if (ac) ac.onclick = async () => { ac.disabled = true; try { await seedCert(CPPG_SEED); toast('CPPG 과목과 샘플 문제를 만들었어요.'); } catch (x) { toast(x.message); ac.disabled = false; } };
  document.querySelectorAll('[data-cert]').forEach((b) => b.onclick = () => { S.certId = Number(b.dataset.cert); localStorage.setItem('certId', S.certId); S.selStation = null; route(); });
}
function optionsSelect(sel) {
  const lines = curLines();
  const ls = lines.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('');
  return ls;
}

// ---------- 로그인 ----------
function viewLogin(msg) {
  $app.innerHTML = `<form class="login" id="lf"><h1>타잔의 자격증 문제은행</h1><p class="mute small">본인 계정으로만 사용할 수 있어요.</p>
  <div class="field"><label for="em">이메일</label><input id="em" type="email" autocomplete="username" required></div>
  <div class="field"><label for="pw">비밀번호</label><input id="pw" type="password" autocomplete="current-password" required></div>
  <div class="err" id="le">${esc(msg || '')}</div><button class="btn pri" type="submit">로그인</button></form>`;
  document.getElementById('lf').onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.signInWithPassword({ email: document.getElementById('em').value.trim(), password: document.getElementById('pw').value });
    if (error) document.getElementById('le').textContent = '이메일 또는 비밀번호가 맞지 않아요.';
  };
}

// ---------- 홈 / 노선도 ----------
async function seedCert(seed, existing) {
  let c = existing;
  if (c) { if (!c.full_name) unwrap(await sb.from('certifications').update({ full_name: seed.full_name }).eq('id', c.id)); }
  else c = unwrap(await sb.from('certifications').insert({ name: seed.name, full_name: seed.full_name, sort_order: S.certs.length }).select().single());
  const ls = unwrap(await sb.from('lines').insert(seed.lines.map((l, i) => ({ certification_id: c.id, name: l.name, sort_order: i }))).select());
  const sts = [];
  ls.sort((a, b) => a.sort_order - b.sort_order).forEach((l, i) => seed.lines[i].stations.forEach(([n, d], k) => sts.push({ line_id: l.id, name: n, difficulty: d, sort_order: k })));
  const rows = unwrap(await sb.from('stations').insert(sts).select());
  const sample = [];
  ls.forEach((l, i) => seed.lines[i].stations.forEach(([n, d, q]) => {
    const st = rows.find((r) => r.line_id === l.id && r.name === n);
    if (st) [].concat(q || []).forEach((x) => sample.push({ station_id: st.id, qtype: 'choice', body: x.body, options: x.options, answer: x.answer, explanation: x.explanation || null, difficulty: d, source: 'manual', review_status: 'reviewed' }));
  }));
  if (sample.length) unwrap(await sb.from('questions').insert(sample));
  localStorage.setItem('certId', c.id);
  await loadAll(); route();
}
// DAP 보충용: 역 이름별 문제 목록을 과목 구조에 붙인다
const DAP_TOPUP = { lines: DAP_SEED.lines.map((l) => ({ name: l.name, stations: l.stations.map(([n, d]) => [n, d, DAP_QUESTIONS[n] || []]) })) };
const topUpFor = (cert) => (/CPPG/i.test(cert.name) ? CPPG_SEED : /DAP/i.test(cert.name) ? DAP_TOPUP : null);
const certStations = (cert) => { const ids = new Set(S.lines.filter((l) => l.certification_id === cert.id).map((l) => l.id)); return S.stations.filter((s) => ids.has(s.line_id)); };
// 아직 등록되지 않은 문제만 고른다 (existing: '역id|질문' 집합)
function missingQuestions(seed, cert, existing) {
  const ls = S.lines.filter((l) => l.certification_id === cert.id), add = [];
  seed.lines.forEach((sl) => {
    const l = ls.find((x) => x.name === sl.name); if (!l) return;
    sl.stations.forEach(([n, d, q]) => {
      const st = S.stations.find((x) => x.line_id === l.id && x.name === n); if (!st) return;
      [].concat(q || []).forEach((x) => { if (!existing.has(st.id + '|' + x.body)) add.push({ station_id: st.id, qtype: 'choice', body: x.body, options: x.options, answer: x.answer, explanation: x.explanation || null, ...(x.image ? { image_path: x.image } : {}), difficulty: x.difficulty || d, source: seed === DAP_TOPUP ? 'ai' : 'manual', review_status: 'reviewed' }); });
    });
  });
  return add;
}
async function topUpCert(seed, cert) {
  const sts = certStations(cert);
  const existing = new Set();
  for (let from = 0; ; from += 1000) {
    const rows = unwrap(await sb.from('questions').select('station_id,body').in('station_id', sts.map((s) => s.id)).range(from, from + 999));
    rows.forEach((r) => existing.add(r.station_id + '|' + r.body));
    if (rows.length < 1000) break;
  }
  const add = missingQuestions(seed, cert, existing);
  for (let i = 0; i < add.length; i += 100) unwrap(await sb.from('questions').insert(add.slice(i, i + 100)));
  await loadAll(); route();
  return add.length;
}
const seedDAP = () => seedCert(DAP_SEED);

const LINE_COLORS = ['#2F5BE0', '#0B8A4F', '#C45F00', '#7C3FD0', '#0A7E94', '#D13438', '#5B6477'];
const lineColor = (i) => LINE_COLORS[i % LINE_COLORS.length];

function resourcesHtml(cert, lines) {
  const r = resourcesFor(cert, lines);
  const a = (href, text, cls) => `<a class="rlink ${cls}" href="${href}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>`;
  const rows = (items) => items.map((i) => `<div class="rrow"><span class="rlabel">${esc(i.label)}</span>${a(i.yt, '유튜브', 'yt')}${a(i.blog, '블로그', 'bl')}</div>`).join('');
  const picks = (items, cls, tag) => items.map((i) => `<a class="rpick" href="${i.url}" target="_blank" rel="noopener noreferrer"><span class="rtag ${cls}">${tag}</span><span class="rtitle">${esc(i.title)}</span>${i.line ? `<span class="xs mute">${esc(i.line)}</span>` : ''}</a>`).join('');
  const curated = r.videos.length || r.blogs.length ? `<div class="col" style="gap:8px">${picks(r.videos, 'yt', '영상')}${picks(r.blogs, 'bl', '글')}</div>` : '';
  const more = `<details class="rmore"><summary>${curated ? '더 찾아보기 (검색 링크)' : '검색으로 찾아보기'}</summary><div class="rgrid" style="margin-top:12px"><div class="col" style="gap:8px"><div class="xs mute">자격증 전체</div>${rows(r.topics)}</div>${r.subjects.length ? `<div class="col" style="gap:8px"><div class="xs mute">과목별</div>${rows(r.subjects)}</div>` : ''}</div></details>`;
  return `<section class="card col" id="resources"><div><h3>${esc(cert.name)} 추천 영상 · 글</h3><div class="mute small">${curated ? '직접 확인한 영상과 글이에요. 새 탭에서 열립니다.' : `'${esc(r.base)}' 검색 결과로 이동해요. 새 탭에서 열립니다.`}</div></div>${curated}${more}</section>`;
}

function topUpHtml(cert, lines) {
  const seed = topUpFor(cert);
  if (!seed || !isMine(cert) || !lines.length) return '';
  const need = missingQuestions(seed, cert, new Set(S.questions.map((q) => q.station_id + '|' + q.body))).length;
  if (!need) return '';
  const name = seed === CPPG_SEED ? 'CPPG' : 'DAP';
  return `<div class="card" style="display:flex;align-items:center;gap:16px;flex-wrap:wrap"><div style="flex:1 1 240px"><h3>${name} 문제 보충</h3><div class="mute small">아직 없는 문제 ${need}개를 역마다 채워 넣어요. 이미 있는 문제와 풀이 기록은 건드리지 않아요.</div></div><button class="btn pri" id="topUp">문제 ${need}개 채우기</button></div>`;
}

function viewHome() {
  const cert = S.certs.find((c) => c.id === S.certId);
  if (!cert) {
    shell('#/', `<div class="card col" style="align-items:center;text-align:center;padding:48px 24px"><h2>아직 자격증이 없어요</h2><p class="mute small">DAP 기본 과목(7개 과목, 36개 역)을 만들거나, 설정에서 새 자격증을 추가하세요.</p><div class="pills"><button class="btn pri" id="seed">DAP 기본 과목 만들기</button><a class="btn" href="#/settings">새 자격증 추가</a></div></div>`);
    document.getElementById('seed').onclick = async (e) => { e.target.disabled = true; try { await seedDAP(); } catch (x) { toast(x.message); e.target.disabled = false; } };
    return;
  }
  const lines = curLines();
  let tq = 0, ts = 0, td = 0, tst = 0;
  const lineHtml = lines.map((l, li) => {
    const sts = S.stations.filter((s) => s.line_id === l.id);
    let done = 0, lq = 0, ls = 0;
    const cells = sts.map((s, si) => {
      const st = stationStat(s); lq += st.total; ls += st.solved; if (st.status === 'done') done++;
      const lc = si === 0 ? 'transparent' : (st.status !== 'todo' ? 'var(--lc)' : 'var(--line2)');
      const rc = si === sts.length - 1 ? 'transparent' : (st.status === 'done' ? 'var(--lc)' : 'var(--line2)');
      return `<div class="stw"><button class="st ${st.status} " data-st="${s.id}" title="${esc(s.name)} · ${st.solved}/${st.total}문제 풀기" aria-label="${esc(l.name)} ${esc(s.name)} 역, ${st.solved}/${st.total}문제, 누르면 문제 풀이 시작"><i class="l" style="background:${lc}"></i><i class="r" style="background:${rc}"></i><span class="node"><i></i></span><span class="nm">${esc(s.name)}</span><span class="sb">${st.solved}/${st.total}</span></button><a class="learn" href="#/learn?station=${s.id}" aria-label="${esc(s.name)} 학습하기">학습</a></div>`;
    }).join('');
    tq += lq; ts += ls; td += done; tst += sts.length;
    return `<section class="card line-card" style="--lc:${lineColor(li)}"><div class="line-head"><span class="badge">${li + 1}</span><h3 style="flex:1">${li + 1}과목 · ${esc(l.name)}</h3><span class="mute small">${done} / ${sts.length}역 통과</span></div><div class="bar"><i style="width:${lq ? Math.round(ls / lq * 100) : 0}%"></i></div><div class="stations">${cells}</div></section>`;
  }).join('');
  const goal = S.settings.daily_goal || 10, today = todayCount(), lv = level(), due = dueQuestionIds();
  const week = ['월', '화', '수', '목', '금', '토', '일'];
  const now = new Date(), dow = (now.getDay() + 6) % 7;
  const days = new Set(S.attempts.map((a) => localDay(a.created_at)));
  const dots = week.map((w, i) => { const d = new Date(now.getTime() + (i - dow) * DAY); return `<span class="dot ${days.has(localDay(d)) ? 'on' : ''} ${i === dow && !days.has(localDay(d)) ? 'today' : ''}">${w}</span>`; }).join('');
  // 이어서 풀기: 이 자격증에서 가장 최근에 푼 역
  const certSt = new Set(lines.flatMap((l) => S.stations.filter((s) => s.line_id === l.id).map((s) => s.id)));
  const qSt = new Map(S.questions.map((q) => [q.id, q.station_id]));
  let contId = null; for (let i = S.attempts.length - 1; i >= 0; i--) { const sid = qSt.get(S.attempts[i].question_id); if (certSt.has(sid)) { contId = sid; break; } }
  const contSt = contId && S.stations.find((x) => x.id === contId), cs = contSt && stationStat(contSt);
  // 추천: 진행 중인 역 중 남은 문제가 가장 적은 역
  const recs = [...certSt].map((id) => S.stations.find((x) => x.id === id)).filter(Boolean).map((s) => ({ s, t: stationStat(s) })).filter((x) => x.t.status === 'now').sort((a, b) => (a.t.total - a.t.solved) - (b.t.total - b.t.solved));
  const rec = recs[0];
  const contHtml = `<div class="row">
  <div class="card col" style="flex:1 1 300px;gap:10px"><div class="xs mute">이어서 풀기</div>${contSt ? `<b>${esc(stationLabel(contSt.id))}</b><div class="bar"><i style="width:${cs.total ? Math.round(cs.solved / cs.total * 100) : 0}%"></i></div><div style="display:flex;align-items:center;gap:10px"><span class="small mute" style="flex:1">${cs.solved} / ${cs.total}문제 · ${cs.total ? Math.round(cs.solved / cs.total * 100) : 0}% 진행</span><button class="btn pri sm" id="contGo">이어서</button></div>` : '<div class="small mute">아직 푼 문제가 없어요. 아래 노선도에서 첫 역을 골라 보세요.</div>'}</div>
  <div class="card col" style="flex:1 1 300px;gap:10px"><div class="xs" style="color:var(--blue2);font-weight:700">오늘의 추천 복습</div>${rec ? `<div class="small" style="line-height:1.6">${esc(stationLabel(rec.s.id))} 역이 ${rec.t.solved * 2 >= rec.t.total ? '절반을 넘었어요' : '진행 중이에요'}. ${rec.t.total - rec.t.solved}문제만 더 풀면 다 풀어요.</div><div><button class="btn sm" id="recGo">이 역 풀기</button></div>` : (due.length ? `<div class="small" style="line-height:1.6">복습할 때가 된 문제가 ${due.length}개 있어요.</div><div><button class="btn sm" id="recDue">복습 시작</button></div>` : '<div class="small mute">진행 중인 역이 없어요. 새 역을 시작해 보세요.</div>')}</div></div>`;
  shell(location.hash.startsWith('#/map') ? '#/map' : '#/', `<div class="col" style="gap:20px"><div class="m-only hello"><b>안녕하세요${userName() ? `, ${esc(userName())}님` : ''}</b><span class="mute small">오늘도 이어가 볼까요?</span></div>${certChips()}
  <div class="row"><div class="card col" style="flex:2 1 520px"><div class="xs" style="color:var(--blue2);font-weight:700">${esc(cert.full_name || cert.name)}</div><h1>${esc(cert.name)} 공부하기</h1>
  <div class="row" style="gap:36px"><div><div class="xs mute">통과한 역</div><b style="font-size:28px">${td} / ${tst}</b></div><div><div class="xs mute">푼 문제</div><b style="font-size:28px">${ts} / ${tq}</b></div><div><div class="xs mute">시험까지</div><b style="font-size:28px">${esc(dday(cert))}</b></div><div><div class="xs mute">레벨</div><b style="font-size:28px">Lv.${lv.lv}</b></div></div></div>
  <div class="card col" style="flex:1 1 300px"><div style="display:flex"><h3 style="flex:1">오늘의 목표</h3><b style="color:var(--blue2)">${Math.min(today, goal)} / ${goal}문제</b></div><div class="bar"><i style="width:${Math.min(100, Math.round(today / goal * 100))}%"></i></div><div class="mute small">${today >= goal ? '오늘 목표를 달성했어요!' : `${goal - today}문제만 더 풀면 목표 달성이에요!`}</div><div class="week">${dots}</div></div></div>
  <div class="card" style="display:flex;align-items:center;gap:16px;flex-wrap:wrap"><div style="flex:1 1 240px"><h3>오늘의 복습</h3><div class="mute small">${due.length ? `틀렸거나 헷갈린다고 표시한 문제 중 복습할 때가 된 문제가 ${due.length}개 있어요.` : '지금 복습할 문제가 없어요. 문제를 풀고 "어려워요·애매해요"를 누르면 여기에 쌓여요.'}</div></div><button class="btn pri" id="dueGo" ${due.length ? '' : 'disabled'}>복습 시작 (${due.length})</button></div>
  ${contHtml}
  ${topUpHtml(cert, lines)}
  <div class="col" style="gap:16px" id="mapTop">${lines.length ? lineHtml : (/CPPG/i.test(cert.name) && isMine(cert) ? '<div class="card col" style="align-items:center;text-align:center;padding:36px 24px"><h3>CPPG 과목이 아직 없어요</h3><p class="mute small">기본 4과목 13역과 역별 샘플 문제 1개씩을 이 자격증에 채워 넣어요.</p><button class="btn pri" id="fillCppg">CPPG 기본 과목·샘플 문제 채우기</button></div>' : '<div class="card mute">이 자격증에는 과목이 없어요. 설정에서 과목을 추가하세요.</div>')}</div>${resourcesHtml(cert, lines)}</div>`);
  bindCertChips();
  const tu = document.getElementById('topUp');
  if (tu) tu.onclick = async () => { tu.disabled = true; tu.textContent = '채우는 중…'; try { const n = await topUpCert(topUpFor(cert), cert); toast(`문제 ${n}개를 채웠어요.`); } catch (x) { toast(x.message); route(); } };
  const fc = document.getElementById('fillCppg');
  if (fc) fc.onclick = async () => { fc.disabled = true; try { await seedCert(CPPG_SEED, cert); toast('CPPG 과목과 샘플 문제를 채웠어요.'); } catch (x) { toast(x.message); fc.disabled = false; } };
  const dg = document.getElementById('dueGo'); if (dg) dg.onclick = () => startRun(null, due);
  const cg = document.getElementById('contGo'); if (cg) cg.onclick = () => startRun(contId);
  const rg = document.getElementById('recGo'); if (rg) rg.onclick = () => startRun(rec.s.id);
  const rd = document.getElementById('recDue'); if (rd) rd.onclick = () => startRun(null, due);
  if (location.hash.startsWith('#/map')) { const m = document.getElementById('mapTop'); if (m) m.scrollIntoView({ block: 'start' }); }
  document.querySelectorAll('[data-st]').forEach((b) => b.onclick = () => {
    const id = Number(b.dataset.st), st = stationStat(S.stations.find((x) => x.id === id));
    if (!st.total) { toast('이 역에는 아직 문제가 없어요. 문제를 등록해 보세요.'); location.hash = '#/register?station=' + id; return; }
    startRun(id);
  });
}

// ---------- 학습 ----------
function lessonHtml(src) {
  const out = []; let list = null, tbl = null, code = null;
  const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>');
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  const closeTbl = () => {
    if (!tbl) return;
    const [head, ...rows] = tbl;
    out.push('<div class="tbl"><table><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>'
      + rows.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>');
    tbl = null;
  };
  for (const raw of src.trim().split('\n')) {
    if (code) { if (raw.trim() === '~~~') { out.push('<pre>' + code.join('\n') + '</pre>'); code = null; } else code.push(esc(raw)); continue; }
    const ln = raw.trim();
    if (ln === '~~~') { closeList(); closeTbl(); code = []; continue; }
    const isTbl = ln.startsWith('|'), ul = ln.startsWith('- '), ol = /^\d+\.\s/.test(ln);
    if (!isTbl) closeTbl();
    if (!ul && list === 'ul') closeList();
    if (!ol && list === 'ol') closeList();
    if (!ln) continue;
    if (isTbl) {
      const cells = ln.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
      (tbl = tbl || []).push(cells);
    } else if (ln.startsWith('## ')) out.push(`<h3>${inline(ln.slice(3))}</h3>`);
    else if (ln.startsWith('### ')) out.push(`<h4>${inline(ln.slice(4))}</h4>`);
    else if (ul) { if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(ln.slice(2))}</li>`); }
    else if (ol) { if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(ln.replace(/^\d+\.\s/, ''))}</li>`); }
    else if (ln.startsWith('! ')) out.push(`<div class="tip">${inline(ln.slice(2))}</div>`);
    else if (ln.startsWith('> ')) out.push(`<div class="ex">${inline(ln.slice(2))}</div>`);
    else if (ln.startsWith('@ ')) {
      const [name, ...cap] = ln.slice(2).split(' '), u = diagramUrl(name);
      if (u) out.push(`<figure class="fig"><img src="${u}" alt="${esc(cap.join(' ') || name)}">${cap.length ? `<figcaption>${esc(cap.join(' '))}</figcaption>` : ''}</figure>`);
    } else out.push(`<p>${inline(ln)}</p>`);
  }
  closeList(); closeTbl();
  return out.join('');
}
function viewLearn() {
  const id = Number(new URLSearchParams(location.hash.split('?')[1] || '').get('station'));
  const st = S.stations.find((x) => x.id === id);
  if (!st) { location.hash = '#/'; return; }
  const line = S.lines.find((l) => l.id === st.line_id);
  if (line && line.certification_id !== S.certId) S.certId = line.certification_id;
  const lines = curLines(), li = lines.findIndex((l) => l.id === st.line_id);
  const order = lines.flatMap((l) => S.stations.filter((x) => x.line_id === l.id));
  const k = order.findIndex((x) => x.id === id), prev = order[k - 1], next = order[k + 1];
  const body = LESSONS[st.name];
  const stat = stationStat(st);
  shell('#/', `<div class="col" style="gap:16px;max-width:860px">
  <div class="row" style="align-items:center;gap:8px"><a class="btn sm" href="#/">← 노선도</a><span class="mute small">${li + 1}과목 · ${esc(line ? line.name : '')}</span></div>
  <article class="card col lesson" style="--lc:${lineColor(li)}"><h1>${esc(st.name)}</h1>
  ${body ? lessonHtml(body) : '<p class="mute">이 역에는 아직 학습 내용이 없어요.</p>'}
  ${DETAIL[st.name] ? '<div class="dhead">📖 상세 학습</div>' + lessonHtml(DETAIL[st.name]) : ''}
  <p class="xs mute" style="margin-top:8px">DAP 가이드의 단원 구성을 따라 시험 포인트 위주로 새로 정리한 학습 자료입니다.</p></article>
  <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn pri" id="lgo" ${stat.total ? '' : 'disabled'}>이 역 문제 풀기 (${stat.total})</button>
  ${prev ? `<a class="btn" href="#/learn?station=${prev.id}">← ${esc(prev.name)}</a>` : ''}${next ? `<a class="btn" href="#/learn?station=${next.id}">${esc(next.name)} →</a>` : ''}</div></div>`);
  document.getElementById('lgo').onclick = () => startRun(id);
  window.scrollTo(0, 0);
}

// ---------- 풀이 ----------
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

async function startRun(stationId, ids) {
  try {
    let qs;
    if (ids) qs = unwrap(await sb.from('questions').select('*').in('id', ids));
    else qs = unwrap(await sb.from('questions').select('*').eq('station_id', stationId));
    qs = qs.filter((q) => q.qtype === 'choice' && Array.isArray(q.options));
    if (!qs.length) { toast('풀 수 있는 문제가 없어요.'); return; }
    const la = latestAttempts();
    // 틀렸던 문제와 안 푼 문제를 먼저
    const pri = (q) => { const t = la.get(q.id); if (!t) return 0; if (!t.correct || t.self_rating === 'hard') return 1; if (t.self_rating === 'unsure') return 2; return t.self_rating === 'known' ? 4 : 3; };
    qs.sort((x, y) => pri(x) - pri(y));
    S.run = { stationId: stationId || null, qs: ids ? shuffle(qs) : qs, i: 0, results: [], answered: null, attemptId: null, t0: Date.now() };
    location.hash = '#/solve';
  } catch (e) { toast(e.message); }
}

async function loadImage(path) {
  const el = document.getElementById('qimg'); if (!el) return;
  if (path.startsWith('svg:')) { const u = diagramUrl(path.slice(4)); if (u) { el.src = u; el.style.display = 'block'; } return; }
  if (path.startsWith('data:')) { el.src = path; el.style.display = 'block'; }
}

function noteHtml(stId) {
  const n = S.notes && S.notes.get(stId);
  const st = S.stations.find((s) => s.id === stId);
  return `<details class="card col" id="note" style="gap:10px"><summary style="cursor:pointer;font-weight:700">이 역 핵심노트${st ? ' · ' + esc(st.name) : ''}</summary>
  <div id="noteView" class="small" style="white-space:pre-wrap;line-height:1.75;color:var(--sub)">${n && n.body ? esc(n.body) : (isMine(st) ? '아직 노트가 없어요. 수정을 눌러 직접 적어 보세요.' : '아직 노트가 없어요.')}</div>
  ${isMine(st) ? '<div><button class="btn sm" id="noteEdit" type="button">수정</button></div>' : ''}</details>`;
}
function bindNote(stId) {
  const eb = document.getElementById('noteEdit'); if (!eb) return;
  eb.onclick = () => {
    const n = S.notes.get(stId), view = document.getElementById('noteView');
    view.outerHTML = `<textarea id="noteTa" rows="10" style="width:100%;padding:10px;border:1px solid var(--line2);border-radius:10px;font:inherit;line-height:1.6">${esc(n ? n.body : '')}</textarea>`;
    eb.textContent = '저장';
    eb.onclick = async () => {
      eb.disabled = true;
      const body = document.getElementById('noteTa').value;
      const { data, error } = await sb.from('station_notes').upsert({ station_id: stId, body, updated_at: new Date().toISOString() }, { onConflict: 'station_id' }).select().single();
      if (error) { eb.disabled = false; return toast(error.message); }
      S.notes.set(stId, data); toast('저장했어요.'); viewSolve();
      const d = document.getElementById('note'); if (d) d.open = true;
    };
  };
}

function viewSolve() {
  const R = S.run;
  if (!R) { location.hash = '#/'; return; }
  if (R.i >= R.qs.length) { location.hash = '#/result'; return; }
  const q = R.qs[R.i], a = R.answered, LA = latestAttempts();
  const prev = LA.get(q.id);
  const opts = q.options.map((t, k) => {
    let cls = '', mark = '';
    if (a) { if (k + 1 === q.answer) { cls = 'ok'; mark = '정답'; } else if (k + 1 === a.picked) { cls = 'bad'; mark = '내 선택'; } }
    return `<button class="opt ${cls}" data-pick="${k + 1}" ${a ? 'disabled' : ''}><span class="n">${k + 1}</span><span style="flex:1">${esc(t)}</span><b class="xs" style="color:${cls === 'ok' ? 'var(--ok)' : 'var(--bad)'}">${mark}</b></button>`;
  }).join('');
  const cur = S.attempts.find((x) => x.id === R.attemptId), rt = (cur && cur.self_rating) || 'unsure';
  const extra = a ? `<div class="card col" style="gap:8px"><b style="color:var(--blue2)" class="small">${a.correct ? '정답이에요!' : '아쉬워요'} · 해설</b><div class="small" style="line-height:1.6;color:var(--sub)">${esc(q.explanation || '해설이 없어요.')}</div></div>
  <div class="pills" role="group" aria-label="자기 평가"><button class="pill${rt==="hard"?" on":""}" data-rate="hard">어려워요</button><button class="pill${rt==="unsure"?" on":""}" data-rate="unsure">애매해요</button><button class="pill${rt==="known"?" on":""}" data-rate="known">외웠어요</button></div>
  <button class="btn pri" id="next">${R.i + 1 >= R.qs.length ? '결과 보기' : '다음 문제'}</button>` : '';
  $app.innerHTML = `<main class="wrap" style="max-width:720px"><div class="col" style="gap:16px"><div style="display:flex;align-items:center;gap:12px"><a class="btn sm" href="#/" aria-label="그만두기" id="quit">×</a><b style="flex:1;text-align:center">${R.i + 1} / ${R.qs.length}</b><span style="width:44px"></span></div>
  <div class="bar"><i style="width:${Math.round(R.i / R.qs.length * 100)}%"></i></div>
  <div class="xs mute" style="text-align:center">키보드: 1~4 보기 선택 · Enter 또는 → 다음 문제 · ← 이전 문제</div>
  <div class="card col"><div class="xs" style="color:var(--blue2);font-weight:700">Q${R.i + 1}${q.review_status === 'draft' ? ' · 검수 전' : ''}${prev && !a && prev.self_rating === 'known' ? ' · <span style="color:var(--blue2)">외웠다고 표시한 문제</span>' : prev && !a ? (prev.correct ? ' · <span style="color:var(--ok)">이전에 맞힌 문제</span>' : ' · <span style="color:var(--bad)">이전에 틀린 문제</span>') : ''}</div><div class="q">${esc(q.body)}</div>${q.image_path ? '<img id="qimg" alt="문제에 딸린 표나 그림" style="display:none;max-width:100%;border-radius:12px;border:1px solid var(--line)">' : ''}</div>
  <div class="col" style="gap:10px">${opts}</div>${extra}
  <div class="card col" style="gap:10px"><b class="small">문제 선택</b><div class="qnav">${R.qs.map((x, k) => {
    const r = R.results.find((y) => y.q.id === x.id) || LA.get(x.id);
    const lt = LA.get(x.id), mk = lt && lt.self_rating === 'known' ? '★' : lt && lt.self_rating === 'hard' ? '!' : lt && lt.self_rating === 'unsure' ? '?' : '';
    return `<button class="qn${k === R.i ? ' cur' : ''}${r ? (r.correct ? ' ok' : ' bad') : ''}" data-jump="${k}" aria-label="${k + 1}번 문제${x.image_path ? ' (이미지)' : ''}">${k + 1}${x.image_path ? '<i>▣</i>' : ''}${mk ? `<b class="mk">${mk}</b>` : ''}</button>`;
  }).join('')}</div><label class="small chk"><input type="checkbox" id="skipKnown" ${R.skipKnown !== false ? 'checked' : ''}> 외웠어요로 표시한 문제는 다음 문제에서 건너뛰기</label><div class="xs" style="color:var(--mute)">▣ 이미지 · 초록 맞힘 · 빨강 틀림 · 흰색 안 푼 문제 · ★ 외웠어요 · ? 애매해요 · ! 어려워요</div></div>
  ${a ? noteHtml(q.station_id) : ''}
  ${isMine(S.stations.find((x) => x.id === q.station_id)) ? '<div><button class="btn sm" id="delq" style="color:var(--bad)">이 문제 삭제</button></div>' : ''}</div></main>`;
  if (q.image_path) loadImage(q.image_path);
  document.getElementById('quit').onclick = () => { S.run = null; };
  if (a) bindNote(q.station_id);
  const delq = document.getElementById('delq');
  if (delq) delq.onclick = async () => {
    if (!confirm('이 문제를 삭제할까요? 풀이 기록도 함께 삭제되고 되돌릴 수 없어요.')) return;
    const { error } = await sb.from('questions').delete().eq('id', q.id);
    if (error) return toast(error.message);
    R.qs.splice(R.i, 1); R.results = R.results.filter((y) => y.q.id !== q.id);
    R.answered = null; R.attemptId = null; S.questions = (S.questions || []).filter((x) => x.id !== q.id);
    toast('삭제했어요.'); if (!R.qs.length) { S.run = null; location.hash = '#/'; return; }
    if (R.i >= R.qs.length) R.i = R.qs.length - 1; viewSolve();
  };
  document.querySelectorAll('[data-jump]').forEach((b) => b.onclick = () => { R.i = Number(b.dataset.jump); R.answered = null; R.attemptId = null; R.t0 = Date.now(); viewSolve(); window.scrollTo(0, 0); });
  document.querySelectorAll('[data-pick]').forEach((b) => b.onclick = () => answer(Number(b.dataset.pick)));
  document.querySelectorAll('[data-rate]').forEach((b) => b.onclick = () => rate(b.dataset.rate, b));
  const sk = document.getElementById('skipKnown'); if (sk) sk.onchange = () => { R.skipKnown = sk.checked; };
  const nx = document.getElementById('next'); if (nx) nx.onclick = () => { R.i++; if (R.skipKnown !== false) { const L = latestAttempts(); while (R.i < R.qs.length && L.has(R.qs[R.i].id) && L.get(R.qs[R.i].id).self_rating === 'known' && L.get(R.qs[R.i].id).correct) R.i++; } R.answered = null; R.attemptId = null; R.t0 = Date.now(); viewSolve(); };
}

async function answer(picked) {
  const R = S.run, q = R.qs[R.i];
  if (R.answered) return;
  const correct = picked === q.answer;
  R.answered = { picked, correct };
  R.results = R.results.filter((y) => y.q.id !== q.id); R.results.push({ q, picked, correct });
  viewSolve();
  const next = new Date(Date.now() + (correct ? 3 : 1) * DAY).toISOString();
  const { data, error } = await sb.from('attempts').insert({ question_id: q.id, picked, correct, seconds: Math.round((Date.now() - R.t0) / 1000), self_rating: 'unsure', next_review_at: next }).select('id,question_id,correct,self_rating,seconds,created_at,next_review_at').single();
  if (error) { toast('풀이 기록을 저장하지 못했어요: ' + error.message); return; }
  R.attemptId = data.id; S.attempts.push(data);
}
async function rate(r, btn) {
  const R = S.run; if (!R.attemptId) { toast('저장 중이에요. 잠시 후 다시 눌러 주세요.'); return; }
  const days = { hard: 1, unsure: 3, known: 14 }[r];
  const { error } = await sb.from('attempts').update({ self_rating: r, next_review_at: new Date(Date.now() + days * DAY).toISOString() }).eq('id', R.attemptId);
  if (error) { toast(error.message); return; }
  const la = S.attempts.find((x) => x.id === R.attemptId); if (la) { la.self_rating = r; la.next_review_at = new Date(Date.now() + days * DAY).toISOString(); }
  document.querySelectorAll('[data-rate]').forEach((b) => b.classList.toggle('on', b === btn));
}

function viewResult() {
  const R = S.run; if (!R) { location.hash = '#/'; return; }
  if (!R.tEnd) R.tEnd = Date.now();
  const n = R.results.length, ok = R.results.filter((x) => x.correct).length, wrong = R.results.filter((x) => !x.correct);
  const pct = n ? Math.round(ok / n * 100) : 0, xp = n * 5 + ok * 10;
  if (n >= 5 && ok === n) { try { localStorage.setItem('perfectRun', '1'); } catch (e) { /* 저장소 없음 */ } }
  const sec = Math.round((R.tEnd - R.t0) / 1000), dur = sec >= 60 ? `${Math.floor(sec / 60)}분 ${sec % 60}초` : `${sec}초`;
  const ids = new Set(R.results.map((x) => x.q.id));
  const hard = S.attempts.filter((a) => ids.has(a.question_id) && a.self_rating === 'hard' && new Date(a.created_at).getTime() >= R.t0).length;
  const today = localDay(new Date()), yday = localDay(new Date(Date.now() - DAY));
  const okT = S.attempts.filter((a) => a.correct && localDay(a.created_at) === today).length, okY = S.attempts.filter((a) => a.correct && localDay(a.created_at) === yday).length;
  const diff = okT - okY, sk = streakDays();
  const cheer = `${okY ? (diff > 0 ? `어제보다 ${diff}문제 더 맞혔어요.` : (diff === 0 ? '어제와 같은 만큼 맞혔어요.' : `오늘 ${okT}문제를 맞혔어요.`)) : `오늘 ${okT}문제를 맞혔어요.`} ${sk >= 2 ? `연속 학습 ${sk}일째, 이 페이스 좋아요!` : '내일도 이어서 풀면 연속 기록이 시작돼요.'}`;
  const where = R.stationId ? stationLabel(R.stationId) : '복습 세트';
  shell('#/', `<div class="col" style="max-width:720px;margin:0 auto;gap:16px"><h2>학습 결과</h2>
  <div class="card col" style="gap:10px"><div style="display:flex"><span class="xs mute" style="flex:1">정답률</span><b class="small" style="color:var(--blue2)">+${xp} XP</b></div>
  <div style="display:flex;align-items:baseline;gap:12px"><span style="font-size:52px;font-weight:700;line-height:1">${pct}%</span><span class="mute">${ok} / ${n} 문제 정답</span></div>
  <div class="bar"><i style="width:${pct}%"></i></div><div class="xs mute">${esc(where)} · 소요 ${dur}</div></div>
  <div class="card small" style="background:var(--pillon);border-color:transparent;line-height:1.6">${esc(cheer)}</div>
  <div class="row" style="gap:10px;flex-wrap:nowrap"><div class="stat"><b class="okc">${ok}</b><span class="xs mute">정답</span></div><div class="stat"><b style="color:var(--bad)">${wrong.length}</b><span class="xs mute">오답</span></div><div class="stat"><b>${hard}</b><span class="xs mute">어려워요 표시</span></div></div>
  <div style="display:flex;align-items:center"><h3 style="flex:1">틀린 문제</h3><span class="xs mute">총 ${wrong.length}문제</span></div>
  ${wrong.map((x) => `<div class="card small" style="display:flex;gap:12px;align-items:flex-start;padding:14px 16px"><b style="color:var(--bad);flex:none">Q${R.qs.findIndex((q) => q.id === x.q.id) + 1}</b><span style="line-height:1.55">${esc(x.q.body)}</span></div>`).join('') || '<div class="card mute small">틀린 문제가 없어요!</div>'}
  <div class="pills"><button class="btn pri" id="again" ${wrong.length ? '' : 'disabled'}>오답만 다시 풀기 (${wrong.length})</button><a class="btn" href="#/map" id="back">노선도로</a></div></div>`);
  document.getElementById('again').onclick = () => startRun(null, wrong.map((x) => x.q.id));
  document.getElementById('back').onclick = () => { S.run = null; };
}

// ---------- 오답노트 ----------
function viewWrong() {
  const la = latestAttempts();
  const wrongIds = [...la.values()].filter((a) => !a.correct).map((a) => a.question_id);
  shell('#/wrong', `<div class="col" style="gap:16px"><h1>오답노트</h1><div class="card col"><div><b style="font-size:28px">${wrongIds.length}</b> <span class="mute">문제가 아직 틀린 상태예요.</span></div><div class="mute small">다시 풀어서 맞히면 목록에서 사라져요.</div><div><button class="btn pri" id="rw" ${wrongIds.length ? '' : 'disabled'}>오답 풀기</button></div></div></div>`);
  document.getElementById('rw').onclick = () => startRun(null, wrongIds.slice(0, 200));
}

// ---------- 통계 ----------
function viewStats() {
  const n = S.attempts.length, ok = S.attempts.filter((a) => a.correct).length, lv = level();
  const solvedQ = new Set(S.attempts.map((a) => a.question_id)).size;
  const days = []; for (let i = 6; i >= 0; i--) days.push(new Date(Date.now() - i * DAY));
  const cnt = days.map((d) => S.attempts.filter((a) => localDay(a.created_at) === localDay(d)).length), mx = Math.max(1, ...cnt);
  const la = latestAttempts(), byStation = new Map();
  for (const q of S.questions) { if (!la.has(q.id)) continue; const o = byStation.get(q.station_id) || { n: 0, ok: 0 }; o.n++; if (la.get(q.id).correct) o.ok++; byStation.set(q.station_id, o); }
  const weak = [...byStation.entries()].filter(([, o]) => o.n >= 1).map(([id, o]) => ({ s: S.stations.find((x) => x.id === id), r: Math.round(o.ok / o.n * 100), id })).filter((x) => x.s).sort((a, b) => a.r - b.r).slice(0, 3);
  const dn = ['일', '월', '화', '수', '목', '금', '토'], got = badgeList().filter((b) => b.on).length;
  shell('#/stats', `<div class="col" style="gap:16px"><h1>학습 통계</h1>
  <div class="row" style="gap:10px"><div class="stat"><b>${n ? Math.round(ok / n * 100) : 0}%</b><span class="xs mute">정답률</span></div><div class="stat"><b>${solvedQ}</b><span class="xs mute">푼 문제</span></div><div class="stat"><b>${fmtMin(studyMinutes())}</b><span class="xs mute">학습 시간</span></div></div>
  <div class="card col"><h3>최근 7일 푼 문제</h3><div class="bars">${cnt.map((c) => `<div><span class="xs mute">${c}</span><i style="height:${Math.round(c / mx * 80)}px"></i></div>`).join('')}</div><div class="row" style="gap:10px;flex-wrap:nowrap">${days.map((d) => `<span class="xs mute" style="flex:1;text-align:center">${dn[d.getDay()]}</span>`).join('')}</div></div>
  <div class="card col"><h3>약한 역 TOP 3</h3>${weak.map((w) => `<button class="weak" data-weak="${w.id}"><span style="flex:1;text-align:left">${esc(stationLabel(w.id))}</span><span class="bar" style="width:120px"><i style="width:${w.r}%;background:${w.r < 50 ? 'var(--bad)' : 'var(--blue)'}"></i></span><b class="small" style="width:44px;text-align:right;color:${w.r < 50 ? 'var(--bad)' : 'var(--blue2)'}">${w.r}%</b></button>`).join('') || '<div class="mute small">아직 풀이 기록이 없어요.</div>'}</div>
  <a class="card" href="#/badges" style="display:flex;align-items:center;gap:12px"><span style="flex:1"><b>레벨 · 성취 배지</b><span class="xs mute" style="display:block;margin-top:4px">배지 ${got} / 9 획득 · 연속 ${streakDays()}일</span></span><b style="color:var(--blue2)">Lv.${lv.lv} ›</b></a></div>`);
  document.querySelectorAll('[data-weak]').forEach((b) => b.onclick = () => startRun(Number(b.dataset.weak)));
}

// ---------- 레벨 · 배지 ----------
function viewBadges() {
  const lv = level(), bs = badgeList(), got = bs.filter((b) => b.on).length;
  shell('#/badges', `<div class="col" style="gap:16px;max-width:720px"><div class="row" style="align-items:center;gap:8px"><a class="btn sm" href="#/stats">← 통계</a><h1 style="flex:1">레벨 · 성취</h1></div>
  <div class="card col" style="gap:10px"><div style="display:flex;align-items:flex-end"><div style="flex:1"><div class="xs mute">현재 레벨</div><div style="font-size:34px;font-weight:700">Lv.${lv.lv}</div></div><b class="small" style="color:var(--blue2)">${lv.into} / ${LV_XP} XP</b></div>
  <div class="bar"><i style="width:${Math.round(lv.into / LV_XP * 100)}%"></i></div><div class="xs mute">${LV_XP - lv.into} XP만 더 모으면 Lv.${lv.lv + 1}이 돼요. 한 문제 풀면 5 XP, 맞히면 10 XP를 더 받아요.</div></div>
  <div style="display:flex;align-items:center"><h3 style="flex:1">배지</h3><span class="xs mute">획득 ${got} / ${bs.length}</span></div>
  <div class="badges">${bs.map((b) => `<div class="badge2 ${b.on ? 'on' : ''}"><span class="bm">${esc(b.mark)}</span><b>${esc(b.title)}</b><span class="xs mute">${esc(b.desc)}</span></div>`).join('')}</div></div>`);
}

// ---------- 문제 등록 ----------
// 무료 요금제에는 파일 저장소가 없어서, 이미지를 줄여 문제 문서 안에 직접 저장합니다.
async function imageToDataUrl(file) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('이미지를 읽지 못했어요.'); });
  for (const [maxW, q] of [[1000, 0.8], [800, 0.7], [600, 0.6]]) {
    const k = Math.min(1, maxW / bmp.width), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', q);
    if (url.length < 700000) return url;
  }
  throw new Error('이미지가 너무 커요. 더 작은 이미지를 써 주세요.');
}
function viewRegister() {
  { const pc = new URLSearchParams((location.hash.split('?')[1] || '')); const ps = S.stations.find((x) => x.id === Number(pc.get('station'))); if (ps) { const pl = S.lines.find((x) => x.id === ps.line_id); if (pl) S.certId = pl.certification_id; } }
  if (curCert() && !isMine(curCert())) { shell('#/register', `<div class="col" style="max-width:760px;gap:16px"><h1>문제 등록</h1>${certChips()}${readOnlyNote('문제 등록')}</div>`); bindCertChips(); return; }
  const params = new URLSearchParams((location.hash.split('?')[1] || ''));
  const pre = S.stations.find((s) => s.id === Number(params.get('station')));
  if (pre) { const l = S.lines.find((x) => x.id === pre.line_id); if (l) S.certId = l.certification_id; }
  const lines = curLines();
  const firstLine = pre ? pre.line_id : (lines[0] && lines[0].id);
  const certOpt = S.certs.map((c) => `<option value="${c.id}" ${c.id === S.certId ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  shell('#/register', `<div class="col" style="max-width:1040px;gap:16px"><h1>문제 등록</h1>
  <div class="pills"><a class="pill on" href="#/register">직접 등록</a><a class="pill" href="#/csv">CSV 가져오기</a></div>
  ${!S.certs.length ? '<div class="card mute">먼저 홈에서 과목을 만들어 주세요.</div>' : `<div class="reg-grid"><form class="card col" id="rf" style="gap:16px">

  <div class="grid2"><div class="field"><label for="rc">자격증</label><select id="rc">${certOpt}</select></div><div class="field"><label for="rl">과목</label><select id="rl"></select></div></div>
  <div class="field"><label for="rs">역</label><select id="rs"></select></div>
  <div class="field"><label for="rb">문제 본문</label><textarea id="rb" rows="3" required></textarea></div>
  <fieldset style="border:0;padding:0;margin:0" class="col" id="chBox"><legend class="small" style="font-weight:700;color:var(--sub);margin-bottom:6px">보기와 정답</legend>
  ${[1, 2, 3, 4].map((n) => `<div style="display:flex;gap:10px;align-items:center"><input type="radio" name="ans" value="${n}" id="a${n}" ${n === 1 ? 'checked' : ''} style="width:24px;height:24px;flex:none" aria-label="${n}번이 정답"><input id="o${n}" required aria-label="보기 ${n}" placeholder="보기 ${n}"></div>`).join('')}</fieldset>
  <div class="field"><label for="rimg">이미지 (선택, 자동으로 줄여서 저장해요)</label><input type="file" id="rimg" accept="image/png,image/jpeg,image/webp,image/gif"></div>
  <div class="field"><label for="re">해설</label><textarea id="re" rows="2"></textarea></div>
  <div class="field"><label for="rtg">태그 (쉼표로 구분, 선택)</label><input id="rtg" autocomplete="off" placeholder="예: 정규화, 함수적 종속"></div>
  <div class="grid2"><div class="field"><label for="rd">난이도</label><select id="rd">${[1, 2, 3, 4, 5].map((d) => `<option ${d === 3 ? 'selected' : ''}>${d}</option>`).join('')}</select></div><div class="field"><label>&nbsp;</label><label style="display:flex;gap:8px;align-items:center;font-weight:500;min-height:44px"><input type="checkbox" id="ri" style="width:22px;height:22px"> 중요 문제로 표시</label></div></div>
  <div class="err" id="re2"></div><div class="pills"><button class="btn pri" type="submit" data-mode="save">저장</button><button class="btn" type="submit" data-mode="next">저장하고 다음 문제 등록</button></div></form>
  <aside class="col" style="gap:16px"><div class="card col" style="gap:10px"><div class="xs mute" style="font-weight:700">미리보기</div><div id="pvBox"></div></div>
  <div class="card col" style="gap:8px"><div class="xs mute" style="font-weight:700">최근 등록한 문제</div><div id="recentBox" class="small mute">불러오는 중…</div></div></aside></div>`}</div>`);
  if (!S.certs.length) return;
  const fillLines = () => {
    const cid = Number(document.getElementById('rc').value);
    const ls = S.lines.filter((l) => l.certification_id === cid);
    document.getElementById('rl').innerHTML = ls.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('');
    if (pre && ls.find((l) => l.id === pre.line_id)) document.getElementById('rl').value = pre.line_id;
    fillStations();
  };
  const fillStations = () => {
    const lid = Number(document.getElementById('rl').value);
    document.getElementById('rs').innerHTML = S.stations.filter((s) => s.line_id === lid).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
    if (pre && pre.line_id === lid) document.getElementById('rs').value = pre.id;
  };
  document.getElementById('rc').onchange = fillLines; document.getElementById('rl').onchange = fillStations; fillLines();
  void firstLine;
  // 유형 전환 · 미리보기 · 최근 목록
  const preview = () => {
    const v = (id) => document.getElementById(id).value.trim(), sh = false, ans = Number((document.querySelector('input[name=ans]:checked') || {}).value);
    const tags = v('rtg').split(',').map((t) => t.trim()).filter(Boolean);
    document.getElementById('pvBox').innerHTML = `<div class="xs" style="color:var(--blue2);font-weight:700">${sh ? '단답형' : '객관식'}${document.getElementById('ri').checked ? ' · ★ 중요' : ''} · 난이도 ${v('rd')}</div><div class="q" style="font-size:16px">${v('rb') ? esc(v('rb')) : '<span class="mute">문제 본문이 여기에 보여요.</span>'}</div>` +
      (sh ? `<div class="small" style="color:var(--ok);font-weight:700">정답: ${v('rat') ? esc(v('rat').split('|').map((x) => x.trim()).join(' / ')) : '—'}</div>` :
        [1, 2, 3, 4].map((n) => `<div class="small" style="display:flex;gap:8px;padding:6px 10px;border-radius:10px;border:1px solid ${n === ans ? 'var(--ok)' : 'var(--line)'};background:${n === ans ? 'var(--okbg)' : 'transparent'}"><b>${n}</b><span style="flex:1">${v('o' + n) ? esc(v('o' + n)) : '<span class="mute">보기 ' + n + '</span>'}</span></div>`).join('')) +
      (tags.length ? `<div class="pills" style="gap:6px">${tags.map((t) => `<span class="chip" style="padding:3px 10px;font-size:12px">#${esc(t)}</span>`).join('')}</div>` : '');
  };
  const recent = async () => {
    const box = document.getElementById('recentBox'); if (!box) return;
    const ids = S.questions.map((q) => q.id).sort((a, b) => b - a).slice(0, 6);
    const { data, error } = ids.length ? await sb.from('questions').select('id,station_id,qtype,body,important').in('id', ids) : { data: [] };
    if (data) data.sort((a, b) => b.id - a.id);
    if (error) { box.textContent = '목록을 불러오지 못했어요.'; return; }
    const mine = (data || []).filter((q) => isMine(S.stations.find((x) => x.id === q.station_id)));
    box.innerHTML = mine.length ? mine.map((q) => `<div style="padding:8px 0;border-top:1px solid var(--line);line-height:1.5"><div class="xs mute">${esc(stationLabel(q.station_id))} · 객관식${q.important ? ' · ★' : ''}</div><div style="color:var(--text)">${esc(q.body.length > 60 ? q.body.slice(0, 60) + '…' : q.body)}</div></div>`).join('') : '아직 등록한 문제가 없어요.';
  };
  document.getElementById('rf').addEventListener('input', preview); document.getElementById('rf').addEventListener('change', preview);
  preview(); recent();
  let mode = 'save';
  document.querySelectorAll('#rf [data-mode]').forEach((b) => b.onclick = () => { mode = b.dataset.mode; });
  document.getElementById('rf').onsubmit = async (e) => {
    e.preventDefault();
    const sid = Number(document.getElementById('rs').value);
    if (!sid) { document.getElementById('re2').textContent = '역을 선택해 주세요.'; return; }
    let imagePath = null;
    const file = document.getElementById('rimg').files[0];
    if (file) {
      try { imagePath = await imageToDataUrl(file); } catch (x) { document.getElementById('re2').textContent = x.message; return; }
    }
    const tags = document.getElementById('rtg').value.split(',').map((t) => t.trim()).filter(Boolean);
    const base = { qtype: 'choice', options: [1, 2, 3, 4].map((n) => document.getElementById('o' + n).value.trim()), answer: Number(document.querySelector('input[name=ans]:checked').value) };
    const row = { ...base, tags, image_path: imagePath, station_id: sid, body: document.getElementById('rb').value.trim(), explanation: document.getElementById('re').value.trim() || null, difficulty: Number(document.getElementById('rd').value), important: document.getElementById('ri').checked, source: 'manual', review_status: 'reviewed' };
    const { data, error } = await sb.from('questions').insert(row).select('id,station_id,answer,difficulty,review_status,body').single();
    if (error) { document.getElementById('re2').textContent = error.message; return; }
    S.questions.push(data); document.getElementById('re2').textContent = '';
    ['rb', 're', 'o1', 'o2', 'o3', 'o4', 'rimg', 'rtg'].forEach((id) => { document.getElementById(id).value = ''; });
    document.getElementById('ri').checked = false; preview(); recent();
    if (mode === 'next') { toast('저장했어요. 다음 문제를 입력하세요.'); document.getElementById('rb').focus(); }
    else { toast('문제를 저장했어요.'); location.hash = '#/map'; }
  };
}

// ---------- CSV 가져오기 ----------
function viewCsv() {
  if (curCert() && !isMine(curCert())) { shell('#/register', `<div class="col" style="max-width:760px;gap:16px"><h1>CSV 가져오기</h1>${certChips()}${readOnlyNote('CSV 가져오기')}</div>`); bindCertChips(); return; }
  shell('#/register', `<div class="col" style="max-width:760px;gap:16px"><h1>CSV 가져오기</h1><div class="pills"><a class="pill" href="#/register">직접 등록</a><a class="pill on" href="#/csv">CSV 가져오기</a></div>
  <div class="card col"><p class="small mute" style="margin:0;line-height:1.6">첫 줄(머리글)에 다음 열 이름이 있어야 해요: <b>문제, 보기1, 보기2, 보기3, 보기4, 정답</b>. 선택 열: 과목, 역, 해설, 난이도. 과목·역이 비어 있으면 아래에서 고른 역으로 들어가요. 없는 역 이름은 새로 만들어요.</p>
  <div class="grid2"><div class="field"><label for="cc">자격증</label><select id="cc">${S.certs.map((c) => `<option value="${c.id}" ${c.id === S.certId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div><div class="field"><label for="cl">기본 과목</label><select id="cl"></select></div></div>
  <div class="field"><label for="cs">기본 역</label><select id="cs"></select></div>
  <div class="field"><label for="cf">CSV 파일 (UTF-8)</label><input id="cf" type="file" accept=".csv,text/csv"></div>
  <div id="pv" class="small"></div><div><button class="btn pri" id="imp" disabled>가져오기</button></div></div></div>`);
  const fl = () => { const cid = Number(document.getElementById('cc').value); document.getElementById('cl').innerHTML = S.lines.filter((l) => l.certification_id === cid).map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join(''); fs(); };
  const fs = () => { const lid = Number(document.getElementById('cl').value); document.getElementById('cs').innerHTML = S.stations.filter((s) => s.line_id === lid).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join(''); };
  document.getElementById('cc').onchange = fl; document.getElementById('cl').onchange = fs; fl();
  let parsed = null;
  document.getElementById('cf').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const { items, errors, missing } = mapRows(parseCSV(await f.text()));
    parsed = items;
    const dist = [0, 0, 0, 0]; items.forEach((i) => dist[i.answer - 1]++);
    const names = { body: '문제', o1: '보기1', o2: '보기2', o3: '보기3', o4: '보기4', answer: '정답' };
    document.getElementById('pv').innerHTML = missing.length ? `<span class="err">필요한 열이 없어요: ${missing.map((m) => names[m]).join(', ')}</span>` :
      `<div class="okc">${items.length}문제를 인식했어요.</div><div class="mute">정답 분포 · 1번 ${dist[0]} · 2번 ${dist[1]} · 3번 ${dist[2]} · 4번 ${dist[3]}${items.length >= 8 && Math.max(...dist) / items.length > 0.45 ? ' <b style="color:var(--blue2)">(한 번호에 몰려 있어요)</b>' : ''}</div>${errors.length ? `<div class="err">건너뛴 행 ${errors.length}개<br>${errors.slice(0, 8).map(esc).join('<br>')}</div>` : ''}`;
    document.getElementById('imp').disabled = !items.length;
  };
  document.getElementById('imp').onclick = async (e) => {
    if (!parsed || !parsed.length) return; e.target.disabled = true;
    try {
      const cid = Number(document.getElementById('cc').value);
      const defStation = Number(document.getElementById('cs').value);
      const rows = [];
      for (const it of parsed) {
        let sid = defStation;
        if (it.station) {
          let line = it.line ? S.lines.find((l) => l.certification_id === cid && l.name === it.line) : S.lines.find((l) => l.id === Number(document.getElementById('cl').value));
          if (!line && it.line) { line = unwrap(await sb.from('lines').insert({ certification_id: cid, name: it.line, sort_order: S.lines.filter((l) => l.certification_id === cid).length }).select().single()); S.lines.push(line); }
          if (line) {
            let st = S.stations.find((s) => s.line_id === line.id && s.name === it.station);
            if (!st) { st = unwrap(await sb.from('stations').insert({ line_id: line.id, name: it.station, sort_order: S.stations.filter((s) => s.line_id === line.id).length }).select().single()); S.stations.push(st); }
            sid = st.id;
          }
        }
        if (!sid) throw new Error('들어갈 역을 찾지 못했어요. 기본 역을 선택해 주세요.');
        rows.push({ station_id: sid, qtype: 'choice', body: it.body, options: it.options, answer: it.answer, explanation: it.explanation || null, difficulty: it.difficulty, source: 'csv', review_status: 'reviewed' });
      }
      for (let i = 0; i < rows.length; i += 200) {
        const got = unwrap(await sb.from('questions').insert(rows.slice(i, i + 200)).select('id,station_id,answer,difficulty,review_status,body'));
        S.questions.push(...got);
      }
      toast(`${rows.length}문제를 가져왔어요.`); location.hash = '#/';
    } catch (x) { toast(x.message); e.target.disabled = false; }
  };
}

// ---------- 공유 ----------
async function toggleSharePanel(cid) {
  const box = document.getElementById('share-' + cid); if (!box) return;
  if (box.style.display !== 'none') { box.style.display = 'none'; return; }
  box.style.display = 'flex'; box.textContent = '불러오는 중…';
  const draw = async () => {
    const { data, error } = await sb.rpc('list_cert_shares', { p_cert_id: cid });
    if (error) { box.textContent = error.message; return; }
    box.innerHTML = `<div class="small mute">여기에 추가한 계정은 이 자격증의 문제와 핵심노트를 읽고 풀 수 있어요. 풀이 기록은 각자 따로 쌓여요.</div>
    ${data.length ? data.map((u) => `<div class="row" style="justify-content:space-between;align-items:center"><span class="small">${esc(u.email)}</span><button class="btn sm" type="button" data-unshare="${u.user_id}" style="color:var(--bad)">공유 해제</button></div>`).join('') : '<div class="small mute">아직 공유한 계정이 없어요.</div>'}
    <form class="row" data-shareform style="align-items:flex-end"><div class="field" style="flex:1 1 200px"><label>공유할 계정 이메일</label><input type="email" name="em" required placeholder="예: testtrain@gmail.com"></div><button class="btn pri sm" type="submit">공유 추가</button></form>`;
    box.querySelector('[data-shareform]').onsubmit = async (e) => {
      e.preventDefault(); const btn = e.target.querySelector('button'); btn.disabled = true;
      const { error: er } = await sb.rpc('share_cert', { p_cert_id: cid, p_email: new FormData(e.target).get('em') });
      if (er) { btn.disabled = false; return toast(er.message); }
      toast('공유했어요.'); draw();
    };
    box.querySelectorAll('[data-unshare]').forEach((x) => x.onclick = async () => {
      if (!confirm('이 계정의 공유를 해제할까요? 그 계정에 쌓인 풀이 기록은 남지만 문제는 더 이상 보이지 않아요.')) return;
      const { error: er } = await sb.rpc('unshare_cert', { p_cert_id: cid, p_user_id: x.dataset.unshare });
      if (er) return toast(er.message); toast('해제했어요.'); draw();
    });
  };
  draw();
}

// ---------- 설정 ----------
function viewSettings() {
  shell('#/settings', `<div class="col" style="max-width:760px;gap:16px"><h1>설정</h1>
  <form class="card col" id="gf"><h3>하루 목표</h3><div class="field"><label for="gg">하루에 풀 문제 수</label><input id="gg" type="number" min="1" max="200" value="${S.settings.daily_goal || 10}"></div><div><button class="btn pri" type="submit">저장</button></div></form>
  <div class="card col"><h3>자격증</h3>${S.certs.map((c) => isMine(c) ? `<div class="col" style="gap:8px"><form class="row cform" data-id="${c.id}" style="align-items:flex-end"><div class="field" style="flex:1 1 160px"><label>이름</label><input name="name" value="${esc(c.name)}" required></div><div class="field" style="flex:1 1 160px"><label>시험일</label><input name="exam_date" type="date" value="${c.exam_date || ''}"></div><button class="btn sm" type="submit">저장</button><button class="btn sm" type="button" data-sharecert="${c.id}">공유</button><button class="btn sm" type="button" data-delcert="${c.id}" style="color:var(--bad)">삭제</button></form><div id="share-${c.id}" class="col" style="gap:8px;display:none;background:var(--card2);border-radius:10px;padding:12px"></div></div>` : `<div class="row" style="justify-content:space-between;align-items:center"><div><b>${esc(c.name)}</b> <span class="xs mute">공유받은 자격증 (읽기 전용)</span></div></div>`).join('') || '<div class="mute small">자격증이 없어요.</div>'}
  <form class="row" id="nf" style="align-items:flex-end;border-top:1px solid var(--line);padding-top:14px"><div class="field" style="flex:1 1 160px"><label for="nn">새 자격증 이름</label><input id="nn" required placeholder="예: SQLD"></div><div class="field" style="flex:1 1 160px"><label for="nd">시험일 (선택)</label><input id="nd" type="date"></div><button class="btn pri sm" type="submit">추가</button></form></div>
  <div class="card col"><h3>계정</h3><div><button class="btn" id="out">로그아웃</button></div></div></div>`);
  document.getElementById('gf').onsubmit = async (e) => {
    e.preventDefault(); const v = Math.max(1, Math.min(200, Number(document.getElementById('gg').value) || 10));
    const { error } = await sb.from('user_settings').update({ daily_goal: v }).eq('user_id', S.session.user.id);
    if (error) return toast(error.message); S.settings.daily_goal = v; toast('저장했어요.');
  };
  document.querySelectorAll('.cform').forEach((f) => f.onsubmit = async (e) => {
    e.preventDefault(); const fd = new FormData(f);
    const { error } = await sb.from('certifications').update({ name: fd.get('name').trim(), exam_date: fd.get('exam_date') || null }).eq('id', Number(f.dataset.id));
    if (error) return toast(error.message); await loadAll(); toast('저장했어요.'); viewSettings();
  });
  document.querySelectorAll('[data-sharecert]').forEach((b) => b.onclick = () => toggleSharePanel(Number(b.dataset.sharecert)));
  document.querySelectorAll('[data-delcert]').forEach((b) => b.onclick = async () => {
    const id = Number(b.dataset.delcert), c = S.certs.find((x) => x.id === id); if (!c) return;
    const lineIds = S.lines.filter((l) => l.certification_id === id).map((l) => l.id);
    const stIds = S.stations.filter((s) => lineIds.includes(s.line_id)).map((s) => s.id);
    const { count } = await sb.from('questions').select('id', { count: 'exact', head: true }).in('station_id', stIds.length ? stIds : [-1]);
    if (!confirm(`'${c.name}' 자격증을 삭제할까요?\n과목 ${lineIds.length}개, 역 ${stIds.length}개, 문제 ${count || 0}개와 풀이 기록이 모두 함께 삭제되고 되돌릴 수 없어요.`)) return;
    b.disabled = true;
    const { error } = await sb.from('certifications').delete().eq('id', id);
    if (error) { b.disabled = false; return toast(error.message); }
    if (S.certId === id) S.certId = null;
    await loadAll(); toast('삭제했어요.'); viewSettings();
  });
  document.getElementById('nf').onsubmit = async (e) => {
    e.preventDefault();
    const sbtn = e.target.querySelector('button[type=submit]'); if (sbtn.disabled) return; sbtn.disabled = true;
    const { error } = await sb.from('certifications').insert({ name: document.getElementById('nn').value.trim(), exam_date: document.getElementById('nd').value || null, sort_order: S.certs.length });
    if (error) { sbtn.disabled = false; return toast(error.message); } await loadAll(); toast('추가했어요.'); viewSettings();
  };
  document.getElementById('out').onclick = () => sb.auth.signOut();
}

// ---------- 키보드 ----------
document.addEventListener('keydown', (e) => {
  if (!S.run || (location.hash || '').split('?')[0] !== '#/solve') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target, tag = t && t.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && t.type !== 'checkbox')) return;
  const R = S.run, q = R.qs[R.i]; if (!q) return;
  if (/^[1-4]$/.test(e.key)) {
    const n = Number(e.key);
    if (!R.answered && n <= q.options.length) { e.preventDefault(); answer(n); }
    return;
  }
  if (e.key === 'Enter' || e.key === ' ') { if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT') return; }
  if (e.key === 'Enter' || e.key === 'ArrowRight') {
    const nx = document.getElementById('next');
    const go = R.answered && nx ? nx : document.querySelector(`[data-jump="${R.i + 1}"]`);
    if (go) { e.preventDefault(); go.click(); }
  } else if (e.key === 'ArrowLeft') {
    const go = document.querySelector(`[data-jump="${R.i - 1}"]`);
    if (go) { e.preventDefault(); go.click(); }
  }
});

// ---------- 라우터 ----------
function route() {
  if (!S.session) return viewLogin();
  const h = (location.hash || '#/').split('?')[0];
  if (h !== '#/solve' && h !== '#/result') { /* 풀이 중이 아니면 유지 */ }
  const map = { '#/': viewHome, '#/solve': viewSolve, '#/result': viewResult, '#/wrong': viewWrong, '#/stats': viewStats, '#/register': viewRegister, '#/csv': viewCsv, '#/settings': viewSettings, '#/learn': viewLearn, '#/map': viewHome, '#/badges': viewBadges };
  try { (map[h] || viewHome)(); } catch (e) { $app.innerHTML = `<div class="wrap"><div class="card err">화면을 그리는 중 오류가 났어요: ${esc(e.message)}</div></div>`; }
}
window.addEventListener('hashchange', route);

async function boot() {
  const { data } = await sb.auth.getSession();
  S.session = data.session;
  sb.auth.onAuthStateChange(async (_ev, session) => {
    const had = !!S.session; S.session = session;
    if (!session) { Object.assign(S, { certs: [], lines: [], stations: [], questions: [], attempts: [], run: null }); return viewLogin(); }
    if (!had) { try { await loadAll(); } catch (e) { toast(e.message); } route(); }
  });
  if (S.session) { try { await loadAll(); } catch (e) { toast(e.message); } route(); } else viewLogin();
}
boot();
