-- ============================================================================
-- MIGRACIÓN: Tabla de Precios Especiales por Cliente (Tarifas Preferenciales)
-- Proyecto: EUROALIMENTOS S.R.L.
-- Ejecutar en: Supabase SQL Editor
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.precios_especiales_cliente (
  id_precio_especial SERIAL PRIMARY KEY,
  id_cliente INT NOT NULL REFERENCES public.clientes(id_cliente) ON DELETE CASCADE,
  id_producto INT NOT NULL REFERENCES public.productos(id_producto) ON DELETE CASCADE,
  precio_especial NUMERIC(10, 2) NOT NULL CHECK (precio_especial >= 0),
  actualizado_por INT REFERENCES public.usuarios(id_usuario),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_precio_especial_cliente_producto UNIQUE (id_cliente, id_producto)
);

CREATE INDEX IF NOT EXISTS idx_precios_especiales_cliente_id_cliente
  ON public.precios_especiales_cliente (id_cliente);

CREATE INDEX IF NOT EXISTS idx_precios_especiales_cliente_id_producto
  ON public.precios_especiales_cliente (id_producto);

ALTER TABLE public.precios_especiales_cliente ENABLE ROW LEVEL SECURITY;

-- Lectura habilitada para personal autenticado (Preventa móvil y Administración)
DROP POLICY IF EXISTS "precios_especiales_select_authenticated"
  ON public.precios_especiales_cliente;
CREATE POLICY "precios_especiales_select_authenticated"
  ON public.precios_especiales_cliente
  FOR SELECT
  TO authenticated
  USING (true);

-- Creación, edición y eliminación exclusiva para rol ADMINISTRADOR activo
DROP POLICY IF EXISTS "precios_especiales_admin_all"
  ON public.precios_especiales_cliente;
CREATE POLICY "precios_especiales_admin_all"
  ON public.precios_especiales_cliente
  FOR ALL
  TO authenticated
  USING (public.fn_es_admin_activo())
  WITH CHECK (public.fn_es_admin_activo());
