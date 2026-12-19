'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Banknote,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Filter,
  Gift,
  MapPin,
  Printer,
  QrCode,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Truck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  anularPedidoPorReboteAction,
  editarPedidoAdminAction,
  registrarCobroPedidoAdminAction,
} from '@/actions/admin.actions';
import {
  formatearAjusteRedondeoBs,
  redondearComercialBs,
} from '@/lib/moneda';
import {
  exportarHistorialCobrosExcel,
  type HistorialCobrosExcelRow,
} from '@/lib/utils/export-excel';
import type {
  EstadoCobro,
  EstadoPedidoEnum,
  FormatoProductoEnum,
  ModalidadVenta,
  TipoVenta,
} from '@/types/database.types';

export interface DetallePedidoAuditoriaItem {
  id_detalle: number;
  id_producto: number;
  kilos_estimados: number;
  kilos_reales: number | null;
  es_cortesia: boolean;
  precio_unitario_congelado: number;
  subtotal_bs: number;
  producto: {
    id_producto: number;
    codigo_sku: string;
    nombre_producto: string;
    formato: FormatoProductoEnum;
    unidad_medida?: string;
    peso_unidad_kilos?: number;
  };
}

export interface AnulacionPedidoAdmin {
  id_anulacion: number;
  motivo_rebote: string;
  kilos_reingresados_total: number;
  fecha_anulacion: string;
  administrador: {
    id_usuario: number;
    nombre_completo: string;
  } | null;
}

export interface PedidoAuditoriaAdmin {
  id_pedido: number;
  nro_nota_venta: number | null;
  nro_documento_sac?: number | null;
  estado: EstadoPedidoEnum;
  tipo_venta?: TipoVenta;
  plazo_dias?: number;
  registrado_por_nombre?: string | null;
  observacion_preventa?: string | null;
  id_repartidor?: number | null;
  modalidad_venta?: ModalidadVenta | null;
  plazo_credito_dias?: number | null;
  estado_cobro?: EstadoCobro | null;
  monto_cobrado_bs?: number | null;
  observacion_entrega?: string | null;
  fecha_entrega?: string | null;
  es_pedido_cortesia_pura: boolean;
  observaciones: string | null;
  fecha_preventa: string;
  fecha_despacho: string | null;
  clientes: {
    id_cliente: number;
    codigo_cliente_sac: string;
    nombre_comercial: string;
    zona: {
      id_zona: number;
      nombre_zona: string;
    };
  };
  vendedor: {
    id_usuario: number;
    nombre_completo: string;
  };
  despachador: {
    id_usuario: number;
    nombre_completo: string;
  } | null;
  repartidor?: {
    id_usuario: number;
    nombre_completo: string;
  } | null;
  detalle_pedidos: DetallePedidoAuditoriaItem[];
  anulacion: AnulacionPedidoAdmin | null;
}

export interface PerfilAdminResumen {
  id_usuario: number;
  nombre_completo: string;
  cargo_gerencial: string;
  puede_anular_despachos: boolean;
}

export interface AuditorVentasAdminClientProps {
  pedidos: PedidoAuditoriaAdmin[];
  perfilAdmin: PerfilAdminResumen;
  fechaHoyBolivia?: string;
}

type FiltroEstadoTab =
  | 'TODOS'
  | 'PENDIENTE'
  | 'DESPACHADO'
  | 'ENTREGADO'
  | 'ANULADO';

type FiltroFechaTipo = 'TODOS' | 'HOY' | 'AYER' | '7DIAS' | 'EXACTA';

type FiltroMetodoCobro = 'TODOS' | 'EFECTIVO' | 'QR' | 'CREDITO_PENDIENTE';

const TIMEZONE_BOLIVIA = 'America/La_Paz';

const MOTIVOS_FRECUENTES = [
  'Local cerrado en ruta',
  'Rechazo por horario de entrega',
  'Error de pedido del cliente',
];

