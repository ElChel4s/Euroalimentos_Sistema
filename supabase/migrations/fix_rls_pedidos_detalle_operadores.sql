-- ============================================================================
-- EUROALIMENTOS S.R.L. — Restauración urgente de RLS en pedidos y detalle_pedidos
-- Corrige el bloqueo introducido al activar RLS en public.pedidos solo para
-- REPARTIDOR / ADMINISTRADOR, devolviendo acceso completo a DESPACHADOR,
-- VENDEDOR, PRODUCCION, REPARTIDOR y ADMINISTRADOR activos.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_es_operador_activo()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.usuarios u
    WHERE u.auth_id = auth.uid()
      AND u.activo = true
  );
$$;

REVOKE ALL ON FUNCTION public.fn_es_operador_activo() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_es_operador_activo() TO authenticated;

-- 1. public.pedidos
ALTER TABLE IF EXISTS public.pedidos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pedidos_select_repartidor_despachados" ON public.pedidos;
DROP POLICY IF EXISTS "pedidos_update_repartidor_entrega_cobro" ON public.pedidos;
DROP POLICY IF EXISTS "pedidos_select_operadores_activos" ON public.pedidos;
DROP POLICY IF EXISTS "pedidos_insert_operadores_activos" ON public.pedidos;
DROP POLICY IF EXISTS "pedidos_update_operadores_y_repartidor" ON public.pedidos;

CREATE POLICY "pedidos_select_operadores_activos"
ON public.pedidos
FOR SELECT
TO authenticated
USING (public.fn_es_operador_activo());

CREATE POLICY "pedidos_insert_operadores_activos"
ON public.pedidos
FOR INSERT
TO authenticated
WITH CHECK (public.fn_es_operador_activo());

CREATE POLICY "pedidos_update_operadores_y_repartidor"
ON public.pedidos
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.usuarios u
    WHERE u.auth_id = auth.uid()
      AND u.activo = true
      AND (
        u.rol IN ('ADMINISTRADOR', 'DESPACHADOR', 'VENDEDOR', 'PRODUCCION')
        OR (
          u.rol = 'REPARTIDOR'
          AND public.pedidos.estado = 'DESPACHADO'
          AND (
            public.pedidos.id_repartidor IS NULL
            OR public.pedidos.id_repartidor = u.id_usuario
          )
        )
      )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.usuarios u
    WHERE u.auth_id = auth.uid()
      AND u.activo = true
      AND (
        u.rol IN ('ADMINISTRADOR', 'DESPACHADOR', 'VENDEDOR', 'PRODUCCION')
        OR (
          u.rol = 'REPARTIDOR'
          AND public.pedidos.estado = 'DESPACHADO'
          AND public.pedidos.id_repartidor = u.id_usuario
        )
      )
  )
);

-- 2. public.detalle_pedidos
ALTER TABLE IF EXISTS public.detalle_pedidos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "detalle_pedidos_select_operadores_activos" ON public.detalle_pedidos;
DROP POLICY IF EXISTS "detalle_pedidos_insert_operadores_activos" ON public.detalle_pedidos;
DROP POLICY IF EXISTS "detalle_pedidos_update_operadores_activos" ON public.detalle_pedidos;
DROP POLICY IF EXISTS "detalle_pedidos_delete_despacho_admin" ON public.detalle_pedidos;

CREATE POLICY "detalle_pedidos_select_operadores_activos"
ON public.detalle_pedidos
FOR SELECT
TO authenticated
USING (public.fn_es_operador_activo());

CREATE POLICY "detalle_pedidos_insert_operadores_activos"
ON public.detalle_pedidos
FOR INSERT
TO authenticated
WITH CHECK (public.fn_es_operador_activo());

CREATE POLICY "detalle_pedidos_update_operadores_activos"
ON public.detalle_pedidos
FOR UPDATE
TO authenticated
USING (public.fn_es_operador_activo())
WITH CHECK (public.fn_es_operador_activo());

CREATE POLICY "detalle_pedidos_delete_despacho_admin"
ON public.detalle_pedidos
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.usuarios u
    WHERE u.auth_id = auth.uid()
      AND u.activo = true
      AND u.rol IN ('ADMINISTRADOR', 'DESPACHADOR')
  )
);
