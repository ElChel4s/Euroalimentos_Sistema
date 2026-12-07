'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BadgePercent,
  Banknote,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Info,
  Package,
  Scale,
  ShoppingBag,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { calcularComisionDetalle } from '@/lib/comisiones';
import type {
  EstadoPedidoEnum,
  ReglaComisionCliente,
} from '@/types/database.types';

export type PeriodoDashboardVendedor = 'HOY' | 'SEMANA' | 'MES';

export interface DetallePedidoDashboardVendedor {
  id_detalle: number;
  id_producto: number;
  nombre_producto: string;
  codigo_sku: string;
  categorias_ids: number[];
  kilos_estimados: number;
  kilos_reales: number | null;
  es_cortesia: boolean;
  precio_unitario_congelado: number;
}

export interface PedidoDashboardVendedor {
  id_pedido: number;
  nro_nota_venta: number | null;
  estado: EstadoPedidoEnum;
  es_pedido_cortesia_pura: boolean;
  fecha_preventa: string;
  fecha_despacho: string | null;
  fecha_bolivia_ymd: string;
  id_cliente: number;
  cliente_codigo_sac: string;
  cliente_nombre: string;
  detalles: DetallePedidoDashboardVendedor[];
}

export interface VendedorDashboardClientProps {
  pedidos: PedidoDashboardVendedor[];
  reglasComision: ReglaComisionCliente[];
  tasaBaseVendedor: number;
  codigoVendedor: string;
  nombreVendedor: string;
  hoyYmd: string;
  lunesSemanaYmd: string;
  inicioMesYmd: string;
  reglasTablaPendiente?: boolean;
}

