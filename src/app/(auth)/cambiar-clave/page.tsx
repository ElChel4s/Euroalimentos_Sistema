import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { KeyRound } from 'lucide-react';
import { CambiarClaveForm } from '@/components/forms/CambiarClaveForm';
import {
  CharcuteriePatternBg,
  EuroalimentosEmblem,
} from '@/components/forms/LoginBranding';
import { getUsuarioConPerfilActivo } from '@/lib/auth/session';
import { getRoleHomeRoute } from '@/lib/utils/roles';

async function CambiarClaveGate() {
  await connection();
  const usuario = await getUsuarioConPerfilActivo();

  if (!usuario) {
    redirect('/login');
  }

  if (!usuario.requiere_cambio_clave) {
    redirect(getRoleHomeRoute(usuario.rol));
  }

  return (
    <CambiarClaveForm
      nombreCompleto={usuario.nombre_completo}
      username={usuario.username}
      rol={usuario.rol}
    />
  );
}

export default function CambiarClavePage() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-x-hidden bg-[#F1F5F9] px-4 py-8 text-slate-900 antialiased">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-xl">
        <div className="relative overflow-hidden border-b-4 border-[#FFCD00] bg-gradient-to-r from-[#B00D27] via-[#C8102E] to-[#9E0B22] px-6 py-5 text-white">
          <CharcuteriePatternBg variant="brand" />
          <div className="relative z-10 flex items-center gap-3.5">
            <EuroalimentosEmblem size="sm" />
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-widest text-[#FFCD00] uppercase">
                <KeyRound className="h-3.5 w-3.5" />
                <span>Seguridad de Cuenta</span>
              </div>
              <h1 className="text-xl font-black tracking-tight text-white">
                Cambio Obligatorio de Clave
              </h1>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-7">
          <Suspense
            fallback={
              <div className="py-10 text-center text-sm font-medium text-slate-500">
                Verificando estado de seguridad...
              </div>
            }
          >
            <CambiarClaveGate />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
