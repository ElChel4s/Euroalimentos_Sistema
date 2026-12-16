-- ============================================================================
-- EUROALIMENTOS S.R.L. — Permisos RLS para REPARTIDOR en public.pedidos
-- Permite que usuarios activos con rol REPARTIDOR (o ADMINISTRADOR) consulten
-- y actualicen pedidos en estado DESPACHADO al registrar entrega y cobro,
-- tanto cuando el pedido aún no tiene repartidor asignado (id_repartidor IS NULL)
-- como cuando ya está asignado a su propio id_usuario.
-- ============================================================================

ALTER TABLE IF EXISTS public.pedidos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pedidos_select_repartidor_despachados" ON public.pedidos;
CREATE POLICY "pedidos_select_repartidor_despachados"
ON public.pedidos
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.usuarios u
    WHERE u.auth_id = auth.uid()
      AND u.activo = true
      AND u.rol IN ('REPARTIDOR', 'ADMINISTRADOR')
  )
);

DROP POLICY IF EXISTS "pedidos_update_repartidor_entrega_cobro" ON public.pedidos;
CREATE POLICY "pedidos_update_repartidor_entrega_cobro"
ON public.pedidos
FOR UPDATE
TO authenticated
USING (
  estado = 'DESPACHADO'
  AND EXISTS (
    SELECT 1
    FROM public.usuarios u
    WHERE u.auth_id = auth.uid()
      AND u.activo = true
      AND (
        u.rol = 'ADMINISTRADOR'
        OR (
          u.rol = 'REPARTIDOR'
          AND (
            public.pedidos.id_repartidor IS NULL
            OR public.pedidos.id_repartidor = u.id_usuario
          )
        )
      )
  )
)
WITH CHECK (
  estado = 'DESPACHADO'
  AND EXISTS (
    SELECT 1
    FROM public.usuarios u
    WHERE u.auth_id = auth.uid()
      AND u.activo = true
      AND (
        u.rol = 'ADMINISTRADOR'
        OR (
          u.rol = 'REPARTIDOR'
          AND public.pedidos.id_repartidor = u.id_usuario
        )
      )
  )
);

-- RPC SECURITY DEFINER de respaldo para registrar entrega y cobro
CREATE OR REPLACE FUNCTION public.rpc_registrar_entrega_repartidor(
  p_id_pedido integer,
  p_id_repartidor integer,
  p_modalidad_venta public.tipo_venta_enum,
  p_plazo_credito_dias integer,
  p_estado_cobro public.estado_cobro_enum,
  p_monto_cobrado_bs numeric,
  p_observacion_entrega text,
  p_fecha_entrega timestamp with time zone DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_estado public.estado_pedido_enum;
  v_id_usuario_caller integer;
  v_rol_caller text;
BEGIN
  SELECT u.id_usuario, u.rol::text
  INTO v_id_usuario_caller, v_rol_caller
  FROM public.usuarios u
  WHERE u.auth_id = auth.uid()
    AND u.activo = true
  LIMIT 1;

  IF v_id_usuario_caller IS NULL OR v_rol_caller NOT IN ('REPARTIDOR', 'ADMINISTRADOR') THEN
    RAISE EXCEPTION 'No autorizado para registrar entregas en ruta.';
  END IF;

  IF v_rol_caller = 'REPARTIDOR' AND v_id_usuario_caller <> p_id_repartidor THEN
    RAISE EXCEPTION 'El repartidor autenticado no coincide con el operador enviado.';
  END IF;

  SELECT p.estado
  INTO v_estado
  FROM public.pedidos p
  WHERE p.id_pedido = p_id_pedido
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró la nota de venta #%.', p_id_pedido;
  END IF;

  IF v_estado <> 'DESPACHADO' THEN
    RAISE EXCEPTION 'Solo se pueden registrar entregas sobre pedidos DESPACHADO (estado actual: %).', v_estado;
  END IF;

  UPDATE public.pedidos
  SET
    id_repartidor = p_id_repartidor,
    modalidad_venta = p_modalidad_venta,
    plazo_credito_dias = p_plazo_credito_dias,
    estado_cobro = p_estado_cobro,
    monto_cobrado_bs = p_monto_cobrado_bs,
    observacion_entrega = NULLIF(btrim(COALESCE(p_observacion_entrega, '')), ''),
    fecha_entrega = COALESCE(p_fecha_entrega, now()),
    tipo_venta = p_modalidad_venta,
    plazo_dias = p_plazo_credito_dias
  WHERE id_pedido = p_id_pedido;

  RETURN p_id_pedido;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_registrar_entrega_repartidor(
  integer,
  integer,
  public.tipo_venta_enum,
  integer,
  public.estado_cobro_enum,
  numeric,
  text,
  timestamp with time zone
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.rpc_registrar_entrega_repartidor(
  integer,
  integer,
  public.tipo_venta_enum,
  integer,
  public.estado_cobro_enum,
  numeric,
  text,
  timestamp with time zone
) TO authenticated;
