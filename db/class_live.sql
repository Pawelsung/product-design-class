-- 班級固定網址（?k=班級代號）要接到哪一堂課
--
-- 以前：找這班「還開著、最新建立」的那堂課。老師忘了結束舊課、或晚上先開一堂測試，
--       學生就會被帶到那一堂，控制台也看不出來。
-- 現在：每個班記一個指標（lesson_class_live），學生網址接到指標指的那堂課。
--   * 老師開新課、按「改接到這堂」、按「開始上課計時」：一定改指這堂（force）。
--   * 老師打開控制台、換頁：如果現在指的那堂最近 15 分鐘沒有學生平板在連線，就改指這堂（auto）；
--     有學生在用就不搶，避免下課翻舊課資料時把全班平板拉走，控制台改成顯示提示和按鈕。
--   * 指標指的課被結束或移除時，退回舊規則（還開著、最新建立的那堂）。
-- 舊課不必記得關：它還開著、資料也在，只是學生網址不會接過去。

create table if not exists public.lesson_class_live (
  class_key text primary key,
  session_id uuid not null references public.lesson_sessions(id) on delete cascade,
  updated_at timestamptz not null default now()
);
alter table public.lesson_class_live enable row level security;
revoke all on public.lesson_class_live from anon, authenticated;

-- 這班現在接到的課：指標指的那堂（還開著）；沒有就用還開著、最新建立的那堂；都沒有回傳空列
create or replace function public.lesson__class_current(p_key text)
returns public.lesson_sessions
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare r lesson_sessions;
begin
  select s.* into r from lesson_class_live l join lesson_sessions s on s.id = l.session_id
    where l.class_key = p_key and s.active;
  if not found then
    select * into r from lesson_sessions where active and state ->> 'classKey' = p_key order by created_at desc limit 1;
  end if;
  return r;
end $function$;
revoke all on function public.lesson__class_current(text) from public, anon, authenticated;

-- 學生用：回傳的欄位和以前一樣
create or replace function public.lesson_find(p_key text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare s lesson_sessions;
begin
  s := lesson__class_current(p_key);
  if s.id is null then return jsonb_build_object('ok', true, 'code', null); end if;
  return jsonb_build_object('ok', true, 'code', s.code, 'lesson', s.lesson, 'label', s.class_label);
end $function$;

-- 老師用：查／改這堂課所屬班級的學生網址接到哪一堂
--   p_mode = 'read'：只查
--   p_mode = 'auto'：現在接的那堂沒有學生在用，才改接到這堂
--   p_mode = 'force'：一定改接到這堂
-- 回傳 key（班級代號，沒有就是 null）、mine（接到的是不是這堂）、claimed（這次有沒有改）、
--      active（這堂還開著嗎）、code／lesson／label（目前接到的那堂）、busy／online（那堂最近有幾台平板在連線）
create or replace function public.lesson_teacher_live(p_token text, p_id uuid, p_mode text default 'read')
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare s lesson_sessions; cur lesson_sessions; k text; n int := 0; did boolean := false;
begin
  perform lesson__teacher(p_token);
  select * into s from lesson_sessions where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'NO_SESSION'); end if;
  k := nullif(s.state ->> 'classKey', '');
  if k is null then return jsonb_build_object('ok', true, 'key', null, 'active', s.active); end if;

  cur := lesson__class_current(k);
  if cur.id is not null and cur.id <> s.id then
    select count(distinct seat) into n from lesson_devices
      where session_id = cur.id and status = 'active' and last_seen > now() - interval '15 minutes';
  end if;

  if s.active and p_mode in ('auto', 'force') and (cur.id is null or cur.id = s.id or p_mode = 'force' or n = 0) then
    insert into lesson_class_live(class_key, session_id, updated_at) values (k, s.id, now())
      on conflict (class_key) do update set session_id = excluded.session_id, updated_at = now()
      where lesson_class_live.session_id is distinct from excluded.session_id;
    did := cur.id is distinct from s.id;
    cur := s; n := 0;
  end if;

  return jsonb_build_object('ok', true, 'key', k, 'active', s.active, 'claimed', did,
    'mine', cur.id is not distinct from s.id,
    'code', cur.code, 'lesson', cur.lesson, 'label', cur.class_label,
    'busy', n > 0, 'online', n);
end $function$;
revoke all on function public.lesson_teacher_live(text, uuid, text) from public;
grant execute on function public.lesson_teacher_live(text, uuid, text) to anon, authenticated;
