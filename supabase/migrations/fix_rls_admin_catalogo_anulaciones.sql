-- ============================================================================
-- EUROALIMENTOS S.R.L. — Permisos RLS completos para Administración (Catálogo,
-- Clientes, Zonas, Historial de Precios, Kardex y Anulaciones por Rebote)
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

CREATE OR REPLACE FUNCTION public.fn_es_administrador_activo()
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
      AND u.rol = 'ADMINISTRADOR'
  );
$$;

REVOKE ALL ON FUNCTION public.fn_es_administrador_activo() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_es_administrador_activo() TO authenticated;

-- 1. public.productos (Lectura para todos, UPDATE para operadores, INSERT/DELETE para ADMIN)
ALTER TABLE IF EXISTS public.productos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "productos_select_operadores_activos" ON public.productos;
DROP POLICY IF EXISTS "productos_admin_insert" ON public.productos;
DROP POLICY IF EXISTS "productos_operadores_update" ON public.productos;
DROP POLICY IF EXISTS "productos_admin_delete" ON public.productos;

CREATE POLICY "productos_select_operadores_activos"
ON public.productos
FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "productos_admin_insert"
ON public.productos
FOR INSERT
TO authenticated
WITH CHECK (public.fn_es_administrador_activo());

CREATE POLICY "productos_operadores_update"
ON public.productos
FOR UPDATE
TO authenticated
USING (public.fn_es_operador_activo())
WITH CHECK (public.fn_es_operador_activo());

CREATE POLICY "productos_admin_delete"
ON public.productos
FOR DELETE
TO authenticated
USING (public.fn_es_administrador_activo());

-- 2. public.producto_categorias (Lectura todos, escritura ADMIN)
ALTER TABLE IF EXISTS public.producto_categorias ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "producto_categorias_select_operadores_activos" ON public.producto_categorias;
DROP POLICY IF EXISTS "producto_categorias_admin_insert" ON public.producto_categorias;
DROP POLICY IF EXISTS "producto_categorias_admin_update" ON public.producto_categorias;
DROP POLICY IF EXISTS "producto_categorias_admin_delete" ON public.producto_categorias;

CREATE POLICY "producto_categorias_select_operadores_activos"
ON public.producto_categorias
FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "producto_categorias_admin_insert"
ON public.producto_categorias
FOR INSERT
TO authenticated
WITH CHECK (public.fn_es_administrador_activo());

CREATE POLICY "producto_categorias_admin_update"
ON public.producto_categorias
FOR UPDATE
TO authenticated
USING (public.fn_es_administrador_activo())
WITH CHECK (public.fn_es_administrador_activo());

CREATE POLICY "producto_categorias_admin_delete"
ON public.producto_categorias
FOR DELETE
TO authenticated
USING (public.fn_es_administrador_activo());

-- 3. public.categorias_producto (Lectura todos, escritura ADMIN)
ALTER TABLE IF EXISTS public.categorias_producto ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "categorias_producto_select_operadores_activos" ON public.categorias_producto;
DROP POLICY IF EXISTS "categorias_producto_admin_insert" ON public.categorias_producto;
DROP POLICY IF EXISTS "categorias_producto_admin_update" ON public.categorias_producto;
DROP POLICY IF EXISTS "categorias_producto_admin_delete" ON public.categorias_producto;

CREATE POLICY "categorias_producto_select_operadores_activos"
ON public.categorias_producto
FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "categorias_producto_admin_insert"
ON public.categorias_producto
FOR INSERT
TO authenticated
WITH CHECK (public.fn_es_administrador_activo());

CREATE POLICY "categorias_producto_admin_update"
ON public.categorias_producto
FOR UPDATE
TO authenticated
USING (public.fn_es_administrador_activo())
WITH CHECK (public.fn_es_administrador_activo());

CREATE POLICY "categorias_producto_admin_delete"
ON public.categorias_producto
FOR DELETE
TO authenticated
USING (public.fn_es_administrador_activo());

-- 4. public.clientes y public.zonas_mercado (Lectura todos, escritura ADMIN)
ALTER TABLE IF EXISTS public.clientes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "clientes_select_operadores_activos" ON public.clientes;
DROP POLICY IF EXISTS "clientes_admin_insert" ON public.clientes;
DROP POLICY IF EXISTS "clientes_admin_update" ON public.clientes;
DROP POLICY IF EXISTS "clientes_admin_delete" ON public.clientes;

