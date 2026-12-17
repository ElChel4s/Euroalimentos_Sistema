'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  FileText,
  Gift,
  Loader2,
  MapPin,
  Phone,
  QrCode,
  Scale,
  Search,
  Truck,
  User,
  X,
} from 'lucide-react';
import {
  registrarEntregaRepartidor,
  type PedidoRepartoItem,
} from '@/actions/repartidor.actions';
import {
  CharcuteriePatternBg,
  PlantCardHeaderStrip,
} from '@/components/forms/PreventaBrandDecor';
import {
  formatearAjusteRedondeoBs,
  redondearComercialBs,
} from '@/lib/moneda';
import type {
  EstadoCobro,
  ModalidadVenta,
  RolUsuarioEnum,
} from '@/types/database.types';

export interface PerfilRepartidorResumen {
  id_usuario: number;
  nombre_completo: string;
  rol: RolUsuarioEnum;
  placa_vehiculo: string | null;
  zona_ruta_habitual: string | null;
  puede_editar_monto_cobrado: boolean;
}

export interface RepartidorRutaClientProps {
  pedidosIniciales: PedidoRepartoItem[];
  perfilRepartidor: PerfilRepartidorResumen;
}

type FiltroRuta = 'TODOS' | 'PENDIENTES' | 'COBRADOS';
type EstadoCobroActivo = Exclude<EstadoCobro, 'PENDIENTE'>;

const CHIPS_OBSERVACION_ENTREGA = [
  'Entrega conforme',
  'Faltó gramaje en repeso de mercado',
  'Pagará por QR más tarde',
  'Cliente abonó parcial en efectivo',
] as const;

const TIMEZONE_BOLIVIA = 'America/La_Paz';

