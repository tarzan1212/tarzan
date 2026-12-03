import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { DAP_SEED } from './seed.js';
import { parseCSV, mapRows } from './csv.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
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
  const [certs, lines, stations, questions, attempts, st] = await Promise.all([
    fetchAll('certifications', '*', 'id'), fetchAll('lines', '*', 'id'), fetchAll('stations', '*', 'id'),
    fetchAll('questions', 'id,station_id,answer,difficulty,review_status', 'id'),
    fetchAll('attempts', 'id,question_id,correct,self_rating,created_at', 'id'),
    sb.from('user_settings').select('*').maybeSingle()
  ]);
  S.certs = certs.filter((c) => !c.archived).sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  S.lines = lines.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  S.stations = stations.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  S.questions = questions; S.attempts = attempts;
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

// ---------- 공통 화면 조각 ----------
function shell(active, body) {
  const act = (active === '#/register' || active === '#/csv') ? '#/generate' : active;
  const nav = [['#/', '노선도'], ['#/wrong', '오답노트'], ['#/stats', '통계'], ['#/generate', '문제 등록'], ['#/settings', '설정']]
    .map(([h, t]) => `<a href="${h}" class="${act === h ? 'on' : ''}">${t}</a>`).join('');
  $app.innerHTML = `<header class="top"><a class="brand" href="#/">타잔의 자격증 문제은행</a><nav aria-label="메뉴">${nav}</nav><span class="chip">연속 ${streakDays()}일</span></header><main class="wrap">${body}</main>`;
}
function certChips() {
  if (!S.certs.length) return '';
  return `<div class="pills" role="group" aria-label="자격증 선택">${S.certs.map((c) =>
    `<button class="pill ${c.id === S.certId ? 'on' : ''}" data-cert="${c.id}" aria-pressed="${c.id === S.certId}">${esc(c.name)} <span style="color:var(--blue2)">${esc(dday(c))}</span></button>`).join('')}</div>`;
}
function bindCertChips() {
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
async function seedDAP() {
  const c = unwrap(await sb.from('certifications').insert({ name: DAP_SEED.name, full_name: DAP_SEED.full_name }).select().single());
  const ls = unwrap(await sb.from('lines').insert(DAP_SEED.lines.map((l, i) => ({ certification_id: c.id, name: l.name, sort_order: i }))).select());
  const sts = [];
  ls.sort((a, b) => a.sort_order - b.sort_order).forEach((l, i) => DAP_SEED.lines[i].stations.forEach(([n, d], k) => sts.push({ line_id: l.id, name: n, difficulty: d, sort_order: k })));
  unwrap(await sb.from('stations').insert(sts));
  localStorage.setItem('certId', c.id);
  await loadAll(); route();
}

function viewHome() {
  const cert = S.certs.find((c) => c.id === S.certId);
  if (!cert) {
    shell('#/', `<div class="card col" style="align-items:center;text-align:center;padding:48px 24px"><h2>아직 자격증이 없어요</h2><p class="mute small">DAP 기본 노선(4개 노선, 36개 역)을 만들거나, 설정에서 새 자격증을 추가하세요.</p><div class="pills"><button class="btn pri" id="seed">DAP 기본 노선 만들기</button><a class="btn" href="#/settings">새 자격증 추가</a></div></div>`);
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
      const lc = si === 0 ? 'transparent' : (st.status !== 'todo' ? 'var(--blue)' : 'var(--line2)');
      const rc = si === sts.length - 1 ? 'transparent' : (st.status === 'done' ? 'var(--blue)' : 'var(--line2)');
      return `<button class="st ${st.status} ${S.selStation === s.id ? 'sel' : ''}" data-st="${s.id}" aria-label="${esc(l.name)} ${esc(s.name)} 역, ${st.solved}/${st.total}문제"><i class="l" style="background:${lc}"></i><i class="r" style="background:${rc}"></i><span class="node"><i></i></span><span class="nm">${esc(s.name)}</span><span class="sb">${st.solved}/${st.total}</span></button>`;
    }).join('');
    tq += lq; ts += ls; td += done; tst += sts.length;
    return `<section class="card line-card"><div class="line-head"><span class="badge">${li + 1}</span><h3 style="flex:1">${li + 1}호선 · ${esc(l.name)}</h3><span class="mute small">${done} / ${sts.length}역 통과</span></div><div class="bar"><i style="width:${lq ? Math.round(ls / lq * 100) : 0}%"></i></div><div class="stations">${cells}</div></section>`;
  }).join('');
  const sel = S.stations.find((s) => s.id === S.selStation);
  let aside = `<div class="mute small">역을 누르면 자세한 내용을 볼 수 있어요.</div>`;
  if (sel) {
    const st = stationStat(sel), line = S.lines.find((l) => l.id === sel.line_id);
    const left = st.total - st.solved;
    aside = `<div class="mute small">${esc(line.name)}</div><h2>${esc(sel.name)}</h2><div class="row"><div><div class="xs mute">푼 문제</div><b style="font-size:20px">${st.solved} / ${st.total}</b></div><div><div class="xs mute">난이도</div><b style="font-size:20px">${'●'.repeat(sel.difficulty)}<span class="mute">${'●'.repeat(5 - sel.difficulty)}</span></b></div></div>
    <div class="bar"><i style="width:${st.total ? Math.round(st.solved / st.total * 100) : 0}%"></i></div>
    <div style="color:var(--blue2);font-weight:700" class="small">${st.total === 0 ? '아직 문제가 없어요. 먼저 문제를 등록해 보세요.' : (left <= 0 ? '이 역은 통과했어요!' : `${left}문제만 더 풀면 이 역을 통과해요!`)}</div>
    <button class="btn pri" id="go" ${st.total ? '' : 'disabled'}>이 역 문제 풀기</button><a class="btn" href="#/register?station=${sel.id}">이 역에 문제 등록</a>`;
  }
  const goal = S.settings.daily_goal || 10, today = todayCount(), lv = level();
  const week = ['월', '화', '수', '목', '금', '토', '일'];
  const now = new Date(), dow = (now.getDay() + 6) % 7;
  const days = new Set(S.attempts.map((a) => localDay(a.created_at)));
  const dots = week.map((w, i) => { const d = new Date(now.getTime() + (i - dow) * DAY); return `<span class="dot ${days.has(localDay(d)) ? 'on' : ''} ${i === dow && !days.has(localDay(d)) ? 'today' : ''}">${w}</span>`; }).join('');
  shell('#/', `<div class="col" style="gap:20px">${certChips()}
  <div class="row"><div class="card col" style="flex:2 1 520px"><div class="xs" style="color:var(--blue2);font-weight:700">${esc(cert.full_name || cert.name)}</div><h1>${esc(cert.name)} 합격 노선</h1>
  <div class="row" style="gap:36px"><div><div class="xs mute">통과한 역</div><b style="font-size:28px">${td} / ${tst}</b></div><div><div class="xs mute">푼 문제</div><b style="font-size:28px">${ts} / ${tq}</b></div><div><div class="xs mute">시험까지</div><b style="font-size:28px">${esc(dday(cert))}</b></div><div><div class="xs mute">레벨</div><b style="font-size:28px">Lv.${lv.lv}</b></div></div></div>
  <div class="card col" style="flex:1 1 300px"><div style="display:flex"><h3 style="flex:1">오늘의 목표</h3><b style="color:var(--blue2)">${Math.min(today, goal)} / ${goal}문제</b></div><div class="bar"><i style="width:${Math.min(100, Math.round(today / goal * 100))}%"></i></div><div class="mute small">${today >= goal ? '오늘 목표를 달성했어요!' : `${goal - today}문제만 더 풀면 목표 달성이에요!`}</div><div class="week">${dots}</div></div></div>
  <div class="row"><div class="col" style="flex:999 1 560px;min-width:0">${lines.length ? lineHtml : '<div class="card mute">이 자격증에는 노선이 없어요. 설정에서 노선을 추가하세요.</div>'}</div><aside class="card col" style="flex:1 1 300px" aria-label="선택한 역">${aside}</aside></div></div>`);
  bindCertChips();
  document.querySelectorAll('[data-st]').forEach((b) => b.onclick = () => { S.selStation = Number(b.dataset.st); viewHome(); });
  const go = document.getElementById('go'); if (go) go.onclick = () => startRun(sel.id);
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
    qs.sort((a, b) => (la.has(a.id) && la.get(a.id).correct ? 1 : 0) - (la.has(b.id) && la.get(b.id).correct ? 1 : 0));
    S.run = { stationId: stationId || null, qs: ids ? shuffle(qs) : qs, i: 0, results: [], answered: null, attemptId: null, t0: Date.now() };
    location.hash = '#/solve';
  } catch (e) { toast(e.message); }
}