CREATE POLICY "clientes_select_operadores_activos"
ON public.clientes
FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "clientes_admin_insert"
ON public.clientes
FOR INSERT
TO authenticated
WITH CHECK (public.fn_es_administrador_activo());

CREATE POLICY "clientes_admin_update"
ON public.clientes
FOR UPDATE
TO authenticated
USING (public.fn_es_administrador_activo())
WITH CHECK (public.fn_es_administrador_activo());

CREATE POLICY "clientes_admin_delete"
ON public.clientes
FOR DELETE
TO authenticated
USING (public.fn_es_administrador_activo());

ALTER TABLE IF EXISTS public.zonas_mercado ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "zonas_mercado_select_operadores_activos" ON public.zonas_mercado;
DROP POLICY IF EXISTS "zonas_mercado_admin_insert" ON public.zonas_mercado;
DROP POLICY IF EXISTS "zonas_mercado_admin_update" ON public.zonas_mercado;
DROP POLICY IF EXISTS "zonas_mercado_admin_delete" ON public.zonas_mercado;

CREATE POLICY "zonas_mercado_select_operadores_activos"
ON public.zonas_mercado
FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "zonas_mercado_admin_insert"
ON public.zonas_mercado
FOR INSERT
TO authenticated
WITH CHECK (public.fn_es_administrador_activo());

CREATE POLICY "zonas_mercado_admin_update"
ON public.zonas_mercado
FOR UPDATE
TO authenticated
USING (public.fn_es_administrador_activo())
WITH CHECK (public.fn_es_administrador_activo());

CREATE POLICY "zonas_mercado_admin_delete"
ON public.zonas_mercado
FOR DELETE
TO authenticated
USING (public.fn_es_administrador_activo());

-- 5. public.movimientos_kardex y public.anulaciones_pedido
ALTER TABLE IF EXISTS public.movimientos_kardex ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "movimientos_kardex_select_operadores" ON public.movimientos_kardex;
DROP POLICY IF EXISTS "movimientos_kardex_insert_operadores" ON public.movimientos_kardex;

CREATE POLICY "movimientos_kardex_select_operadores"
ON public.movimientos_kardex
FOR SELECT
TO authenticated
USING (public.fn_es_operador_activo());

CREATE POLICY "movimientos_kardex_insert_operadores"
ON public.movimientos_kardex
FOR INSERT
TO authenticated
WITH CHECK (public.fn_es_operador_activo());

ALTER TABLE IF EXISTS public.anulaciones_pedido ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anulaciones_pedido_select_operadores" ON public.anulaciones_pedido;
DROP POLICY IF EXISTS "anulaciones_pedido_admin_insert" ON public.anulaciones_pedido;
DROP POLICY IF EXISTS "anulaciones_pedido_admin_update" ON public.anulaciones_pedido;

CREATE POLICY "anulaciones_pedido_select_operadores"
ON public.anulaciones_pedido
FOR SELECT
TO authenticated
USING (public.fn_es_operador_activo());

CREATE POLICY "anulaciones_pedido_admin_insert"
ON public.anulaciones_pedido
FOR INSERT
TO authenticated
WITH CHECK (public.fn_es_administrador_activo());

CREATE POLICY "anulaciones_pedido_admin_update"
ON public.anulaciones_pedido
FOR UPDATE
TO authenticated
USING (public.fn_es_administrador_activo())
WITH CHECK (public.fn_es_administrador_activo());

