'use client';

import React, { useState } from 'react';
import { AlertTriangle, Ban, ShieldAlert, X } from 'lucide-react';
import { anularPedidoPendienteDespachoAction } from '@/actions/despacho.actions';

export interface PedidoParaAnularPendiente {
  id_pedido: number;
  clienteNombre: string;
  totalKilosEstimados: number;
}

export interface ModalAnularPedidoPendienteProps {
  pedido: PedidoParaAnularPendiente | null;
  onClose: () => void;
  onAnulado: (idPedido: number, motivo: string) => void;
}

const MOTIVOS_SUGERIDOS = [
  'Cliente canceló el pedido',
  'Preventa duplicada',
  'Falta de mercadería en cámara',
];

export const ModalAnularPedidoPendiente: React.FC<
  ModalAnularPedidoPendienteProps
> = ({ pedido, onClose, onAnulado }) => {
  const [motivo, setMotivo] = useState('');
  const [confirmadoCheck, setConfirmadoCheck] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!pedido) return null;

  const motivoValido = motivo.trim().length >= 5 && confirmadoCheck;

  const handleConfirmar = async () => {
    if (!motivoValido || enviando) return;
    setEnviando(true);
    setErrorMsg(null);

    try {
      const res = await anularPedidoPendienteDespachoAction({
        id_pedido: pedido.id_pedido,
        motivo: motivo.trim(),
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      onAnulado(pedido.id_pedido, motivo.trim());
    } catch {
      setErrorMsg(
        'No se pudo anular el pedido. Verifica tu conexión e intenta nuevamente.'
      );
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-anular-pendiente-titulo"
      onClick={() => !enviando && onClose()}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-t-2xl border-2 border-[#C8102E] bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-2 w-full bg-[#C8102E]" />

        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-red-50/70 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C8102E] text-white">
              <Ban className="h-5 w-5" strokeWidth={2.4} />
            </div>
            <div>
              <span className="font-mono text-[11px] font-black uppercase tracking-wider text-[#C8102E]">
                ANULACIÓN DE PREVENTA PENDIENTE
              </span>
              <h3
                id="modal-anular-pendiente-titulo"
                className="text-lg font-black text-slate-900"
              >
                Anular Pedido #PED-{pedido.id_pedido}
              </h3>
            </div>
          </div>

          <button
            type="button"
            disabled={enviando}
            onClick={onClose}
            aria-label="Cerrar modal de anulación"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border-2 border-[#C8102E] bg-red-50 p-3 text-xs font-bold text-red-950"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#C8102E]" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            <p className="font-black text-slate-900">{pedido.clienteNombre}</p>
            <p className="mt-1">
              Comprometido a liberar:{' '}
              <strong className="font-mono text-slate-950">
                {pedido.totalKilosEstimados.toFixed(3)} kg
              </strong>
              . No modifica el stock físico de cámara porque aún no fue
              despachado.
            </p>
          </div>

          <div>
            <label
              htmlFor="motivo-anulacion-despacho"
              className="mb-1.5 flex items-center justify-between text-xs font-black uppercase tracking-wide text-slate-800"
            >
              <span>
                Motivo de cancelación <span className="text-[#C8102E]">*</span>
              </span>
              <span className="font-mono text-[10px] font-bold text-slate-500">
                Mín. 5 caracteres
              </span>
            </label>
            <textarea
              id="motivo-anulacion-despacho"
              autoFocus
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ej. Cliente llamó para cancelar el pedido..."
              className="min-h-[92px] w-full rounded-xl border-2 border-slate-300 bg-white p-3 text-sm font-medium text-slate-900 focus:border-[#C8102E] focus:outline-none focus:ring-4 focus:ring-[#FFCD00]/30"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {MOTIVOS_SUGERIDOS.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => setMotivo(sug)}
                  className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
                >
                  + {sug}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              Quedará constancia de tu usuario y motivo en el historial del
              pedido. Una vez anulado, no podrá despacharse.
            </span>
          </div>

          <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-red-200 bg-red-50/60 p-3 text-xs font-extrabold text-slate-900">
            <input
              type="checkbox"
              checked={confirmadoCheck}
              onChange={(e) => setConfirmadoCheck(e.target.checked)}
              className="h-5 w-5 rounded border-red-400 text-[#C8102E] focus:ring-[#FFCD00]"
            />
            <span>
              Sí, estoy seguro de anular el pedido{' '}
              <strong>#PED-{pedido.id_pedido}</strong> ({pedido.clienteNombre}).
            </span>
          </label>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={enviando}
              onClick={onClose}
              className="min-h-[48px] rounded-xl border-2 border-slate-200 bg-white px-4 text-xs font-extrabold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Volver
            </button>
            <button
              type="button"
              disabled={!motivoValido || enviando}
              onClick={handleConfirmar}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-b-4 border-red-950 bg-[#C8102E] px-5 text-xs font-black uppercase text-white shadow transition hover:bg-[#a60d26] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Ban className="h-4 w-4 text-[#FFCD00]" strokeWidth={2.3} />
              <span>{enviando ? 'Anulando...' : 'Confirmar Anulación'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ModalAnularPedidoPendiente;
