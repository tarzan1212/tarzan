// Supabase에서 내보낸 JSON을 Firestore로 옮기는 일회성 스크립트.
// 사용: node tools/import-to-firebase.mjs <export.json> <old_user_id>=<이메일> [<old_user_id>=<이메일> ...]
// 각 계정의 비밀번호는 실행 중에 물어봅니다(화면에 보이지 않음). 계정은 Firebase 콘솔에서 미리 만들어 두세요.
// 사전 준비: cd tools && npm i firebase
import fs from 'node:fs';
import readline from 'node:readline';
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, doc, writeBatch } from 'firebase/firestore';
import { FIREBASE_CONFIG } from '../web/config.js';

const [file, ...pairs] = process.argv.slice(2);
if (!file || !pairs.length) { console.error('사용법: node tools/import-to-firebase.mjs export.json <old_user_id>=<이메일> ...'); process.exit(1); }
const data = JSON.parse(fs.readFileSync(file, 'utf8'));

function askHidden(q) {
  return new Promise((res) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(q)) process.stdout.write(s); };
    rl.question(q, (a) => { rl.close(); process.stdout.write('\n'); res(a); });
  });
}

const accounts = new Map(); // old uid -> { email, uid, db }
for (const p of pairs) {
  const [old, email] = p.split('=');
  const app = initializeApp(FIREBASE_CONFIG, old);
  const auth = getAuth(app);
  const cred = await signInWithEmailAndPassword(auth, email, await askHidden(`${email} 비밀번호: `));
  accounts.set(old, { email: email.toLowerCase(), uid: cred.user.uid, db: getFirestore(app) });
}

const T = (n) => data[n] || [];
const certs = new Map(T('certifications').map((c) => [c.id, c]));
const lines = new Map(T('lines').map((l) => [l.id, l]));
const stations = new Map(T('stations').map((s) => [s.id, s]));
// 자격증별 공유 대상(새 uid)
const sharesByCert = new Map();
for (const s of T('cert_shares')) {
  const a = accounts.get(s.user_id); if (!a) { console.warn('공유 대상 계정을 모릅니다(건너뜀):', s.user_id); continue; }
  (sharesByCert.get(s.cert_id) || sharesByCert.set(s.cert_id, []).get(s.cert_id)).push({ user_id: a.uid, email: a.email });
}
const certOf = { certifications: (r) => r.id, lines: (r) => r.certification_id, stations: (r) => lines.get(r.line_id)?.certification_id,
  questions: (r) => lines.get(stations.get(r.station_id)?.line_id)?.certification_id, station_notes: (r) => lines.get(stations.get(r.station_id)?.line_id)?.certification_id };

let imgs = 0;
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
for (const [old, acc] of accounts) {
  const ops = []; // [ref, data]
  for (const t of ['certifications', 'lines', 'stations', 'questions', 'station_notes', 'attempts', 'user_settings']) {
    for (const r of T(t).filter((x) => x.user_id === old)) {
      const d = strip({ ...r, user_id: acc.uid });
      if (t in certOf) { const sh = sharesByCert.get(certOf[t](r)) || []; d.shared_with = sh.map((x) => x.user_id); if (t === 'certifications') d.shares = sh; }
      if (t === 'questions' && r.image_path && !String(r.image_path).startsWith('svg:')) imgs++;
      ops.push([doc(acc.db, t, t === 'user_settings' ? acc.uid : String(r.id)), d]);
    }
  }
  ops.push([doc(acc.db, 'users', acc.uid), { user_id: acc.uid, email: acc.email }]);
  for (let i = 0; i < ops.length; i += 400) { const b = writeBatch(acc.db); ops.slice(i, i + 400).forEach(([r, d]) => b.set(r, d)); await b.commit(); }
  console.log(`${acc.email}: ${ops.length}건 옮김`);
}
if (imgs) console.warn(`업로드 이미지가 있는 문제 ${imgs}개는 이미지가 옮겨지지 않았어요(Storage 미사용). 필요하면 문제 등록에서 다시 올려 주세요.`);
process.exit(0);
