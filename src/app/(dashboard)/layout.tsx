import { Suspense } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getUsuarioConPerfilActivo } from '@/lib/auth/session';
import { DashboardShell } from '@/components/ui/DashboardShell';
import { getRoleHomeRoute, isRouteAllowedForRole } from '@/lib/utils/roles';

async function DashboardAuthBoundary({
  children,
}: {
  children: React.ReactNode;
}) {
  const usuario = await getUsuarioConPerfilActivo();

  if (!usuario) {
    redirect('/login');
  }

  if (usuario.requiere_cambio_clave) {
    redirect('/cambiar-clave');
  }

  const headerStore = await headers();
  const pathname = headerStore.get('x-pathname');
  if (pathname && !isRouteAllowedForRole(usuario.rol, pathname)) {
    redirect(getRoleHomeRoute(usuario.rol));
  }

  return <DashboardShell usuario={usuario}>{children}</DashboardShell>;
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh flex items-center justify-center bg-slate-50 text-slate-600 text-sm font-medium">
          Cargando entorno operativo...
        </div>
      }
    >
      <DashboardAuthBoundary>{children}</DashboardAuthBoundary>
    </Suspense>
  );
}
