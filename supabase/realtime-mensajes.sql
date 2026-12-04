-- ============================================================
-- Realtime para los mensajes de contacto
--
-- Hace que el panel reciba los mensajes nuevos al instante,
-- sin esperar al refresco de 15 segundos.
--
-- Ejecutar en Supabase → SQL Editor.
-- ============================================================

begin;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'mensajes_contacto'
  ) then
    execute 'alter publication supabase_realtime add table public.mensajes_contacto';
  end if;
end
$$;

-- Permite que los eventos UPDATE/DELETE lleven la fila completa.
alter table public.mensajes_contacto replica identity full;

commit;
