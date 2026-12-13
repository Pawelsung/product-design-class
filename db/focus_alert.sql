-- 離開提醒：學生離開課堂網頁時記一筆，老師控制台和投影讀「現在誰離開」，下課後看紀錄
-- 規劃書：docs/focus-alert-plan.md
--
-- kind（怎麼離開的）
--   hidden：頁面看不見（切分頁、開新分頁、縮小、切 App、闔上螢幕、關掉分頁）
--   blur  ：頁面還看得見但沒在用（Gemini 側邊欄、分割畫面、點了別的視窗）
--   gemini：從課程裡的「開啟 Gemini」按鈕離開（允許）
--   link  ：從課程裡的其他連結離開，例如 YouTube（允許）
-- free：離開時那一頁老師有打開「這頁可以離開」
-- 一次離開不到 5 秒（手滑、系統通知）在回來時直接刪掉，不留紀錄。

create table if not exists public.lesson_focus (
  id bigserial primary key,
  session_id uuid not null references public.lesson_sessions(id) on delete cascade,
  device_id text not null,
  seat integer not null,
  page text not null default '',
  kind text not null check (kind in ('hidden', 'blur', 'gemini', 'link')),
  free boolean not null default false,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists lesson_focus_session_idx on public.lesson_focus(session_id, started_at);
-- 一台平板同時只會有一筆還開著的（重試、兩個請求同時到時也一樣）
create unique index if not exists lesson_focus_open_uq on public.lesson_focus(session_id, device_id) where ended_at is null;
alter table public.lesson_focus enable row level security;
revoke all on public.lesson_focus from anon, authenticated;

-- 學生用：p_away = true 離開、false 回來。回傳 secs（這次回來前離開了幾秒；沒有就是 null）
--   * 先結束這台還開著的紀錄，再檢查平板是不是登入中：被老師登出又重新登入時，舊紀錄不會復活
--   * 鎖住這台平板那一列，同一台的請求排隊執行
--   * 「這頁可以離開」由伺服器看課堂狀態決定（p_free 不採用，學生改不了）
--   * 防洗版：一台平板一分鐘最多記 20 次、一堂課最多 500 次
create or replace function public.lesson_focus(p_code text, p_device text, p_away boolean,
  p_kind text default null, p_page text default null, p_free boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare s lesson_sessions; d lesson_devices; secs int; is_free boolean;
begin
  if length(coalesce(p_code, '')) > 16 or length(coalesce(p_device, '')) > 128 or length(coalesce(p_page, '')) > 40 then
    return jsonb_build_object('ok', false, 'error', 'BAD_INPUT');
  end if;
  if p_away and coalesce(p_kind, '') not in ('hidden', 'blur', 'gemini', 'link') then
    return jsonb_build_object('ok', false, 'error', 'BAD_INPUT');
  end if;
  select * into s from lesson_sessions where code = p_code and active order by created_at desc limit 1;
  if not found then return jsonb_build_object('ok', false, 'error', 'NO_SESSION'); end if;
  select * into d from lesson_devices where session_id = s.id and device_id = p_device for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'NOT_ACTIVE'); end if;

  -- 結束這台還開著的；不到 5 秒的刪掉。now() 在同一次呼叫裡不變，用它認出剛結束的
  with c as (
    update lesson_focus set ended_at = now()
      where session_id = s.id and device_id = p_device and ended_at is null
      returning started_at, ended_at
  ) select max(extract(epoch from (ended_at - started_at)))::int into secs from c;
  delete from lesson_focus
    where session_id = s.id and device_id = p_device and ended_at = now() and ended_at - started_at < interval '5 seconds';

  if d.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'NOT_ACTIVE', 'secs', secs); end if;

  is_free := coalesce(s.state -> 'focus' -> 'free' ->> coalesce(p_page, ''), '') = 'true';
  if p_away
    and (select count(*) from lesson_focus where session_id = s.id and device_id = p_device and started_at > now() - interval '1 minute') < 20
    and (select count(*) from lesson_focus where session_id = s.id and device_id = p_device) < 500 then
    insert into lesson_focus(session_id, device_id, seat, page, kind, free)
      values (s.id, p_device, d.seat, coalesce(p_page, ''), p_kind, is_free)
      on conflict (session_id, device_id) where ended_at is null do nothing;
  end if;
  return jsonb_build_object('ok', true, 'secs', secs);
end $function$;
revoke all on function public.lesson_focus(text, text, boolean, text, text, boolean) from public;
grant execute on function public.lesson_focus(text, text, boolean, text, text, boolean) to anon, authenticated;

-- 老師用：away＝現在離開中的（只算還登入著的平板）；p_log = true 時另外回傳整堂課的紀錄和 class_end_ms
create or replace function public.lesson_teacher_focus(p_token text, p_id uuid, p_log boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  perform lesson__teacher(p_token);
  return jsonb_build_object('ok', true, 'now', lesson__ms(),
    'away', coalesce((select jsonb_agg(jsonb_build_object('seat', f.seat, 'kind', f.kind, 'page', f.page, 'free', f.free,
        'since_ms', (extract(epoch from f.started_at) * 1000)::bigint) order by f.started_at)
      from lesson_focus f
      where f.session_id = p_id and f.ended_at is null
        and exists (select 1 from lesson_devices d where d.session_id = p_id and d.device_id = f.device_id and d.status = 'active')), '[]'),
    -- 這堂課最後還有平板連線的時間：沒回來的紀錄算到這裡，下課後再讀也不會一直加
    'class_end_ms', (select (extract(epoch from max(last_seen)) * 1000)::bigint from lesson_devices where session_id = p_id),
    'log', case when p_log then coalesce((select jsonb_agg(jsonb_build_object('seat', seat, 'kind', kind, 'page', page, 'free', free,
        'since_ms', (extract(epoch from started_at) * 1000)::bigint,
        'end_ms', (extract(epoch from ended_at) * 1000)::bigint) order by started_at)
      from lesson_focus where session_id = p_id), '[]') else null end);
end $function$;
revoke all on function public.lesson_teacher_focus(text, uuid, boolean) from public;
grant execute on function public.lesson_teacher_focus(text, uuid, boolean) to anon, authenticated;