function viewSolve() {
  const R = S.run;
  if (!R) { location.hash = '#/'; return; }
  if (R.i >= R.qs.length) { location.hash = '#/result'; return; }
  const q = R.qs[R.i], a = R.answered;
  const opts = q.options.map((t, k) => {
    let cls = '', mark = '';
    if (a) { if (k + 1 === q.answer) { cls = 'ok'; mark = '정답'; } else if (k + 1 === a.picked) { cls = 'bad'; mark = '내 선택'; } }
    return `<button class="opt ${cls}" data-pick="${k + 1}" ${a ? 'disabled' : ''}><span class="n">${k + 1}</span><span style="flex:1">${esc(t)}</span><b class="xs" style="color:${cls === 'ok' ? 'var(--ok)' : 'var(--bad)'}">${mark}</b></button>`;
  }).join('');
  const extra = a ? `<div class="card col" style="gap:8px"><b style="color:var(--blue2)" class="small">${a.correct ? '정답이에요!' : '아쉬워요'} · 해설</b><div class="small" style="line-height:1.6;color:#C4CAD8">${esc(q.explanation || '해설이 없어요.')}</div></div>
  <div class="pills" role="group" aria-label="자기 평가"><button class="pill" data-rate="hard">어려워요</button><button class="pill" data-rate="unsure">애매해요</button><button class="pill" data-rate="known">외웠어요</button></div>
  <button class="btn pri" id="next">${R.i + 1 >= R.qs.length ? '결과 보기' : '다음 문제'}</button>` : '';
  $app.innerHTML = `<main class="wrap" style="max-width:720px"><div class="col" style="gap:16px"><div style="display:flex;align-items:center;gap:12px"><a class="btn sm" href="#/" aria-label="그만두기" id="quit">×</a><b style="flex:1;text-align:center">${R.i + 1} / ${R.qs.length}</b><span style="width:44px"></span></div>
  <div class="bar"><i style="width:${Math.round(R.i / R.qs.length * 100)}%"></i></div>
  <div class="card col"><div class="xs" style="color:var(--blue2);font-weight:700">Q${R.i + 1}${q.review_status === 'draft' ? ' · 검수 전' : ''}</div><div class="q">${esc(q.body)}</div></div>
  <div class="col" style="gap:10px">${opts}</div>${extra}</div></main>`;
  document.getElementById('quit').onclick = () => { S.run = null; };
  document.querySelectorAll('[data-pick]').forEach((b) => b.onclick = () => answer(Number(b.dataset.pick)));
  document.querySelectorAll('[data-rate]').forEach((b) => b.onclick = () => rate(b.dataset.rate, b));
  const nx = document.getElementById('next'); if (nx) nx.onclick = () => { R.i++; R.answered = null; R.attemptId = null; R.t0 = Date.now(); viewSolve(); };
}

