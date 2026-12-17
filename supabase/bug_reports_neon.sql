-- 공부메이트 StudyMate v1.6.1 — 오류 제보 테이블 (Neon / neondb)
-- 기존 Supabase public.bug_reports 와 같은 컬럼 구성. 여러 번 실행해도 안전하다.
-- 제보는 Apps Script 웹 앱(중계)이 Neon HTTPS SQL 엔드포인트로 넣고,
-- 읽기는 Neon 대시보드(SQL Editor)에서만 한다.

create table if not exists public.studymate_bug_reports (
  id          bigserial primary key,
  created_at  timestamptz default now(),
  version     text,
  runtime     text,
  screen      text,
  summary     text not null,
  steps       text,
  logs        text,
  contact     text,
  code_masked text,
  status      text default 'new'
);

-- 최근 것부터 훑기 좋게
create index if not exists studymate_bug_reports_created_at_idx
  on public.studymate_bug_reports (created_at desc);

-- 확인용:
--   select id, created_at, version, runtime, summary, status from public.studymate_bug_reports order by id desc limit 20;
-- 처리 표시:
--   update public.studymate_bug_reports set status = 'done' where id = 1;
