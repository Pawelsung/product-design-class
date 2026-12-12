-- 老師登入鎖定：分成「這台」和「全體」，學生沒辦法把老師鎖在外面
--
-- 原本：不管哪台裝置，PIN 錯 5 次就全部鎖 5 分鐘。學生找到老師頁後故意打錯，
--       老師在教室也會登不進去，而且可以一直重複。
-- 現在：
--   這台：同一台裝置錯 5 次，只鎖那台 5 分鐘。
--   全體：所有裝置加起來 10 分鐘內錯 30 次，暫停登入 10 分鐘，擋住換裝置一直猜的人。
--         成功登入過的裝置（老師的手機、教室電腦）不受全體暫停影響。
--   PIN：新的 PIN 至少 8 碼，不能是同一個數字或連號；登入時 PIN 不到 8 碼會回 weak，控制台提醒改。
--
-- 裝置識別：老師頁在 localStorage 存一組隨機碼（lesson-teacher-device），登入時傳 p_device；
-- 資料庫只存它的 sha256。舊版網頁沒傳 p_device，全部算同一台「legacy」，也不會變成登入過的裝置。

create table if not exists public.lesson_login_devices (
  device_hash  text primary key,
  fails        int not null default 0,
  locked_until timestamptz,
  trusted      boolean not null default false,   -- 成功登入過：不受全體暫停影響
  updated_at   timestamptz not null default now()
);
alter table public.lesson_login_devices enable row level security;
revoke all on public.lesson_login_devices from public, anon, authenticated;

-- 全體錯誤次數從什麼時候開始算（10 分鐘一個區間）
alter table public.lesson_admin add column if not exists fails_since timestamptz;

drop function if exists public.lesson_teacher_login(text, text, boolean);
create or replace function public.lesson_teacher_login(p_pin text, p_label text default null, p_shared boolean default false, p_device text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare a lesson_admin; d lesson_login_devices; dev text; dh text; t text;
begin
  select * into a from lesson_admin where id = 1 for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'NO_ADMIN'); end if;

  dev := nullif(left(coalesce(p_device, ''), 64), '');
  dh := encode(digest('dev:' || coalesce(dev, 'legacy'), 'sha256'), 'hex');
  -- 沒登入成功過、一天沒動靜的裝置紀錄清掉，避免有人用亂數裝置塞爆
  delete from lesson_login_devices where not trusted and updated_at < now() - interval '1 day';
  insert into lesson_login_devices(device_hash) values (dh) on conflict (device_hash) do nothing;
  select * into d from lesson_login_devices where device_hash = dh for update;

  if d.locked_until is not null and d.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'LOCKED', 'scope', 'device', 'until', d.locked_until);
  end if;
  if not d.trusted and a.locked_until is not null and a.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'LOCKED', 'scope', 'all', 'until', a.locked_until);
  end if;

  if p_pin is null or a.pin_hash <> crypt(p_pin, a.pin_hash) then
    -- 這台：錯 5 次鎖 5 分鐘
    if d.fails + 1 >= 5 then
      update lesson_login_devices set fails = 0, locked_until = now() + interval '5 minutes', updated_at = now() where device_hash = dh;
    else
      update lesson_login_devices set fails = d.fails + 1, updated_at = now() where device_hash = dh;
    end if;
    -- 全體：10 分鐘內錯 30 次，暫停 10 分鐘（登入過的裝置不受影響）
    if a.fails_since is null or a.fails_since < now() - interval '10 minutes' then
      update lesson_admin set fails = 1, fails_since = now() where id = 1;
    elsif a.fails + 1 >= 30 then
      update lesson_admin set fails = 0, fails_since = null, locked_until = now() + interval '10 minutes' where id = 1;
    else
      update lesson_admin set fails = a.fails + 1 where id = 1;
    end if;
    return jsonb_build_object('ok', false, 'error', 'BAD_PIN');
  end if;

  -- 成功：這台的錯誤次數歸零；有自己的裝置碼才算「登入過的裝置」
  update lesson_login_devices
    set fails = 0, locked_until = null, trusted = d.trusted or dev is not null, updated_at = now()
    where device_hash = dh;
  delete from lesson_teacher_tokens where expires_at <= now();
  t := encode(gen_random_bytes(24), 'hex');
  insert into lesson_teacher_tokens(token_hash, expires_at, label, shared, last_seen)
    values (encode(digest(t, 'sha256'), 'hex'),
            now() + case when coalesce(p_shared, false) then interval '1 day' else interval '60 days' end,
            nullif(left(regexp_replace(coalesce(p_label, ''), '[[:cntrl:]]', '', 'g'), 60), ''),
            coalesce(p_shared, false), now());
  return jsonb_build_object('ok', true, 'token', t, 'weak', length(p_pin) < 8);
end $function$;

drop function if exists public.lesson_teacher_set_pin(text, text);
create or replace function public.lesson_teacher_set_pin(p_token text, p_new text, p_device text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare h text; dh text; n int;
begin
  perform lesson__teacher(p_token);
  if p_new is null or length(p_new) < 8 then return jsonb_build_object('ok', false, 'error', 'SHORT'); end if;
  -- 太好猜：同一個字重複（11111111）、連號（12345678、87654321）
  if p_new ~ '^(.)\1*$'
     or position(p_new in '01234567890123456789') > 0
     or position(p_new in '98765432109876543210') > 0 then
    return jsonb_build_object('ok', false, 'error', 'WEAK');
  end if;
  update lesson_admin set pin_hash = crypt(p_new, gen_salt('bf')) where id = 1;
  h := encode(digest(p_token, 'sha256'), 'hex');
  delete from lesson_teacher_tokens where token_hash <> h;
  get diagnostics n = row_count;
  -- 換 PIN 後，只有正在操作的這台還算「登入過的裝置」
  dh := encode(digest('dev:' || coalesce(nullif(left(coalesce(p_device, ''), 64), ''), 'legacy'), 'sha256'), 'hex');
  update lesson_login_devices set trusted = false where trusted and device_hash <> dh;
  return jsonb_build_object('ok', true, 'revoked', n);
end $function$;

grant execute on function public.lesson_teacher_login(text, text, boolean, text) to anon, authenticated;
grant execute on function public.lesson_teacher_set_pin(text, text, text) to anon, authenticated;
