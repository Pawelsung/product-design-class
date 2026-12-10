-- 老師自己改寫的「老師限定」筆記
-- 存在 lesson_private 的 my_notes：{ 頁面代號: [ { "t": 文字, "c": 顏色 } ] }
-- 原本的 notes 不動；某一頁有 my_notes 就顯示 my_notes，刪掉該頁就回到原本內容。
-- p_lines 傳 null 代表還原該頁。

create or replace function public.lesson_teacher_set_notes(p_token text, p_page text, p_lines jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  guard_error text;
  cur jsonb;
begin
  perform lesson__teacher(p_token);
  guard_error := public.lesson__guard();
  if guard_error is not null then
    return jsonb_build_object('ok', false, 'error', guard_error);
  end if;
  if p_page is null or p_page !~ '^[0-9A-Za-z-]{1,20}$' then
    return jsonb_build_object('ok', false, 'error', 'BAD_PAGE');
  end if;
  if p_lines is not null and (jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 40 or octet_length(p_lines::text) > 16384) then
    return jsonb_build_object('ok', false, 'error', 'TOO_LARGE');
  end if;
  insert into lesson_private (key, data) values ('my_notes', '{}'::jsonb) on conflict (key) do nothing;
  update lesson_private
     set data = case when p_lines is null then data - p_page else jsonb_set(data, array[p_page], p_lines) end
   where key = 'my_notes'
  returning data into cur;
  return jsonb_build_object('ok', true, 'notes', cur);
end
$function$;

revoke all on function public.lesson_teacher_set_notes(text, text, jsonb) from public;
grant execute on function public.lesson_teacher_set_notes(text, text, jsonb) to anon, authenticated, service_role;
