-- ============================================================================
-- EUROALIMENTOS S.R.L. — Lectura segura de Productos, Clientes y Zonas en Pedidos
-- Garantiza que los usuarios autenticados puedan resolver `detalle_pedidos.productos`
-- (incluso SKUs desactivados en pedidos históricos), `clientes` y `zonas_mercado`
-- aun sin SERVICE_ROLE_KEY.
-- ============================================================================

ALTER TABLE IF EXISTS public.productos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "productos_select_operadores_activos" ON public.productos;
CREATE POLICY "productos_select_operadores_activos"
ON public.productos
FOR SELECT
TO authenticated
USING (true);

ALTER TABLE IF EXISTS public.categorias_producto ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "categorias_producto_select_operadores_activos" ON public.categorias_producto;
CREATE POLICY "categorias_producto_select_operadores_activos"
ON public.categorias_producto
FOR SELECT
TO authenticated
USING (true);

ALTER TABLE IF EXISTS public.producto_categorias ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "producto_categorias_select_operadores_activos" ON public.producto_categorias;
CREATE POLICY "producto_categorias_select_operadores_activos"
ON public.producto_categorias
FOR SELECT
TO authenticated
USING (true);

ALTER TABLE IF EXISTS public.zonas_mercado ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "zonas_mercado_select_operadores_activos" ON public.zonas_mercado;
CREATE POLICY "zonas_mercado_select_operadores_activos"
ON public.zonas_mercado
FOR SELECT
TO authenticated
USING (true);

ALTER TABLE IF EXISTS public.clientes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "clientes_select_operadores_activos" ON public.clientes;
CREATE POLICY "clientes_select_operadores_activos"
ON public.clientes
FOR SELECT
TO authenticated
USING (true);

CREATE OR REPLACE FUNCTION public.rpc_resolver_catalogo_y_zonas_pedido(
  p_producto_ids integer[],
  p_cliente_ids integer[],
  p_zona_ids integer[]
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'productos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id_producto', p.id_producto,
        'codigo_sku', p.codigo_sku,
        'nombre_producto', p.nombre_producto,
        'formato', p.formato,
        'unidad_medida', p.unidad_medida,
        'peso_unidad_kilos', p.peso_unidad_kilos,
        'stock_fisico_kilos', p.stock_fisico_kilos,
        'stock_comprometido_kilos', p.stock_comprometido_kilos
      ))
      FROM public.productos p
      WHERE p.id_producto = ANY(COALESCE(p_producto_ids, ARRAY[]::integer[]))
    ), '[]'::jsonb),
    'clientes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id_cliente', c.id_cliente,
        'codigo_cliente_sac', c.codigo_cliente_sac,
        'nombre_comercial', c.nombre_comercial,
        'razon_social', c.razon_social,
        'id_zona', c.id_zona,
        'nit_ci', c.nit_ci,
        'telefono', c.telefono,
        'direccion', c.direccion,
        'localidad', c.localidad,
        'forma_pago_habitual', c.forma_pago_habitual,
        'plazo_dias', c.plazo_dias,
        'regla_cortesia_habitual', c.regla_cortesia_habitual,
        'observaciones', c.observaciones
      ))
      FROM public.clientes c
      WHERE c.id_cliente = ANY(COALESCE(p_cliente_ids, ARRAY[]::integer[]))
    ), '[]'::jsonb),
    'zonas', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id_zona', z.id_zona,
        'nombre_zona', z.nombre_zona,
        'ciudad', z.ciudad
      ))
      FROM public.zonas_mercado z
      WHERE z.id_zona = ANY(COALESCE(p_zona_ids, ARRAY[]::integer[]))
         OR EXISTS (
           SELECT 1
           FROM public.clientes c
           WHERE c.id_cliente = ANY(COALESCE(p_cliente_ids, ARRAY[]::integer[]))
             AND c.id_zona = z.id_zona
         )
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.rpc_resolver_catalogo_y_zonas_pedido(integer[], integer[], integer[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_resolver_catalogo_y_zonas_pedido(integer[], integer[], integer[]) TO authenticated;
