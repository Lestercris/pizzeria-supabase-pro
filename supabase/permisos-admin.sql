-- ============================================================
-- Permisos del panel · perfil y rol del usuario
--
-- 1. Deja a Luz como administradora.
-- 2. Permite que cada usuario autenticado lea su propio perfil
--    aunque la tabla perfiles tenga RLS activo.
-- 3. Recarga la caché de PostgREST.
--
-- Ejecutar en Supabase → SQL Editor.
-- ============================================================

begin;

-- 1. Rol de Luz (no distingue mayúsculas en el email).
update public.perfiles
set rol = 'admin'
where lower(email) = lower('Luz@gmail.com');

-- 2. Lectura del propio perfil por email del JWT.
--    Solo se crea si RLS está activo y la política no existe todavía.
do $$
begin
  if exists (
    select 1
    from pg_tables
    where schemaname = 'public'
      and tablename = 'perfiles'
      and rowsecurity = true
  ) then
    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'perfiles'
        and policyname = 'perfil_propio_lectura'
    ) then
      create policy "perfil_propio_lectura"
        on public.perfiles
        for select
        to authenticated
        using (lower(email) = lower(auth.jwt() ->> 'email'));
    end if;
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;

-- Comprobación:
-- select email, rol, nombre from public.perfiles order by email;
