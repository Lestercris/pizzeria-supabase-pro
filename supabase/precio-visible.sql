-- ============================================================
-- Precio oculto de la API pública
--
-- 1. Añade el interruptor "mostrar_precio" a cada producto.
-- 2. Crea una vista pública que devuelve el precio como NULL
--    cuando el admin lo ha ocultado.
-- 3. Retira al rol anónimo el acceso directo a la tabla productos,
--    para que el precio no se pueda leer por la API pública.
--
-- ORDEN RECOMENDADO:
--   a) Sube primero el código nuevo y espera a que GitHub Pages
--      termine el despliegue.
--   b) Después ejecuta este SQL.
--   c) Recarga la web con Ctrl + F5.
--
-- Si se ejecuta antes de desplegar el código, la web antigua
-- dejará de poder leer productos hasta que se publique.
-- ============================================================

begin;

-- 1. Interruptor por producto. Todos los precios siguen visibles.
alter table public.productos
  add column if not exists mostrar_precio boolean not null default true;

-- 2. Vista pública: solo productos disponibles y precio enmascarado.
create or replace view public.productos_publicos as
select
  id,
  nombre,
  categoria,
  descripcion,
  ingredientes,
  case
    when coalesce(mostrar_precio, true) then precio
    else null
  end as precio,
  imagen_url,
  disponible,
  coalesce(mostrar_precio, true) as mostrar_precio
from public.productos
where disponible = true;

-- 3. El rol anónimo puede leer la vista, pero no la tabla original.
grant select on table public.productos_publicos to anon, authenticated;
revoke select on table public.productos from anon;
-- Por si existiera algún permiso de columna suelto.
revoke select (precio) on table public.productos from anon;

-- 4. El personal autenticado sigue leyendo la tabla completa (panel admin).
grant select on table public.productos to authenticated;

-- 5. Avisar a PostgREST para que descubra la vista nueva.
notify pgrst, 'reload schema';

commit;
