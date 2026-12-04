-- ============================================================
-- Seguridad · Pizzería Hermanos Rivas
-- Cierra el acceso público (rol anon) a los datos que no deben
-- ser accesibles con la clave que se publica en el HTML.
--
-- Cómo ejecutarlo:
--   1. Entra en https://supabase.com/dashboard y abre el proyecto.
--   2. SQL Editor → New query.
--   3. Pega todo este archivo y pulsa "Run".
--
-- Después:
--   · Comprueba que puedes entrar al panel.
--   · Comprueba que cocina sigue listando a los cocineros.
--   · Comprueba que la carta y las reseñas siguen cargando en la web.
-- ============================================================

-- 1. PERFILES: la clave anónima deja de poder leer o modificar
--    emails, nombres, teléfonos y roles de los empleados.
revoke all on table public.perfiles from anon;

-- 2. PRODUCTOS, SLIDER Y CONFIGURACIÓN: la web solo necesita leerlos.
--    La escritura queda reservada al personal autenticado.
revoke insert, update, delete, truncate on table public.productos from anon;
revoke insert, update, delete, truncate on table public.slides from anon;
revoke insert, update, delete, truncate on table public.configuracion from anon;

-- 3. PEDIDOS: el cliente solo puede crear el pedido (INSERT).
--    Leer, modificar o borrar queda reservado al personal autenticado.
revoke select, update, delete, truncate on table public.pedidos from anon;

-- 4. RESEÑAS: el cliente puede leer las publicadas y enviar una nueva.
--    Aprobar, ocultar o borrar queda reservado al personal autenticado.
revoke update, delete, truncate on table public.resenas from anon;

-- 5. El personal autenticado conserva el acceso completo a perfiles
--    (panel de usuarios y selector de cocina).
grant select, insert, update, delete on table public.perfiles to authenticated;

-- Nota: no activamos RLS a ciegas. Si la tabla no tuviera políticas,
-- activarlo dejaría al panel sin acceso. La revocación del rol anon
-- ya impide el acceso público. Una auditoría de RLS queda pendiente.
