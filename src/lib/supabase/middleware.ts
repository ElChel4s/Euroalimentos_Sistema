import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  createSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from '@/lib/supabase/admin';
import {
  getRoleHomeRoute,
  isRouteAllowedForRole,
} from '@/lib/utils/roles';
import type { RolUsuarioEnum } from '@/types/database.types';
import { getSupabaseEnv } from './env';

const PROTECTED_ROUTES = [
  '/vendedor',
  '/despacho',
  '/produccion',
  '/repartidor',
  '/admin',
] as const;

const VALID_ROLES = new Set<RolUsuarioEnum>([
  'VENDEDOR',
  'DESPACHADOR',
  'PRODUCCION',
  'REPARTIDOR',
  'ADMINISTRADOR',
]);

function extractRolFromMetadata(
  appMetadata: Record<string, unknown> | undefined,
  userMetadata: Record<string, unknown> | undefined
): RolUsuarioEnum | null {
  const rawRol = appMetadata?.rol ?? userMetadata?.rol;
  if (typeof rawRol === 'string' && VALID_ROLES.has(rawRol as RolUsuarioEnum)) {
    return rawRol as RolUsuarioEnum;
  }
  return null;
}

function redirectWithSessionCookies(
  request: NextRequest,
  pathname: string,
  supabaseResponse: NextResponse,
  redirectTo?: string
): NextResponse {
  const targetUrl = request.nextUrl.clone();
  targetUrl.pathname = pathname;
  targetUrl.search = '';
  if (redirectTo) {
    targetUrl.searchParams.set('redirectTo', redirectTo);
  }

  const redirectResponse = NextResponse.redirect(targetUrl);
  supabaseResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie.name, cookie.value, cookie);
  });
  return redirectResponse;
}

export async function updateSession(request: NextRequest) {
  const { supabaseUrl, supabaseKey } = getSupabaseEnv();

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-pathname', request.nextUrl.pathname);

  let supabaseResponse = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request: {
            headers: requestHeaders,
          },
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
        if (headers) {
          Object.entries(headers).forEach(([key, value]) =>
            supabaseResponse.headers.set(key, value)
          );
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isProtectedRoute = PROTECTED_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );
  const isCambiarClaveRoute =
    pathname === '/cambiar-clave' || pathname.startsWith('/cambiar-clave/');

  if (!user) {
    if (isProtectedRoute || isCambiarClaveRoute) {
      return redirectWithSessionCookies(
        request,
        '/login',
        supabaseResponse,
        isProtectedRoute ? pathname : undefined
      );
    }
    if (pathname === '/') {
      return redirectWithSessionCookies(request, '/login', supabaseResponse);
    }
    return supabaseResponse;
  }

  // Fuente de verdad del rol y flag de cambio de clave: `public.usuarios`
  let rol: RolUsuarioEnum | null = null;
  let cuentaInactiva = false;
  let requiereCambioClave = false;

  try {
    const dbClient = hasSupabaseAdminEnv()
      ? createSupabaseAdminClient()
      : supabase;

    const { data: userRow, error: userRowErr } = await dbClient
      .from('usuarios')
      .select('rol, activo, requiere_cambio_clave')
      .eq('auth_id', user.id)
      .maybeSingle<{
        rol: RolUsuarioEnum;
        activo: boolean;
        requiere_cambio_clave?: boolean | null;
      }>();

    if (userRow) {
      if (!userRow.activo) {
        cuentaInactiva = true;
      } else if (VALID_ROLES.has(userRow.rol)) {
        rol = userRow.rol;
        requiereCambioClave = Boolean(userRow.requiere_cambio_clave);
      }
    } else if (userRowErr || !userRow) {
      const usernameFromEmail = user.email?.split('@')[0]?.trim().toLowerCase();
      if (usernameFromEmail) {
        const { data: byUsername } = await dbClient
          .from('usuarios')
          .select('rol, activo, requiere_cambio_clave')
          .ilike('username', usernameFromEmail)
          .maybeSingle<{
            rol: RolUsuarioEnum;
            activo: boolean;
            requiere_cambio_clave?: boolean | null;
          }>();

        if (byUsername) {
          if (!byUsername.activo) {
            cuentaInactiva = true;
          } else if (VALID_ROLES.has(byUsername.rol)) {
            rol = byUsername.rol;
            requiereCambioClave = Boolean(byUsername.requiere_cambio_clave);
          }
        }
      }
    }
  } catch {
    // Si la lectura directa falla, se evalúa el metadata firmado del usuario
  }

  if (!rol && !cuentaInactiva) {
    rol = extractRolFromMetadata(user.app_metadata, user.user_metadata);
  }

  if (cuentaInactiva) {
    if (pathname !== '/login') {
      return redirectWithSessionCookies(request, '/login', supabaseResponse);
    }
    return supabaseResponse;
  }

  if (requiereCambioClave) {
    if (!isCambiarClaveRoute) {
      return redirectWithSessionCookies(
        request,
        '/cambiar-clave',
        supabaseResponse
      );
    }
    return supabaseResponse;
  }

  if (rol) {
    const homeRoute = getRoleHomeRoute(rol);

    if (pathname === '/' || pathname === '/login' || isCambiarClaveRoute) {
      return redirectWithSessionCookies(request, homeRoute, supabaseResponse);
    }

    if (isProtectedRoute && !isRouteAllowedForRole(rol, pathname)) {
      return redirectWithSessionCookies(request, homeRoute, supabaseResponse);
    }
  } else if (pathname === '/' || isCambiarClaveRoute) {
    return redirectWithSessionCookies(request, '/login', supabaseResponse);
  }

  return supabaseResponse;
}