function obtenerFechaBoliviaIso(offsetDias = 0): string {
  const base = new Date(Date.now() + offsetDias * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE_BOLIVIA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(base);
}

function restarDiasIso(isoYmd: string, dias: number): string {
  const [y, m, d] = isoYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - dias));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function toFechaBoliviaYmd(isoString: string): string {
  const fechaObj = new Date(isoString);
  if (Number.isNaN(fechaObj.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE_BOLIVIA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(fechaObj);
}

function coincideFechaBolivia(
  isoString: string | null | undefined,
  filtroFecha: FiltroFechaTipo,
  fechaExacta: string,
  hoyBolivia: string,
  ayerBolivia: string,
  hace7DiasBolivia: string
): boolean {
  if (filtroFecha === 'TODOS') return true;
  if (!isoString) return false;
  const fechaYmd = toFechaBoliviaYmd(isoString);
  if (!fechaYmd) return false;
  if (filtroFecha === 'HOY') return fechaYmd === hoyBolivia;
  if (filtroFecha === 'AYER') return fechaYmd === ayerBolivia;
  if (filtroFecha === '7DIAS') {
    return fechaYmd >= hace7DiasBolivia && fechaYmd <= hoyBolivia;
  }
  if (filtroFecha === 'EXACTA' && fechaExacta) {
    return fechaYmd === fechaExacta;
  }
  return true;
}

function resolverMetodoPagoExport(
  pedido: PedidoAuditoriaAdmin
): 'EFECTIVO' | 'QR' | 'CREDITO' | 'PENDIENTE' {
  const cobro: EstadoCobro = pedido.estado_cobro ?? 'PENDIENTE';
  if (cobro === 'EFECTIVO') return 'EFECTIVO';
  if (cobro === 'QR') return 'QR';
  const { modalidad } = resolverModalidadPedido(pedido);
  if (cobro === 'POR_COBRAR' || modalidad === 'CREDITO') return 'CREDITO';
  return 'PENDIENTE';
}

function resolverEstadoCobroExport(
  pedido: PedidoAuditoriaAdmin
): 'COBRADO' | 'PENDIENTE' {
  const cobro: EstadoCobro = pedido.estado_cobro ?? 'PENDIENTE';
  if (cobro === 'EFECTIVO' || cobro === 'QR') return 'COBRADO';
  return 'PENDIENTE';
}

function formatFechaCortaBolivia(isoString: string | null): string {
  if (!isoString) return 'Sin fecha';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 'Sin fecha';

  const parts = new Intl.DateTimeFormat('es-BO', {
    timeZone: TIMEZONE_BOLIVIA,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);

  const get = (t: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === t)?.value ?? '--';

  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`;
}

function formatFechaSoloDia(isoYmd: string): string {
  if (!isoYmd || !isoYmd.includes('-')) return isoYmd;
  const [y, m, d] = isoYmd.split('-');
  return `${d}/${m}/${y}`;
}

function formatBs(valor: number): string {
  return `Bs. ${valor.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatKg(valor: number): string {
  return `${valor.toLocaleString('en-US', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })} kg`;
}

function formatNota(nroNota: number | null): string | null {
  if (nroNota === null || nroNota === undefined) return null;
  return String(nroNota).padStart(6, '0');
}

function formatPedidoCode(idPedido: number): string {
  return `PED-${String(idPedido).padStart(3, '0')}`;
}

function resolverModalidadPedido(pedido: PedidoAuditoriaAdmin): {
  modalidad: ModalidadVenta;
  plazoDias: number;
} {
  const modalidad: ModalidadVenta =
    pedido.modalidad_venta ??
    (pedido.tipo_venta === 'CREDITO' ? 'CREDITO' : 'CONTADO');
  const plazoDias = Number(
    pedido.plazo_credito_dias ?? pedido.plazo_dias ?? 0
  );
  return { modalidad, plazoDias };
}

function esPedidoEntregado(pedido: PedidoAuditoriaAdmin): boolean {
  if (pedido.estado !== 'DESPACHADO') return false;
  return Boolean(
    pedido.fecha_entrega ||
    (pedido.estado_cobro && pedido.estado_cobro !== 'PENDIENTE')
  );
}

function esPedidoPorCobrarAdmin(pedido: PedidoAuditoriaAdmin): boolean {
  if (pedido.estado === 'ANULADO') return false;
  const cobro: EstadoCobro = pedido.estado_cobro ?? 'PENDIENTE';
  if (cobro === 'EFECTIVO' || cobro === 'QR') return false;
  return (
    cobro === 'PENDIENTE' ||
    cobro === 'POR_COBRAR' ||
    pedido.modalidad_venta === 'CREDITO' ||
    pedido.tipo_venta === 'CREDITO'
  );
}

interface ResumenPedido {
  kgEstimados: number;
  kgRealesTotales: number;
  kgEfectivos: number;
  kgRealesVendidos: number;
  kgCortesia: number;
  totalBs: number;
  variacionKg: number;
}

function calcularResumenPedido(pedido: PedidoAuditoriaAdmin): ResumenPedido {
  let kgEstimados = 0;
  let kgRealesTotales = 0;
  let kgRealesVendidos = 0;
  let kgCortesia = 0;
  let totalBs = 0;

  for (const item of pedido.detalle_pedidos) {
    const est = Number(item.kilos_estimados ?? 0);
    const real =
      pedido.estado === 'PENDIENTE'
        ? 0
        : Number(item.kilos_reales ?? item.kilos_estimados ?? 0);
    const esCort = Boolean(item.es_cortesia || pedido.es_pedido_cortesia_pura);

    kgEstimados += est;
    kgRealesTotales += real;

    if (esCort) {
      kgCortesia += pedido.estado === 'PENDIENTE' ? est : real;
    } else {
      kgRealesVendidos += real;
      const sub =
        pedido.estado === 'PENDIENTE'
          ? est * Number(item.precio_unitario_congelado ?? 0)
          : Number(item.subtotal_bs ?? 0);
      totalBs += sub;
    }
  }

  const kgEfectivos =
    pedido.estado === 'PENDIENTE' ? kgEstimados : kgRealesTotales;

  const variacionKg =
    pedido.estado === 'PENDIENTE'
      ? 0
      : Number((kgRealesTotales - kgEstimados).toFixed(3));

  return {
    kgEstimados: Number(kgEstimados.toFixed(3)),
    kgRealesTotales: Number(kgRealesTotales.toFixed(3)),
    kgEfectivos: Number(kgEfectivos.toFixed(3)),
    kgRealesVendidos: Number(kgRealesVendidos.toFixed(3)),
    kgCortesia: Number(kgCortesia.toFixed(3)),
    totalBs: Number(totalBs.toFixed(2)),
    variacionKg,
  };
}

function renderBadgeModalidad(
  pedido: PedidoAuditoriaAdmin,
  size: 'sm' | 'md' = 'sm'
) {
  const { modalidad, plazoDias } = resolverModalidadPedido(pedido);
  const padClass =
    size === 'md'
      ? 'rounded-lg px-2.5 py-0.5 text-xs'
      : 'rounded px-1.5 py-0.5 text-[10px]';
  const iconClass = size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3';

  if (modalidad === 'CREDITO') {
    return (
      <span
        className={`inline-flex items-center gap-1 border border-amber-300 bg-amber-100 font-mono font-extrabold text-amber-950 ${padClass}`}
      >
        <CreditCard className={iconClass} />
        CRÉDITO
        {plazoDias > 0 ? ` • ${plazoDias}${size === 'md' ? ' días' : 'd'}` : ''}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 border border-emerald-300 bg-emerald-100 font-mono font-extrabold text-emerald-950 ${padClass}`}
    >
      <Banknote className={iconClass} />
      CONTADO
    </span>
  );
}

const ESTADO_COBRO_CONFIG: Record<
  EstadoCobro,
  {
    label: string;
    badgeClass: string;
    icon: 'pendiente' | 'efectivo' | 'qr' | 'por_cobrar';
  }
> = {
  PENDIENTE: {
    label: 'Cobro Pendiente',
    badgeClass: 'border-slate-300 bg-slate-100 text-slate-800',
    icon: 'pendiente',
  },
  EFECTIVO: {
    label: 'Efectivo',
    badgeClass: 'border-emerald-300 bg-emerald-100 text-emerald-950',
    icon: 'efectivo',
  },
  QR: {
    label: 'QR',
    badgeClass: 'border-sky-300 bg-sky-100 text-sky-950',
    icon: 'qr',
  },
  POR_COBRAR: {
    label: 'Por Cobrar',
    badgeClass: 'border-amber-400 bg-amber-100 text-amber-950',
    icon: 'por_cobrar',
  },
};

function renderBadgeEstadoCobro(
  estadoCobro?: EstadoCobro | null,
  size: 'sm' | 'md' = 'sm'
) {
  const key: EstadoCobro = estadoCobro ?? 'PENDIENTE';
  const cfg = ESTADO_COBRO_CONFIG[key] ?? ESTADO_COBRO_CONFIG.PENDIENTE;
  const padClass =
    size === 'md'
      ? 'rounded-lg px-2.5 py-0.5 text-xs'
      : 'rounded px-1.5 py-0.5 text-[10px]';
  const iconClass = size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3';

  return (
    <span
      className={`inline-flex items-center gap-1 border font-mono font-extrabold uppercase ${cfg.badgeClass} ${padClass}`}
    >
      {cfg.icon === 'efectivo' && <Banknote className={iconClass} />}
      {cfg.icon === 'qr' && <QrCode className={iconClass} />}
      {cfg.icon === 'por_cobrar' && <Wallet className={iconClass} />}
      {cfg.icon === 'pendiente' && <Clock className={iconClass} />}
      {cfg.label}
    </span>
  );
}

function renderEstadoPedidoBadge(pedido: PedidoAuditoriaAdmin) {
  if (pedido.estado === 'ANULADO') {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-extrabold text-[#A30D11]">
        <Ban className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
        ANULADO
      </span>
    );
  }
  if (pedido.estado === 'PENDIENTE') {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-extrabold text-amber-900">
        <Clock className="h-3.5 w-3.5 shrink-0 text-amber-700" strokeWidth={2.2} />
        PENDIENTE
      </span>
    );
  }
  if (esPedidoEntregado(pedido)) {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-extrabold text-emerald-900">
        <Truck className="h-3.5 w-3.5 shrink-0 text-emerald-700" strokeWidth={2.2} />
        ENTREGADO
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-extrabold text-sky-900">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-sky-700" strokeWidth={2.2} />
      DESPACHADO
    </span>
  );
}

function escapeCsvField(val: string | number): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function AuditorVentasAdminClient({
  pedidos,
  perfilAdmin,
  fechaHoyBolivia,
}: AuditorVentasAdminClientProps) {
  const router = useRouter();

  const [pedidoOverrides, setPedidoOverrides] = useState<{
    base: PedidoAuditoriaAdmin[];
    byId: Record<number, PedidoAuditoriaAdmin>;
  }>({ base: pedidos, byId: {} });

  const pedidosInternos = useMemo(() => {
    const active = pedidoOverrides.base === pedidos ? pedidoOverrides.byId : {};
    if (Object.keys(active).length === 0) return pedidos;
    return pedidos.map((item) => active[item.id_pedido] ?? item);
  }, [pedidos, pedidoOverrides]);

  // Filtros "1-Clic"
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstadoTab>('TODOS');
  const [filtroFecha, setFiltroFecha] = useState<FiltroFechaTipo>('TODOS');
  const [fechaExacta, setFechaExacta] = useState<string>('');
  const [filtroCobro, setFiltroCobro] = useState<FiltroMetodoCobro>('TODOS');
  const [busqueda, setBusqueda] = useState<string>('');

  // Paginación
  const [paginaActual, setPaginaActual] = useState<number>(1);
  const [itemsPorPagina, setItemsPorPagina] = useState<15 | 30 | 50>(15);

  // Drawer lateral de detalle + Modales de edición / anulación
  const [pedidoAuditar, setPedidoAuditar] =
    useState<PedidoAuditoriaAdmin | null>(null);

  const [pedidoEditar, setPedidoEditar] = useState<PedidoAuditoriaAdmin | null>(
    null
  );
  const [observacionesEdit, setObservacionesEdit] = useState<string>('');
  const [detallesEdit, setDetallesEdit] = useState<
    { id_detalle: number; kilos_estimados: number; kilos_reales: number }[]
  >([]);
  const [guardandoEdicion, setGuardandoEdicion] = useState<boolean>(false);
  const [errorEdicion, setErrorEdicion] = useState<string | null>(null);

  const [pedidoAnular, setPedidoAnular] = useState<PedidoAuditoriaAdmin | null>(
    null
  );
  const [pasoAnulacion, setPasoAnulacion] = useState<1 | 2>(1);
  const [motivoRebote, setMotivoRebote] = useState<string>('');
  const [confirmacionSegura, setConfirmacionSegura] = useState<boolean>(false);
  const [procesandoAnulacion, setProcesandoAnulacion] =
    useState<boolean>(false);
  const [errorAnulacion, setErrorAnulacion] = useState<string | null>(null);

  // Modal Registrar Cobro (liquidar cuentas por cobrar / pendientes)
  const [pedidoCobrar, setPedidoCobrar] =
    useState<PedidoAuditoriaAdmin | null>(null);
  const [fechaPagoCobro, setFechaPagoCobro] = useState<string>('');
  const [metodoPagoCobro, setMetodoPagoCobro] = useState<'EFECTIVO' | 'QR'>(
    'EFECTIVO'
  );
  const [montoCobroInput, setMontoCobroInput] = useState<string>('');
  const [obsCobroInput, setObsCobroInput] = useState<string>('');
  const [guardandoCobro, setGuardandoCobro] = useState<boolean>(false);
  const [errorCobro, setErrorCobro] = useState<string | null>(null);

  const [toastFeedback, setToastFeedback] = useState<string | null>(null);

  const hoyBolivia = useMemo(
    () => fechaHoyBolivia ?? obtenerFechaBoliviaIso(0),
    [fechaHoyBolivia]
  );
  const ayerBolivia = useMemo(() => restarDiasIso(hoyBolivia, 1), [hoyBolivia]);
  const hace7DiasBolivia = useMemo(
    () => restarDiasIso(hoyBolivia, 6),
    [hoyBolivia]
  );

  const etiquetaFechaActiva = useMemo(() => {
    const prefijo =
      filtroEstado === 'PENDIENTE' ? 'Preventa:' : 'Despacho:';
    if (filtroFecha === 'HOY') {
      return `${prefijo} Hoy (${formatFechaSoloDia(hoyBolivia)})`;
    }
    if (filtroFecha === 'AYER') {
      return `${prefijo} Ayer (${formatFechaSoloDia(ayerBolivia)})`;
    }
    if (filtroFecha === '7DIAS') {
      return `${prefijo} Últimos 7 días (${formatFechaSoloDia(hace7DiasBolivia)} al ${formatFechaSoloDia(hoyBolivia)})`;
    }
    if (filtroFecha === 'EXACTA' && fechaExacta) {
      return `${prefijo} ${formatFechaSoloDia(fechaExacta)}`;
    }
    return 'Todo el historial';
  }, [
    filtroEstado,
    filtroFecha,
    fechaExacta,
    hoyBolivia,
    ayerBolivia,
    hace7DiasBolivia,
  ]);

  const hayFiltrosActivos =
    filtroEstado !== 'TODOS' ||
    filtroFecha !== 'TODOS' ||
    filtroCobro !== 'TODOS' ||
    busqueda.trim() !== '';

  const restablecerTodosFiltros = () => {
    setFiltroEstado('TODOS');
    setFiltroFecha('TODOS');
    setFechaExacta('');
    setFiltroCobro('TODOS');
    setBusqueda('');
    setPaginaActual(1);
  };

  // Paso 1 de filtrado: Método de Cobro y Buscador instantáneo
  const pedidosTrasCobroYBusqueda = useMemo(() => {
    const q = busqueda.trim().toLowerCase();

    return pedidosInternos.filter((p) => {
      // 1. Filtro por método / estado de cobro
      if (filtroCobro !== 'TODOS') {
        const cobro: EstadoCobro = p.estado_cobro ?? 'PENDIENTE';
        if (filtroCobro === 'EFECTIVO' && cobro !== 'EFECTIVO') return false;
        if (filtroCobro === 'QR' && cobro !== 'QR') return false;
        if (
          filtroCobro === 'CREDITO_PENDIENTE' &&
          cobro !== 'POR_COBRAR' &&
          cobro !== 'PENDIENTE'
        ) {
          return false;
        }
      }

      // 2. Buscador instantáneo (Nota, #PED, Cliente, Zona, Vendedor, Repartidor, Productos)
      if (q) {
        const notaPad = formatNota(p.nro_nota_venta)?.toLowerCase() ?? '';
        const notaRaw = String(p.nro_nota_venta ?? '');
        const sacDocRaw = String(p.nro_documento_sac ?? '').toLowerCase();
        const pedCode = formatPedidoCode(p.id_pedido).toLowerCase();
        const pedIdStr = String(p.id_pedido);

        const matchNota =
          notaPad.includes(q) ||
          notaRaw.includes(q) ||
          `#${notaPad}`.includes(q) ||
          sacDocRaw.includes(q);
        const matchId =
          pedCode.includes(q) ||
          `#${pedCode}`.includes(q) ||
          pedIdStr.includes(q);
        const matchCliente =
          p.clientes.nombre_comercial.toLowerCase().includes(q) ||
          p.clientes.codigo_cliente_sac.toLowerCase().includes(q) ||
          p.clientes.zona.nombre_zona.toLowerCase().includes(q);
        const matchEquipo =
          p.vendedor.nombre_completo.toLowerCase().includes(q) ||
          (p.registrado_por_nombre ?? '').toLowerCase().includes(q) ||
          (p.repartidor?.nombre_completo ?? '').toLowerCase().includes(q) ||
          (p.despachador?.nombre_completo ?? '').toLowerCase().includes(q);
        const matchProducto = p.detalle_pedidos.some(
          (d) =>
            d.producto.nombre_producto.toLowerCase().includes(q) ||
            d.producto.codigo_sku.toLowerCase().includes(q)
        );

        if (
          !matchNota &&
          !matchId &&
          !matchCliente &&
          !matchEquipo &&
          !matchProducto
        ) {
          return false;
        }
      }

      return true;
    });
  }, [pedidosInternos, filtroCobro, busqueda]);

  // Paso 2: Contadores en vivo respetando fecha_despacho para despachados/entregados
  // y fecha_preventa como respaldo exclusivo para la pestaña Pendientes
  const contadoresEstado = useMemo(() => {
    let pendientes = 0;
    let despachadosSinEntrega = 0;
    let entregados = 0;
    let despachadosOEntregadosTodos = 0;
    let anulados = 0;

    for (const p of pedidosTrasCobroYBusqueda) {
      if (p.estado === 'PENDIENTE') {
        if (
          coincideFechaBolivia(
            p.fecha_preventa,
            filtroFecha,
            fechaExacta,
            hoyBolivia,
            ayerBolivia,
            hace7DiasBolivia
          )
        ) {
          pendientes += 1;
        }
        continue;
      }

      if (p.estado === 'ANULADO') {
        const fechaAnulacionRef =
          p.fecha_despacho ?? p.anulacion?.fecha_anulacion ?? p.fecha_preventa;
        if (
          coincideFechaBolivia(
            fechaAnulacionRef,
            filtroFecha,
            fechaExacta,
            hoyBolivia,
            ayerBolivia,
            hace7DiasBolivia
          )
        ) {
          anulados += 1;
        }
        continue;
      }

      // DESPACHADO / ENTREGADO: fecha_despacho o fecha de cobro/entrega
      const coincideDespacho = coincideFechaBolivia(
        p.fecha_despacho,
        filtroFecha,
        fechaExacta,
        hoyBolivia,
        ayerBolivia,
        hace7DiasBolivia
      );
      const esCobrado =
        p.estado_cobro === 'EFECTIVO' || p.estado_cobro === 'QR';
      const coincideCobroEntrega = coincideFechaBolivia(
        p.fecha_entrega ?? p.fecha_despacho,
        filtroFecha,
        fechaExacta,
        hoyBolivia,
        ayerBolivia,
        hace7DiasBolivia
      );

      if (esPedidoEntregado(p)) {
        if (coincideCobroEntrega) entregados += 1;
      } else if (coincideDespacho) {
        despachadosSinEntrega += 1;
      }

      const coincideEnTodos =
        filtroCobro === 'EFECTIVO' || filtroCobro === 'QR'
          ? coincideCobroEntrega
          : coincideDespacho || (esCobrado && coincideCobroEntrega);
      if (coincideEnTodos) {
        despachadosOEntregadosTodos += 1;
      }
    }

    const totalVistaTodos =
      filtroFecha === 'TODOS'
        ? pendientes + despachadosOEntregadosTodos + anulados
        : despachadosOEntregadosTodos + anulados;

    return {
      TODOS: totalVistaTodos,
      PENDIENTE: pendientes,
      DESPACHADO: despachadosSinEntrega,
      ENTREGADO: entregados,
      ANULADO: anulados,
    };
  }, [
    pedidosTrasCobroYBusqueda,
    filtroCobro,
    filtroFecha,
    fechaExacta,
    hoyBolivia,
    ayerBolivia,
    hace7DiasBolivia,
  ]);

  // Lista final filtrada por estado + regla de fecha operativa
  const pedidosFiltrados = useMemo(() => {
    const lista = pedidosTrasCobroYBusqueda.filter((p) => {
      if (filtroEstado === 'PENDIENTE') {
        if (p.estado !== 'PENDIENTE') return false;
        return coincideFechaBolivia(
          p.fecha_preventa,
          filtroFecha,
          fechaExacta,
          hoyBolivia,
          ayerBolivia,
          hace7DiasBolivia
        );
      }

      if (p.estado === 'PENDIENTE') {
        return filtroEstado === 'TODOS' && filtroFecha === 'TODOS';
      }

      if (p.estado === 'ANULADO') {
        if (filtroEstado !== 'TODOS' && filtroEstado !== 'ANULADO') {
          return false;
        }
        const fechaAnulacionRef =
          p.fecha_despacho ?? p.anulacion?.fecha_anulacion ?? p.fecha_preventa;
        return coincideFechaBolivia(
          fechaAnulacionRef,
          filtroFecha,
          fechaExacta,
          hoyBolivia,
          ayerBolivia,
          hace7DiasBolivia
        );
      }

      // DESPACHADO o ENTREGADO -> fecha_despacho, o fecha_entrega si se filtran cobros/entregas
      const coincideDespacho = coincideFechaBolivia(
        p.fecha_despacho,
        filtroFecha,
        fechaExacta,
        hoyBolivia,
        ayerBolivia,
        hace7DiasBolivia
      );
      const esCobrado =
        p.estado_cobro === 'EFECTIVO' || p.estado_cobro === 'QR';
      const coincideCobroEntrega = coincideFechaBolivia(
        p.fecha_entrega ?? p.fecha_despacho,
        filtroFecha,
        fechaExacta,
        hoyBolivia,
        ayerBolivia,
        hace7DiasBolivia
      );

      if (filtroEstado === 'ENTREGADO') {
        return esPedidoEntregado(p) && coincideCobroEntrega;
      }
      if (filtroEstado === 'DESPACHADO') {
        return !esPedidoEntregado(p) && coincideDespacho;
      }
      if (filtroEstado !== 'TODOS') return false;

      if (filtroCobro === 'EFECTIVO' || filtroCobro === 'QR') {
        return coincideCobroEntrega;
      }
      return coincideDespacho || (esCobrado && coincideCobroEntrega);
    });

    return [...lista].sort((a, b) => {
      const refA =
        filtroEstado === 'PENDIENTE'
          ? a.fecha_preventa
          : (a.fecha_despacho ?? a.fecha_preventa);
      const refB =
        filtroEstado === 'PENDIENTE'
          ? b.fecha_preventa
          : (b.fecha_despacho ?? b.fecha_preventa);
      return new Date(refB).getTime() - new Date(refA).getTime();
    });
  }, [
    pedidosTrasCobroYBusqueda,
    filtroEstado,
    filtroCobro,
    filtroFecha,
    fechaExacta,
    hoyBolivia,
    ayerBolivia,
    hace7DiasBolivia,
  ]);

  // 4 Tarjetas KPI de Cierre de Caja (excluyendo ANULADO)
  const kpisCaja = useMemo(() => {
    let ordenesActivas = 0;
    let totalVendidoBs = 0;
    let totalKilosKg = 0;
    let cobradoEfectivoBs = 0;
    let cantEfectivo = 0;
    let cobradoQrBs = 0;
    let cantQr = 0;
    let porCobrarCreditoBs = 0;
    let cantPorCobrar = 0;

    for (const p of pedidosFiltrados) {
      if (p.estado === 'ANULADO') continue;

      const res = calcularResumenPedido(p);
      const cuentaEnDespachoDelPeriodo =
        filtroFecha === 'TODOS' ||
        p.estado === 'PENDIENTE' ||
        coincideFechaBolivia(
          p.fecha_despacho,
          filtroFecha,
          fechaExacta,
          hoyBolivia,
          ayerBolivia,
          hace7DiasBolivia
        );

      if (cuentaEnDespachoDelPeriodo) {
        ordenesActivas += 1;
        totalVendidoBs += res.totalBs;
        totalKilosKg += res.kgEfectivos;
      }

      const cobro: EstadoCobro = p.estado_cobro ?? 'PENDIENTE';
      const montoEfectivoOQr =
        p.monto_cobrado_bs !== null && p.monto_cobrado_bs !== undefined
          ? Number(p.monto_cobrado_bs)
          : res.totalBs;

      const cuentaEnCobroDelPeriodo =
        filtroFecha === 'TODOS' ||
        coincideFechaBolivia(
          p.fecha_entrega ?? p.fecha_despacho,
          filtroFecha,
          fechaExacta,
          hoyBolivia,
          ayerBolivia,
          hace7DiasBolivia
        );

      if (cobro === 'EFECTIVO') {
        if (cuentaEnCobroDelPeriodo) {
          cobradoEfectivoBs += montoEfectivoOQr;
          cantEfectivo += 1;
        }
      } else if (cobro === 'QR') {
        if (cuentaEnCobroDelPeriodo) {
          cobradoQrBs += montoEfectivoOQr;
          cantQr += 1;
        }
      } else {
        porCobrarCreditoBs += res.totalBs;
        cantPorCobrar += 1;
      }
    }

    return {
      ordenesActivas,
      totalVendidoBs: Number(totalVendidoBs.toFixed(2)),
      totalKilosKg: Number(totalKilosKg.toFixed(3)),
      cobradoEfectivoBs: Number(cobradoEfectivoBs.toFixed(2)),
      cantEfectivo,
      cobradoQrBs: Number(cobradoQrBs.toFixed(2)),
      cantQr,
      porCobrarCreditoBs: Number(porCobrarCreditoBs.toFixed(2)),
      cantPorCobrar,
    };
  }, [
    pedidosFiltrados,
    filtroFecha,
    fechaExacta,
    hoyBolivia,
    ayerBolivia,
    hace7DiasBolivia,
  ]);

  const totalRegistros = pedidosFiltrados.length;
  const totalPaginas = Math.max(1, Math.ceil(totalRegistros / itemsPorPagina));
  const paginaSegura = Math.min(paginaActual, totalPaginas);
  const indiceInicio = (paginaSegura - 1) * itemsPorPagina;
  const indiceFin = Math.min(indiceInicio + itemsPorPagina, totalRegistros);
  const pedidosPaginados = pedidosFiltrados.slice(indiceInicio, indiceFin);

  // Preparación de filas para exportación contable (Excel / CSV)
  const construirFilasExportacion = (): HistorialCobrosExcelRow[] => {
    return pedidosFiltrados.map((p) => {
      const res = calcularResumenPedido(p);
      const estadoEtiqueta =
        p.estado === 'ANULADO'
          ? 'ANULADO'
          : p.estado === 'PENDIENTE'
            ? 'PENDIENTE'
            : esPedidoEntregado(p)
              ? 'ENTREGADO'
              : 'DESPACHADO';
      const cobroKey: EstadoCobro = p.estado_cobro ?? 'PENDIENTE';
      const cobroEstadoExport = resolverEstadoCobroExport(p);
      const metodoPagoExport = resolverMetodoPagoExport(p);
      const montoCobradoNum =
        p.monto_cobrado_bs !== null && p.monto_cobrado_bs !== undefined
          ? Number(Number(p.monto_cobrado_bs).toFixed(2))
          : cobroKey === 'EFECTIVO' || cobroKey === 'QR'
            ? Number(res.totalBs.toFixed(2))
            : 0;

      return {
        nota: formatNota(p.nro_nota_venta)
          ? `#${formatNota(p.nro_nota_venta)}`
          : `#${formatPedidoCode(p.id_pedido)}`,
        fecha_preventa: formatFechaCortaBolivia(p.fecha_preventa),
        fecha_despacho: p.fecha_despacho
          ? formatFechaCortaBolivia(p.fecha_despacho)
          : p.estado === 'PENDIENTE'
            ? 'Pendiente de despacho'
            : '',
        fecha_entrega_cobro: p.fecha_entrega
          ? formatFechaCortaBolivia(p.fecha_entrega)
          : '',
        estado_pedido: estadoEtiqueta,
        cliente: `${p.clientes.codigo_cliente_sac} - ${p.clientes.nombre_comercial}`,
        vendedor: p.vendedor.nombre_completo,
        repartidor: p.repartidor?.nombre_completo ?? 'Sin asignar',
        kilos_reales: res.kgRealesTotales,
        total_nota_bs: res.totalBs,
        metodo_pago: metodoPagoExport,
        estado_cobro: cobroEstadoExport,
        monto_cobrado_bs: montoCobradoNum,
        observacion_entrega: p.observacion_entrega?.trim() ?? '',
      };
    });
  };

  const handleExportarExcel = () => {
    const filas = construirFilasExportacion();
    exportarHistorialCobrosExcel(filas, etiquetaFechaActiva);
    setToastFeedback(
      `Excel descargado con ${filas.length} registro(s) del filtro actual.`
    );
  };

  const handleExportarCsv = () => {
    const filas = construirFilasExportacion();
    const headers = [
      'Nota',
      'Fecha Preventa',
      'Fecha Despacho',
      'Fecha Entrega / Cobro',
      'Estado Pedido',
      'Cliente',
      'Vendedor',
      'Repartidor',
      'Kilos Reales',
      'Total Nota (Bs)',
      'Método Pago',
      'Estado Cobro',
      'Monto Cobrado (Bs)',
      'Observación Entrega',
    ];
    const lines = [
      headers.join(','),
      ...filas.map((f) =>
        [
          escapeCsvField(f.nota),
          escapeCsvField(f.fecha_preventa),
          escapeCsvField(f.fecha_despacho),
          escapeCsvField(f.fecha_entrega_cobro),
          escapeCsvField(f.estado_pedido),
          escapeCsvField(f.cliente),
          escapeCsvField(f.vendedor),
          escapeCsvField(f.repartidor),
          f.kilos_reales.toFixed(3),
          f.total_nota_bs.toFixed(2),
          escapeCsvField(f.metodo_pago),
          escapeCsvField(f.estado_cobro),
          f.monto_cobrado_bs.toFixed(2),
          escapeCsvField(f.observacion_entrega),
        ].join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EUROALIMENTOS_HISTORIAL_COBROS_${hoyBolivia}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setToastFeedback(
      `CSV descargado con ${filas.length} registro(s) del filtro actual.`
    );
  };

  const abrirModalEdicion = (pedido: PedidoAuditoriaAdmin) => {
    setPedidoEditar(pedido);
    setObservacionesEdit(pedido.observaciones ?? '');
    setErrorEdicion(null);
    setDetallesEdit(
      pedido.detalle_pedidos.map((d) => ({
        id_detalle: d.id_detalle,
        kilos_estimados: d.kilos_estimados,
        kilos_reales: Number(d.kilos_reales ?? d.kilos_estimados ?? 0),
      }))
    );
  };

  const guardarEdicionPedido = async () => {
    if (!pedidoEditar) return;
    setGuardandoEdicion(true);
    setErrorEdicion(null);

    try {
      const resultado = await editarPedidoAdminAction({
        id_pedido: pedidoEditar.id_pedido,
        observaciones: observacionesEdit.trim() || null,
        detalles: detallesEdit.map((d) => ({
          id_detalle: d.id_detalle,
          kilos_estimados: d.kilos_estimados,
          kilos_reales:
            pedidoEditar.estado === 'PENDIENTE' ? null : d.kilos_reales,
        })),
      });

      if (!resultado.ok) {
        setErrorEdicion(resultado.error);
        return;
      }

      const nuevoPedidoItem = (() => {
        const baseItem = pedidosInternos.find(
          (i) => i.id_pedido === pedidoEditar.id_pedido
        );
        if (!baseItem) return null;
        const nuevosDetalles = baseItem.detalle_pedidos.map((det) => {
          const actualizado = resultado.detalles.find(
            (r) => r.id_detalle === det.id_detalle
          );
          if (!actualizado) return det;

          const esCort = Boolean(
            det.es_cortesia || baseItem.es_pedido_cortesia_pura
          );
          return {
            ...det,
            kilos_estimados: actualizado.kilos_estimados,
            kilos_reales: actualizado.kilos_reales,
            subtotal_bs: esCort
              ? 0
              : Number(
                actualizado.subtotal_bs ??
                (actualizado.kilos_reales ?? actualizado.kilos_estimados) *
                det.precio_unitario_congelado
              ),
          };
        });
        return {
          ...baseItem,
          observaciones: resultado.observaciones,
          detalle_pedidos: nuevosDetalles,
        };
      })();

      if (nuevoPedidoItem) {
        setPedidoOverrides((prev) => ({
          base: pedidos,
          byId: {
            ...(prev.base === pedidos ? prev.byId : {}),
            [nuevoPedidoItem.id_pedido]: nuevoPedidoItem,
          },
        }));
        if (pedidoAuditar?.id_pedido === nuevoPedidoItem.id_pedido) {
          setPedidoAuditar(nuevoPedidoItem);
        }
      }

      setToastFeedback(
        `Orden #${formatPedidoCode(pedidoEditar.id_pedido)} actualizada correctamente.`
      );
      setPedidoEditar(null);
      router.refresh();
    } catch {
      setErrorEdicion(
        'Ocurrió un error inesperado al guardar los cambios de la orden.'
      );
    } finally {
      setGuardandoEdicion(false);
    }
  };

  const abrirModalAnulacion = (pedido: PedidoAuditoriaAdmin) => {
    setPedidoAnular(pedido);
    setPasoAnulacion(1);
    setMotivoRebote('');
    setConfirmacionSegura(false);
    setErrorAnulacion(null);
  };

  const abrirModalCobro = (pedido: PedidoAuditoriaAdmin) => {
    const res = calcularResumenPedido(pedido);
    const { totalRedondeado } = redondearComercialBs(res.totalBs);
    setPedidoCobrar(pedido);
    setFechaPagoCobro(hoyBolivia);
    setMetodoPagoCobro('EFECTIVO');
    setMontoCobroInput(totalRedondeado.toFixed(2));
    setObsCobroInput('');
    setErrorCobro(null);
  };

  const confirmarRegistrarCobro = async () => {
    if (!pedidoCobrar || guardandoCobro) return;
    setErrorCobro(null);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaPagoCobro.trim())) {
      setErrorCobro('Selecciona una fecha de pago válida.');
      return;
    }

    const cleanMonto = montoCobroInput.replace(',', '.').trim();
    const montoParsed = Number.parseFloat(cleanMonto);
    if (!Number.isFinite(montoParsed) || montoParsed < 0) {
      setErrorCobro('Ingresa un monto cobrado válido mayor o igual a 0.00 Bs.');
      return;
    }

    setGuardandoCobro(true);
    try {
      const resultado = await registrarCobroPedidoAdminAction({
        id_pedido: pedidoCobrar.id_pedido,
        fecha_pago: fechaPagoCobro.trim(),
        metodo_pago: metodoPagoCobro,
        monto_cobrado_bs: Number(montoParsed.toFixed(2)),
        observacion: obsCobroInput.trim(),
      });

      if (!resultado.ok) {
        setErrorCobro(resultado.error);
        return;
      }

      const actualizado: PedidoAuditoriaAdmin = {
        ...pedidoCobrar,
        estado_cobro: resultado.data.estado_cobro,
        monto_cobrado_bs: resultado.data.monto_cobrado_bs,
        fecha_entrega: resultado.data.fecha_entrega,
        observacion_entrega: resultado.data.observacion_entrega,
      };

      setPedidoOverrides((prev) => ({
        base: pedidos,
        byId: {
          ...(prev.base === pedidos ? prev.byId : {}),
          [actualizado.id_pedido]: actualizado,
        },
      }));

      if (pedidoAuditar?.id_pedido === actualizado.id_pedido) {
        setPedidoAuditar(actualizado);
      }

      const labelNota =
        formatNota(pedidoCobrar.nro_nota_venta) ??
        formatPedidoCode(pedidoCobrar.id_pedido);

      setToastFeedback(
        `Cobro registrado en ${labelNota}: ${resultado.data.estado_cobro} · ${formatBs(resultado.data.monto_cobrado_bs)} (${formatFechaSoloDia(fechaPagoCobro)}).`
      );
      setPedidoCobrar(null);
      router.refresh();
    } catch {
      setErrorCobro(
        'Ocurrió un error inesperado al registrar el cobro en el servidor.'
      );
    } finally {
      setGuardandoCobro(false);
    }
  };

  const confirmarAnulacionRebote = async () => {
    if (
      !pedidoAnular ||
      motivoRebote.trim().length < 10 ||
      !confirmacionSegura
    ) {
      return;
    }

    setProcesandoAnulacion(true);
    setErrorAnulacion(null);

    try {
      const resultado = await anularPedidoPorReboteAction({
        id_pedido: pedidoAnular.id_pedido,
        motivo_rebote: motivoRebote.trim(),
      });

      if (!resultado.ok) {
        setErrorAnulacion(resultado.error);
        return;
      }

      const kilosReingresar = Number(
        resultado.data.kilos_reingresados_total.toFixed(3)
      );

      const nuevaAnulacion: AnulacionPedidoAdmin = {
        id_anulacion: resultado.data.id_anulacion,
        motivo_rebote: motivoRebote.trim(),
        kilos_reingresados_total: kilosReingresar,
        fecha_anulacion: new Date().toISOString(),
        administrador: {
          id_usuario: perfilAdmin.id_usuario,
          nombre_completo: perfilAdmin.nombre_completo,
        },
      };

      const baseAnulado = pedidosInternos.find(
        (i) => i.id_pedido === pedidoAnular.id_pedido
      );
      if (baseAnulado) {
        const actualizado: PedidoAuditoriaAdmin = {
          ...baseAnulado,
          estado: 'ANULADO' as const,
          anulacion: nuevaAnulacion,
        };
        setPedidoOverrides((prev) => ({
          base: pedidos,
          byId: {
            ...(prev.base === pedidos ? prev.byId : {}),
            [actualizado.id_pedido]: actualizado,
          },
        }));
        if (pedidoAuditar?.id_pedido === actualizado.id_pedido) {
          setPedidoAuditar(actualizado);
        }
      }

      const labelNota =
        formatNota(pedidoAnular.nro_nota_venta) ??
        formatPedidoCode(pedidoAnular.id_pedido);

      setToastFeedback(
        `Nota N° ${labelNota} anulada (Soft Delete). Reingresados ${formatKg(kilosReingresar)} a cámara vía Kardex.`
      );
      setPedidoAnular(null);
      setPasoAnulacion(1);
      setMotivoRebote('');
      setConfirmacionSegura(false);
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
        setErrorAnulacion('El sistema se actualizó. Recargando...');
        window.location.reload();
        return;
      }

      setErrorAnulacion(
        errMsg.trim()
          ? `No se pudo procesar la anulación por rebote: ${errMsg}`
          : 'No se pudo conectar con el servidor para procesar la anulación por rebote.'
      );
    } finally {
      setProcesandoAnulacion(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 pb-10 text-black">
      {toastFeedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border-l-4 border-[#FFCD00] bg-black px-4 py-3 text-white shadow-lg"
        >
          <div className="flex items-center gap-2.5 text-sm">
            <CheckCircle2
              className="h-5 w-5 shrink-0 text-[#FFCD00]"
              strokeWidth={2.2}
            />
            <span className="font-semibold">{toastFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastFeedback(null)}
            className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Cerrar aviso"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ====================================================================
          1. CABECERA EJECUTIVA + ACCIONES DE EXPORTACIÓN
      ==================================================================== */}
      <header className="flex flex-col justify-between gap-3 rounded-2xl border-2 border-black/15 bg-white px-5 py-4 shadow-xs sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-xs bg-[#A30D11] ring-2 ring-[#FFCD00]" />
            <h1 className="text-lg font-black tracking-tight text-black sm:text-xl">
              Pedidos, Historial y Cierre de Caja
            </h1>
            <span className="rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-extrabold text-black">
              {etiquetaFechaActiva}
            </span>
          </div>
          <p className="mt-1 text-xs font-medium text-slate-600 sm:text-sm">
            Control de preventas, despachos, cobros en ruta y anulación por
            rebote ({pedidosInternos.length} registros cargados)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pedidosFiltrados.length === 0}
            onClick={handleExportarExcel}
            className="touch-manipulation inline-flex min-h-[44px] items-center gap-2 rounded-xl border-b-4 border-black bg-[#A30D11] px-4 py-2 text-xs font-extrabold uppercase tracking-wide text-white shadow-sm transition hover:bg-[#870a0d] active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#FFCD00]" />
            <span>Exportar Excel</span>
          </button>

          <button
            type="button"
            disabled={pedidosFiltrados.length === 0}
            onClick={handleExportarCsv}
            className="touch-manipulation inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 border-black bg-white px-3.5 py-2 text-xs font-extrabold uppercase tracking-wide text-black transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Download className="h-4 w-4 text-[#A30D11]" />
            <span>CSV</span>
          </button>
        </div>
      </header>

      {/* ====================================================================
          2. 4 TARJETAS KPI DE CIERRE DE CAJA (EXCLUYENDO ANULADOS)
      ==================================================================== */}
      <section
        aria-label="Indicadores de Cierre de Caja"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Total Vendido / Despachado + Kilos */}
        <article className="rounded-2xl border-2 border-black bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-black uppercase tracking-wider text-slate-600">
              Total Vendido / Despachado
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#A30D11] text-white">
              <Scale className="h-4 w-4 text-[#FFCD00]" strokeWidth={2.4} />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-black tracking-tight tabular-nums text-black">
            {formatBs(kpisCaja.totalVendidoBs)}
          </p>
          <div className="mt-1.5 flex items-center justify-between text-xs font-bold text-slate-700">
            <span className="font-mono tabular-nums text-[#A30D11]">
              {formatKg(kpisCaja.totalKilosKg)}
            </span>
            <span className="text-slate-500">
              {kpisCaja.ordenesActivas} orden(es)
            </span>
          </div>
        </article>

        {/* KPI 2: Cobrado en Efectivo */}
        <article className="rounded-2xl border-2 border-emerald-600/40 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-black uppercase tracking-wider text-emerald-900">
              Cobrado en Efectivo
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
              <Banknote className="h-5 w-5" strokeWidth={2.2} />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-black tracking-tight tabular-nums text-emerald-900">
            {formatBs(kpisCaja.cobradoEfectivoBs)}
          </p>
          <p className="mt-1.5 text-xs font-semibold text-slate-600">
            {kpisCaja.cantEfectivo} nota(s) rendida(s) en caja
          </p>
        </article>

        {/* KPI 3: Cobrado en QR */}
        <article className="rounded-2xl border-2 border-sky-600/40 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-black uppercase tracking-wider text-sky-900">
              Cobrado en QR
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-800">
              <QrCode className="h-5 w-5" strokeWidth={2.2} />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-black tracking-tight tabular-nums text-sky-900">
            {formatBs(kpisCaja.cobradoQrBs)}
          </p>
          <p className="mt-1.5 text-xs font-semibold text-slate-600">
            {kpisCaja.cantQr} transferencia(s) bancaria(s)
          </p>
        </article>

        {/* KPI 4: Por Cobrar / Crédito */}
        <article className="rounded-2xl border-2 border-amber-500/60 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-black uppercase tracking-wider text-amber-950">
              Por Cobrar / Crédito
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
              <Wallet className="h-5 w-5" strokeWidth={2.2} />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-black tracking-tight tabular-nums text-[#A30D11]">
            {formatBs(kpisCaja.porCobrarCreditoBs)}
          </p>
          <p className="mt-1.5 text-xs font-semibold text-slate-600">
            {kpisCaja.cantPorCobrar} orden(es) pendientes o crédito
          </p>
        </article>
      </section>

      {/* ====================================================================
          3. BARRA DE FILTROS INTUITIVA "1-CLIC" (3 FILAS ERGONÓMICAS)
      ==================================================================== */}
      <section
        aria-label="Filtros rápidos de auditoría y cobros"
        className="overflow-hidden rounded-2xl border-2 border-black/15 bg-white shadow-xs"
      >
        <div className="flex h-1.5 w-full">
          <div className="w-2/3 bg-[#A30D11]" />
          <div className="w-1/3 bg-black" />
        </div>

        <div className="space-y-3.5 p-4">
          {/* FILA 1: Pestañas de Estado con Contadores en Vivo */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {
                  id: 'TODOS',
                  label: 'Todos',
                  count: contadoresEstado.TODOS,
                  activeClass: 'border-black bg-black text-white',
                  inactiveClass:
                    'border-slate-300 bg-white text-black hover:bg-slate-50',
                },
                {
                  id: 'PENDIENTE',
                  label: 'Pendientes',
                  count: contadoresEstado.PENDIENTE,
                  activeClass: 'border-amber-700 bg-amber-600 text-white',
                  inactiveClass:
                    'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100',
                },
                {
                  id: 'DESPACHADO',
                  label: 'Despachados',
                  count: contadoresEstado.DESPACHADO,
                  activeClass: 'border-sky-800 bg-sky-700 text-white',
                  inactiveClass:
                    'border-sky-300 bg-sky-50 text-sky-950 hover:bg-sky-100',
                },
                {
                  id: 'ENTREGADO',
                  label: 'Entregados',
                  count: contadoresEstado.ENTREGADO,
                  activeClass: 'border-emerald-800 bg-emerald-700 text-white',
                  inactiveClass:
                    'border-emerald-300 bg-emerald-50 text-emerald-950 hover:bg-emerald-100',
                },
                {
                  id: 'ANULADO',
                  label: 'Anulados',
                  count: contadoresEstado.ANULADO,
                  activeClass: 'border-[#A30D11] bg-[#A30D11] text-white',
                  inactiveClass:
                    'border-red-300 bg-red-50 text-[#A30D11] hover:bg-red-100',
                },
              ] as const
            ).map((tab) => {
              const activo = filtroEstado === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setFiltroEstado(tab.id);
                    setPaginaActual(1);
                  }}
                  className={`touch-manipulation inline-flex min-h-[42px] items-center gap-2 rounded-xl border-2 px-3.5 text-xs font-extrabold transition ${activo ? tab.activeClass : tab.inactiveClass
                    }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-black tabular-nums ${activo
                      ? 'bg-white/20 text-white'
                      : 'bg-black/10 text-black'
                      }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* FILA 2: Filtros Rápidos de Fecha + Método de Cobro */}
          <div className="flex flex-col gap-3 border-t border-slate-200 pt-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Fecha de despacho (o preventa en Pendientes) */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 pr-1 font-mono text-[11px] font-black uppercase text-black">
                <Calendar className="h-3.5 w-3.5 text-[#A30D11]" />
                <span>
                  {filtroEstado === 'PENDIENTE'
                    ? 'Fecha Preventa:'
                    : 'Fecha Despacho:'}
                </span>
              </span>

              {(
                [
                  { id: 'HOY', label: 'Hoy' },
                  { id: 'AYER', label: 'Ayer' },
                  { id: '7DIAS', label: 'Últimos 7 días' },
                  { id: 'TODOS', label: 'Todo el historial' },
                ] as const
              ).map((pill) => {
                const activo = filtroFecha === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => {
                      setFiltroFecha(pill.id);
                      setFechaExacta('');
                      setPaginaActual(1);
                    }}
                    className={`touch-manipulation min-h-[38px] rounded-xl border-2 px-3 text-xs font-extrabold transition ${activo
                      ? 'border-[#A30D11] bg-[#A30D11] text-white shadow-xs'
                      : 'border-slate-300 bg-white text-black hover:bg-slate-50'
                      }`}
                  >
                    {pill.label}
                  </button>
                );
              })}

              <div className="flex items-center gap-1.5 pl-1">
                <input
                  type="date"
                  aria-label="Consultar día puntual de cierre de caja"
                  value={fechaExacta}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFechaExacta(val);
                    setFiltroFecha(val ? 'EXACTA' : 'TODOS');
                    setPaginaActual(1);
                  }}
                  className={`min-h-[38px] rounded-xl border-2 px-2.5 font-mono text-xs font-bold tabular-nums focus:border-[#A30D11] focus:outline-none ${filtroFecha === 'EXACTA'
                    ? 'border-[#A30D11] bg-red-50 text-black'
                    : 'border-slate-300 bg-slate-50 text-black'
                    }`}
                />
                {filtroFecha === 'EXACTA' && fechaExacta && (
                  <button
                    type="button"
                    onClick={() => {
                      setFechaExacta('');
                      setFiltroFecha('TODOS');
                      setPaginaActual(1);
                    }}
                    aria-label="Limpiar fecha exacta"
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-300 bg-slate-100 px-2.5 text-xs font-bold text-black hover:bg-slate-200"
                  >
                    <X className="h-3.5 w-3.5 text-[#A30D11]" />
                    <span>Quitar</span>
                  </button>
                )}
              </div>
            </div>

            {/* Método de Cobro */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="pr-1 font-mono text-[11px] font-black uppercase text-black">
                Cobro:
              </span>
              {(
                [
                  { id: 'TODOS', label: 'Todos' },
                  { id: 'EFECTIVO', label: 'Efectivo' },
                  { id: 'QR', label: 'QR' },
                  { id: 'CREDITO_PENDIENTE', label: 'Crédito / Pendiente' },
                ] as const
              ).map((cobroOpt) => {
                const activo = filtroCobro === cobroOpt.id;
                return (
                  <button
                    key={cobroOpt.id}
                    type="button"
                    onClick={() => {
                      setFiltroCobro(cobroOpt.id);
                      setPaginaActual(1);
                    }}
                    className={`touch-manipulation min-h-[38px] rounded-xl border-2 px-3 text-xs font-extrabold transition ${activo
                      ? 'border-black bg-black text-white'
                      : 'border-slate-300 bg-white text-black hover:bg-slate-50'
                      }`}
                  >
                    {cobroOpt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* FILA 3: Buscador Instantáneo + Botón Restablecer Filtros */}
          <div className="flex flex-col gap-2.5 border-t border-slate-200 pt-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <label htmlFor="buscador-auditoria" className="sr-only">
                Buscar por N° Nota, cliente, vendedor o repartidor
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-slate-500"
                strokeWidth={2.2}
              />
              <input
                id="buscador-auditoria"
                type="text"
                value={busqueda}
                onChange={(e) => {
                  setBusqueda(e.target.value);
                  setPaginaActual(1);
                }}
                placeholder="Buscar por N° Nota (ej. 1033), cliente, vendedor o repartidor..."
                className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-slate-50/70 pr-10 pl-11 text-sm font-semibold text-black shadow-inner transition focus:border-[#A30D11] focus:bg-white focus:outline-none sm:text-base"
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => {
                    setBusqueda('');
                    setPaginaActual(1);
                  }}
                  aria-label="Limpiar búsqueda"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-black"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {hayFiltrosActivos && (
              <button
                type="button"
                onClick={restablecerTodosFiltros}
                className="touch-manipulation inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-[#A30D11] bg-red-50 px-4 text-xs font-black uppercase tracking-wide text-[#A30D11] transition hover:bg-[#A30D11] hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Restablecer todos los filtros</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ====================================================================
          4. LISTADO ESCANEABLE (TABLA DESKTOP + TARJETAS MÓVIL)
      ==================================================================== */}
      <section className="overflow-hidden rounded-2xl border-2 border-black/15 bg-white shadow-xs">
        {pedidosPaginados.length === 0 ? (
          <div className="space-y-3 p-10 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-300 bg-slate-100 text-black">
              <Filter className="h-6 w-6" />
            </div>
            <h3 className="text-base font-black text-black">
              No hay pedidos que coincidan con los filtros activos
            </h3>
            <p className="mx-auto max-w-md text-xs font-medium text-slate-600 sm:text-sm">
              Filtro de fecha actual: <strong>{etiquetaFechaActiva}</strong>.
              Si buscas pedidos de otro día o estado, limpia los filtros.
            </p>
            {hayFiltrosActivos && (
              <button
                type="button"
                onClick={restablecerTodosFiltros}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border-b-4 border-black bg-[#A30D11] px-5 text-xs font-black uppercase text-white transition hover:bg-[#870a0d]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Restablecer todos los filtros</span>
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700">
              <span>
                Toca cualquier pedido para abrir el detalle completo línea por
                línea, imprimir o anular.
              </span>
              <span className="font-mono text-[11px] font-bold text-black">
                {pedidosFiltrados.length} pedido(s) encontrados
              </span>
            </div>

            {/* TABLA DESKTOP */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b-4 border-[#A30D11] bg-black font-mono text-[11px] font-bold uppercase tracking-wider text-white">
                    <th className="px-4 py-3.5">N° Nota</th>
                    <th className="px-3.5 py-3.5">Despacho / Entrega y Preventa</th>
                    <th className="px-3.5 py-3.5">Cliente y Zona</th>
                    <th className="px-3.5 py-3.5">Vendedor / Repartidor</th>
                    <th className="px-3.5 py-3.5 text-right">Kilos</th>
                    <th className="px-3.5 py-3.5 text-right">Monto Total (Bs.)</th>
                    <th className="px-3.5 py-3.5">Estado Pedido</th>
                    <th className="px-4 py-3.5">Método / Estado Cobro</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {pedidosPaginados.map((pedido) => {
                    const res = calcularResumenPedido(pedido);
                    const notaPad = formatNota(pedido.nro_nota_venta);
                    const esAnulado = pedido.estado === 'ANULADO';
                    const esSeleccionado =
                      pedidoAuditar?.id_pedido === pedido.id_pedido;

                    return (
                      <tr
                        key={pedido.id_pedido}
                        onClick={() => setPedidoAuditar(pedido)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setPedidoAuditar(pedido);
                          }
                        }}
                        className={`cursor-pointer transition-colors ${esSeleccionado
                          ? 'bg-amber-50'
                          : esAnulado
                            ? 'bg-red-50/35 hover:bg-red-50/70'
                            : 'hover:bg-slate-50'
                          }`}
                      >
                        <td className="px-4 py-3 align-top">
                          <div className="font-mono text-sm font-black tabular-nums text-black">
                            {notaPad ? (
                              <span>
                                <span className="text-[#A30D11]">#</span>
                                {notaPad}
                              </span>
                            ) : (
                              <span className="text-[#A30D11]">
                                #{formatPedidoCode(pedido.id_pedido)}
                              </span>
                            )}
                          </div>
                          {notaPad && (
                            <div className="font-mono text-[11px] font-bold text-slate-500">
                              #{formatPedidoCode(pedido.id_pedido)}
                            </div>
                          )}
                        </td>

                        <td className="min-w-[195px] space-y-1 px-3.5 py-3 align-top">
                          {pedido.estado === 'PENDIENTE' ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-extrabold text-amber-900">
                              <Clock className="h-3 w-3 text-amber-700" />
                              Pendiente de despacho
                            </span>
                          ) : pedido.fecha_despacho ? (
                            <div className="font-mono text-xs font-extrabold tabular-nums text-black">
                              <span className="mr-1 text-[10px] font-bold uppercase text-slate-500">
                                Desp:
                              </span>
                              {formatFechaCortaBolivia(pedido.fecha_despacho)}
                            </div>
                          ) : (
                            <div className="font-mono text-xs font-bold text-slate-500">
                              Sin despacho
                            </div>
                          )}

                          {pedido.fecha_entrega && (
                            <div className="font-mono text-[11px] font-extrabold tabular-nums text-emerald-800">
                              <span className="mr-1 text-[10px] font-bold uppercase text-emerald-700">
                                Entr:
                              </span>
                              {formatFechaCortaBolivia(pedido.fecha_entrega)}
                            </div>
                          )}

                          <div className="font-mono text-[11px] font-medium tabular-nums text-slate-500">
                            <span className="mr-1 text-[10px] font-bold uppercase text-slate-400">
                              Prev:
                            </span>
                            {formatFechaCortaBolivia(pedido.fecha_preventa)}
                          </div>
                        </td>

                        <td className="max-w-[230px] px-3.5 py-3 align-top">
                          <div className="font-extrabold leading-snug text-black">
                            {pedido.clientes.nombre_comercial}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-black">
                              {pedido.clientes.codigo_cliente_sac}
                            </span>
                            <span className="font-medium text-slate-600">
                              {pedido.clientes.zona.nombre_zona}
                            </span>
                          </div>
                        </td>

                        <td className="max-w-[210px] space-y-1 px-3.5 py-3 align-top text-xs">
                          <div className="font-semibold text-black">
                            <span className="mr-1 font-mono text-[10px] font-bold uppercase text-slate-500">
                              Vend:
                            </span>
                            {pedido.vendedor.nombre_completo}
                          </div>
                          <div className="text-slate-700">
                            <span className="mr-1 font-mono text-[10px] font-bold uppercase text-slate-500">
                              Rep:
                            </span>
                            {pedido.repartidor ? (
                              <span className="font-semibold text-black">
                                {pedido.repartidor.nombre_completo}
                              </span>
                            ) : (
                              <span className="text-slate-400">
                                Sin asignar
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3.5 py-3 text-right align-top font-mono tabular-nums">
                          <div className="text-xs font-extrabold text-black">
                            {formatKg(res.kgEfectivos)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {pedido.estado === 'PENDIENTE'
                              ? 'Estimado'
                              : `Est: ${res.kgEstimados.toFixed(3)}`}
                          </div>
                        </td>

                        <td className="px-3.5 py-3 text-right align-top font-mono tabular-nums">
                          <div
                            className={`text-sm font-black ${esAnulado
                              ? 'text-slate-400 line-through decoration-[#A30D11] decoration-2'
                              : 'text-black'
                              }`}
                          >
                            {formatBs(res.totalBs)}
                          </div>
                          {!esAnulado &&
                            pedido.monto_cobrado_bs !== null &&
                            pedido.monto_cobrado_bs !== undefined && (
                              <div className="mt-0.5 text-[11px] font-bold text-emerald-700">
                                Cobrado: {formatBs(pedido.monto_cobrado_bs)}
                              </div>
                            )}
                        </td>

                        <td className="px-3.5 py-3 align-top">
                          {renderEstadoPedidoBadge(pedido)}
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="flex flex-col items-start gap-1.5">
                            {renderBadgeEstadoCobro(pedido.estado_cobro, 'sm')}
                            {renderBadgeModalidad(pedido, 'sm')}
                            {esPedidoPorCobrarAdmin(pedido) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  abrirModalCobro(pedido);
                                }}
                                className="mt-0.5 inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-emerald-700 bg-emerald-600 px-2 py-1 text-[11px] font-black text-white shadow-xs transition hover:bg-emerald-700"
                              >
                                <Wallet className="h-3 w-3" />
                                <span>Registrar Cobro</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* VISTA MÓVIL / TABLET */}
            <div className="divide-y divide-slate-200 lg:hidden">
              {pedidosPaginados.map((pedido) => {
                const res = calcularResumenPedido(pedido);
                const notaPad = formatNota(pedido.nro_nota_venta);
                const esAnulado = pedido.estado === 'ANULADO';

                return (
                  <article
                    key={pedido.id_pedido}
                    onClick={() => setPedidoAuditar(pedido)}
                    className={`cursor-pointer space-y-2.5 p-4 transition active:bg-slate-100 ${esAnulado ? 'bg-red-50/30' : 'bg-white'
                      }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-base font-black text-black">
                            {notaPad
                              ? `#${notaPad}`
                              : `#${formatPedidoCode(pedido.id_pedido)}`}
                          </span>
                          {notaPad && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                              #{formatPedidoCode(pedido.id_pedido)}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 space-y-0.5">
                          {pedido.estado === 'PENDIENTE' ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-extrabold text-amber-900">
                              <Clock className="h-3 w-3 text-amber-700" />
                              Pendiente de despacho
                            </span>
                          ) : pedido.fecha_despacho ? (
                            <p className="font-mono text-xs font-extrabold tabular-nums text-black">
                              Desp: {formatFechaCortaBolivia(pedido.fecha_despacho)}
                            </p>
                          ) : (
                            <p className="font-mono text-xs font-bold text-slate-500">
                              Sin despacho
                            </p>
                          )}
                          {pedido.fecha_entrega && (
                            <p className="font-mono text-[11px] font-bold tabular-nums text-emerald-800">
                              Entr: {formatFechaCortaBolivia(pedido.fecha_entrega)}
                            </p>
                          )}
                          <p className="font-mono text-[11px] font-medium tabular-nums text-slate-500">
                            Prev (Ingreso): {formatFechaCortaBolivia(pedido.fecha_preventa)}
                          </p>
                        </div>
                      </div>

                      {renderEstadoPedidoBadge(pedido)}
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs">
                      <div className="font-extrabold text-black">
                        {pedido.clientes.nombre_comercial}
                      </div>
                      <div className="mt-0.5 text-slate-600">
                        {pedido.clientes.codigo_cliente_sac} •{' '}
                        {pedido.clientes.zona.nombre_zona}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 border-t border-slate-200 pt-1.5 text-slate-700">
                        <span>
                          <strong>Vend:</strong> {pedido.vendedor.nombre_completo}
                        </span>
                        {pedido.repartidor && (
                          <span>
                            <strong>Rep:</strong>{' '}
                            {pedido.repartidor.nombre_completo}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {renderBadgeEstadoCobro(pedido.estado_cobro, 'sm')}
                        {renderBadgeModalidad(pedido, 'sm')}
                        {esPedidoPorCobrarAdmin(pedido) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              abrirModalCobro(pedido);
                            }}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-700 bg-emerald-600 px-2.5 py-1 text-[11px] font-black text-white shadow-xs transition hover:bg-emerald-700"
                          >
                            <Wallet className="h-3 w-3" />
                            <span>Registrar Cobro</span>
                          </button>
                        )}
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xs font-bold text-slate-600">
                          {formatKg(res.kgEfectivos)}
                        </div>
                        <div
                          className={`text-sm font-black ${esAnulado
                            ? 'text-slate-400 line-through'
                            : 'text-[#A30D11]'
                            }`}
                        >
                          {formatBs(res.totalBs)}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {/* Paginación */}
        <footer className="flex flex-col justify-between gap-3 border-t-2 border-slate-200 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700 sm:text-sm">
            <span className="font-mono tabular-nums">
              Mostrando{' '}
              <strong className="text-black">
                {totalRegistros === 0 ? 0 : indiceInicio + 1}–{indiceFin}
              </strong>{' '}
              de <strong className="text-black">{totalRegistros}</strong> órdenes
            </span>

            <div className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white p-1">
              {([15, 30, 50] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    setItemsPorPagina(size);
                    setPaginaActual(1);
                  }}
                  className={`min-h-[34px] rounded-lg px-2.5 font-mono text-xs font-bold transition-colors ${itemsPorPagina === size
                    ? 'bg-[#A30D11] font-black text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                    }`}
                >
                  {size}
                </button>
              ))}
              <span className="px-1.5 text-[11px] font-medium text-slate-500">
                / pág
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={paginaSegura <= 1}
              onClick={() => setPaginaActual((p) => Math.max(1, p - 1))}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-slate-300 bg-white px-3.5 text-xs font-bold text-black transition-colors hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Anterior</span>
            </button>

            <span className="rounded-xl bg-black px-3 py-2 font-mono text-xs font-bold tabular-nums text-white">
              {paginaSegura} / {totalPaginas}
            </span>

            <button
              type="button"
              disabled={paginaSegura >= totalPaginas}
              onClick={() =>
                setPaginaActual((p) => Math.min(totalPaginas, p + 1))
              }
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-slate-300 bg-white px-3.5 text-xs font-bold text-black transition-colors hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-40"
            >
              <span>Siguiente</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </footer>
      </section>

      {/* ====================================================================
          DRAWER LATERAL: DETALLE COMPLETO DE PEDIDO, IMPRESIÓN Y ANULACIÓN
      ==================================================================== */}
      {pedidoAuditar && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="drawer-auditoria-titulo"
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setPedidoAuditar(null)}
        >
          <aside
            className="flex h-full w-full max-w-2xl flex-col overflow-hidden border-l-2 border-black bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-2 w-full shrink-0">
              <div className="w-2/3 bg-[#A30D11]" />
              <div className="w-1/3 bg-black" />
            </div>

            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {renderEstadoPedidoBadge(pedidoAuditar)}
                  {renderBadgeModalidad(pedidoAuditar, 'md')}
                  {renderBadgeEstadoCobro(pedidoAuditar.estado_cobro, 'md')}
                  {pedidoAuditar.nro_documento_sac !== null &&
                    pedidoAuditar.nro_documento_sac !== undefined && (
                      <span className="rounded-lg border border-slate-300 bg-white px-2 py-0.5 font-mono text-xs font-bold text-black">
                        SAC N° {pedidoAuditar.nro_documento_sac}
                      </span>
                    )}
                </div>
                <h2
                  id="drawer-auditoria-titulo"
                  className="mt-2 font-mono text-lg font-black tabular-nums text-black sm:text-xl"
                >
                  {formatNota(pedidoAuditar.nro_nota_venta)
                    ? `Nota N° ${formatNota(pedidoAuditar.nro_nota_venta)}`
                    : 'Pedido sin Nota Asignada'}{' '}
                  <span className="text-sm font-bold text-slate-500">
                    (#{formatPedidoCode(pedidoAuditar.id_pedido)})
                  </span>
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setPedidoAuditar(null)}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-slate-300 bg-white text-black hover:bg-slate-100"
                aria-label="Cerrar panel de detalle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {pedidoAuditar.estado === 'ANULADO' &&
                pedidoAuditar.anulacion && (
                  <div className="space-y-2 rounded-xl border-2 border-[#A30D11] bg-red-50 p-4">
                    <div className="flex items-center justify-between gap-2 text-sm font-extrabold text-[#A30D11]">
                      <span className="flex items-center gap-2">
                        <ShieldAlert className="h-5 w-5 shrink-0" />
                        NOTA ANULADA POR REBOTE
                      </span>
                      <span className="rounded bg-[#A30D11] px-2 py-0.5 font-mono text-xs font-bold text-white">
                        +
                        {formatKg(
                          pedidoAuditar.anulacion.kilos_reingresados_total
                        )}{' '}
                        Kardex
                      </span>
                    </div>
                    <p className="rounded-lg border border-red-200 bg-white p-2.5 text-xs text-black">
                      <strong>Motivo:</strong>{' '}
                      {pedidoAuditar.anulacion.motivo_rebote}
                    </p>
                    <div className="flex flex-wrap justify-between gap-2 text-[11px] font-semibold text-slate-700">
                      <span>
                        Autorizó:{' '}
                        <strong>
                          {pedidoAuditar.anulacion.administrador
                            ?.nombre_completo ?? 'Gerencia'}
                        </strong>
                      </span>
                      <span className="font-mono">
                        {formatFechaCortaBolivia(
                          pedidoAuditar.anulacion.fecha_anulacion
                        )}
                      </span>
                    </div>
                  </div>
                )}

              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-2">
                <div className="space-y-1">
                  <span className="font-mono text-[10px] font-bold uppercase text-slate-500">
                    Cliente y Zona
                  </span>
                  <div className="flex items-start gap-1.5 text-sm font-black text-black">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#A30D11]" />
                    <span>{pedidoAuditar.clientes.nombre_comercial}</span>
                  </div>
                  <div className="pl-5 text-slate-700">
                    <strong className="font-mono">
                      {pedidoAuditar.clientes.codigo_cliente_sac}
                    </strong>{' '}
                    • {pedidoAuditar.clientes.zona.nombre_zona}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="font-mono text-[10px] font-bold uppercase text-slate-500">
                    Trazabilidad Operativa
                  </span>
                  <div className="text-slate-800">
                    <strong>Despacho:</strong>{' '}
                    {pedidoAuditar.estado === 'PENDIENTE' ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-amber-900">
                        Pendiente de despacho
                      </span>
                    ) : pedidoAuditar.fecha_despacho ? (
                      <span>
                        {pedidoAuditar.despachador?.nombre_completo ?? 'Planta'}{' '}
                        (
                        <span className="font-mono font-bold text-black">
                          {formatFechaCortaBolivia(pedidoAuditar.fecha_despacho)}
                        </span>
                        )
                      </span>
                    ) : (
                      'Sin despacho registrado'
                    )}
                  </div>
                  <div className="text-slate-800">
                    <strong>Entrega / Cobro:</strong>{' '}
                    {pedidoAuditar.fecha_entrega ? (
                      <span>
                        {pedidoAuditar.repartidor?.nombre_completo ??
                          'Repartidor'}{' '}
                        (
                        <span className="font-mono font-bold text-emerald-800">
                          {formatFechaCortaBolivia(pedidoAuditar.fecha_entrega)}
                        </span>
                        )
                      </span>
                    ) : pedidoAuditar.repartidor ? (
                      pedidoAuditar.repartidor.nombre_completo
                    ) : (
                      'Sin entrega registrada'
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-600">
                    <User className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span>
                      <strong>Preventa (Ingreso):</strong>{' '}
                      {pedidoAuditar.vendedor.nombre_completo} (
                      <span className="font-mono">
                        {formatFechaCortaBolivia(pedidoAuditar.fecha_preventa)}
                      </span>
                      )
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 border-t border-slate-200 pt-2.5 sm:col-span-2">
                  {(() => {
                    const resAud = calcularResumenPedido(pedidoAuditar);
                    const redAud = redondearComercialBs(resAud.totalBs);
                    return (
                      <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                        <span className="block font-mono text-[10px] font-bold uppercase text-slate-500">
                          Total a Cobrar
                        </span>
                        <strong className="font-mono text-sm font-black tabular-nums text-black">
                          {formatBs(redAud.totalRedondeado)}
                        </strong>
                        {redAud.ajusteRedondeo !== 0 && (
                          <span className="block font-mono text-[10px] font-bold tabular-nums text-slate-500">
                            Exacto: {formatBs(redAud.subtotalExacto)}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <span className="block font-mono text-[10px] font-bold uppercase text-slate-500">
                      Cobrado
                    </span>
                    <strong className="font-mono text-sm font-black tabular-nums text-emerald-800">
                      {pedidoAuditar.monto_cobrado_bs !== null &&
                        pedidoAuditar.monto_cobrado_bs !== undefined
                        ? formatBs(pedidoAuditar.monto_cobrado_bs)
                        : 'Pendiente'}
                    </strong>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <span className="block font-mono text-[10px] font-bold uppercase text-slate-500">
                      Kilos Totales
                    </span>
                    <strong className="font-mono text-sm font-black tabular-nums text-black">
                      {formatKg(calcularResumenPedido(pedidoAuditar).kgEfectivos)}
                    </strong>
                  </div>
                </div>

                {(pedidoAuditar.observacion_preventa ||
                  pedidoAuditar.observaciones) && (
                    <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-black sm:col-span-2">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#A30D11]" />
                      <div>
                        <strong>Obs. Preventa / Despacho:</strong>{' '}
                        {pedidoAuditar.observacion_preventa ??
                          pedidoAuditar.observaciones}
                      </div>
                    </div>
                  )}

                {pedidoAuditar.observacion_entrega && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-amber-950 sm:col-span-2">
                    <Truck className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                    <div>
                      <strong>Obs. Entrega (Repartidor):</strong>{' '}
                      {pedidoAuditar.observacion_entrega}
                    </div>
                  </div>
                )}
              </div>

              {/* Desglose línea por línea */}
              <div className="overflow-hidden rounded-xl border border-slate-300">
                <div className="flex items-center justify-between bg-black px-3.5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-white">
                  <span>Desglose Línea por Línea</span>
                  <span>{pedidoAuditar.detalle_pedidos.length} ítem(s)</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-100 font-mono uppercase text-black">
                        <th className="px-3 py-2.5">Producto</th>
                        <th className="px-3 py-2.5 text-right">Est. (kg)</th>
                        <th className="px-3 py-2.5 text-right">Real (kg)</th>
                        <th className="px-3 py-2.5 text-right">P. Unit</th>
                        <th className="px-3 py-2.5 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {pedidoAuditar.detalle_pedidos.map((det) => {
                        const esCort = Boolean(
                          det.es_cortesia ||
                          pedidoAuditar.es_pedido_cortesia_pura
                        );
                        const kilosReales = Number(
                          det.kilos_reales ?? det.kilos_estimados ?? 0
                        );
                        return (
                          <tr
                            key={det.id_detalle}
                            className={esCort ? 'bg-amber-50/70' : 'bg-white'}
                          >
                            <td className="px-3 py-2.5">
                              <div className="flex flex-wrap items-center gap-1.5 font-bold text-black">
                                <span>{det.producto.nombre_producto}</span>
                                {esCort && (
                                  <span className="inline-flex items-center gap-1 rounded bg-[#FFCD00] px-1.5 py-0.5 font-mono text-[10px] font-black text-black">
                                    <Gift className="h-3 w-3 text-[#A30D11]" />
                                    CORTESÍA
                                  </span>
                                )}
                              </div>
                              <div className="font-mono text-[11px] text-slate-600">
                                {det.producto.codigo_sku} •{' '}
                                {det.producto.formato}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                              {Number(det.kilos_estimados).toFixed(3)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-black">
                              {pedidoAuditar.estado === 'PENDIENTE'
                                ? '—'
                                : kilosReales.toFixed(3)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800">
                              {esCort
                                ? 'Bs. 0.00'
                                : formatBs(det.precio_unitario_congelado)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-black tabular-nums text-black">
                              {esCort ? 'Bs. 0.00' : formatBs(det.subtotal_bs)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {(() => {
                  const resAud = calcularResumenPedido(pedidoAuditar);
                  const redAud = redondearComercialBs(resAud.totalBs);
                  return (
                    <div className="space-y-1 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                      <div className="flex items-center justify-between text-slate-700">
                        <span className="font-semibold">
                          Subtotal exacto (Bs.):
                        </span>
                        <span className="font-mono font-bold tabular-nums text-black">
                          {formatBs(redAud.subtotalExacto)}
                        </span>
                      </div>
                      {redAud.ajusteRedondeo !== 0 && (
                        <div className="flex items-center justify-between text-slate-700">
                          <span className="font-semibold">Redondeo (Bs.):</span>
                          <span className="font-mono font-bold tabular-nums text-black">
                            {formatearAjusteRedondeoBs(redAud.ajusteRedondeo)}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between border-t border-slate-200 pt-1.5 text-sm">
                        <span className="font-black uppercase text-black">
                          Total a Cobrar (Bs.):
                        </span>
                        <strong className="font-mono text-base font-black tabular-nums text-[#A30D11]">
                          {formatBs(redAud.totalRedondeado)}
                        </strong>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                {esPedidoPorCobrarAdmin(pedidoAuditar) && (
                  <button
                    type="button"
                    onClick={() => abrirModalCobro(pedidoAuditar)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border-b-4 border-emerald-950 bg-emerald-600 px-3.5 text-xs font-black uppercase text-white transition hover:bg-emerald-700"
                  >
                    <Wallet className="h-4 w-4" />
                    <span>Registrar Cobro</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    router.push(`/despacho/imprimir/${pedidoAuditar.id_pedido}`)
                  }
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 border-black bg-white px-3.5 text-xs font-extrabold text-black transition hover:bg-slate-100"
                >
                  <Printer className="h-4 w-4 text-[#A30D11]" />
                  <span>Ver / Imprimir Nota Térmica</span>
                </button>

                {pedidoAuditar.estado !== 'ANULADO' && (
                  <button
                    type="button"
                    onClick={() => abrirModalEdicion(pedidoAuditar)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 border-slate-300 bg-white px-3.5 text-xs font-bold text-black transition hover:bg-slate-100"
                  >
                    <Edit3 className="h-4 w-4 text-amber-700" />
                    <span>Editar Pesos</span>
                  </button>
                )}

                {pedidoAuditar.estado === 'DESPACHADO' &&
                  perfilAdmin.puede_anular_despachos && (
                    <button
                      type="button"
                      onClick={() => abrirModalAnulacion(pedidoAuditar)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 border-[#A30D11] bg-red-50 px-3.5 text-xs font-extrabold text-[#A30D11] transition hover:bg-[#A30D11] hover:text-white"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>Anular Pedido</span>
                    </button>
                  )}
              </div>

              <button
                type="button"
                onClick={() => setPedidoAuditar(null)}
                className="min-h-[44px] rounded-xl bg-black px-5 text-xs font-extrabold text-white transition hover:bg-slate-800"
              >
                Cerrar
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* ====================================================================
          MODAL 2: EDICIÓN CONTROLADA DE ORDEN / PESOS
      ==================================================================== */}
      {pedidoEditar && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-edicion-titulo"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => !guardandoEdicion && setPedidoEditar(null)}
        >
          <div
            className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border-2 border-slate-300 bg-white shadow-2xl sm:max-w-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-2 w-full shrink-0">
              <div className="w-2/3 bg-black" />
              <div className="w-1/3 bg-[#FFCD00]" />
            </div>

            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
              <div>
                <span className="rounded bg-[#FFCD00] px-2 py-0.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-black">
                  AJUSTE ADMINISTRATIVO
                </span>
                <h2
                  id="modal-edicion-titulo"
                  className="mt-1 font-mono text-lg font-extrabold tabular-nums text-black"
                >
                  Editar Orden #{formatPedidoCode(pedidoEditar.id_pedido)}{' '}
                  {formatNota(pedidoEditar.nro_nota_venta)
                    ? `(Nota N° ${formatNota(pedidoEditar.nro_nota_venta)})`
                    : ''}
                </h2>
              </div>

              <button
                type="button"
                disabled={guardandoEdicion}
                onClick={() => setPedidoEditar(null)}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                aria-label="Cerrar edición"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto p-5">
              {errorEdicion && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border-2 border-red-600 bg-red-50 p-3 text-xs font-extrabold text-red-900"
                >
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                  <span>{errorEdicion}</span>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                Cliente: <strong>{pedidoEditar.clientes.nombre_comercial}</strong>{' '}
                (
                <span className="font-mono">
                  {pedidoEditar.clientes.codigo_cliente_sac}
                </span>
                )
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wide text-slate-800">
                  Detalle de Productos y Pesaje (Kg)
                </div>
                <div className="space-y-2">
                  {pedidoEditar.detalle_pedidos.map((det) => {
                    const actual = detallesEdit.find(
                      (e) => e.id_detalle === det.id_detalle
                    );
                    return (
                      <div
                        key={det.id_detalle}
                        className="flex flex-col justify-between gap-3 rounded-xl border-2 border-slate-200 bg-white p-3 sm:flex-row sm:items-center"
                      >
                        <div>
                          <div className="flex items-center gap-1.5 text-sm font-bold text-black">
                            <span>{det.producto.nombre_producto}</span>
                            {det.es_cortesia && (
                              <span className="rounded bg-[#FFCD00] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-black">
                                CORTESÍA
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-slate-500">
                            {det.producto.codigo_sku} • Precio:{' '}
                            {formatBs(det.precio_unitario_congelado)}/kg
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:w-64">
                          <div>
                            <label className="mb-0.5 block font-mono text-[10px] font-bold uppercase text-slate-500">
                              Kg Estimado
                            </label>
                            <input
                              type="number"
                              step="0.001"
                              min="0.001"
                              value={
                                actual?.kilos_estimados ?? det.kilos_estimados
                              }
                              onChange={(e) => {
                                const val = parseFloat(e.target.value) || 0;
                                setDetallesEdit((prev) =>
                                  prev.map((item) =>
                                    item.id_detalle === det.id_detalle
                                      ? { ...item, kilos_estimados: val }
                                      : item
                                  )
                                );
                              }}
                              className="min-h-[44px] w-full rounded-lg border-2 border-slate-200 bg-slate-50 px-2.5 font-mono text-sm font-bold tabular-nums text-black focus:border-[#A30D11] focus:bg-white focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-0.5 block font-mono text-[10px] font-bold uppercase text-slate-500">
                              Kg Real
                            </label>
                            <input
                              type="number"
                              step="0.001"
                              min="0.001"
                              disabled={pedidoEditar.estado === 'PENDIENTE'}
                              value={
                                actual?.kilos_reales ??
                                Number(
                                  det.kilos_reales ?? det.kilos_estimados ?? 0
                                )
                              }
                              onChange={(e) => {
                                const val = parseFloat(e.target.value) || 0;
                                setDetallesEdit((prev) =>
                                  prev.map((item) =>
                                    item.id_detalle === det.id_detalle
                                      ? { ...item, kilos_reales: val }
                                      : item
                                  )
                                );
                              }}
                              className="min-h-[44px] w-full rounded-lg border-2 border-slate-200 bg-slate-50 px-2.5 font-mono text-sm font-bold tabular-nums text-black focus:border-[#A30D11] focus:bg-white focus:outline-none disabled:opacity-45"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="obs-editar-input"
                  className="text-xs font-extrabold uppercase tracking-wide text-slate-800"
                >
                  Observaciones de Auditoría / Despacho
                </label>
                <textarea
                  id="obs-editar-input"
                  value={observacionesEdit}
                  onChange={(e) => setObservacionesEdit(e.target.value)}
                  placeholder="Notas operativas de la orden..."
                  className="min-h-[84px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 p-3 text-base text-black focus:border-[#A30D11] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setPedidoEditar(null)}
                disabled={guardandoEdicion}
                className="min-h-[48px] rounded-xl border-2 border-slate-300 bg-white px-4 text-xs font-bold text-black hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={guardandoEdicion}
                onClick={guardarEdicionPedido}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-b-4 border-[#FFCD00] bg-black px-5 text-xs font-extrabold text-white transition-all hover:bg-slate-800 active:translate-y-[2px] disabled:opacity-50 sm:text-sm"
              >
                <Check className="h-4 w-4 text-[#FFCD00]" strokeWidth={2.5} />
                <span>
                  {guardandoEdicion ? 'Guardando...' : 'Guardar Cambios'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL 3: ANULACIÓN POR REBOTE EN 2 PASOS (RF-15, CU-A02)
      ==================================================================== */}
      {pedidoAnular && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-rebote-titulo"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => !procesandoAnulacion && setPedidoAnular(null)}
        >
          <div
            className="flex max-h-[94vh] w-full flex-col overflow-hidden rounded-t-2xl border-2 border-slate-300 bg-white shadow-2xl sm:max-w-xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-2 w-full shrink-0 bg-[#A30D11]" />

            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-red-50/60 px-5 py-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#A30D11] text-white">
                  <AlertTriangle className="h-5 w-5" strokeWidth={2.2} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#A30D11]">
                      CU-A02 • SOFT DELETE + KARDEX
                    </span>
                    <span className="rounded bg-black px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#FFCD00]">
                      Paso {pasoAnulacion} de 2
                    </span>
                  </div>
                  <h2
                    id="modal-rebote-titulo"
                    className="mt-0.5 text-lg font-extrabold text-black"
                  >
                    {pasoAnulacion === 1
                      ? 'Registrar Motivo de Rebote'
                      : 'Confirmación Final de Anulación'}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                disabled={procesandoAnulacion}
                onClick={() => setPedidoAnular(null)}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                aria-label="Cancelar anulación"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {pasoAnulacion === 1 ? (
              <>
                <div className="space-y-4 overflow-y-auto p-5">
                  <div className="rounded-r-xl border-l-4 border-[#FFCD00] bg-amber-50 p-3.5 text-sm leading-relaxed text-slate-800">
                    Vas a iniciar la anulación de la{' '}
                    <strong className="font-mono">
                      Nota N°{' '}
                      {formatNota(pedidoAnular.nro_nota_venta) ??
                        formatPedidoCode(pedidoAnular.id_pedido)}
                    </strong>{' '}
                    ({pedidoAnular.clientes.nombre_comercial}). Se reingresarán{' '}
                    <strong className="font-mono tabular-nums text-[#A30D11]">
                      {formatKg(
                        calcularResumenPedido(pedidoAnular).kgRealesTotales
                      )}
                    </strong>{' '}
                    al inventario físico mediante Kardex.
                  </div>

                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <div className="flex justify-between bg-slate-100 px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-slate-600">
                      <span>Producto a reingresar a stock_fisico_kilos</span>
                      <span>Kilos Reales</span>
                    </div>
                    <ul className="divide-y divide-slate-200 text-xs">
                      {pedidoAnular.detalle_pedidos.map((det) => {
                        const kilosDevolver = Number(
                          det.kilos_reales ?? det.kilos_estimados ?? 0
                        );
                        return (
                          <li
                            key={det.id_detalle}
                            className="flex items-center justify-between gap-2 bg-white px-3.5 py-2.5"
                          >
                            <div>
                              <span className="font-bold text-black">
                                {det.producto.nombre_producto}
                              </span>
                              {det.es_cortesia && (
                                <span className="ml-2 rounded bg-[#FFCD00]/40 px-1.5 py-0.5 font-mono text-[10px] font-bold text-black">
                                  Cortesía
                                </span>
                              )}
                              <span className="block font-mono text-[11px] text-slate-500">
                                {det.producto.codigo_sku}
                              </span>
                            </div>
                            <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 font-mono font-extrabold tabular-nums text-emerald-700">
                              +{formatKg(kilosDevolver)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="motivo-rebote-input"
                        className="text-xs font-extrabold uppercase tracking-wide text-slate-800"
                      >
                        Motivo del Rebote / Devolución{' '}
                        <span className="text-[#A30D11]">*</span>
                      </label>
                      <span
                        className={`font-mono text-[11px] font-bold tabular-nums ${motivoRebote.trim().length >= 10
                          ? 'text-emerald-700'
                          : 'text-slate-400'
                          }`}
                      >
                        {motivoRebote.trim().length}/10 mín.
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {MOTIVOS_FRECUENTES.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setMotivoRebote(chip)}
                          className="min-h-[36px] rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200/70"
                        >
                          + {chip}
                        </button>
                      ))}
                    </div>

                    <textarea
                      id="motivo-rebote-input"
                      value={motivoRebote}
                      onChange={(e) => setMotivoRebote(e.target.value)}
                      placeholder="Describa el motivo detallado de la devolución en ruta o rechazo del cliente (mínimo 10 caracteres)..."
                      className="min-h-[96px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 p-3 text-base text-black shadow-inner transition-all placeholder:text-slate-400 focus:border-[#A30D11] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setPedidoAnular(null)}
                    className="min-h-[48px] rounded-xl border-2 border-slate-300 bg-white px-4 text-xs font-bold text-black transition-colors hover:bg-slate-100"
                  >
                    Cancelar
                  </button>

                  <button
                    type="button"
                    disabled={motivoRebote.trim().length < 10}
                    onClick={() => {
                      setConfirmacionSegura(false);
                      setErrorAnulacion(null);
                      setPasoAnulacion(2);
                    }}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-b-4 border-[#FFCD00] bg-black px-5 text-xs font-extrabold text-white transition-all hover:bg-slate-800 active:translate-y-[2px] disabled:pointer-events-none disabled:opacity-45 sm:text-sm"
                  >
                    <span>Continuar a Verificación</span>
                    <ChevronRight
                      className="h-4 w-4 text-[#FFCD00]"
                      strokeWidth={2.5}
                    />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-4 overflow-y-auto p-5">
                  {errorAnulacion && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-xl border-2 border-red-600 bg-red-50 p-3 text-xs font-extrabold text-red-900"
                    >
                      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                      <span>{errorAnulacion}</span>
                    </div>
                  )}

                  <div className="space-y-3 rounded-2xl border-2 border-[#A30D11] bg-red-50 p-4">
                    <div className="flex items-center gap-2.5 text-[#A30D11]">
                      <ShieldAlert
                        className="h-6 w-6 shrink-0"
                        strokeWidth={2.4}
                      />
                      <h3 className="text-base font-extrabold">
                        ¿Estás completamente seguro de anular esta venta?
                      </h3>
                    </div>

                    <p className="text-xs leading-relaxed text-red-950 sm:text-sm">
                      Esta operación marcará la nota como{' '}
                      <strong>ANULADA (Soft Delete)</strong>, la descontará del
                      total facturado en Bolivianos y devolverá el peso físico al
                      stock de cámara bajo tu usuario administrador (
                      <strong>{perfilAdmin.nombre_completo}</strong>).
                    </p>

                    <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
                      <div className="rounded-xl border border-red-200 bg-white p-3">
                        <span className="block text-slate-500">
                          Nota / Orden:
                        </span>
                        <strong className="font-mono text-sm tabular-nums text-black">
                          {formatNota(pedidoAnular.nro_nota_venta)
                            ? `N° ${formatNota(pedidoAnular.nro_nota_venta)}`
                            : `#${formatPedidoCode(pedidoAnular.id_pedido)}`}
                        </strong>
                      </div>
                      <div className="rounded-xl border border-red-200 bg-white p-3">
                        <span className="block text-slate-500">
                          Monto Anulado:
                        </span>
                        <strong className="font-mono text-sm tabular-nums text-[#A30D11]">
                          {formatBs(
                            calcularResumenPedido(pedidoAnular).totalBs
                          )}
                        </strong>
                      </div>
                      <div className="col-span-2 flex items-center justify-between rounded-xl border border-red-200 bg-white p-3">
                        <span className="font-medium text-slate-600">
                          Reingreso automático Kardex:
                        </span>
                        <strong className="font-mono text-sm tabular-nums text-emerald-700">
                          +
                          {formatKg(
                            calcularResumenPedido(pedidoAnular).kgRealesTotales
                          )}
                        </strong>
                      </div>
                    </div>

                    <div className="rounded-xl border border-red-200 bg-white p-3 text-xs text-slate-700">
                      <span className="mb-0.5 block font-mono text-[10px] font-bold uppercase text-slate-400">
                        Motivo declarado:
                      </span>
                      &ldquo;{motivoRebote.trim()}&rdquo;
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border-2 border-slate-300 bg-slate-50 p-3.5 transition-colors select-none hover:bg-slate-100/80">
                    <input
                      type="checkbox"
                      checked={confirmacionSegura}
                      onChange={(e) => setConfirmacionSegura(e.target.checked)}
                      className="mt-0.5 h-5 w-5 rounded border-slate-400 text-[#A30D11] focus:ring-[#FFCD00]"
                    />
                    <span className="text-xs leading-snug font-bold text-black sm:text-sm">
                      Sí, confirmo que la mercadería retornó físicamente y
                      autorizo anular la venta y reingresar el stock al Kardex.
                    </span>
                  </label>
                </div>

                <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:flex-row sm:justify-between">
                  <button
                    type="button"
                    onClick={() => setPasoAnulacion(1)}
                    disabled={procesandoAnulacion}
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border-2 border-slate-300 bg-white px-4 text-xs font-bold text-black transition-colors hover:bg-slate-100"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Volver y revisar motivo</span>
                  </button>

                  <button
                    type="button"
                    disabled={!confirmacionSegura || procesandoAnulacion}
                    onClick={confirmarAnulacionRebote}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-b-4 border-black bg-[#A30D11] px-5 text-xs font-extrabold text-white transition-all hover:bg-[#870a0d] active:translate-y-[2px] active:border-b-2 disabled:pointer-events-none disabled:opacity-40 sm:text-sm"
                  >
                    <ShieldCheck className="h-4 w-4" strokeWidth={2.4} />
                    <span>
                      {procesandoAnulacion
                        ? 'Procesando Kardex...'
                        : 'Sí, Anular Venta Definitivamente'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL: REGISTRAR COBRO (LIQUIDAR CUENTAS POR COBRAR EN ADMIN)
      ==================================================================== */}
      {pedidoCobrar && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-cobro-admin-titulo"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => !guardandoCobro && setPedidoCobrar(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border-2 border-black bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b-4 border-[#A30D11] bg-black px-5 py-4 text-white">
              <div>
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#FFCD00]">
                  Liquidar Cuenta por Cobrar
                </span>
                <h2
                  id="modal-cobro-admin-titulo"
                  className="mt-0.5 text-base font-black text-white"
                >
                  Registrar Cobro —{' '}
                  {formatNota(pedidoCobrar.nro_nota_venta)
                    ? `Nota N° ${formatNota(pedidoCobrar.nro_nota_venta)}`
                    : `#${formatPedidoCode(pedidoCobrar.id_pedido)}`}
                </h2>
                <p className="mt-0.5 text-xs font-semibold text-slate-300">
                  {pedidoCobrar.clientes.nombre_comercial}
                </p>
              </div>
              <button
                type="button"
                disabled={guardandoCobro}
                onClick={() => setPedidoCobrar(null)}
                aria-label="Cerrar modal de cobro"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-white hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto p-5 text-sm">
              {errorCobro && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border-2 border-[#A30D11] bg-red-50 p-3 text-xs font-extrabold text-[#A30D11]"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorCobro}</span>
                </div>
              )}

              {(() => {
                const resCob = calcularResumenPedido(pedidoCobrar);
                const redCob = redondearComercialBs(resCob.totalBs);
                return (
                  <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div className="flex items-center justify-between text-slate-600">
                      <span className="font-semibold">
                        Subtotal exacto (Bs.):
                      </span>
                      <span className="font-mono font-bold tabular-nums text-black">
                        {formatBs(redCob.subtotalExacto)}
                      </span>
                    </div>
                    {redCob.ajusteRedondeo !== 0 && (
                      <div className="flex items-center justify-between text-slate-600">
                        <span className="font-semibold">Redondeo (Bs.):</span>
                        <span className="font-mono font-bold tabular-nums text-black">
                          {formatearAjusteRedondeoBs(redCob.ajusteRedondeo)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between border-t border-slate-200 pt-1 text-sm">
                      <span className="font-black uppercase text-black">
                        Total a Cobrar (Bs.):
                      </span>
                      <strong className="font-mono font-black tabular-nums text-[#A30D11]">
                        {formatBs(redCob.totalRedondeado)}
                      </strong>
                    </div>
                  </div>
                );
              })()}

              {/* 1. Fecha de pago */}
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-cobro-fecha-pago"
                  className="block font-mono text-xs font-black uppercase text-slate-700"
                >
                  1. Fecha de Pago
                </label>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#A30D11]" />
                  <input
                    id="admin-cobro-fecha-pago"
                    type="date"
                    value={fechaPagoCobro}
                    onChange={(e) => setFechaPagoCobro(e.target.value)}
                    className="min-h-[46px] w-full rounded-xl border-2 border-slate-300 bg-white pr-3 pl-10 font-mono text-sm font-bold text-black focus:border-black focus:outline-none"
                  />
                </div>
              </div>

              {/* 2. Método de pago */}
              <div className="space-y-1.5">
                <span className="block font-mono text-xs font-black uppercase text-slate-700">
                  2. Método de Pago
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMetodoPagoCobro('EFECTIVO')}
                    className={`touch-manipulation flex min-h-[50px] items-center justify-center gap-2 rounded-xl border-2 px-3 text-xs font-black uppercase transition ${metodoPagoCobro === 'EFECTIVO'
                      ? 'border-emerald-700 bg-emerald-600 text-white shadow-sm'
                      : 'border-slate-300 bg-white text-black hover:bg-slate-50'
                      }`}
                  >
                    <Banknote className="h-4 w-4" />
                    <span>EFECTIVO</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetodoPagoCobro('QR')}
                    className={`touch-manipulation flex min-h-[50px] items-center justify-center gap-2 rounded-xl border-2 px-3 text-xs font-black uppercase transition ${metodoPagoCobro === 'QR'
                      ? 'border-sky-700 bg-sky-600 text-white shadow-sm'
                      : 'border-slate-300 bg-white text-black hover:bg-slate-50'
                      }`}
                  >
                    <QrCode className="h-4 w-4" />
                    <span>QR</span>
                  </button>
                </div>
              </div>

              {/* 3. Monto cobrado real (Bs.) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-cobro-monto"
                  className="block font-mono text-xs font-black uppercase text-slate-700"
                >
                  3. Monto Cobrado Real (Bs.)
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-mono text-base font-black text-slate-500">
                    Bs.
                  </span>
                  <input
                    id="admin-cobro-monto"
                    type="text"
                    inputMode="decimal"
                    value={montoCobroInput}
                    onChange={(e) =>
                      setMontoCobroInput(e.target.value.replace(/[^0-9.,]/g, ''))
                    }
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white pr-3.5 pl-12 text-right font-mono text-xl font-black tabular-nums text-black focus:border-black focus:outline-none"
                    placeholder="0.00"
                  />
                </div>
              </div>

              {/* 4. Observación opcional */}
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-cobro-obs"
                  className="block font-mono text-xs font-black uppercase text-slate-700"
                >
                  4. Observación Opcional (Comprobante / Referencia)
                </label>
                <textarea
                  id="admin-cobro-obs"
                  rows={2}
                  maxLength={200}
                  value={obsCobroInput}
                  onChange={(e) => setObsCobroInput(e.target.value)}
                  placeholder="Ej. N° comprobante QR 45892 / transferencia Banco Unión..."
                  className="w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-black placeholder:text-slate-400 focus:border-black focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:flex-row sm:justify-between">
              <button
                type="button"
                disabled={guardandoCobro}
                onClick={() => setPedidoCobrar(null)}
                className="min-h-[46px] rounded-xl border-2 border-slate-300 bg-white px-4 text-xs font-extrabold text-black hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={guardandoCobro}
                onClick={confirmarRegistrarCobro}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border-b-4 border-emerald-950 bg-emerald-600 px-5 text-xs font-black uppercase text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                <span>
                  {guardandoCobro ? 'Guardando cobro...' : 'Confirmar Cobro'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
