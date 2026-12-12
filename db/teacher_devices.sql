-- 老師登入裝置清單
-- 每次登入在 lesson_teacher_tokens 留一筆。這裡補上：
--   id        給前端指認某一台用（不外流 token_hash）
--   label     登入時瀏覽器回報的裝置說明，例如「Mac・Chrome」
--   shared    是不是勾了「教室公用電腦」；公用電腦的登入 1 天後失效（一般裝置維持 60 天）
--   last_seen 最後使用時間，最多每分鐘更新一次，避免每秒輪詢都寫資料庫
-- 改 PIN 時，除了正在操作的這台，其他裝置全部登出。

alter table public.lesson_teacher_tokens
  add column if not exists id uuid not null default gen_random_uuid(),
  add column if not exists label text,
  add column if not exists shared boolean not null default false,
  add column if not exists last_seen timestamptz;
create unique index if not exists lesson_teacher_tokens_id_key on public.lesson_teacher_tokens (id);

-- 驗證老師身分；順便更新最後使用時間（每分鐘最多一次）
create or replace function public.lesson__teacher(p_token text)
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare h text; seen timestamptz;
begin
  if p_token is null then raise exception 'TEACHER_AUTH'; end if;
  h := encode(digest(p_token, 'sha256'), 'hex');
  select last_seen into seen from lesson_teacher_tokens where token_hash = h and expires_at > now();
  if not found then raise exception 'TEACHER_AUTH'; end if;
  if seen is null or seen < now() - interval '1 minute' then
    begin
      update lesson_teacher_tokens set last_seen = now() where token_hash = h;
    exception when others then null; -- 記錄失敗不影響正常使用
    end;
  end if;
end $function$;

-- 登入：多收裝置說明與是否公用電腦。舊版網頁只傳 p_pin 也能用。
drop function if exists public.lesson_teacher_login(text);
create or replace function public.lesson_teacher_login(p_pin text, p_label text default null, p_shared boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare a lesson_admin; t text;
begin
  select * into a from lesson_admin where id = 1 for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'NO_ADMIN'); end if;
  if a.locked_until is not null and a.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'LOCKED', 'until', a.locked_until);
  end if;
  if p_pin is null or a.pin_hash <> crypt(p_pin, a.pin_hash) then
    if a.fails + 1 >= 5 then
      update lesson_admin set fails = 0, locked_until = now() + interval '5 minutes' where id = 1;
    else
      update lesson_admin set fails = a.fails + 1 where id = 1;
    end if;
    return jsonb_build_object('ok', false, 'error', 'BAD_PIN');
  end if;
  update lesson_admin set fails = 0, locked_until = null where id = 1;
  delete from lesson_teacher_tokens where expires_at <= now();
  t := encode(gen_random_bytes(24), 'hex');
  insert into lesson_teacher_tokens(token_hash, expires_at, label, shared, last_seen)
    values (encode(digest(t, 'sha256'), 'hex'),
            now() + case when coalesce(p_shared, false) then interval '1 day' else interval '60 days' end,
            nullif(left(regexp_replace(coalesce(p_label, ''), '[[:cntrl:]]', '', 'g'), 60), ''),
            coalesce(p_shared, false), now());
  return jsonb_build_object('ok', true, 'token', t);
end $function$;

-- 列出還有效的老師登入；me = 正在看清單的這一台
create or replace function public.lesson_teacher_tokens_list(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare h text;
begin
  perform lesson__teacher(p_token);
  h := encode(digest(p_token, 'sha256'), 'hex');
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', id, 'label', label, 'shared', shared, 'me', token_hash = h,
             'created_ms', floor(extract(epoch from created_at) * 1000),
             'seen_ms', floor(extract(epoch from last_seen) * 1000),
             'expires_ms', floor(extract(epoch from expires_at) * 1000))
           order by (token_hash = h) desc, coalesce(last_seen, created_at) desc)
      from lesson_teacher_tokens where expires_at > now()), '[]'::jsonb));
end $function$;

-- 登出某一台（p_id），或 p_id 為 null 時登出「這台以外的全部」
create or replace function public.lesson_teacher_tokens_revoke(p_token text, p_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare h text; n int;
begin
  perform lesson__teacher(p_token);
  h := encode(digest(p_token, 'sha256'), 'hex');
  if p_id is null then
    delete from lesson_teacher_tokens where token_hash <> h;
  else
    delete from lesson_teacher_tokens where id = p_id;
  end if;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'count', n);
end $function$;

-- 改 PIN：成功後登出其他所有裝置
create or replace function public.lesson_teacher_set_pin(p_token text, p_new text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare h text; n int;
begin
  perform lesson__teacher(p_token);
  if p_new is null or length(p_new) < 6 then return jsonb_build_object('ok', false, 'error', 'SHORT'); end if;
  update lesson_admin set pin_hash = crypt(p_new, gen_salt('bf')) where id = 1;
  h := encode(digest(p_token, 'sha256'), 'hex');
  delete from lesson_teacher_tokens where token_hash <> h;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'revoked', n);
end $function$;

revoke all on function public.lesson__teacher(text) from public, anon, authenticated;
grant execute on function public.lesson_teacher_login(text, text, boolean) to anon, authenticated;
grant execute on function public.lesson_teacher_tokens_list(text) to anon, authenticated;
grant execute on function public.lesson_teacher_tokens_revoke(text, uuid) to anon, authenticated;
grant execute on function public.lesson_teacher_set_pin(text, text) to anon, authenticated;
revoke all on function public.lesson_teacher_login(text, text, boolean) from public;
revoke all on function public.lesson_teacher_tokens_list(text) from public;
revoke all on function public.lesson_teacher_tokens_revoke(text, uuid) from public;
