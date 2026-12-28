// Firebase(Firestore + Auth) 어댑터.
// app.js가 쓰던 Supabase 호출 방식(sb.from(...).select()/insert()/...)을 그대로 지원해서 화면 코드를 거의 바꾸지 않게 합니다.
// 무료(Spark) 요금제 안에서 동작하도록 Cloud Functions·Storage는 쓰지 않습니다.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { getFirestore, collection, doc, getDoc, getDocs, query, where, writeBatch, setDoc, arrayUnion, arrayRemove } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { FIREBASE_CONFIG } from './config.js';

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const fs = getFirestore(app);

// 소유자 + 공유받은 계정이 읽는 표. 나머지(attempts, user_settings)는 본인만 읽습니다.
const SHARED = new Set(['certifications', 'lines', 'stations', 'questions', 'station_notes']);
const PARENT = { lines: ['certification_id', 'certifications'], stations: ['line_id', 'lines'], questions: ['station_id', 'stations'], station_notes: ['station_id', 'stations'] };
// 부모를 지우면 함께 지워지는 자식 (Supabase의 ON DELETE CASCADE 대신)
const CHILDREN = { certifications: [['lines', 'certification_id']], lines: [['stations', 'line_id']], stations: [['questions', 'station_id'], ['station_notes', 'station_id']], questions: [['attempts', 'question_id']] };

let lastId = 0;
const newId = () => { lastId = Math.max(lastId + 1, Date.now() * 1000); return lastId; }; // 숫자 id (2^53 미만)
const me = () => { if (!auth.currentUser) throw new Error('로그인이 필요해요.'); return auth.currentUser.uid; };
const dref = (t, id) => doc(fs, t, String(id));
const clean = (o) => { const r = {}; for (const k of Object.keys(o)) if (o[k] !== undefined) r[k] = o[k]; return r; };
const same = (a, b) => String(a) === String(b);
const match = (r, f) => (f[0] === 'eq' ? same(r[f[1]], f[2]) : f[2].some((v) => same(r[f[1]], v)));
const cmp = (a, b) => (a == null ? (b == null ? 0 : -1) : b == null ? 1 : a < b ? -1 : a > b ? 1 : 0);
const project = (row, cols) => {
  if (!cols || cols === '*') return row;
  const o = {}; cols.split(',').map((c) => c.trim()).forEach((c) => { o[c] = row[c]; }); return o;
};

async function fetchRows(table, filters, write) {
  const uid = me();
  const scopes = SHARED.has(table) && !write ? [where('user_id', '==', uid), where('shared_with', 'array-contains', uid)] : [where('user_id', '==', uid)];
  const server = [], rest = []; let inF = null;
  for (const f of filters) {
    if (f[1] === 'user_id') rest.push(f);
    else if (f[0] === 'eq') server.push(where(f[1], '==', f[2]));
    else if (!inF) inF = f; else rest.push(f);
  }
  let chunks = [null];
  if (inF) { if (!inF[2].length) return []; chunks = []; for (let i = 0; i < inF[2].length; i += 30) chunks.push(inF[2].slice(i, i + 30)); }
  const seen = new Map();
  await Promise.all(scopes.flatMap((sc) => chunks.map(async (ch) => {
    const cs = [sc, ...server]; if (ch) cs.push(where(inF[1], 'in', ch));
    (await getDocs(query(collection(fs, table), ...cs))).forEach((d) => seen.set(d.id, d.data()));
  })));
  return [...seen.values()].filter((r) => rest.every((f) => match(r, f)));
}

async function commit(ops) {
  for (let i = 0; i < ops.length; i += 400) { const b = writeBatch(fs); ops.slice(i, i + 400).forEach((o) => o(b)); await b.commit(); }
}

async function descend(table, rows, out, skip) {
  for (const [child, fk] of CHILDREN[table] || []) {
    if (skip && skip.has(child)) continue;
    const kids = await fetchRows(child, [['in', fk, rows.map((r) => r.id)]], true);
    (out[child] = out[child] || []).push(...kids);
    if (kids.length) await descend(child, kids, out, skip);
  }
}

