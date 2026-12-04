-- ============================================================
-- Precio visible en la carta pública
--
-- Añade a cada producto un interruptor para decidir si su precio
-- se muestra en menu.html. Por defecto todos los precios siguen
-- visibles, así que no cambia nada hasta que el admin lo desactive.
--
-- Ejecutar una vez en Supabase → SQL Editor.
-- ============================================================

alter table public.productos
  add column if not exists mostrar_precio boolean not null default true;