-- 6. Asegurar despliegue y permisos de rpc_anular_pedido_rebote
CREATE OR REPLACE FUNCTION public.rpc_anular_pedido_rebote(
  p_id_pedido INT,
  p_id_administrador INT,
  p_motivo_rebote TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_motivo_limpio TEXT;
  v_puede_anular BOOLEAN;
  v_pedido RECORD;
  v_det RECORD;
  v_kilos NUMERIC(12, 3);
  v_saldo_anterior NUMERIC(12, 3);
  v_saldo_nuevo NUMERIC(12, 3);
  v_total_reingresado NUMERIC(12, 3) := 0;
  v_id_movimiento_ultimo BIGINT := NULL;
  v_id_anulacion INT;
  v_obs_kardex TEXT;
BEGIN
  IF p_id_pedido IS NULL OR p_id_pedido <= 0 THEN
    RAISE EXCEPTION 'Identificador de pedido inválido.';
  END IF;

  IF p_id_administrador IS NULL OR p_id_administrador <= 0 THEN
    RAISE EXCEPTION 'Identificador de administrador inválido.';
  END IF;

  v_motivo_limpio := TRIM(COALESCE(p_motivo_rebote, ''));
  IF LENGTH(v_motivo_limpio) < 5 THEN
    RAISE EXCEPTION 'El motivo de rebote debe tener al menos 5 caracteres.';
  END IF;

  SELECT puede_anular_despachos
  INTO v_puede_anular
  FROM public.perfil_administrador
  WHERE id_usuario = p_id_administrador;

  IF NOT FOUND OR v_puede_anular IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'El usuario % no tiene autorización para anular despachos por rebote.', p_id_administrador;
  END IF;

  SELECT id_pedido, nro_nota_venta, estado
  INTO v_pedido
  FROM public.pedidos
  WHERE id_pedido = p_id_pedido
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El pedido % no existe.', p_id_pedido;
  END IF;

  IF v_pedido.estado <> 'DESPACHADO' THEN
    RAISE EXCEPTION 'Solo se pueden anular pedidos en estado DESPACHADO (estado actual: %).', v_pedido.estado;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.anulaciones_pedido
    WHERE id_pedido = p_id_pedido
  ) THEN
    RAISE EXCEPTION 'El pedido % ya cuenta con una anulación registrada.', p_id_pedido;
  END IF;

  v_obs_kardex := 'Rebote Nota N° ' || COALESCE(v_pedido.nro_nota_venta::TEXT, p_id_pedido::TEXT) || ': ' || v_motivo_limpio;

  FOR v_det IN
    SELECT id_detalle, id_producto, kilos_reales, kilos_estimados
    FROM public.detalle_pedidos
    WHERE id_pedido = p_id_pedido
    ORDER BY id_producto ASC, id_detalle ASC
  LOOP
    v_kilos := ROUND(COALESCE(v_det.kilos_reales, v_det.kilos_estimados, 0)::NUMERIC, 3);

    IF v_kilos > 0 THEN
      SELECT COALESCE(stock_fisico_kilos, 0)::NUMERIC(12, 3)
      INTO v_saldo_anterior
      FROM public.productos
      WHERE id_producto = v_det.id_producto
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Producto % asociado al detalle % no encontrado.', v_det.id_producto, v_det.id_detalle;
      END IF;

      v_saldo_nuevo := ROUND(v_saldo_anterior + v_kilos, 3);

      UPDATE public.productos
      SET stock_fisico_kilos = v_saldo_nuevo
      WHERE id_producto = v_det.id_producto;

      INSERT INTO public.movimientos_kardex (
        id_producto,
        id_usuario,
        tipo_movimiento,
        cantidad_kilos,
        saldo_anterior_kilos,
        saldo_nuevo_kilos,
        referencia_pedido_id,
        observacion
      )
      VALUES (
        v_det.id_producto,
        p_id_administrador,
        'REINGRESO_ANULACION',
        v_kilos,
        v_saldo_anterior,
        v_saldo_nuevo,
        p_id_pedido,
        v_obs_kardex
      )
      RETURNING id_movimiento INTO v_id_movimiento_ultimo;

      v_total_reingresado := ROUND(v_total_reingresado + v_kilos, 3);
    END IF;
  END LOOP;

  UPDATE public.pedidos
  SET estado = 'ANULADO'
  WHERE id_pedido = p_id_pedido;

  INSERT INTO public.anulaciones_pedido (
    id_pedido,
    id_administrador,
    motivo_rebote,
    kilos_reingresados_total,
    id_movimiento_reingreso
  )
  VALUES (
    p_id_pedido,
    p_id_administrador,
    v_motivo_limpio,
    v_total_reingresado,
    v_id_movimiento_ultimo
  )
  RETURNING id_anulacion INTO v_id_anulacion;

  RETURN jsonb_build_object(
    'id_anulacion', v_id_anulacion,
    'kilos_reingresados_total', v_total_reingresado
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_anular_pedido_rebote(INT, INT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_anular_pedido_rebote(INT, INT, TEXT) TO authenticated;