function obtenerFechaBoliviaIso(isoTimestamp?: string | null): string {
  const fecha = isoTimestamp ? new Date(isoTimestamp) : new Date();
  if (Number.isNaN(fecha.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE_BOLIVIA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(fecha);
  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  return year && month && day ? `${year}-${month}-${day}` : '';
}

function formatBs(valor: number): string {
  return `Bs. ${valor.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatKg(valor: number): string {
  return `${valor.toFixed(3)} kg`;
}

function formatNota(nro: number | null, idPedido: number): string {
  if (nro !== null && nro !== undefined && nro > 0) {
    return `N° ${String(nro).padStart(6, '0')}`;
  }
  return `#PED-${String(idPedido).padStart(3, '0')}`;
}

function getBadgeEstadoCobro(estado: EstadoCobro): {
  label: string;
  classes: string;
} {
  switch (estado) {
    case 'EFECTIVO':
      return {
        label: 'EFECTIVO',
        classes: 'border-emerald-300 bg-emerald-100 text-emerald-950',
      };
    case 'QR':
      return {
        label: 'QR',
        classes: 'border-sky-300 bg-sky-100 text-sky-950',
      };
    case 'POR_COBRAR':
      return {
        label: 'POR COBRAR',
        classes: 'border-amber-300 bg-amber-100 text-amber-950',
      };
    default:
      return {
        label: 'PENDIENTE',
        classes: 'border-slate-300 bg-slate-100 text-slate-800',
      };
  }
}

export function RepartidorRutaClient({
  pedidosIniciales,
  perfilRepartidor,
}: RepartidorRutaClientProps) {
  const router = useRouter();
  const [pedidoOverrides, setPedidoOverrides] = useState<{
    base: PedidoRepartoItem[];
    byId: Record<number, PedidoRepartoItem>;
  }>({ base: pedidosIniciales, byId: {} });

  const pedidos = useMemo(() => {
    const active =
      pedidoOverrides.base === pedidosIniciales ? pedidoOverrides.byId : {};
    if (Object.keys(active).length === 0) return pedidosIniciales;
    return pedidosIniciales.map((item) => active[item.id_pedido] ?? item);
  }, [pedidosIniciales, pedidoOverrides]);
  const [filtroRuta, setFiltroRuta] = useState<FiltroRuta>('PENDIENTES');
  const [busqueda, setBusqueda] = useState<string>('');
  const [feedback, setFeedback] = useState<{
    tipo: 'ok' | 'error';
    mensaje: string;
  } | null>(null);

  // Estado del Bottom Sheet de entrega y cobro
  const [pedidoActivo, setPedidoActivo] = useState<PedidoRepartoItem | null>(
    null
  );
  const [modalidadVenta, setModalidadVenta] =
    useState<ModalidadVenta>('CONTADO');
  const [plazoCreditoDias, setPlazoCreditoDias] = useState<1 | 2 | 3>(1);
  const [estadoCobro, setEstadoCobro] =
    useState<EstadoCobroActivo>('EFECTIVO');
  const [montoInput, setMontoInput] = useState<string>('');
  const [observacionInput, setObservacionInput] = useState<string>('');
  const [errorModal, setErrorModal] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<boolean>(false);

  const metricasRuta = useMemo(() => {
    let pendientes = 0;
    let cobrados = 0;
    let totalCobradoBs = 0;

    for (const p of pedidos) {
      if (p.estado_cobro === 'EFECTIVO' || p.estado_cobro === 'QR') {
        cobrados += 1;
        totalCobradoBs += Number(p.monto_cobrado_bs ?? p.total_bs);
      } else {
        pendientes += 1;
      }
    }

    return {
      total: pedidos.length,
      pendientes,
      cobrados,
      totalCobradoBs: Number(totalCobradoBs.toFixed(2)),
    };
  }, [pedidos]);

  const resumenCobrosHoy = useMemo(() => {
    const hoyIso = obtenerFechaBoliviaIso();
    let efectivoBs = 0;
    let qrBs = 0;
    let porCobrarCreditoBs = 0;

    for (const p of pedidos) {
      const fechaRef = p.fecha_entrega ?? p.fecha_despacho ?? p.fecha_preventa;
      if (!hoyIso || obtenerFechaBoliviaIso(fechaRef) !== hoyIso) continue;

      const montoCobrado = Number(p.monto_cobrado_bs ?? 0);

      if (p.estado_cobro === 'EFECTIVO') {
        const cobradoEfectivo =
          p.monto_cobrado_bs !== null ? montoCobrado : p.total_bs;
        efectivoBs += cobradoEfectivo;
        if (p.modalidad_venta === 'CREDITO') {
          const saldo = p.total_bs - cobradoEfectivo;
          if (saldo > 0.009) porCobrarCreditoBs += saldo;
        }
      } else if (p.estado_cobro === 'QR') {
        const cobradoQr =
          p.monto_cobrado_bs !== null ? montoCobrado : p.total_bs;
        qrBs += cobradoQr;
        if (p.modalidad_venta === 'CREDITO') {
          const saldo = p.total_bs - cobradoQr;
          if (saldo > 0.009) porCobrarCreditoBs += saldo;
        }
      } else if (
        p.estado_cobro === 'POR_COBRAR' ||
        p.modalidad_venta === 'CREDITO'
      ) {
        const saldo =
          p.monto_cobrado_bs !== null
            ? Math.max(0, p.total_bs - montoCobrado)
            : p.total_bs;
        porCobrarCreditoBs += saldo;
      }
    }

    return {
      efectivoBs: Number(efectivoBs.toFixed(2)),
      qrBs: Number(qrBs.toFixed(2)),
      porCobrarCreditoBs: Number(porCobrarCreditoBs.toFixed(2)),
    };
  }, [pedidos]);

  const pedidosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return pedidos.filter((p) => {
      const esCobrado =
        p.estado_cobro === 'EFECTIVO' || p.estado_cobro === 'QR';
      if (filtroRuta === 'PENDIENTES' && esCobrado) return false;
      if (filtroRuta === 'COBRADOS' && !esCobrado) return false;

      if (!q) return true;
      const notaTxt = formatNota(p.nro_nota_venta, p.id_pedido).toLowerCase();
      return (
        notaTxt.includes(q) ||
        String(p.id_pedido).includes(q) ||
        p.cliente.nombre_comercial.toLowerCase().includes(q) ||
        p.cliente.codigo_cliente_sac.toLowerCase().includes(q) ||
        p.cliente.zona.toLowerCase().includes(q) ||
        (p.cliente.localidad ?? '').toLowerCase().includes(q)
      );
    });
  }, [pedidos, filtroRuta, busqueda]);

  const resumenRedondeoActivo = useMemo(() => {
    if (!pedidoActivo) return null;
    return redondearComercialBs(pedidoActivo.total_bs);
  }, [pedidoActivo]);

  const abrirSheetEntrega = (pedido: PedidoRepartoItem) => {
    setPedidoActivo(pedido);
    const modInicial: ModalidadVenta =
      pedido.modalidad_venta === 'CREDITO' ? 'CREDITO' : 'CONTADO';
    setModalidadVenta(modInicial);

    const plazoRaw = pedido.plazo_credito_dias;
    setPlazoCreditoDias(plazoRaw === 2 ? 2 : plazoRaw === 3 ? 3 : 1);

    const cobroInicial: EstadoCobroActivo =
      pedido.estado_cobro === 'QR'
        ? 'QR'
        : pedido.estado_cobro === 'POR_COBRAR'
          ? 'POR_COBRAR'
          : 'EFECTIVO';
    setEstadoCobro(cobroInicial);

    const { totalRedondeado } = redondearComercialBs(pedido.total_bs);
    const montoInicial =
      pedido.monto_cobrado_bs !== null && pedido.monto_cobrado_bs !== undefined
        ? pedido.monto_cobrado_bs
        : totalRedondeado;
    setMontoInput(montoInicial.toFixed(2));
    setObservacionInput(pedido.observacion_entrega ?? '');
    setErrorModal(null);
  };

  const montoNumerico = useMemo(() => {
    const clean = montoInput.replace(',', '.').trim();
    if (!clean) return 0;
    const parsed = Number.parseFloat(clean);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }, [montoInput]);

  const diferenciaDestinoBs = useMemo(() => {
    if (!resumenRedondeoActivo) return 0;
    const diff = Number(
      (resumenRedondeoActivo.totalRedondeado - montoNumerico).toFixed(2)
    );
    return diff > 0.009 ? diff : 0;
  }, [resumenRedondeoActivo, montoNumerico]);

  const handleConfirmarEntrega = async () => {
    if (!pedidoActivo || !resumenRedondeoActivo || guardando) return;
    setErrorModal(null);

    const clean = montoInput.replace(',', '.').trim();
    const parsedMonto = clean === '' ? 0 : Number.parseFloat(clean);
    if (!Number.isFinite(parsedMonto) || parsedMonto < 0) {
      setErrorModal('Ingrese un monto cobrado válido mayor o igual a 0.00 Bs.');
      return;
    }

    const montoFinal = perfilRepartidor.puede_editar_monto_cobrado
      ? Number(parsedMonto.toFixed(2))
      : resumenRedondeoActivo.totalRedondeado;

    setGuardando(true);
    try {
      const res = await registrarEntregaRepartidor({
        id_pedido: pedidoActivo.id_pedido,
        modalidad_venta: modalidadVenta,
        plazo_credito_dias: modalidadVenta === 'CREDITO' ? plazoCreditoDias : 0,
        estado_cobro: estadoCobro,
        monto_cobrado_bs: montoFinal,
        observacion_entrega: observacionInput.trim(),
      });

      if (!res.ok) {
        setErrorModal(res.error);
        return;
      }

      const actualizado: PedidoRepartoItem = {
        ...pedidoActivo,
        id_repartidor: res.data.id_repartidor,
        repartidor_nombre: res.data.repartidor_nombre,
        modalidad_venta: res.data.modalidad_venta,
        plazo_credito_dias: res.data.plazo_credito_dias,
        estado_cobro: res.data.estado_cobro,
        monto_cobrado_bs: res.data.monto_cobrado_bs,
        observacion_entrega: res.data.observacion_entrega,
        fecha_entrega: res.data.fecha_entrega,
      };

      setPedidoOverrides((prev) => ({
        base: pedidosIniciales,
        byId: {
          ...(prev.base === pedidosIniciales ? prev.byId : {}),
          [res.data.id_pedido]: actualizado,
        },
      }));

      setFeedback({
        tipo: 'ok',
        mensaje: `${formatNota(
          pedidoActivo.nro_nota_venta,
          pedidoActivo.id_pedido
        )} (${pedidoActivo.cliente.nombre_comercial}) registrada: ${
          res.data.estado_cobro
        } · ${formatBs(res.data.monto_cobrado_bs)}`,
      });
      setPedidoActivo(null);
      router.refresh();
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
            ? err
            : '';
      const esDeployDesactualizado =
        /failed to find server action/i.test(errMsg) ||
        /\b404\b/.test(errMsg) ||
        /server action.*not found/i.test(errMsg);

      if (esDeployDesactualizado) {
        setErrorModal('El sistema se actualizó. Recargando...');
        window.location.reload();
        return;
      }

      setErrorModal(
        errMsg.trim()
          ? `No se pudo confirmar la entrega: ${errMsg}`
          : 'No se pudo conectar con el servidor. Intente nuevamente.'
      );
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section
      aria-label="Ruta de Reparto y Cobros"
      className="mx-auto w-full max-w-2xl space-y-3.5 pb-10 text-slate-900"
    >
      {/* ====================================================================
          1. CABECERA MÓVIL COMPACTA + KPIS DE RUTA
         ==================================================================== */}
      <div className="relative overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-xs">
        <PlantCardHeaderStrip />
        <div className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-black tracking-tight text-slate-900">
                  Ruta y Cobros
                </h1>
                {perfilRepartidor.placa_vehiculo && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-extrabold text-slate-800">
                    <Truck className="h-3.5 w-3.5 text-[#C8102E]" />
                    {perfilRepartidor.placa_vehiculo}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs font-semibold text-slate-500">
                {perfilRepartidor.nombre_completo}
                {perfilRepartidor.zona_ruta_habitual
                  ? ` • ${perfilRepartidor.zona_ruta_habitual}`
                  : ''}
              </p>
            </div>

            <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-extrabold tabular-nums text-emerald-900">
              {metricasRuta.total} notas
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5">
              <span className="block text-[10px] font-black uppercase tracking-wider text-amber-800">
                Pendientes
              </span>
              <span className="mt-0.5 block font-mono text-lg font-black tabular-nums text-slate-950">
                {metricasRuta.pendientes}
              </span>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
              <span className="block text-[10px] font-black uppercase tracking-wider text-emerald-800">
                Cobrados
              </span>
              <span className="mt-0.5 block font-mono text-lg font-black tabular-nums text-emerald-900">
                {metricasRuta.cobrados}
              </span>
            </div>

            <div className="rounded-xl border border-[#FFCD00]/70 bg-[#FFCD00]/20 p-2.5">
              <span className="block text-[10px] font-black uppercase tracking-wider text-[#9E0B22]">
                Cobrado
              </span>
              <span className="mt-0.5 block truncate font-mono text-sm font-black tabular-nums text-slate-950 sm:text-base">
                {formatBs(metricasRuta.totalCobradoBs)}
              </span>
            </div>
          </div>

          {/* Desglose en Tiempo Real: Resumen de Cobros en Ruta (Hoy) */}
          <div
            aria-label="Resumen de Cobros en Ruta (Hoy)"
            className="rounded-xl border border-slate-200 bg-slate-50/90 p-2.5"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-700">
                Resumen de Cobros en Ruta (Hoy)
              </span>
              <span className="font-mono text-[10px] font-bold text-slate-500">
                Tiempo real
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-emerald-200 bg-white px-2.5 py-2">
                <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wide text-emerald-800">
                  <Banknote className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span className="truncate">Efectivo</span>
                </div>
                <span className="mt-0.5 block truncate font-mono text-xs font-black tabular-nums text-slate-950 sm:text-sm">
                  {formatBs(resumenCobrosHoy.efectivoBs)}
                </span>
              </div>

              <div className="rounded-lg border border-sky-200 bg-white px-2.5 py-2">
                <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wide text-sky-800">
                  <QrCode className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                  <span className="truncate">QR</span>
                </div>
                <span className="mt-0.5 block truncate font-mono text-xs font-black tabular-nums text-slate-950 sm:text-sm">
                  {formatBs(resumenCobrosHoy.qrBs)}
                </span>
              </div>

              <div className="rounded-lg border border-amber-300 bg-white px-2.5 py-2">
                <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wide text-[#9E0B22]">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-[#C8102E]" />
                  <span className="truncate">Por Cobrar</span>
                </div>
                <span className="mt-0.5 block truncate font-mono text-xs font-black tabular-nums text-[#9E0B22] sm:text-sm">
                  {formatBs(resumenCobrosHoy.porCobrarCreditoBs)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ====================================================================
          2. FILTROS RÁPIDOS TÁCTILES + BUSCADOR
         ==================================================================== */}
      <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-3 shadow-xs">
        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1">
          {(
            [
              {
                id: 'PENDIENTES',
                label: 'Pendientes de cobro',
                count: metricasRuta.pendientes,
              },
              {
                id: 'COBRADOS',
                label: 'Cobrados',
                count: metricasRuta.cobrados,
              },
              { id: 'TODOS', label: 'Todos', count: metricasRuta.total },
            ] as const
          ).map((tab) => {
            const activo = filtroRuta === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFiltroRuta(tab.id)}
                className={`touch-manipulation flex min-h-[48px] flex-col items-center justify-center rounded-lg px-2 py-1.5 text-center transition ${
                  activo
                    ? 'border-b-2 border-[#FFCD00] bg-[#C8102E] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <span className="text-[11px] font-extrabold leading-tight">
                  {tab.label}
                </span>
                <span
                  className={`mt-0.5 rounded px-1.5 font-mono text-[10px] font-black tabular-nums ${
                    activo
                      ? 'bg-red-950/60 text-[#FFCD00]'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar N° Nota, cliente o zona..."
            className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/70 pr-10 pl-10 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
          />
          {busqueda && (
            <button
              type="button"
              onClick={() => setBusqueda('')}
              aria-label="Limpiar búsqueda"
              className="absolute top-1/2 right-2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-xl border-2 px-3.5 py-3 text-xs font-bold shadow-xs ${
            feedback.tipo === 'ok'
              ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
              : 'border-[#C8102E] bg-red-50 text-red-950'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{feedback.mensaje}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="shrink-0 p-1 text-slate-500"
            aria-label="Cerrar notificación"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ====================================================================
          3. TARJETAS DE NOTAS DESPACHADAS (CERO TABLAS HORIZONTALES)
         ==================================================================== */}
      {pedidosFiltrados.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center">
          <Truck className="mx-auto h-10 w-10 text-slate-400" />
          <p className="mt-2 text-base font-black text-slate-800">
            No hay notas en esta vista
          </p>
          <p className="mt-1 text-xs font-medium text-slate-500">
            Cambia el filtro superior o busca otra nota despachada.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {pedidosFiltrados.map((pedido) => {
            const badgeCobro = getBadgeEstadoCobro(pedido.estado_cobro);
            const yaRegistrado = pedido.fecha_entrega !== null;
            const redondeoNota = redondearComercialBs(pedido.total_bs);
            const hayDiferencia =
              pedido.monto_cobrado_bs !== null &&
              pedido.monto_cobrado_bs < redondeoNota.totalRedondeado - 0.009;

            return (
              <article
                key={pedido.id_pedido}
                onClick={() => abrirSheetEntrega(pedido)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    abrirSheetEntrega(pedido);
                  }
                }}
                className="touch-manipulation relative cursor-pointer overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-sm transition active:scale-[0.99] active:border-[#C8102E]"
              >
                <div className="flex h-1 w-full">
                  <div className="w-2/3 bg-[#C8102E]" />
                  <div className="w-1/3 bg-[#FFCD00]" />
                </div>

                <div className="space-y-3 p-4">
                  {/* Encabezado Nota + Estado Cobro */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-sm font-black tracking-tight text-[#FFCD00] tabular-nums">
                        {formatNota(pedido.nro_nota_venta, pedido.id_pedido)}
                      </span>
                      {pedido.modalidad_venta && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-black ${
                            pedido.modalidad_venta === 'CREDITO'
                              ? 'border-amber-300 bg-amber-100 text-amber-950'
                              : 'border-emerald-300 bg-emerald-100 text-emerald-950'
                          }`}
                        >
                          {pedido.modalidad_venta === 'CREDITO'
                            ? `CRÉDITO ${pedido.plazo_credito_dias}d`
                            : 'CONTADO'}
                        </span>
                      )}
                    </div>

                    <span
                      className={`inline-flex items-center rounded-lg border px-2.5 py-1 font-mono text-[11px] font-black tracking-wide ${badgeCobro.classes}`}
                    >
                      {badgeCobro.label}
                    </span>
                  </div>

                  {/* Cliente y Zona */}
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-800">
                        {pedido.cliente.codigo_cliente_sac}
                      </span>
                      <h2 className="text-base font-black leading-snug text-slate-950">
                        {pedido.cliente.nombre_comercial}
                      </h2>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#C8102E]" />
                        {pedido.cliente.zona}
                        {pedido.cliente.localidad
                          ? ` · ${pedido.cliente.localidad}`
                          : ''}
                      </span>
                      {pedido.cliente.telefono && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Phone className="h-3 w-3 text-slate-400" />
                          {pedido.cliente.telefono}
                        </span>
                      )}
                    </div>

                    {pedido.cliente.direccion && (
                      <p className="mt-0.5 text-xs font-medium text-slate-500">
                        Dir.: {pedido.cliente.direccion}
                      </p>
                    )}

                    {pedido.registrado_por_nombre && (
                      <p className="mt-1 inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                        <User className="h-3 w-3 text-slate-500" />
                        Registrado por: {pedido.registrado_por_nombre}
                      </p>
                    )}
                  </div>

                  {/* Detalle de Productos con Kilos Reales */}
                  <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/90 p-3">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-500">
                      <span>Detalle Entregado (Kilos Reales)</span>
                      <span className="font-mono tabular-nums">
                        {formatKg(pedido.total_kilos_entregados)}
                      </span>
                    </div>

                    <ul className="divide-y divide-slate-200/80">
                      {pedido.detalles.map((det) => {
                        const esUnidad =
                          String(det.unidad_medida ?? 'KILO').toUpperCase() ===
                          'UNIDAD';
                        const cantUnids =
                          esUnidad && det.peso_unidad_kilos > 0
                            ? Math.round(det.kilos_reales / det.peso_unidad_kilos)
                            : 0;

                        return (
                          <li
                            key={det.id_detalle}
                            className="flex items-start justify-between gap-2 py-1.5 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900">
                                {det.nombre_producto}
                                {det.es_cortesia && (
                                  <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-[#FFCD00] px-1.5 py-0.5 font-mono text-[10px] font-black text-slate-950">
                                    <Gift className="h-3 w-3 text-[#C8102E]" />
                                    CORTESÍA
                                  </span>
                                )}
                              </p>
                              <p className="font-mono text-[11px] text-slate-500">
                                {det.codigo_sku} · {det.formato}
                              </p>
                            </div>

                            <div className="shrink-0 text-right font-mono tabular-nums">
                              <span className="font-black text-slate-900">
                                {formatKg(det.kilos_reales)}
                              </span>
                              {esUnidad && (
                                <span className="block text-[10px] font-bold text-purple-800">
                                  {cantUnids} unid.
                                </span>
                              )}
                              <span className="block text-[11px] font-bold text-slate-600">
                                {det.es_cortesia
                                  ? '0.00 Bs'
                                  : formatBs(det.subtotal_bs)}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {(pedido.observacion_preventa || pedido.observaciones) && (
                    <div className="flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                      <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                      <p className="font-medium">
                        <strong>Nota preventa:</strong>{' '}
                        {pedido.observacion_preventa || pedido.observaciones}
                      </p>
                    </div>
                  )}

                  {pedido.observacion_entrega && (
                    <div className="flex items-start gap-1.5 rounded-xl border border-sky-200 bg-sky-50/80 px-3 py-2 text-xs text-sky-950">
                      <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-700" />
                      <p className="font-medium">
                        <strong>Obs. entrega:</strong>{' '}
                        {pedido.observacion_entrega}
                      </p>
                    </div>
                  )}

                  {/* Pie de Tarjeta: Total Nota + Botón Táctil */}
                  <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-2">
                    <div>
                      <span className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                        Total a Cobrar
                      </span>
                      <span className="font-mono text-xl font-black tabular-nums text-slate-950">
                        {formatBs(redondeoNota.totalRedondeado)}
                      </span>
                      {redondeoNota.ajusteRedondeo !== 0 && (
                        <span className="block font-mono text-[10px] font-bold tabular-nums text-slate-500">
                          Exacto: {formatBs(redondeoNota.subtotalExacto)}{' '}
                          (Redondeo:{' '}
                          {formatearAjusteRedondeoBs(
                            redondeoNota.ajusteRedondeo
                          )}
                          )
                        </span>
                      )}
                      {yaRegistrado && pedido.monto_cobrado_bs !== null && (
                        <span
                          className={`block font-mono text-xs font-extrabold tabular-nums ${
                            hayDiferencia ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          Cobrado: {formatBs(pedido.monto_cobrado_bs)}
                        </span>
                      )}
                    </div>

                    <span className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border-b-4 border-red-950 bg-gradient-to-b from-[#C8102E] to-[#9E0B22] px-4 text-xs font-black uppercase tracking-wide text-white shadow-sm">
                      <span>
                        {yaRegistrado ? 'Actualizar Cobro' : 'Cobrar / Entregar'}
                      </span>
                      <ChevronRight className="h-4 w-4 text-[#FFCD00]" />
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ====================================================================
          4. BOTTOM SHEET MÓVIL DE ENTREGA Y COBRO
         ==================================================================== */}
      {pedidoActivo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sheet-cobro-titulo"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => !guardando && setPedidoActivo(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border-2 border-slate-200 bg-white shadow-2xl sm:rounded-2xl"
          >
            <CharcuteriePatternBg variant="card" idSuffix="sheet-cobro" />
            <PlantCardHeaderStrip />

            {/* Header del Bottom Sheet */}
            <div className="relative z-10 flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-black text-[#FFCD00]">
                    {formatNota(
                      pedidoActivo.nro_nota_venta,
                      pedidoActivo.id_pedido
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-slate-600">
                    <Scale className="h-3.5 w-3.5 text-[#C8102E]" />
                    {formatKg(pedidoActivo.total_kilos_entregados)}
                  </span>
                </div>
                <h2
                  id="sheet-cobro-titulo"
                  className="mt-1 truncate text-base font-black text-slate-950"
                >
                  {pedidoActivo.cliente.nombre_comercial}
                </h2>
                {resumenRedondeoActivo && (
                  <div className="mt-2 space-y-0.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2 text-slate-600">
                      <span className="font-semibold">
                        Subtotal exacto (Bs.):
                      </span>
                      <span className="font-mono font-bold tabular-nums text-slate-800">
                        {formatBs(resumenRedondeoActivo.subtotalExacto)}
                      </span>
                    </div>
                    {resumenRedondeoActivo.ajusteRedondeo !== 0 && (
                      <div className="flex items-center justify-between gap-2 text-slate-600">
                        <span className="font-semibold">Redondeo (Bs.):</span>
                        <span className="font-mono font-bold tabular-nums text-slate-800">
                          {formatearAjusteRedondeoBs(
                            resumenRedondeoActivo.ajusteRedondeo
                          )}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-1 text-slate-950">
                      <span className="font-black uppercase">
                        Total a Cobrar (Bs.):
                      </span>
                      <strong className="font-mono text-sm font-black tabular-nums text-[#C8102E]">
                        {formatBs(resumenRedondeoActivo.totalRedondeado)}
                      </strong>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={guardando}
                onClick={() => setPedidoActivo(null)}
                aria-label="Cerrar panel de cobro"
                className="touch-manipulation flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Contenido desplazable */}
            <div className="relative z-10 flex-1 space-y-4 overflow-y-auto p-4 pb-6">
              {errorModal && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border-2 border-[#C8102E] bg-red-50 p-3 text-xs font-bold text-red-950"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#C8102E]" />
                  <span>{errorModal}</span>
                </div>
              )}

              {/* 1. Modalidad de Venta (CONTADO vs CREDITO máx 3 días) */}
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5">
                <span className="block text-xs font-black uppercase tracking-wider text-slate-700">
                  1. Modalidad de Venta
                </span>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModalidadVenta('CONTADO')}
                    className={`touch-manipulation flex min-h-[54px] items-center justify-center gap-2 rounded-xl border-2 px-3 text-sm font-black uppercase transition ${
                      modalidadVenta === 'CONTADO'
                        ? 'border-slate-950 bg-slate-900 text-[#FFCD00] shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Banknote className="h-5 w-5 shrink-0" />
                    <span>CONTADO</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setModalidadVenta('CREDITO')}
                    className={`touch-manipulation flex min-h-[54px] items-center justify-center gap-2 rounded-xl border-2 px-3 text-sm font-black uppercase transition ${
                      modalidadVenta === 'CREDITO'
                        ? 'border-[#C8102E] bg-[#C8102E] text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <CreditCard className="h-5 w-5 shrink-0" />
                    <span>CRÉDITO</span>
                  </button>
                </div>

                {modalidadVenta === 'CREDITO' && (
                  <div className="space-y-2 border-t border-slate-200 pt-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700">
                      <Clock className="h-4 w-4 text-[#C8102E]" />
                      <span>Plazo máximo autorizado (1 a 3 días):</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {([1, 2, 3] as const).map((dias) => (
                        <button
                          key={dias}
                          type="button"
                          onClick={() => setPlazoCreditoDias(dias)}
                          className={`touch-manipulation min-h-[48px] rounded-xl border-2 font-mono text-sm font-black transition ${
                            plazoCreditoDias === dias
                              ? 'border-slate-900 bg-[#FFCD00] text-slate-950 shadow-xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {dias} {dias === 1 ? 'día' : 'días'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Estado / Medio de Cobro */}
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5">
                <span className="block text-xs font-black uppercase tracking-wider text-slate-700">
                  2. Estado / Medio de Cobro
                </span>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setEstadoCobro('EFECTIVO')}
                    className={`touch-manipulation flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-xl border-2 px-2 py-2 text-xs font-black uppercase transition ${
                      estadoCobro === 'EFECTIVO'
                        ? 'border-emerald-700 bg-emerald-600 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Banknote className="h-5 w-5 shrink-0" />
                    <span>EFECTIVO</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEstadoCobro('QR')}
                    className={`touch-manipulation flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-xl border-2 px-2 py-2 text-xs font-black uppercase transition ${
                      estadoCobro === 'QR'
                        ? 'border-sky-700 bg-sky-600 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <QrCode className="h-5 w-5 shrink-0" />
                    <span>QR</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEstadoCobro('POR_COBRAR')}
                    className={`touch-manipulation flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-xl border-2 px-2 py-2 text-xs font-black uppercase transition ${
                      estadoCobro === 'POR_COBRAR'
                        ? 'border-amber-700 bg-amber-500 text-slate-950 shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Clock className="h-5 w-5 shrink-0" />
                    <span>POR COBRAR</span>
                  </button>
                </div>
              </div>

              {/* 3. Monto Cobrado Real (Bs.) */}
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="monto-cobrado-real"
                    className="text-xs font-black uppercase tracking-wider text-slate-700"
                  >
                    3. Monto Cobrado Real (Bs.)
                  </label>
                  <button
                    type="button"
                    disabled={!perfilRepartidor.puede_editar_monto_cobrado}
                    onClick={() =>
                      setMontoInput(
                        (
                          resumenRedondeoActivo?.totalRedondeado ??
                          pedidoActivo.total_bs
                        ).toFixed(2)
                      )
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    Total a Cobrar:{' '}
                    {(
                      resumenRedondeoActivo?.totalRedondeado ??
                      pedidoActivo.total_bs
                    ).toFixed(2)}
                  </button>
                </div>

                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 font-mono text-lg font-black text-slate-500">
                    Bs.
                  </span>
                  <input
                    id="monto-cobrado-real"
                    type="text"
                    inputMode="decimal"
                    readOnly={!perfilRepartidor.puede_editar_monto_cobrado}
                    value={montoInput}
                    onChange={(e) => {
                      const limpio = e.target.value.replace(/[^0-9.,]/g, '');
                      setMontoInput(limpio);
                    }}
                    className="min-h-[56px] w-full rounded-xl border-2 border-slate-300 bg-white pr-4 pl-14 text-right font-mono text-2xl font-black tabular-nums text-slate-950 shadow-inner focus:border-[#C8102E] focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none read-only:bg-slate-100"
                    placeholder="0.00"
                  />
                </div>

                {diferenciaDestinoBs > 0 && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-amber-400 border-l-4 border-l-amber-600 bg-amber-50 p-3 text-xs text-amber-950"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <div>
                      <p className="font-black">
                        Diferencia / Descuento en destino:{' '}
                        <span className="font-mono">
                          {diferenciaDestinoBs.toFixed(2)} Bs
                        </span>
                      </p>
                      <p className="mt-0.5 font-medium text-amber-800">
                        El monto cobrado es menor al total redondeado de la nota (
                        {formatBs(
                          resumenRedondeoActivo?.totalRedondeado ??
                            pedidoActivo.total_bs
                        )}
                        ).
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* 4. Observaciones de Entrega + Chips Táctiles */}
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5">
                <label
                  htmlFor="obs-entrega-repartidor"
                  className="block text-xs font-black uppercase tracking-wider text-slate-700"
                >
                  4. Observaciones de Entrega
                </label>

                <textarea
                  id="obs-entrega-repartidor"
                  rows={2}
                  maxLength={240}
                  value={observacionInput}
                  onChange={(e) => setObservacionInput(e.target.value)}
                  placeholder="Ej. Entrega conforme en puesto..."
                  className="w-full rounded-xl border-2 border-slate-200 bg-white px-3.5 py-2.5 text-base font-medium text-slate-900 shadow-inner placeholder:text-slate-400 focus:border-[#C8102E] focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                />

                <div className="flex flex-wrap gap-1.5">
                  {CHIPS_OBSERVACION_ENTREGA.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        setObservacionInput((prev) =>
                          prev.trim() ? `${prev.trim()} · ${chip}` : chip
                        )
                      }
                      className="touch-manipulation min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 transition hover:bg-slate-100 active:scale-95"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Botón Fijo Inferior */}
            <div className="relative z-10 shrink-0 border-t-2 border-slate-200 bg-white p-3.5 pb-safe">
              <button
                type="button"
                disabled={guardando}
                onClick={handleConfirmarEntrega}
                className="touch-manipulation flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl border-b-4 border-red-950 bg-gradient-to-b from-[#C8102E] to-[#9E0B22] px-5 text-base font-black uppercase tracking-wide text-white shadow-md transition active:translate-y-[2px] active:border-b-2 disabled:opacity-60"
              >
                {guardando ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin text-[#FFCD00]" />
                    <span>Guardando entrega...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-5 w-5 text-[#FFCD00]" />
                    <span>Confirmar Entrega y Cobro</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