async function sharedFor(table, row, cache) {
  const p = PARENT[table]; if (!p) return [];
  const key = p[1] + ':' + row[p[0]];
  if (!cache.has(key)) cache.set(key, getDoc(dref(p[1], row[p[0]])).then((s) => (s.exists() ? s.data() : null)));
  const par = await cache.get(key);
  return par ? (par.shared_with || []) : [];
}

async function insertRows(table, payload) {
  const uid = me(), cache = new Map(), out = [], ops = [];
  for (const r of [].concat(payload)) {
    const data = clean({ ...r, id: newId(), user_id: uid, created_at: r.created_at || new Date().toISOString() });
    if (table === 'user_settings') data.daily_goal = data.daily_goal || 10;
    if (SHARED.has(table)) data.shared_with = table === 'certifications' ? [] : await sharedFor(table, data, cache);
    const ref = table === 'user_settings' ? doc(fs, table, uid) : dref(table, data.id);
    ops.push((b) => b.set(ref, data)); out.push(data);
  }
  await commit(ops);
  return out;
}

class Query {
  constructor(table) { this.table = table; this.filters = []; this.op = null; this.ret = false; this.mode = 'many'; }
  select(cols, opts) { if (this.op) this.ret = true; else this.op = 'select'; this.cols = cols; this.opts = opts || {}; return this; }
  insert(p) { this.op = 'insert'; this.payload = p; return this; }
  update(p) { this.op = 'update'; this.payload = p; return this; }
  upsert(p, o) { this.op = 'upsert'; this.payload = p; this.conflict = o && o.onConflict; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(f, v) { this.filters.push(['eq', f, v]); return this; }
  in(f, v) { this.filters.push(['in', f, v]); return this; }
  order(c, o) { this.ord = [c, !(o && o.ascending === false)]; return this; }
  range(a, b) { this.rng = [a, b]; return this; }
  limit(n) { this.lim = n; return this; }
  single() { this.mode = 'single'; return this; }
  maybeSingle() { this.mode = 'maybe'; return this; }
  then(res, rej) { return this.run().then(res, rej); }

  shape(rows) {
    const rs = rows.map((r) => project(r, this.cols));
    if (this.mode === 'single') return rs.length === 1 ? { data: rs[0], error: null } : { data: null, error: { message: '결과가 한 건이 아니에요.' } };
    if (this.mode === 'maybe') return { data: rs[0] || null, error: null };
    return { data: rs, error: null };
  }

  async run() {
    try {
      const t = this.table;
      if (this.op === 'select') {
        let rows = await fetchRows(t, this.filters, false);
        if (this.opts.head) return { data: null, count: rows.length, error: null };
        if (this.ord) { const [c, asc] = this.ord; rows.sort((a, b) => (asc ? 1 : -1) * cmp(a[c], b[c])); }
        if (this.rng) rows = rows.slice(this.rng[0], this.rng[1] + 1);
        if (this.lim) rows = rows.slice(0, this.lim);
        return this.shape(rows);
      }
      if (this.op === 'insert') {
        const rows = await insertRows(t, this.payload);
        return this.ret ? this.shape(rows) : { data: null, error: null };
      }
      if (this.op === 'upsert') {
        const old = await fetchRows(t, [['eq', this.conflict, this.payload[this.conflict]]], true);
        let rows;
        if (old.length) {
          const upd = clean({ ...this.payload, user_id: undefined, id: undefined });
          await commit(old.map((r) => (b) => b.update(dref(t, r.id), upd)));
          rows = old.map((r) => ({ ...r, ...upd }));
        } else rows = await insertRows(t, this.payload);
        return this.ret ? this.shape(rows) : { data: null, error: null };
      }
      if (this.op === 'update') {
        const rows = await fetchRows(t, this.filters, true);
        const upd = clean({ ...this.payload, user_id: undefined, id: undefined, shared_with: undefined });
        await commit(rows.map((r) => (b) => b.update(t === 'user_settings' ? doc(fs, t, me()) : dref(t, r.id), upd)));
        return this.ret ? this.shape(rows.map((r) => ({ ...r, ...upd }))) : { data: null, error: null };
      }
      if (this.op === 'delete') {
        const rows = await fetchRows(t, this.filters, true);
        const out = {}; await descend(t, rows, out);
        const ops = [];
        for (const [ct, list] of Object.entries(out)) list.forEach((r) => ops.push((b) => b.delete(dref(ct, r.id))));
        rows.forEach((r) => ops.push((b) => b.delete(t === 'user_settings' ? doc(fs, t, me()) : dref(t, r.id))));
        await commit(ops);
        return { data: null, error: null };
      }
      throw new Error('지원하지 않는 요청이에요.');
    } catch (e) { return { data: null, error: { message: e.message || String(e) } }; }
  }
}

// ---------- 공유 (이메일 → users 컬렉션 조회; 공유받는 계정이 한 번은 로그인한 적이 있어야 함) ----------
async function ownCert(cid) {
  const s = await getDoc(dref('certifications', cid));
  if (!s.exists() || s.data().user_id !== me()) throw new Error('내 자격증만 공유할 수 있어요.');
  return s.data();
}
async function tree(cid) {
  const c = await ownCert(cid), out = {}; await descend('certifications', [c], out, new Set(['attempts']));
  return { c, out };
}
const RPC = {
  async list_cert_shares({ p_cert_id }) { const c = await ownCert(p_cert_id); return c.shares || []; },
  async share_cert({ p_cert_id, p_email }) {
    const email = String(p_email || '').trim().toLowerCase();
    const us = await getDocs(query(collection(fs, 'users'), where('email', '==', email)));
    if (us.empty) throw new Error('그 이메일 계정을 찾지 못했어요. 그 계정으로 이 사이트에 한 번 로그인한 뒤 다시 시도해 주세요.');
    const target = us.docs[0].id;
    if (target === me()) throw new Error('내 계정이에요.');
    const { c, out } = await tree(p_cert_id), ops = [];
    ops.push((b) => b.update(dref('certifications', c.id), { shared_with: arrayUnion(target), shares: arrayUnion({ user_id: target, email }) }));
    for (const [t, list] of Object.entries(out)) list.forEach((r) => ops.push((b) => b.update(dref(t, r.id), { shared_with: arrayUnion(target) })));
    await commit(ops);
  },
  async unshare_cert({ p_cert_id, p_user_id }) {
    const { c, out } = await tree(p_cert_id), ops = [];
    ops.push((b) => b.update(dref('certifications', c.id), { shared_with: arrayRemove(p_user_id), shares: (c.shares || []).filter((x) => x.user_id !== p_user_id) }));
    for (const [t, list] of Object.entries(out)) list.forEach((r) => ops.push((b) => b.update(dref(t, r.id), { shared_with: arrayRemove(p_user_id) })));
    await commit(ops);
  },
};

// ---------- 로그인 ----------
const toSession = (u) => (u ? { user: { id: u.uid, email: u.email } } : null);
onAuthStateChanged(auth, (u) => {
  // 공유할 때 이메일로 찾을 수 있도록 로그인한 계정을 기록합니다.
  if (u) setDoc(doc(fs, 'users', u.uid), { user_id: u.uid, email: (u.email || '').toLowerCase() }, { merge: true }).catch(() => {});
});

export const sb = {
  from: (t) => new Query(t),
  async rpc(name, args) {
    try { return { data: (await RPC[name](args)) || null, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; }
  },
  auth: {
    async signInWithPassword({ email, password }) {
      try { await signInWithEmailAndPassword(auth, email, password); return { data: {}, error: null }; } catch (e) { return { data: null, error: { message: e.code || e.message } }; }
    },
    async getSession() { await auth.authStateReady(); return { data: { session: toSession(auth.currentUser) } }; },
    onAuthStateChange(cb) { onAuthStateChanged(auth, (u) => cb('CHANGE', toSession(u))); },
    signOut: () => signOut(auth),
  },
};
