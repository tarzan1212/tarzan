# 자격증 공유 (cert_shares)

2026-12-04 Supabase 프로젝트 tarzan-quiz에 `cert_shares` 마이그레이션 적용 완료.

- `cert_shares(cert_id, user_id)`: 자격증 소유자가 공유한 계정 목록. 소유자만 조회/해제, 받은 계정은 자기 행만 조회.
- 공유받은 계정은 해당 자격증의 과목·역·문제·핵심노트를 읽기만 가능 (RLS `shared select`). 쓰기/삭제는 소유자만.
- 풀이 기록(attempts)과 설정은 계정별로 따로 저장.
- RPC `share_cert(cert_id, email)`, `list_cert_shares(cert_id)`: 이메일 조회는 소유자만 사용.
