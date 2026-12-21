create or replace function public.admin_create_student(
  p_id uuid,
  p_student_id text,
  p_first_name_th text,
  p_last_name_th text,
  p_nickname_th text,
  p_grade text,
  p_room integer,
  p_gender text,
  p_academic_year text,
  p_profile_image_path text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(public.app_caretaker_role(), '') not in ('admin', 'caretaker') then
    raise exception 'Active caretaker role required';
  end if;
  if p_academic_year !~ '^[0-9]{4}$' then
    raise exception 'Academic year must be four digits';
  end if;
  if p_room is not null and p_room < 1 then
    raise exception 'Room must be a positive number';
  end if;
  if p_profile_image_path is not null
     and p_profile_image_path <> p_id::text || '/profile' then
    raise exception 'Invalid student image path';
  end if;

  insert into public.itpc_takecare_students (
    id, student_id, first_name_th, last_name_th, nickname_th, grade, room, gender,
    academic_year, profile_image_path
  )
  values (
    p_id,
    nullif(trim(p_student_id), ''),
    nullif(trim(p_first_name_th), ''),
    nullif(trim(p_last_name_th), ''),
    nullif(trim(p_nickname_th), ''),
    nullif(trim(p_grade), ''),
    p_room,
    nullif(trim(p_gender), ''),
    p_academic_year,
    p_profile_image_path
  );
  return p_id;
end;
$$;

create or replace function public.admin_create_student_with_intake_form(
  p_id uuid,
  p_student_id text,
  p_first_name_th text,
  p_last_name_th text,
  p_nickname_th text,
  p_grade text,
  p_room integer,
  p_gender text,
  p_academic_year text,
  p_profile_image_path text,
  p_form_data jsonb,
  p_phone text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student_id uuid;
begin
  if coalesce(public.app_caretaker_role(), '') not in ('admin', 'caretaker') then
    raise exception 'Active caretaker role required';
  end if;
  if p_form_data is null
     or jsonb_typeof(p_form_data) is distinct from 'object'
     or octet_length(p_form_data::text) > 50000 then
    raise exception 'Student record form data is invalid or too large';
  end if;

  v_student_id := public.admin_create_student(
    p_id, p_student_id, p_first_name_th, p_last_name_th, p_nickname_th,
    p_grade, p_room, p_gender, p_academic_year, p_profile_image_path
  );

  update public.itpc_takecare_students
  set phone = nullif(trim(p_phone), ''),
      student_record_data = p_form_data
  where id = v_student_id;

  insert into public.itpc_takecare_student_intake_forms (student_id, form_data)
  values (v_student_id, p_form_data);
  return v_student_id;
end;
$$;

create or replace function public.admin_deactivate_student(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(public.app_caretaker_role(), '') not in ('admin', 'caretaker') then
    raise exception 'Active caretaker role required';
  end if;

  update public.itpc_takecare_students
  set deactivated_at = now()
  where id = p_id and deactivated_at is null;

  if not found then
    raise exception 'Active student not found';
  end if;
end;
$$;

drop policy if exists student_photos_insert_admin on storage.objects;
drop policy if exists student_photos_insert_caretaker on storage.objects;
create policy student_photos_insert_caretaker on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'student-photos'
    and public.app_caretaker_role() in ('admin', 'caretaker')
  );

drop policy if exists student_documents_insert_admin on storage.objects;
drop policy if exists student_documents_insert_caretaker on storage.objects;
create policy student_documents_insert_caretaker on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'student-documents'
    and public.app_caretaker_role() in ('admin', 'caretaker')
  );

revoke all on function public.admin_create_student(
  uuid, text, text, text, text, text, integer, text, text, text
) from public, anon;
grant execute on function public.admin_create_student(
  uuid, text, text, text, text, text, integer, text, text, text
) to authenticated;

revoke all on function public.admin_create_student_with_intake_form(
  uuid, text, text, text, text, text, integer, text, text, text, jsonb, text
) from public, anon;
grant execute on function public.admin_create_student_with_intake_form(
  uuid, text, text, text, text, text, integer, text, text, text, jsonb, text
) to authenticated;

revoke all on function public.admin_deactivate_student(uuid) from public, anon;
grant execute on function public.admin_deactivate_student(uuid) to authenticated;

notify pgrst, 'reload schema';
