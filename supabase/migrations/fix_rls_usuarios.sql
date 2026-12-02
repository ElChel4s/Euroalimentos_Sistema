-- ============================================================================
-- EUROALIMENTOS S.R.L. — Política RLS segura y no-recursiva para public.usuarios y perfiles CTI
-- Permite a cada usuario autenticado leer su propia fila (`auth.uid() = auth_id`),
-- evita recursión infinita (42P17) mediante función SECURITY DEFINER para ADMIN,
-- y cubre las 5 subtablas CTI 1:1 incluyendo `perfil_repartidor`.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_es_admin_activo()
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
      AND u.rol = 'ADMINISTRADOR'
      AND u.activo = true
  );
$$;

REVOKE ALL ON FUNCTION public.fn_es_admin_activo() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_es_admin_activo() TO authenticated;

ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "usuarios_select_propio" ON public.usuarios;
CREATE POLICY "usuarios_select_propio"
ON public.usuarios
FOR SELECT
TO authenticated
USING (auth.uid() = auth_id OR public.fn_es_admin_activo());

-- Políticas SELECT propias para subtablas CTI 1:1
ALTER TABLE IF EXISTS public.perfil_vendedor ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "perfil_vendedor_select_propio" ON public.perfil_vendedor;
CREATE POLICY "perfil_vendedor_select_propio"
ON public.perfil_vendedor
FOR SELECT
TO authenticated
USING (
  id_usuario IN (
    SELECT u.id_usuario
    FROM public.usuarios u
    WHERE u.auth_id = auth.uid()
  )
  OR public.fn_es_admin_activo()
);

ALTER TABLE IF EXISTS public.perfil_despachador ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "perfil_despachador_select_propio" ON public.perfil_despachador;
CREATE POLICY "perfil_despachador_select_propio"
ON public.perfil_despachador
FOR SELECT
TO authenticated
USING (
  id_usuario IN (
    SELECT u.id_usuario
    FROM public.usuarios u
    WHERE u.auth_id = auth.uid()
  )
  OR public.fn_es_admin_activo()
);

ALTER TABLE IF EXISTS public.perfil_produccion ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "perfil_produccion_select_propio" ON public.perfil_produccion;
CREATE POLICY "perfil_produccion_select_propio"
ON public.perfil_produccion
FOR SELECT
TO authenticated
USING (
  id_usuario IN (
    SELECT u.id_usuario
    FROM public.usuarios u
    WHERE u.auth_id = auth.uid()
  )
  OR public.fn_es_admin_activo()
);

ALTER TABLE IF EXISTS public.perfil_repartidor ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "perfil_repartidor_select_propio" ON public.perfil_repartidor;
CREATE POLICY "perfil_repartidor_select_propio"
ON public.perfil_repartidor
FOR SELECT
TO authenticated
USING (
  id_usuario IN (
    SELECT u.id_usuario
    FROM public.usuarios u
    WHERE u.auth_id = auth.uid()
  )
  OR public.fn_es_admin_activo()
);

ALTER TABLE IF EXISTS public.perfil_administrador ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "perfil_administrador_select_propio" ON public.perfil_administrador;
CREATE POLICY "perfil_administrador_select_propio"
ON public.perfil_administrador
FOR SELECT
TO authenticated
USING (
  id_usuario IN (
    SELECT u.id_usuario
    FROM public.usuarios u
    WHERE u.auth_id = auth.uid()
  )
  OR public.fn_es_admin_activo()
);
