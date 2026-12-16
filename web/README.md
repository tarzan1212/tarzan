# 타잔의 자격증 문제은행 (웹)

서버 없이 동작하는 정적 사이트입니다. DB와 로그인은 Supabase(`tarzan-quiz` 프로젝트)를 씁니다.

## 구성
- `index.html`, `style.css`, `app.js`: 화면과 동작 (노선도, 풀이, 결과, 오답노트, 통계, 문제 등록, CSV 가져오기, 설정)
- `config.js`: Supabase 주소와 publishable 키 (공개되어도 되는 값, 데이터는 RLS로 보호)
- `seed.js`: DAP 기본 노선(4개 노선, 36개 역)
- `csv.js`: CSV 해석 (머리글: 문제, 보기1~4, 정답 / 선택: 노선, 역, 해설, 난이도)

## 사용 순서
1. Supabase 대시보드 > Authentication > Users에서 본인 계정을 만듭니다.
2. 계정 생성 후 Authentication 설정에서 회원가입 허용을 끕니다.
3. GitHub Pages로 배포합니다(master에 합치면 `web/` 폴더가 자동 배포됩니다). 로컬에서 볼 때는 `python -m http.server` 등으로 열어야 합니다(파일을 직접 열면 모듈이 동작하지 않습니다).
4. 첫 로그인 후 "DAP 기본 노선 만들기"를 누릅니다.

## 아직 없는 기능
- AI 문제 생성(서버 함수 필요)

> 배지 화면은 구현되어 있습니다(레벨·성취 배지, `#/badges`).
