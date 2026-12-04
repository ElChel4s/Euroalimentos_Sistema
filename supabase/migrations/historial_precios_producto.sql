-- ============================================================================
-- MIGRACIÓN: Trazabilidad de Precios de Lista y Auditoría Histórica por Producto
-- Proyecto: EUROALIMENTOS S.R.L.
-- ============================================================================

-- 1. Eliminar la tabla de tarifas por cliente que ya no se utilizará
DROP TABLE IF EXISTS public.precios_especiales_cliente CASCADE;

-- 2. Guardar en detalle_pedidos cuál era el precio normal de catálogo al momento de la venta
ALTER TABLE public.detalle_pedidos
ADD COLUMN IF NOT EXISTS precio_lista_bs numeric;

UPDATE public.detalle_pedidos
SET precio_lista_bs = precio_unitario_congelado
WHERE precio_lista_bs IS NULL;

-- 3. Tabla de Historial de Precios por Producto
CREATE TABLE IF NOT EXISTS public.historial_precios_producto (
  id_historial bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_producto integer NOT NULL REFERENCES public.productos(id_producto) ON DELETE CASCADE,
  tipo_registro character varying NOT NULL CHECK (tipo_registro IN ('CAMBIO_CATALOGO', 'VENTA_ADMIN_ESPECIAL')),
  precio_anterior_bs numeric NOT NULL,
  precio_nuevo_bs numeric NOT NULL,
  id_pedido integer REFERENCES public.pedidos(id_pedido) ON DELETE SET NULL,
  id_cliente integer REFERENCES public.clientes(id_cliente) ON DELETE SET NULL,
  id_usuario integer NOT NULL REFERENCES public.usuarios(id_usuario),
  motivo text,
  fecha_registro timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_historial_precios_producto
ON public.historial_precios_producto(id_producto, fecha_registro DESC);

ALTER TABLE public.historial_precios_producto ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "historial_precios_admin_all"
  ON public.historial_precios_producto;
CREATE POLICY "historial_precios_admin_all"
  ON public.historial_precios_producto
  FOR ALL
  TO authenticated
  USING (public.fn_es_admin_activo())
  WITH CHECK (public.fn_es_admin_activo());
