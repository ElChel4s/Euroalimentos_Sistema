-- ============================================================================
-- EUROALIMENTOS S.R.L. — Reglas de Comisión por Cliente
-- Soporta excepciones a nivel TODOS, CATEGORIA o PRODUCTO con porcentaje configurable.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.reglas_comision_cliente (
  id_regla bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_cliente integer NOT NULL REFERENCES public.clientes(id_cliente) ON DELETE CASCADE,
  alcance character varying NOT NULL CHECK (alcance IN ('TODOS', 'CATEGORIA', 'PRODUCTO')),
  id_categoria integer REFERENCES public.categorias_producto(id_categoria) ON DELETE CASCADE,
  id_producto integer REFERENCES public.productos(id_producto) ON DELETE CASCADE,
  porcentaje_comision numeric(5,2) NOT NULL DEFAULT 0.00 CHECK (porcentaje_comision >= 0 AND porcentaje_comision <= 100),
  motivo text,
  activo boolean NOT NULL DEFAULT true,
  creado_en timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reglas_comision_cliente_activo
  ON public.reglas_comision_cliente(id_cliente, activo);

ALTER TABLE public.reglas_comision_cliente ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reglas_comision_select_auth"
  ON public.reglas_comision_cliente;
CREATE POLICY "reglas_comision_select_auth"
  ON public.reglas_comision_cliente
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "reglas_comision_admin_all"
  ON public.reglas_comision_cliente;
CREATE POLICY "reglas_comision_admin_all"
  ON public.reglas_comision_cliente
  FOR ALL
  TO authenticated
  USING (public.fn_es_admin_activo())
  WITH CHECK (public.fn_es_admin_activo());
