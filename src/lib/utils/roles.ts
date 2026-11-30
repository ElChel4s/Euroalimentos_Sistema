import type { RolUsuarioEnum } from '@/types/database.types';

export const ROLE_HOME_ROUTES: Record<RolUsuarioEnum, string> = {
  VENDEDOR: '/vendedor/nueva-venta',
  DESPACHADOR: '/despacho',
  PRODUCCION: '/produccion/lotes',
  REPARTIDOR: '/repartidor',
  ADMINISTRADOR: '/admin/historial',
};

export const ROLE_ALLOWED_PREFIX: Record<RolUsuarioEnum, string> = {
  VENDEDOR: '/vendedor',
  DESPACHADOR: '/despacho',
  PRODUCCION: '/produccion',
  REPARTIDOR: '/repartidor',
  ADMINISTRADOR: '/admin',
};

/**
 * Devuelve la ruta inicial correspondiente al rol operativo del usuario.
 */
export function getRoleHomeRoute(rol: RolUsuarioEnum): string {
  return ROLE_HOME_ROUTES[rol] ?? '/login';
}

/**
 * Verifica si un rol tiene permiso para acceder a un pathname dado.
 * `ADMINISTRADOR` cuenta además con acceso de supervisión a `/repartidor`.
 */
export function isRouteAllowedForRole(
  rol: RolUsuarioEnum,
  pathname: string
): boolean {
  if (
    rol === 'ADMINISTRADOR' &&
    (pathname === '/repartidor' || pathname.startsWith('/repartidor/'))
  ) {
    return true;
  }
  const prefix = ROLE_ALLOWED_PREFIX[rol];
  if (!prefix) return false;
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}