function formatBs(valor: number): string {
  return valor.toLocaleString('es-BO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatKg(valor: number): string {
  return valor.toLocaleString('es-BO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  });
}

function formatTasa(tasa: number): string {
  return Number.isInteger(tasa) ? `${tasa}%` : `${tasa.toFixed(2)}%`;
}

function formatFechaHoraBolivia(iso: string): string {
  try {
    return new Date(iso).toLocaleString('es-BO', {
      timeZone: 'America/La_Paz',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return iso.slice(0, 16);
  }
}

export const VendedorDashboardClient: React.FC<
  VendedorDashboardClientProps
> = ({
  pedidos,
  reglasComision,
  tasaBaseVendedor,
  codigoVendedor,
  nombreVendedor,
  hoyYmd,
  lunesSemanaYmd,
  inicioMesYmd,
  reglasTablaPendiente = false,
}) => {
  const [periodo, setPeriodo] = useState<PeriodoDashboardVendedor>('HOY');

  const pedidosPeriodo = useMemo(() => {
    return pedidos.filter((p) => {
      if (p.estado === 'ANULADO') return false;
      if (periodo === 'HOY') {
        return p.fecha_bolivia_ymd === hoyYmd;
      }
      if (periodo === 'SEMANA') {
        return (
          p.fecha_bolivia_ymd >= lunesSemanaYmd &&
          p.fecha_bolivia_ymd <= hoyYmd
        );
      }
      return p.fecha_bolivia_ymd >= inicioMesYmd && p.fecha_bolivia_ymd <= hoyYmd;
    });
  }, [pedidos, periodo, hoyYmd, lunesSemanaYmd, inicioMesYmd]);

  const resumenCalculado = useMemo(() => {
    const filas = pedidosPeriodo.map((pedido) => {
      let kilosPedido = 0;
      let kilosCortesiaPedido = 0;
      let ventaPedidoBs = 0;
      let baseComisionableBs = 0;
      let comisionPedidoBs = 0;
      let tuvoExcepcion = false;
      const motivosExcepcion = new Set<string>();

      for (const det of pedido.detalles) {
        const esCortesia = Boolean(
          det.es_cortesia || pedido.es_pedido_cortesia_pura
        );
        const kilos =
          pedido.estado === 'DESPACHADO' &&
          det.kilos_reales !== null &&
          det.kilos_reales !== undefined
            ? Number(det.kilos_reales)
            : Number(det.kilos_estimados ?? 0);

        if (esCortesia) {
          kilosCortesiaPedido += kilos;
          continue;
        }

        const precio = Number(det.precio_unitario_congelado ?? 0);
        const subtotalBs = Number((kilos * precio).toFixed(2));

        kilosPedido += kilos;
        ventaPedidoBs += subtotalBs;

        const resCom = calcularComisionDetalle(
          {
            subtotal_bs: subtotalBs,
            es_cortesia: false,
            id_producto: det.id_producto,
            categorias_ids: det.categorias_ids,
          },
          pedido.id_cliente,
          tasaBaseVendedor,
          reglasComision
        );

        if (resCom.tasaAplicada > 0) {
          baseComisionableBs += subtotalBs;
        }
        comisionPedidoBs += resCom.montoComisionBs;

        if (resCom.tieneExcepcion) {
          tuvoExcepcion = true;
          motivosExcepcion.add(
            `${formatTasa(resCom.tasaAplicada)} (${resCom.motivo || 'Regla'})`
          );
        }
      }

      return {
        ...pedido,
        kilosPedido,
        kilosCortesiaPedido,
        ventaPedidoBs: Number(ventaPedidoBs.toFixed(2)),
        baseComisionableBs: Number(baseComisionableBs.toFixed(2)),
        comisionPedidoBs: Number(comisionPedidoBs.toFixed(2)),
        tuvoExcepcion,
        motivosExcepcion: Array.from(motivosExcepcion),
      };
    });

    let ventasTotalesBs = 0;
    let kilosVendidosKg = 0;
    let kilosCortesiaKg = 0;
    let comisionTotalBs = 0;
    let baseComisionableTotalBs = 0;
    let pedidosConExcepcion = 0;

    for (const fila of filas) {
      ventasTotalesBs += fila.ventaPedidoBs;
      kilosVendidosKg += fila.kilosPedido;
      kilosCortesiaKg += fila.kilosCortesiaPedido;
      baseComisionableTotalBs += fila.baseComisionableBs;
      comisionTotalBs += fila.comisionPedidoBs;
      if (fila.tuvoExcepcion) pedidosConExcepcion += 1;
    }

    return {
      ventasTotalesBs: Number(ventasTotalesBs.toFixed(2)),
      kilosVendidosKg,
      kilosCortesiaKg,
      baseComisionableTotalBs: Number(baseComisionableTotalBs.toFixed(2)),
      comisionTotalBs: Number(comisionTotalBs.toFixed(2)),
      pedidosConExcepcion,
      filas,
    };
  }, [pedidosPeriodo, tasaBaseVendedor, reglasComision]);

  const etiquetaPeriodo =
    periodo === 'HOY'
      ? `Hoy (${hoyYmd})`
      : periodo === 'SEMANA'
        ? `Esta Semana (${lunesSemanaYmd} al ${hoyYmd})`
        : `Este Mes (${inicioMesYmd} al ${hoyYmd})`;

  return (
    <div className="space-y-5 pb-20 md:pb-8">
      {/* Cabecera Corporativa del Vendedor */}
      <section className="relative overflow-hidden rounded-2xl border-2 border-[#C8102E]/20 bg-gradient-to-br from-[#C8102E] via-[#A60C24] to-[#7D0719] p-5 text-white shadow-md">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#FFCD00]/60 bg-red-950/60 px-2.5 py-0.5 font-mono text-[11px] font-black tracking-wider text-[#FFCD00] uppercase">
                <TrendingUp className="h-3.5 w-3.5" />
                PANEL COMERCIAL • {codigoVendedor}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-white/25 bg-white/10 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                <BadgePercent className="h-3.5 w-3.5 text-[#FFCD00]" />
                Tasa base: {formatTasa(tasaBaseVendedor)}
              </span>
            </div>
            <h1 className="mt-2 text-xl font-black tracking-tight sm:text-2xl">
              Hola, {nombreVendedor}
            </h1>
            <p className="mt-0.5 text-xs font-medium text-red-100 sm:text-sm">
              Resumen de ventas netas, kilos colocados y comisión acumulada en
              tiempo real.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/vendedor/nueva-venta"
              className="touch-manipulation inline-flex min-h-[46px] items-center gap-2 rounded-xl border-b-4 border-amber-600 bg-[#FFCD00] px-4 py-2 text-sm font-black text-slate-950 shadow-sm transition hover:brightness-105 active:translate-y-[1px]"
            >
              <ShoppingBag className="h-4 w-4" strokeWidth={2.4} />
              <span>Nueva Preventa</span>
            </Link>
            <Link
              href="/vendedor/mis-pedidos"
              className="touch-manipulation inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2 text-sm font-bold text-white transition hover:bg-white/20"
            >
              <ClipboardList className="h-4 w-4" strokeWidth={2.2} />
              <span>Mis Pedidos</span>
            </Link>
          </div>
        </div>
      </section>

      {reglasTablaPendiente && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            La tabla{' '}
            <code className="font-mono font-bold">reglas_comision_cliente</code>{' '}
            aún no está creada en Supabase. Se está calculando con la tasa base (
            {formatTasa(tasaBaseVendedor)}).
          </span>
        </div>
      )}

      {/* Selector de Período */}
      <div className="flex flex-col gap-3 rounded-2xl border-2 border-slate-200 bg-white p-3.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
          <Calendar className="h-4 w-4 text-[#C8102E]" strokeWidth={2.2} />
          <span>{etiquetaPeriodo}</span>
        </div>

        <div
          role="tablist"
          aria-label="Selector de período de ventas y comisiones"
          className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1"
        >
          {(
            [
              { id: 'HOY', label: 'Hoy' },
              { id: 'SEMANA', label: 'Esta Semana' },
              { id: 'MES', label: 'Este Mes' },
            ] as const
          ).map((tab) => {
            const activo = periodo === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activo}
                onClick={() => setPeriodo(tab.id)}
                className={`touch-manipulation min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-extrabold transition sm:text-sm ${
                  activo
                    ? 'bg-[#C8102E] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3 KPIs Principales */}
      <section
        aria-label="Indicadores principales del período"
        className="grid grid-cols-1 gap-4 md:grid-cols-3"
      >
        {/* KPI 1: Ventas Totales */}
        <article className="rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold tracking-wider text-slate-500 uppercase">
              Ventas Totales (Bs.)
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-[#C8102E]">
              <Banknote className="h-5 w-5" strokeWidth={2.2} />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-black tracking-tight tabular-nums text-slate-950 sm:text-3xl">
            Bs. {formatBs(resumenCalculado.ventasTotalesBs)}
          </p>
          <p className="mt-1.5 text-xs font-medium text-slate-500">
            {resumenCalculado.filas.length} pedido(s) activos • Sin anulados ni
            cortesías
          </p>
        </article>

        {/* KPI 2: Kilos Vendidos */}
        <article className="rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold tracking-wider text-slate-500 uppercase">
              Kilos Vendidos (kg)
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <Scale className="h-5 w-5" strokeWidth={2.2} />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-black tracking-tight tabular-nums text-slate-950 sm:text-3xl">
            {formatKg(resumenCalculado.kilosVendidosKg)} kg
          </p>
          <p className="mt-1.5 text-xs font-medium text-slate-500">
            {resumenCalculado.kilosCortesiaKg > 0
              ? `+ ${formatKg(resumenCalculado.kilosCortesiaKg)} kg en cortesías`
              : 'Usa peso real al despachar o estimado en pendiente'}
          </p>
        </article>

        {/* KPI 3: Comisión Ganada */}
        <article className="rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 via-white to-[#FFCD00]/20 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold tracking-wider text-amber-950 uppercase">
              Comisión Ganada (Bs.)
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFCD00] text-slate-950">
              <BadgePercent className="h-5 w-5" strokeWidth={2.3} />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-black tracking-tight tabular-nums text-[#9E0B22] sm:text-3xl">
            Bs. {formatBs(resumenCalculado.comisionTotalBs)}
          </p>
          <p className="mt-1.5 text-xs font-semibold text-amber-950/80">
            Tasa base: {formatTasa(tasaBaseVendedor)}
            {resumenCalculado.pedidosConExcepcion > 0
              ? ` • ${resumenCalculado.pedidosConExcepcion} pedido(s) con regla especial`
              : ` • Base comisionable: Bs. ${formatBs(resumenCalculado.baseComisionableTotalBs)}`}
          </p>
        </article>
      </section>

      {/* Listado de Pedidos del Período */}
      <section className="overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-[#C8102E]" strokeWidth={2.2} />
            <h2 className="text-sm font-black tracking-tight text-slate-900 uppercase">
              Detalle de Pedidos y Comisiones ({resumenCalculado.filas.length})
            </h2>
          </div>
          <span className="font-mono text-xs font-bold text-slate-500">
            Base comisionable total: Bs.{' '}
            {formatBs(resumenCalculado.baseComisionableTotalBs)}
          </span>
        </div>

        {resumenCalculado.filas.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Package className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-bold text-slate-700">
              No hay pedidos registrados en este período.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Cambia el filtro de período o registra una nueva preventa.
            </p>
          </div>
        ) : (
          <>
            {/* Vista Tabla Desktop */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-100/70 font-mono text-[11px] font-black text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Pedido</th>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3 text-right">Kilos</th>
                    <th className="px-4 py-3 text-right">Total Venta</th>
                    <th className="px-4 py-3 text-right">Base Comisionable</th>
                    <th className="px-4 py-3 text-right">Comisión (Bs.)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {resumenCalculado.filas.map((fila) => (
                    <tr
                      key={fila.id_pedido}
                      className="transition-colors hover:bg-slate-50/90"
                    >
                      <td className="px-4 py-3.5 align-middle">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-extrabold text-slate-900">
                            #PED-{String(fila.id_pedido).padStart(3, '0')}
                          </span>
                          {fila.estado === 'DESPACHADO' ? (
                            <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-emerald-800">
                              <CheckCircle2 className="h-3 w-3" />
                              DESPACHADO
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-900">
                              <Clock className="h-3 w-3" />
                              PENDIENTE
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {formatFechaHoraBolivia(
                            fila.fecha_despacho ?? fila.fecha_preventa
                          )}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 align-middle">
                        <div className="font-bold text-slate-900">
                          {fila.cliente_nombre}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-slate-500">
                            {fila.cliente_codigo_sac}
                          </span>
                          {fila.tuvoExcepcion && (
                            <span
                              title={fila.motivosExcepcion.join(' • ')}
                              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100/80 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-950"
                            >
                              <Sparkles className="h-3 w-3 text-[#C8102E]" />
                              Regla cliente
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-right align-middle font-mono text-xs font-bold tabular-nums text-slate-800">
                        {formatKg(fila.kilosPedido)} kg
                      </td>

                      <td className="px-4 py-3.5 text-right align-middle font-mono text-xs font-extrabold tabular-nums text-slate-900">
                        Bs. {formatBs(fila.ventaPedidoBs)}
                      </td>

                      <td className="px-4 py-3.5 text-right align-middle font-mono text-xs font-bold tabular-nums text-slate-700">
                        Bs. {formatBs(fila.baseComisionableBs)}
                      </td>

                      <td className="px-4 py-3.5 text-right align-middle">
                        <span className="inline-block rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-mono text-xs font-black tabular-nums text-[#9E0B22]">
                          Bs. {formatBs(fila.comisionPedidoBs)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-mono text-xs font-black tabular-nums text-slate-950">
                  <tr>
                    <td colSpan={2} className="px-4 py-3 uppercase">
                      Totales del período
                    </td>
                    <td className="px-4 py-3 text-right">
                      {formatKg(resumenCalculado.kilosVendidosKg)} kg
                    </td>
                    <td className="px-4 py-3 text-right">
                      Bs. {formatBs(resumenCalculado.ventasTotalesBs)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      Bs. {formatBs(resumenCalculado.baseComisionableTotalBs)}
                    </td>
                    <td className="px-4 py-3 text-right text-[#C8102E]">
                      Bs. {formatBs(resumenCalculado.comisionTotalBs)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Vista Tarjetas Móvil */}
            <div className="divide-y divide-slate-200 md:hidden">
              {resumenCalculado.filas.map((fila) => (
                <article key={fila.id_pedido} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-black text-slate-900">
                          #PED-{String(fila.id_pedido).padStart(3, '0')}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${
                            fila.estado === 'DESPACHADO'
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                              : 'border-amber-300 bg-amber-50 text-amber-900'
                          }`}
                        >
                          {fila.estado}
                        </span>
                        {fila.tuvoExcepcion && (
                          <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-950">
                            <Sparkles className="h-3 w-3 text-[#C8102E]" />
                            Regla cliente
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 text-sm font-extrabold text-slate-900">
                        {fila.cliente_nombre}
                      </h3>
                      <p className="font-mono text-[11px] text-slate-500">
                        {fila.cliente_codigo_sac} •{' '}
                        {formatFechaHoraBolivia(
                          fila.fecha_despacho ?? fila.fecha_preventa
                        )}
                      </p>
                    </div>

                    <span className="shrink-0 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-mono text-xs font-black tabular-nums text-[#9E0B22]">
                      +Bs. {formatBs(fila.comisionPedidoBs)}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] tabular-nums">
                    <div>
                      <span className="block text-[10px] text-slate-500">
                        Kilos
                      </span>
                      <span className="font-bold text-slate-900">
                        {formatKg(fila.kilosPedido)} kg
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-500">
                        Venta
                      </span>
                      <span className="font-bold text-slate-900">
                        Bs. {formatBs(fila.ventaPedidoBs)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-500">
                        Base Com.
                      </span>
                      <span className="font-bold text-slate-900">
                        Bs. {formatBs(fila.baseComisionableBs)}
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