async function answer(picked) {
  const R = S.run, q = R.qs[R.i];
  if (R.answered) return;
  const correct = picked === q.answer;
  R.answered = { picked, correct };
  R.results.push({ q, picked, correct });
  viewSolve();
  const next = correct ? null : new Date(Date.now() + DAY).toISOString();
  const { data, error } = await sb.from('attempts').insert({ question_id: q.id, picked, correct, seconds: Math.round((Date.now() - R.t0) / 1000), next_review_at: next }).select('id,question_id,correct,self_rating,created_at').single();
  if (error) { toast('풀이 기록을 저장하지 못했어요: ' + error.message); return; }
  R.attemptId = data.id; S.attempts.push(data);
}
async function rate(r, btn) {
  const R = S.run; if (!R.attemptId) { toast('저장 중이에요. 잠시 후 다시 눌러 주세요.'); return; }
  const days = { hard: 1, unsure: 3, known: 14 }[r];
  const { error } = await sb.from('attempts').update({ self_rating: r, next_review_at: new Date(Date.now() + days * DAY).toISOString() }).eq('id', R.attemptId);
  if (error) { toast(error.message); return; }
  document.querySelectorAll('[data-rate]').forEach((b) => b.classList.toggle('on', b === btn));
}

function viewResult() {
  const R = S.run; if (!R) { location.hash = '#/'; return; }
  const n = R.results.length, ok = R.results.filter((x) => x.correct).length, wrong = R.results.filter((x) => !x.correct);
  shell('#/', `<div class="col" style="max-width:720px;margin:0 auto;gap:16px"><div class="card col"><div class="xs mute">정답률</div><div style="font-size:52px;font-weight:700">${n ? Math.round(ok / n * 100) : 0}%</div><div class="bar"><i style="width:${n ? Math.round(ok / n * 100) : 0}%"></i></div><div class="small" style="color:var(--blue2)">${n}문제 중 ${ok}문제 정답 · +${n * 5 + ok * 10} XP</div></div>
  <h3>틀린 문제 (${wrong.length})</h3>${wrong.map((x) => `<div class="card small">${esc(x.q.body)}</div>`).join('') || '<div class="card mute small">틀린 문제가 없어요!</div>'}
  <div class="pills"><button class="btn pri" id="again" ${wrong.length ? '' : 'disabled'}>오답만 다시 풀기 (${wrong.length})</button><a class="btn" href="#/" id="back">노선도로</a></div></div>`);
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
  const days = []; for (let i = 6; i >= 0; i--) days.push(new Date(Date.now() - i * DAY));
  const cnt = days.map((d) => S.attempts.filter((a) => localDay(a.created_at) === localDay(d)).length), mx = Math.max(1, ...cnt);
  const la = latestAttempts(), byStation = new Map();
  for (const q of S.questions) { if (!la.has(q.id)) continue; const o = byStation.get(q.station_id) || { n: 0, ok: 0 }; o.n++; if (la.get(q.id).correct) o.ok++; byStation.set(q.station_id, o); }
  const weak = [...byStation.entries()].filter(([, o]) => o.n >= 1).map(([id, o]) => ({ s: S.stations.find((x) => x.id === id), r: Math.round(o.ok / o.n * 100) })).filter((x) => x.s).sort((a, b) => a.r - b.r).slice(0, 5);
  const dn = ['일', '월', '화', '수', '목', '금', '토'];
  shell('#/stats', `<div class="col" style="gap:16px"><h1>학습 통계</h1>
  <div class="row"><div class="stat"><b>${n ? Math.round(ok / n * 100) : 0}%</b><span class="xs mute">정답률</span></div><div class="stat"><b>${n}</b><span class="xs mute">푼 횟수</span></div><div class="stat"><b>Lv.${lv.lv}</b><span class="xs mute">${lv.into} / 200 XP</span></div><div class="stat"><b>${streakDays()}일</b><span class="xs mute">연속 학습</span></div></div>
  <div class="card col"><h3>최근 7일 푼 문제</h3><div class="bars">${cnt.map((c) => `<div><span class="xs mute">${c}</span><i style="height:${Math.round(c / mx * 80)}px"></i></div>`).join('')}</div><div class="row" style="gap:10px;flex-wrap:nowrap">${days.map((d) => `<span class="xs mute" style="flex:1;text-align:center">${dn[d.getDay()]}</span>`).join('')}</div></div>
  <div class="card col"><h3>약한 역 TOP 5</h3>${weak.map((w) => `<div style="display:flex;gap:10px;align-items:center"><span style="flex:1">${esc(w.s.name)}</span><span class="bar" style="width:120px"><i style="width:${w.r}%"></i></span><b class="small" style="width:44px;text-align:right;color:var(--blue2)">${w.r}%</b></div>`).join('') || '<div class="mute small">아직 풀이 기록이 없어요.</div>'}</div></div>`);
}

