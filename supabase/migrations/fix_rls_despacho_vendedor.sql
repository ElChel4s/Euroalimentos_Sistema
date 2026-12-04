-- ============================================================================
-- EUROALIMENTOS S.R.L. — Lectura segura de nombres de vendedores en Despacho / Tickets
-- Garantiza que DESPACHADOR, REPARTIDOR y demás roles operativos puedan resolver
-- `vendedor:usuarios!pedidos_id_vendedor_fkey` incluso sin SUPABASE_SERVICE_ROLE_KEY.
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

ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "usuarios_select_operadores_activos" ON public.usuarios;
CREATE POLICY "usuarios_select_operadores_activos"
ON public.usuarios
FOR SELECT
TO authenticated
USING (auth.uid() = auth_id OR public.fn_es_operador_activo());

ALTER TABLE IF EXISTS public.perfil_vendedor ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "perfil_vendedor_select_operadores" ON public.perfil_vendedor;
CREATE POLICY "perfil_vendedor_select_operadores"
ON public.perfil_vendedor
FOR SELECT
TO authenticated
USING (public.fn_es_operador_activo());

ALTER TABLE IF EXISTS public.perfil_despachador ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "perfil_despachador_select_operadores" ON public.perfil_despachador;
CREATE POLICY "perfil_despachador_select_operadores"
ON public.perfil_despachador
FOR SELECT
TO authenticated
USING (public.fn_es_operador_activo());

CREATE OR REPLACE FUNCTION public.rpc_obtener_vendedores_pedido(p_ids integer[])
RETURNS TABLE (
  id_usuario integer,
  nombre_completo varchar,
  username varchar,
  es_cuenta_compartida boolean,
  codigo_vendedor varchar
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    u.id_usuario,
    u.nombre_completo,
    u.username,
    u.es_cuenta_compartida,
    pv.codigo_vendedor
  FROM public.usuarios u
  LEFT JOIN public.perfil_vendedor pv
    ON pv.id_usuario = u.id_usuario
  WHERE u.id_usuario = ANY(p_ids);
$$;

REVOKE ALL ON FUNCTION public.rpc_obtener_vendedores_pedido(integer[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_obtener_vendedores_pedido(integer[]) TO authenticated;
