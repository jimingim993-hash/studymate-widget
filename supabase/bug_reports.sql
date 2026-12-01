-- 공부메이트 StudyMate v1.4.3 — 오류 제보 테이블 + RPC
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 Run.
-- 여러 번 실행해도 안전하다 (if not exists / create or replace).

create table if not exists public.bug_reports (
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

-- RLS 를 켜고 정책은 하나도 만들지 않는다 → 익명(anon)은 읽기·쓰기 모두 불가.
-- 제보는 아래 security definer 함수로만 들어오고, 읽기는 대시보드(service role)에서만.
alter table public.bug_reports enable row level security;
revoke all on table public.bug_reports from anon, authenticated;

create or replace function public.bug_submit(
  p_version text, p_runtime text, p_screen text, p_summary text,
  p_steps text, p_logs text, p_contact text, p_code_masked text
) returns void
language sql
security definer
set search_path = public
as $$
  insert into public.bug_reports(version, runtime, screen, summary, steps, logs, contact, code_masked)
  values (left(p_version, 20), left(p_runtime, 20), left(p_screen, 80),
          left(coalesce(nullif(btrim(p_summary), ''), '(요약 없음)'), 200),
          left(p_steps, 2000), left(p_logs, 4000),
          left(p_contact, 120), left(p_code_masked, 10));
$$;

revoke all on function public.bug_submit(text,text,text,text,text,text,text,text) from public;
grant execute on function public.bug_submit(text,text,text,text,text,text,text,text) to anon;

-- PostgREST 가 새 함수를 바로 알아보게
notify pgrst, 'reload schema';

-- 확인용 (대시보드에서):
--   select id, created_at, version, runtime, summary, status from public.bug_reports order by id desc limit 20;
-- 처리 표시:
--   update public.bug_reports set status = 'done' where id = 1;