// ---------- 문제 등록 ----------
function viewRegister() {
  const params = new URLSearchParams((location.hash.split('?')[1] || ''));
  const pre = S.stations.find((s) => s.id === Number(params.get('station')));
  if (pre) { const l = S.lines.find((x) => x.id === pre.line_id); if (l) S.certId = l.certification_id; }
  const lines = curLines();
  const firstLine = pre ? pre.line_id : (lines[0] && lines[0].id);
  const certOpt = S.certs.map((c) => `<option value="${c.id}" ${c.id === S.certId ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  shell('#/register', `<div class="col" style="max-width:760px;gap:16px"><h1>문제 등록</h1>
  <div class="pills"><a class="pill" href="#/generate">AI 생성</a><a class="pill on" href="#/register">직접 등록</a><a class="pill" href="#/csv">CSV 가져오기</a></div>
  ${!S.certs.length ? '<div class="card mute">먼저 홈에서 노선을 만들어 주세요.</div>' : `<form class="card col" id="rf" style="gap:16px">
  <div class="grid2"><div class="field"><label for="rc">자격증</label><select id="rc">${certOpt}</select></div><div class="field"><label for="rl">노선</label><select id="rl"></select></div></div>
  <div class="field"><label for="rs">역</label><select id="rs"></select></div>
  <div class="field"><label for="rb">문제 본문</label><textarea id="rb" rows="3" required></textarea></div>
  <fieldset style="border:0;padding:0;margin:0" class="col"><legend class="small" style="font-weight:700;color:#C4CAD8;margin-bottom:6px">보기와 정답</legend>
  ${[1, 2, 3, 4].map((n) => `<div style="display:flex;gap:10px;align-items:center"><input type="radio" name="ans" value="${n}" id="a${n}" ${n === 1 ? 'checked' : ''} style="width:24px;height:24px;flex:none" aria-label="${n}번이 정답"><input id="o${n}" required aria-label="보기 ${n}" placeholder="보기 ${n}"></div>`).join('')}</fieldset>
  <div class="field"><label for="re">해설</label><textarea id="re" rows="2"></textarea></div>
  <div class="grid2"><div class="field"><label for="rd">난이도</label><select id="rd">${[1, 2, 3, 4, 5].map((d) => `<option ${d === 3 ? 'selected' : ''}>${d}</option>`).join('')}</select></div><div class="field"><label>&nbsp;</label><label style="display:flex;gap:8px;align-items:center;font-weight:500;min-height:44px"><input type="checkbox" id="ri" style="width:22px;height:22px"> 중요 문제로 표시</label></div></div>
  <div class="err" id="re2"></div><div><button class="btn pri" type="submit">저장</button></div></form>`}</div>`);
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
  document.getElementById('rf').onsubmit = async (e) => {
    e.preventDefault();
    const sid = Number(document.getElementById('rs').value);
    if (!sid) { document.getElementById('re2').textContent = '역을 선택해 주세요.'; return; }
    const row = { station_id: sid, qtype: 'choice', body: document.getElementById('rb').value.trim(), options: [1, 2, 3, 4].map((n) => document.getElementById('o' + n).value.trim()), answer: Number(document.querySelector('input[name=ans]:checked').value), explanation: document.getElementById('re').value.trim() || null, difficulty: Number(document.getElementById('rd').value), important: document.getElementById('ri').checked, source: 'manual', review_status: 'reviewed' };
    const { data, error } = await sb.from('questions').insert(row).select('id,station_id,answer,difficulty,review_status').single();
    if (error) { document.getElementById('re2').textContent = error.message; return; }
    S.questions.push(data); toast('문제를 저장했어요.');
    ['rb', 're', 'o1', 'o2', 'o3', 'o4'].forEach((id) => { document.getElementById(id).value = ''; });
  };
}


// ---------- AI 생성 ----------
S.gen = { mode: 0, count: 4, drafts: [], remaining: null, busy: false };

async function viewGenerate() {
  const params = new URLSearchParams((location.hash.split('?')[1] || ''));
  const pre = S.stations.find((s) => s.id === Number(params.get('station')));
  if (pre) { const l = S.lines.find((x) => x.id === pre.line_id); if (l) S.certId = l.certification_id; }
  const G = S.gen;
  const certOpt = S.certs.map((c) => `<option value="${c.id}" ${c.id === S.certId ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  const limit = S.settings.daily_gen_limit != null ? S.settings.daily_gen_limit : 30;
  const draftHtml = G.drafts.map((d, i) => {
    const opts = d.options.map((t, k) => `<div class="opt ${k + 1 === d.answer ? 'ok' : ''}" style="cursor:default;min-height:0;padding:9px 12px;font-size:14px"><span class="n">${k + 1}</span><span style="flex:1">${esc(t)}</span><b class="xs" style="color:var(--ok)">${k + 1 === d.answer ? '정답' : ''}</b></div>`).join('');
    const badge = d.status === 'saved' ? ['저장 예정', 'var(--ok)'] : d.status === 'dropped' ? ['버림', 'var(--mute)'] : ['검수 전', 'var(--blue2)'];
    return `<article class="card col" style="gap:10px;opacity:${d.status === 'dropped' ? .45 : 1}"><div style="display:flex"><b class="xs" style="color:var(--blue2);flex:1">Q${i + 1}</b><span class="xs" style="font-weight:700;color:${badge[1]}">${badge[0]}</span></div><div class="q" style="font-size:17px">${esc(d.body)}</div><div class="col" style="gap:8px">${opts}</div><div class="small" style="color:#C4CAD8;line-height:1.6">${esc(d.explanation)}</div>${d.evidence ? `<div class="xs mute" style="border-left:3px solid var(--line2);padding-left:10px">근거 · ${esc(d.evidence)}</div>` : ''}
    <div class="pills"><button class="btn sm ${d.status === 'saved' ? '' : 'pri'}" data-gs="${i}">${d.status === 'saved' ? '저장 취소' : '저장'}</button><button class="btn sm" data-gd="${i}">${d.status === 'dropped' ? '되살리기' : '버림'}</button></div></article>`;
  }).join('');
  const dist = [0, 0, 0, 0]; G.drafts.forEach((d) => dist[d.answer - 1]++);
  const nSave = G.drafts.filter((d) => d.status === 'saved').length;
  shell('#/generate', `<div class="col" style="gap:16px"><h1>문제 등록</h1>
  <div class="pills"><a class="pill on" href="#/generate">AI 생성</a><a class="pill" href="#/register">직접 등록</a><a class="pill" href="#/csv">CSV 가져오기</a></div>
  ${!S.certs.length ? '<div class="card mute">먼저 홈에서 노선을 만들어 주세요.</div>' : `<div class="row"><form class="card col" id="gf2" style="flex:1 1 340px;max-width:460px;gap:16px">
  <div class="pills"><button type="button" class="pill ${G.mode === 0 ? 'on' : ''}" data-m="0">주제로 생성</button><button type="button" class="pill ${G.mode === 1 ? 'on' : ''}" data-m="1">내 자료로 생성</button></div>
  <div class="grid2"><div class="field"><label for="gc">자격증</label><select id="gc">${certOpt}</select></div><div class="field"><label for="gl">노선</label><select id="gl"></select></div></div>
  <div class="field"><label for="gs">역</label><select id="gs"></select></div>
  ${G.mode === 1 ? `<div class="field"><label for="gsrc">내 자료 붙여넣기 (최대 12,000자)</label><textarea id="gsrc" rows="7" maxlength="12000" placeholder="강의 노트나 요약본을 붙여 넣으면 그 내용에서만 문제를 만들어요."></textarea><div class="xs okc" style="margin-top:6px">자료 기반 생성은 근거 문장이 함께 나와요.</div></div>` : `<div class="small" style="border:1px solid var(--line2);border-radius:12px;padding:12px 14px;line-height:1.55;color:#C4CAD8">자료 없이 만들면 정답이 틀릴 수 있어요. 가능하면 내 자료로 생성을 권해요.</div>`}
  <div><div class="small" style="font-weight:700;color:#C4CAD8;margin-bottom:6px">문제 수</div><div class="pills">${[4, 8, 12].map((n) => `<button type="button" class="pill ${G.count === n ? 'on' : ''}" data-c="${n}">${n}문제</button>`).join('')}</div></div>
  <div class="field"><label for="gd">난이도</label><select id="gd">${[1, 2, 3, 4, 5].map((d) => `<option ${d === 3 ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
  <div class="col" style="gap:8px;background:var(--input);border:1px solid var(--line);border-radius:12px;padding:14px 16px"><div style="display:flex" class="small"><b style="flex:1">오늘 생성 한도</b><b style="color:var(--blue2)" id="gq">확인 중…</b></div><div class="bar"><i id="gqb" style="width:0%"></i></div><div class="xs mute">한도는 비용과 남용을 막기 위한 제한이에요. 자정에 초기화돼요.</div></div>
  <div class="err" id="ge"></div><button class="btn pri" type="submit" id="gbtn" ${G.busy ? 'disabled' : ''}>${G.busy ? '만드는 중… (최대 1분)' : '초안 만들기'}</button></form>
  <section class="col" style="flex:2 1 420px;min-width:0;gap:14px" aria-label="생성된 초안"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><h2 style="flex:1">생성된 초안</h2>${G.drafts.length ? `<span class="xs mute" style="border:1px solid var(--line);border-radius:12px;padding:6px 12px">정답 분포 1번 ${dist[0]} · 2번 ${dist[1]} · 3번 ${dist[2]} · 4번 ${dist[3]}</span>` : ''}</div>
  ${draftHtml || '<div class="card mute small">조건을 정하고 초안 만들기를 누르세요. 만든 문제는 검수 후 저장한 것만 문제은행에 들어가요.</div>'}
  ${G.drafts.length ? `<div class="card" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;border-color:var(--blue)"><span class="small" style="flex:1;color:#C4CAD8">검수가 끝난 문제만 선택한 역에 들어가요.</span><button class="btn pri" id="gsave" ${nSave ? '' : 'disabled'}>${nSave}문제 저장</button></div>` : ''}</section></div>`}</div>`);
  if (!S.certs.length) return;
  const fl = () => { const cid = Number(document.getElementById('gc').value); const ls = S.lines.filter((l) => l.certification_id === cid); document.getElementById('gl').innerHTML = ls.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join(''); if (pre && ls.find((l) => l.id === pre.line_id)) document.getElementById('gl').value = pre.line_id; fs(); };
  const fs = () => { const lid = Number(document.getElementById('gl').value); document.getElementById('gs').innerHTML = S.stations.filter((s) => s.line_id === lid).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join(''); if (pre && pre.line_id === lid) document.getElementById('gs').value = pre.id; };
  document.getElementById('gc').onchange = fl; document.getElementById('gl').onchange = fs; fl();
  document.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => { G.mode = Number(b.dataset.m); viewGenerate(); });
  document.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => { G.count = Number(b.dataset.c); viewGenerate(); });
  document.querySelectorAll('[data-gs]').forEach((b) => b.onclick = () => { const d = G.drafts[Number(b.dataset.gs)]; d.status = d.status === 'saved' ? 'review' : 'saved'; viewGenerate(); });
  document.querySelectorAll('[data-gd]').forEach((b) => b.onclick = () => { const d = G.drafts[Number(b.dataset.gd)]; d.status = d.status === 'dropped' ? 'review' : 'dropped'; viewGenerate(); });
  // 한도 표시
  const showQuota = (remaining) => { const used = Math.max(0, limit - remaining); document.getElementById('gq').textContent = `남은 ${remaining} / ${limit}문제`; document.getElementById('gqb').style.width = Math.min(100, Math.round(used / limit * 100)) + '%'; };
  if (G.remaining != null) showQuota(G.remaining);
  else sb.from('gen_usage').select('used').eq('day', localDay(new Date())).maybeSingle().then((r) => { G.remaining = Math.max(0, limit - (r.data ? r.data.used : 0)); if (document.getElementById('gq')) showQuota(G.remaining); });
  document.getElementById('gf2').onsubmit = async (e) => {
    e.preventDefault();
    const err = document.getElementById('ge'); err.textContent = '';
    const sid = Number(document.getElementById('gs').value);
    if (!sid) { err.textContent = '역을 선택해 주세요.'; return; }
    const body = { station_id: sid, count: G.count, difficulty: Number(document.getElementById('gd').value), mode: G.mode === 1 ? 'source' : 'topic' };
    if (G.mode === 1) { body.source_text = document.getElementById('gsrc').value; if (body.source_text.trim().length < 50) { err.textContent = '자료를 50자 이상 붙여 넣어 주세요.'; return; } }
    G.busy = true; G.stationId = sid; document.getElementById('gbtn').disabled = true; document.getElementById('gbtn').textContent = '만드는 중… (최대 1분)';
    try {
      const { data, error } = await sb.functions.invoke('generate-questions', { body });
      if (error) {
        let msg = error.message;
        try { const j = await error.context.json(); if (j && j.error) msg = j.error; if (j && j.remaining != null) G.remaining = j.remaining; } catch (_) { /* 본문 없음 */ }
        throw new Error(msg);
      }
      G.drafts = data.drafts.map((d) => ({ ...d, status: 'review', station_id: sid })); G.remaining = data.remaining;
    } catch (x) { G.busy = false; viewGenerate(); const e2 = document.getElementById('ge'); if (e2) e2.textContent = x.message; return; }
    G.busy = false; viewGenerate();
  };
  const sv = document.getElementById('gsave');
  if (sv) sv.onclick = async () => {
    sv.disabled = true;
    try {
      const picked = G.drafts.filter((d) => d.status === 'saved');
      const rows = picked.map((d) => ({ station_id: d.station_id, qtype: 'choice', body: d.body, options: d.options, answer: d.answer, explanation: d.explanation || null, evidence: d.evidence || null, difficulty: d.difficulty, source: 'ai', review_status: 'reviewed' }));
      const got = unwrap(await sb.from('questions').insert(rows).select('id,station_id,answer,difficulty,review_status'));
      S.questions.push(...got);
      G.drafts = G.drafts.filter((d) => d.status !== 'saved');
      toast(`${got.length}문제를 저장했어요.`); viewGenerate();
    } catch (x) { toast(x.message); sv.disabled = false; }
  };
}

// ---------- CSV 가져오기 ----------
function viewCsv() {
  shell('#/register', `<div class="col" style="max-width:760px;gap:16px"><h1>CSV 가져오기</h1><div class="pills"><a class="pill" href="#/generate">AI 생성</a><a class="pill" href="#/register">직접 등록</a><a class="pill on" href="#/csv">CSV 가져오기</a></div>
  <div class="card col"><p class="small mute" style="margin:0;line-height:1.6">첫 줄(머리글)에 다음 열 이름이 있어야 해요: <b>문제, 보기1, 보기2, 보기3, 보기4, 정답</b>. 선택 열: 노선, 역, 해설, 난이도. 노선·역이 비어 있으면 아래에서 고른 역으로 들어가요. 없는 역 이름은 새로 만들어요.</p>
  <div class="grid2"><div class="field"><label for="cc">자격증</label><select id="cc">${S.certs.map((c) => `<option value="${c.id}" ${c.id === S.certId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div><div class="field"><label for="cl">기본 노선</label><select id="cl"></select></div></div>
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
        const got = unwrap(await sb.from('questions').insert(rows.slice(i, i + 200)).select('id,station_id,answer,difficulty,review_status'));
        S.questions.push(...got);
      }
      toast(`${rows.length}문제를 가져왔어요.`); location.hash = '#/';
    } catch (x) { toast(x.message); e.target.disabled = false; }
  };
}

// ---------- 설정 ----------
function viewSettings() {
  shell('#/settings', `<div class="col" style="max-width:760px;gap:16px"><h1>설정</h1>
  <form class="card col" id="gf"><h3>하루 목표</h3><div class="field"><label for="gg">하루에 풀 문제 수</label><input id="gg" type="number" min="1" max="200" value="${S.settings.daily_goal || 10}"></div><div><button class="btn pri" type="submit">저장</button></div></form>
  <div class="card col"><h3>자격증</h3>${S.certs.map((c) => `<form class="row cform" data-id="${c.id}" style="align-items:flex-end"><div class="field" style="flex:1 1 160px"><label>이름</label><input name="name" value="${esc(c.name)}" required></div><div class="field" style="flex:1 1 160px"><label>시험일</label><input name="exam_date" type="date" value="${c.exam_date || ''}"></div><button class="btn sm" type="submit">저장</button></form>`).join('') || '<div class="mute small">자격증이 없어요.</div>'}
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
  document.getElementById('nf').onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.from('certifications').insert({ name: document.getElementById('nn').value.trim(), exam_date: document.getElementById('nd').value || null, sort_order: S.certs.length });
    if (error) return toast(error.message); await loadAll(); toast('추가했어요.'); viewSettings();
  };
  document.getElementById('out').onclick = () => sb.auth.signOut();
}

// ---------- 라우터 ----------
function route() {
  if (!S.session) return viewLogin();
  const h = (location.hash || '#/').split('?')[0];
  if (h !== '#/solve' && h !== '#/result') { /* 풀이 중이 아니면 유지 */ }
  const map = { '#/': viewHome, '#/solve': viewSolve, '#/result': viewResult, '#/wrong': viewWrong, '#/stats': viewStats, '#/register': viewRegister, '#/csv': viewCsv, '#/generate': viewGenerate, '#/settings': viewSettings };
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
