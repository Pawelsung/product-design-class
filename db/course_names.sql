-- 老師在開課畫面自己改的課程名稱
-- 存在 lesson_private 的 course_names：{ 課程代號: "名稱" }
-- 課程代號、預設名稱寫在網站的 js/catalog.js；這裡只存改過的名稱。
-- 用法：
--   只讀：p_id 傳 null
--   改名：p_id 傳課程代號、p_name 傳新名稱（1～40 字）
--   還原：p_id 傳課程代號、p_name 傳 null

create or replace function public.lesson_course_names(p_token text, p_id text default null, p_name text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  guard_error text;
  cur jsonb;
  nm text;
begin
  perform lesson__teacher(p_token);
  if p_id is null then
    select data into cur from lesson_private where key = 'course_names';
    return jsonb_build_object('ok', true, 'names', coalesce(cur, '{}'::jsonb));
  end if;
  guard_error := public.lesson__guard();
  if guard_error is not null then
    return jsonb_build_object('ok', false, 'error', guard_error);
  end if;
  if p_id !~ '^[0-9a-z-]{1,40}$' then
    return jsonb_build_object('ok', false, 'error', 'BAD_ID');
  end if;
  nm := nullif(btrim(coalesce(p_name, '')), '');
  if nm is not null and char_length(nm) > 40 then
    return jsonb_build_object('ok', false, 'error', 'TOO_LONG');
  end if;
  insert into lesson_private (key, data) values ('course_names', '{}'::jsonb) on conflict (key) do nothing;
  update lesson_private
     set data = case when nm is null then data - p_id else jsonb_set(data, array[p_id], to_jsonb(nm)) end
   where key = 'course_names'
  returning data into cur;
  return jsonb_build_object('ok', true, 'names', cur);
end
$function$;

revoke all on function public.lesson_course_names(text, text, text) from public;
grant execute on function public.lesson_course_names(text, text, text) to anon, authenticated, service_role;
