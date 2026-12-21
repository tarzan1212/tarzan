# 타잔의 자격증 문제은행 (웹)

서버 없이 동작하는 정적 사이트입니다. DB와 로그인은 Firebase(Firestore + Authentication, 무료 Spark 요금제)를 씁니다.

## 구성
- `index.html`, `style.css`, `app.js`: 화면과 동작
- `db.js`: Firebase 어댑터 (화면 코드가 쓰는 `sb.from(...)` 호출을 Firestore로 바꿔 줌)
- `config.js`: Firebase 웹 앱 설정값 (공개되어도 되는 값, 데이터는 보안 규칙으로 보호)
- `seed.js`, `seed-cppg.js`: 기본 노선·샘플 문제, `csv.js`: CSV 해석
- `../docs/firebase/firestore.rules`: Firestore 보안 규칙

## Firebase 준비
1. Firebase 콘솔에서 프로젝트를 만들고 Authentication > 이메일/비밀번호 로그인을 켭니다.
2. Authentication > Users에서 계정을 만들고, 회원가입 허용은 필요 없습니다(앱에 가입 화면이 없음).
3. Firestore Database를 만들고(서울 `asia-northeast3` 권장) Rules 탭에 `docs/firebase/firestore.rules` 내용을 붙여 게시합니다.
4. 프로젝트 설정 > 내 앱 > 웹 앱을 추가하고 `firebaseConfig` 값을 `config.js`에 넣습니다.
5. Authentication > Settings > 승인된 도메인에 GitHub Pages 주소(`<계정>.github.io`)를 추가합니다.

## 처음 시작
기존 Supabase 데이터는 옮기지 않았습니다. 첫 로그인 후 홈의 "DAP 기본 과목 만들기"와 "+ CPPG 추가"로 기본 과목과 문제를 채웁니다.

## 무료 요금제 제약
- 파일 저장소(Storage)를 쓰지 않아서, 문제 이미지는 줄여서 문제 문서 안에 저장합니다.
- 공유는 이메일로 하며, 공유받을 계정이 사이트에 한 번 로그인한 적이 있어야 합니다.
- Firestore 무료 한도는 하루 읽기 5만·쓰기 2만 건입니다. 앱을 열 때 문제와 풀이 기록을 전부 읽으므로 자주 새로고침하면 한도가 줄어듭니다.

## 아직 없는 기능
- AI 문제 생성(서버 함수 필요)
