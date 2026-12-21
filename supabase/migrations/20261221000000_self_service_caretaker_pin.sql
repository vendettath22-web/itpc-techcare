create or replace function public.change_own_caretaker_pin(
  p_current_pin text,
  p_new_pin text
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_caretaker public.itpc_takecare_caretakers%rowtype;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อนเปลี่ยน PIN';
  end if;
  if p_current_pin is null or p_current_pin !~ '^[0-9]{4,12}$'
     or p_new_pin is null or p_new_pin !~ '^[0-9]{4,12}$' then
    raise exception 'PIN ต้องเป็นตัวเลข 4-12 หลัก';
  end if;
  if p_current_pin = p_new_pin then
    raise exception 'PIN ใหม่ต้องไม่ซ้ำกับ PIN ปัจจุบัน';
  end if;

  perform pg_advisory_xact_lock(hashtext('itpctakecare-active-pin'));

  select c.*
  into v_caretaker
  from public.itpc_takecare_caretakers as c
  where c.id = auth.uid()
    and c.deactivated_at is null
  for update;

  if not found then
    raise exception 'ไม่พบบัญชีที่เปิดใช้งาน';
  end if;
  if extensions.crypt(p_current_pin, v_caretaker.pin_hash) is distinct from v_caretaker.pin_hash then
    raise exception 'PIN ปัจจุบันไม่ถูกต้อง';
  end if;
  if exists (
    select 1
    from public.itpc_takecare_caretakers as c
    where c.id <> v_caretaker.id
      and c.deactivated_at is null
      and c.pin_hash = extensions.crypt(p_new_pin, c.pin_hash)
  ) then
    raise exception 'PIN นี้ถูกใช้กับบัญชีอื่นแล้ว';
  end if;

  update public.itpc_takecare_caretakers
  set pin_hash = extensions.crypt(p_new_pin, extensions.gen_salt('bf'))
  where id = v_caretaker.id;
end;
$$;

revoke all on function public.change_own_caretaker_pin(text, text) from public, anon;
grant execute on function public.change_own_caretaker_pin(text, text) to authenticated;

notify pgrst, 'reload schema';
