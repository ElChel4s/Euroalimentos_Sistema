'use client';

import React, { useActionState, useState, useTransition } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import {
  completarCambioClaveSesionAction,
  logoutAction,
  type AuthActionState,
} from '@/actions/auth.actions';
import type { RolUsuarioEnum } from '@/types/database.types';

export interface CambiarClaveFormProps {
  nombreCompleto: string;
  username: string;
  rol: RolUsuarioEnum;
}

const ROL_BADGE_STYLES: Record<string, string> = {
  VENDEDOR: 'border-amber-300 bg-amber-50 text-amber-950',
  DESPACHADOR: 'border-sky-300 bg-sky-50 text-sky-950',
  PRODUCCION: 'border-emerald-300 bg-emerald-50 text-emerald-950',
  REPARTIDOR: 'border-orange-300 bg-orange-50 text-orange-950',
  ADMINISTRADOR: 'border-red-300 bg-red-50 text-[#9E0B22]',
};

/**
 * Formulario obligatorio para cambio de contraseña cuando `requiere_cambio_clave === true`.
 */
export const CambiarClaveForm: React.FC<CambiarClaveFormProps> = ({
  nombreCompleto,
  username,
  rol,
}) => {
  const [state, formAction, isPending] = useActionState<
    AuthActionState,
    FormData
  >(completarCambioClaveSesionAction, null);

  const [nuevaPassword, setNuevaPassword] = useState('');
  const [confirmarPassword, setConfirmarPassword] = useState('');
  const [showNueva, setShowNueva] = useState(false);
  const [showConfirmar, setShowConfirmar] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);
  const [isLoggingOut, startLogout] = useTransition();

  const errorActivo = clientError ?? state?.error ?? null;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    setClientError(null);
    if (nuevaPassword.length < 6) {
      e.preventDefault();
      setClientError('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (nuevaPassword !== confirmarPassword) {
      e.preventDefault();
      setClientError('Las contraseñas ingresadas no coinciden.');
    }
  };

  return (
    <div className="w-full">
      {errorActivo && (
        <div
          role="alert"
          aria-live="assertive"
          className="mb-5 flex items-start gap-3 rounded-lg border border-red-300 border-l-4 border-l-[#C8102E] bg-red-50/95 p-3.5 text-red-900 shadow-xs"
        >
          <AlertCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-[#C8102E]"
            strokeWidth={2.2}
          />
          <div className="flex-1 text-sm leading-snug">
            <p className="font-bold text-red-950">Atención</p>
            <p className="mt-0.5 text-red-800">{errorActivo}</p>
          </div>
        </div>
      )}

      <div className="mb-5 flex items-center justify-between gap-2 rounded-xl border-2 border-slate-200 bg-slate-50 px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <ShieldCheck
              className="h-4 w-4 shrink-0 text-[#C8102E]"
              strokeWidth={2.3}
            />
            <span className="truncate text-sm font-extrabold text-slate-900">
              {nombreCompleto}
            </span>
            <span
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-black uppercase ${
                ROL_BADGE_STYLES[rol] ??
                'border-slate-300 bg-slate-100 text-slate-800'
              }`}
            >
              {rol}
            </span>
          </div>
          <p className="mt-0.5 font-mono text-xs font-semibold text-slate-500">
            @{username}
          </p>
        </div>

        <button
          type="button"
          disabled={isPending || isLoggingOut}
          onClick={() => startLogout(() => logoutAction())}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Salir</span>
        </button>
      </div>

      <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-300 border-l-4 border-l-[#FFCD00] bg-amber-50 p-3.5 text-xs leading-relaxed font-semibold text-amber-950">
        <KeyRound
          className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
          strokeWidth={2.3}
        />
        <span>
          Administración solicitó que actualices tu contraseña antes de ingresar
          al sistema. Elige una nueva clave de al menos 6 caracteres.
        </span>
      </div>

      <form
        action={formAction}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <div>
          <label
            htmlFor="nueva_password"
            className="mb-1.5 flex items-center justify-between text-sm font-bold text-slate-800"
          >
            <span>Nueva Contraseña</span>
            <span className="font-mono text-[11px] font-semibold uppercase text-slate-400">
              MÍN. 6 CARACTERES
            </span>
          </label>
          <div className="group relative flex items-center">
            <span className="pointer-events-none absolute left-3.5 flex items-center text-slate-500 transition-colors group-focus-within:text-[#C8102E]">
              <Lock className="h-5 w-5" strokeWidth={2} />
            </span>
            <input
              id="nueva_password"
              name="nueva_password"
              type={showNueva ? 'text' : 'password'}
              autoComplete="new-password"
              autoFocus
              minLength={6}
              required
              readOnly={isPending}
              value={nuevaPassword}
              onChange={(e) => {
                setNuevaPassword(e.target.value);
                if (clientError) setClientError(null);
              }}
              placeholder="Mínimo 6 caracteres"
              className="min-h-[50px] w-full rounded-lg border-2 border-slate-200 bg-slate-50/60 pr-13 pl-11 text-base font-medium text-slate-900 shadow-inner transition-all placeholder:font-normal placeholder:text-slate-400 focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none read-only:cursor-not-allowed read-only:bg-slate-100"
            />
            <button
              type="button"
              onClick={() => setShowNueva((prev) => !prev)}
              disabled={isPending}
              aria-label={
                showNueva ? 'Ocultar contraseña' : 'Mostrar contraseña'
              }
              className="touch-manipulation absolute right-0.5 flex h-[46px] min-h-[44px] w-[46px] min-w-[44px] items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
            >
              {showNueva ? (
                <EyeOff className="h-5 w-5" strokeWidth={2} />
              ) : (
                <Eye className="h-5 w-5" strokeWidth={2} />
              )}
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor="confirmar_password"
            className="mb-1.5 block text-sm font-bold text-slate-800"
          >
            Confirmar Nueva Contraseña
          </label>
          <div className="group relative flex items-center">
            <span className="pointer-events-none absolute left-3.5 flex items-center text-slate-500 transition-colors group-focus-within:text-[#C8102E]">
              <Lock className="h-5 w-5" strokeWidth={2} />
            </span>
            <input
              id="confirmar_password"
              name="confirmar_password"
              type={showConfirmar ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={6}
              required
              readOnly={isPending}
              value={confirmarPassword}
              onChange={(e) => {
                setConfirmarPassword(e.target.value);
                if (clientError) setClientError(null);
              }}
              placeholder="Repite la nueva contraseña"
              className="min-h-[50px] w-full rounded-lg border-2 border-slate-200 bg-slate-50/60 pr-13 pl-11 text-base font-medium text-slate-900 shadow-inner transition-all placeholder:font-normal placeholder:text-slate-400 focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none read-only:cursor-not-allowed read-only:bg-slate-100"
            />
            <button
              type="button"
              onClick={() => setShowConfirmar((prev) => !prev)}
              disabled={isPending}
              aria-label={
                showConfirmar ? 'Ocultar confirmación' : 'Mostrar confirmación'
              }
              className="touch-manipulation absolute right-0.5 flex h-[46px] min-h-[44px] w-[46px] min-w-[44px] items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
            >
              {showConfirmar ? (
                <EyeOff className="h-5 w-5" strokeWidth={2} />
              ) : (
                <Eye className="h-5 w-5" strokeWidth={2} />
              )}
            </button>
          </div>
        </div>

        <div className="pt-1">
          <button
            type="submit"
            disabled={isPending}
            className="touch-manipulation group relative flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-lg border-b-4 border-red-950 bg-gradient-to-b from-[#D91636] to-[#B00D27] px-5 py-3 text-base font-extrabold tracking-wide text-white shadow-md transition-all hover:from-[#C8102E] hover:to-[#990B21] active:translate-y-[2px] active:border-b-2 focus:ring-4 focus:ring-[#FFCD00]/50 focus:outline-none disabled:cursor-not-allowed disabled:opacity-75"
          >
            {isPending ? (
              <>
                <Loader2
                  className="h-5 w-5 animate-spin text-[#FFCD00]"
                  strokeWidth={2.5}
                />
                <span>Actualizando contraseña...</span>
              </>
            ) : (
              <>
                <span>Guardar Contraseña y Continuar</span>
                <span className="flex h-6 w-6 items-center justify-center rounded bg-[#FFCD00] text-slate-950 transition-transform group-hover:translate-x-0.5">
                  <ArrowRight className="h-4 w-4" strokeWidth={2.5} />
                </span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
