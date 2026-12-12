-- 「我的班級」移除與還原：只標記 archived_at，名單、分組、上過的課堂和作答都保留，按「還原」就回來。
-- lesson_classes 原本回傳整列（to_jsonb），所以會一起帶出 archived_at，前端依它分成「我的班級」和「已移除的班級」。
alter table public.lesson_class_profiles add column if not exists archived_at timestamptz;

create or replace function public.lesson_class_archive(p_token text, p_id uuid, p_archived boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.lesson_class_profiles;
begin
  perform public.lesson__teacher(p_token);
  update public.lesson_class_profiles
    set archived_at = case when p_archived then now() else null end, rev = rev + 1
    where id = p_id returning * into c;
  if not found then return jsonb_build_object('ok', false, 'error', 'NOT_FOUND'); end if;
  return jsonb_build_object('ok', true, 'profile', to_jsonb(c));
end $$;
revoke all on function public.lesson_class_archive(text, uuid, boolean) from public;
grant execute on function public.lesson_class_archive(text, uuid, boolean) to anon, authenticated;
