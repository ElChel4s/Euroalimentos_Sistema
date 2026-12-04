'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Banknote,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Edit3,
  FileText,
  MapPin,
  Minus,
  Package,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Scale,
  Search,
  ShoppingBag,
  Store,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  registrarPedidoAdminAction,
  type CategoriaPreventaItem,
  type ClientePreventaItem,
  type ProductoPreventaItem,
  type ZonaPreventaItem,
} from '@/actions/preventa.actions';
import { ModalNuevoCliente } from '@/components/forms/ModalNuevoCliente';
import {
  CharcuteriePatternBg,
  PlantCardHeaderStrip,
} from '@/components/forms/PreventaBrandDecor';
import type { FormatoProductoEnum, TipoVenta } from '@/types/database.types';

export interface AdminNuevoPedidoClientProps {
  clientesIniciales: ClientePreventaItem[];
  zonas: ZonaPreventaItem[];
  productos: ProductoPreventaItem[];
  categorias: CategoriaPreventaItem[];
  nombreAdmin: string;
}

interface LineaPedidoAdmin {
  id_producto: number;
  codigo_sku: string;
  nombre_producto: string;
  formato: FormatoProductoEnum;
  es_por_unidad: boolean;
  peso_unidad_kilos: number;
  unidades: number;
  precio_lista_bs: number;
  precio_unitario_bs: number;
  kilos_estimados: number;
  requiere_produccion: boolean;
}

const CLIENTES_PAGE_SIZE = 40;

function formatearBs(monto: number): string {
  return `Bs. ${monto.toLocaleString('es-BO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatearKilos(kilos: number, dec = 3): string {
  return kilos.toLocaleString('es-BO', {
    minimumFractionDigits: Number.isInteger(kilos) ? 0 : dec,
    maximumFractionDigits: dec,
  });
}

function normalizarTextoBusqueda(valor: string | null | undefined): string {
  if (!valor) return '';
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function esProductoPorUnidad(producto: ProductoPreventaItem): boolean {
  return String(producto.unidad_medida ?? 'KILO').toUpperCase() === 'UNIDAD';
}

function getPesoUnidadKilos(producto: ProductoPreventaItem): number {
  const peso = Number(producto.peso_unidad_kilos ?? 1);
  return Number.isFinite(peso) && peso > 0 ? peso : 1;
}

function etiquetaZonaCliente(cliente: ClientePreventaItem): string {
  const zona = cliente.zona?.trim() ?? '';
  const loc = cliente.localidad?.trim() ?? '';
  if (loc && zona && loc.toLowerCase() !== zona.toLowerCase()) {
    return `${zona} · ${loc}`;
  }
  return loc || zona || 'Sin zona asignada';
}

export const AdminNuevoPedidoClient: React.FC<AdminNuevoPedidoClientProps> = ({
  clientesIniciales,
  zonas: zonasIniciales,
  productos,
  categorias,
  nombreAdmin,
}) => {
  const router = useRouter();

  const [pasoActivo, setPasoActivo] = useState<
    'cliente' | 'catalogo' | 'detalle'
  >('cliente');

  // --- Paso 01: Clientes & Condición de Venta ---
  const [clientes, setClientes] =
    useState<ClientePreventaItem[]>(clientesIniciales);
  const [zonasLista, setZonasLista] =
    useState<ZonaPreventaItem[]>(zonasIniciales);
  const [clienteSeleccionado, setClienteSeleccionado] =
    useState<ClientePreventaItem | null>(null);
  const [tipoVenta, setTipoVenta] = useState<TipoVenta>('CONTADO');
  const [plazoDias, setPlazoDias] = useState<string>('0');

  const [sheetClienteOpen, setSheetClienteOpen] = useState(false);
  const [busquedaCliente, setBusquedaCliente] = useState('');
  const [filtroZonaCliente, setFiltroZonaCliente] = useState<string>('TODAS');
  const [limiteClientesVisibles, setLimiteClientesVisibles] =
    useState<number>(CLIENTES_PAGE_SIZE);

  const [modalClienteOpen, setModalClienteOpen] = useState(false);
  const [modalResetKey, setModalResetKey] = useState(0);
  const [nombreInicialModal, setNombreInicialModal] = useState('');

  // --- Paso 02: Productos y Kilos (sin edición de precios aquí) ---
  const [filtroFormato, setFiltroFormato] = useState<
    'TODOS' | 'GRANEL' | 'VACIO'
  >('TODOS');
  const [filtroCategoria, setFiltroCategoria] = useState<number | 'TODAS'>(
    'TODAS'
  );
  const [busquedaProducto, setBusquedaProducto] = useState('');
  const [cantidadPorProducto, setCantidadPorProducto] = useState<
    Record<number, number>
  >({});

  // --- Paso 03: Resumen, Edición de Precios y Confirmación ---
  const [editandoPrecios, setEditandoPrecios] = useState(false);
  const [preciosEditadosRaw, setPreciosEditadosRaw] = useState<
    Record<number, string>
  >({});
  const [observaciones, setObservaciones] = useState('');
  const [enviandoPedido, setEnviandoPedido] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tipo: 'ok' | 'error';
    mensaje: string;
    idPedido?: number;
  } | null>(null);

  const opcionesZonaLocalidad = useMemo(() => {
    const conteo = new Map<string, number>();
    for (const c of clientes) {
      const z = c.zona?.trim();
      if (z) conteo.set(z, (conteo.get(z) ?? 0) + 1);
      const l = c.localidad?.trim();
      if (l && l.toLowerCase() !== z?.toLowerCase()) {
        conteo.set(l, (conteo.get(l) ?? 0) + 1);
      }
    }
    return Array.from(conteo.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
      .map(([nombre, count]) => ({ nombre, count }));
  }, [clientes]);

  const clientesFiltrados = useMemo(() => {
    const q = normalizarTextoBusqueda(busquedaCliente);
    const zonaFiltroNorm =
      filtroZonaCliente === 'TODAS'
        ? ''
        : normalizarTextoBusqueda(filtroZonaCliente);

    return clientes.filter((c) => {
      if (zonaFiltroNorm) {
        const zNorm = normalizarTextoBusqueda(c.zona);
        const lNorm = normalizarTextoBusqueda(c.localidad);
        if (zNorm !== zonaFiltroNorm && lNorm !== zonaFiltroNorm) {
          return false;
        }
      }
      if (!q) return true;
      return (
        normalizarTextoBusqueda(c.nombre_comercial).includes(q) ||
        normalizarTextoBusqueda(c.codigo_cliente_sac).includes(q) ||
        normalizarTextoBusqueda(c.razon_social).includes(q) ||
        normalizarTextoBusqueda(c.localidad).includes(q) ||
        normalizarTextoBusqueda(c.zona).includes(q) ||
        normalizarTextoBusqueda(c.nit_ci).includes(q) ||
        normalizarTextoBusqueda(c.telefono).includes(q)
      );
    });
  }, [clientes, busquedaCliente, filtroZonaCliente]);

  const clientesVisibles = useMemo(
    () => clientesFiltrados.slice(0, limiteClientesVisibles),
    [clientesFiltrados, limiteClientesVisibles]
  );

  const categoriasDisponibles = useMemo(() => {
    const idsEnProductos = new Set<number>();
    for (const p of productos) {
      const ids =
        p.categorias_ids && p.categorias_ids.length > 0
          ? p.categorias_ids
          : [p.id_categoria];
      for (const id of ids) {
        if (id > 0) idsEnProductos.add(id);
      }
    }
    return categorias.filter((cat) => idsEnProductos.has(cat.id_categoria));
  }, [categorias, productos]);

  const productosFiltrados = useMemo(() => {
    const q = normalizarTextoBusqueda(busquedaProducto);
    return productos.filter((p) => {
      const cumpleFormato =
        filtroFormato === 'TODOS' || p.formato === filtroFormato;
      const catIds =
        p.categorias_ids && p.categorias_ids.length > 0
          ? p.categorias_ids
          : [p.id_categoria];
      const cumpleCategoria =
        filtroCategoria === 'TODAS' || catIds.includes(filtroCategoria);
      const nombresCategorias =
        p.categorias_nombres && p.categorias_nombres.length > 0
          ? p.categorias_nombres
          : p.categorias_producto?.nombre_categoria
            ? [p.categorias_producto.nombre_categoria]
            : [];
      const cumpleTexto =
        !q ||
        normalizarTextoBusqueda(p.nombre_producto).includes(q) ||
        normalizarTextoBusqueda(p.codigo_sku).includes(q) ||
        nombresCategorias.some((n) => normalizarTextoBusqueda(n).includes(q));
      return cumpleFormato && cumpleCategoria && cumpleTexto;
    });
  }, [productos, filtroFormato, filtroCategoria, busquedaProducto]);

  const lineasActivas: LineaPedidoAdmin[] = useMemo(() => {
    return productos
      .filter((p) => (cantidadPorProducto[p.id_producto] ?? 0) > 0)
      .map((p) => {
        const cantidadIngresada = cantidadPorProducto[p.id_producto];
        const esUnidad = esProductoPorUnidad(p);
        const pesoUnidad = getPesoUnidadKilos(p);
        const kilosEstimados = esUnidad
          ? Number((cantidadIngresada * pesoUnidad).toFixed(3))
          : cantidadIngresada;

        const rawEdit = preciosEditadosRaw[p.id_producto];
        let precioUnitario = p.precio_kilo_bs;
        if (rawEdit !== undefined && rawEdit.trim() !== '') {
          const parsed = Number.parseFloat(rawEdit.replace(',', '.'));
          if (Number.isFinite(parsed) && parsed >= 0) {
            precioUnitario = Number(parsed.toFixed(2));
          }
        }

        return {
          id_producto: p.id_producto,
          codigo_sku: p.codigo_sku,
          nombre_producto: p.nombre_producto,
          formato: p.formato,
          es_por_unidad: esUnidad,
          peso_unidad_kilos: pesoUnidad,
          unidades: esUnidad ? cantidadIngresada : 0,
          precio_lista_bs: p.precio_kilo_bs,
          precio_unitario_bs: precioUnitario,
          kilos_estimados: kilosEstimados,
          requiere_produccion: p.requiere_produccion,
        };
      });
  }, [productos, cantidadPorProducto, preciosEditadosRaw]);

  const totales = useMemo(() => {
    return lineasActivas.reduce(
      (acc, item) => {
        const subLista = item.kilos_estimados * item.precio_lista_bs;
        const subFinal = item.kilos_estimados * item.precio_unitario_bs;
        acc.totalKilos = Number(
          (acc.totalKilos + item.kilos_estimados).toFixed(3)
        );
        acc.totalListaBs = Number((acc.totalListaBs + subLista).toFixed(2));
        acc.totalBs = Number((acc.totalBs + subFinal).toFixed(2));
        if (Math.abs(item.precio_unitario_bs - item.precio_lista_bs) >= 0.005) {
          acc.itemsAjustados += 1;
        }
        if (item.requiere_produccion) acc.itemsProduccion += 1;
        return acc;
      },
      {
        totalKilos: 0,
        totalListaBs: 0,
        totalBs: 0,
        itemsAjustados: 0,
        itemsProduccion: 0,
      }
    );
  }, [lineasActivas]);

  const diferenciaTotalBs = Number(
    (totales.totalBs - totales.totalListaBs).toFixed(2)
  );

  const actualizarCantidad = (idProducto: number, nuevoValor: number) => {
    const entero = Math.max(
      0,
      Math.floor(Number.isFinite(nuevoValor) ? nuevoValor : 0)
    );
    setCantidadPorProducto((prev) => {
      const next = { ...prev };
      if (entero === 0) {
        delete next[idProducto];
      } else {
        next[idProducto] = entero;
      }
      return next;
    });
  };

  const incrementarCantidad = (idProducto: number, delta: number) => {
    const actual = cantidadPorProducto[idProducto] ?? 0;
    actualizarCantidad(idProducto, actual + delta);
  };

  const aplicarClienteSeleccionado = (
    cliente: ClientePreventaItem,
    avanzarCatalogo = false
  ) => {
    setClienteSeleccionado(cliente);
    const formaDefault: TipoVenta =
      cliente.forma_pago_habitual === 'CREDITO' ? 'CREDITO' : 'CONTADO';
    setTipoVenta(formaDefault);
    setPlazoDias(
      formaDefault === 'CREDITO'
        ? String(Math.max(1, Number(cliente.plazo_dias || 7)))
        : '0'
    );
    setFeedbackBanner(null);
    setSheetClienteOpen(false);
    if (avanzarCatalogo) {
      setPasoActivo('catalogo');
    }
  };

  const handleClienteCreado = (
    clienteCreado: ClientePreventaItem,
    zonaCreada?: ZonaPreventaItem
  ) => {
    if (zonaCreada) {
      setZonasLista((prev) =>
        prev.some((z) => z.id_zona === zonaCreada.id_zona)
          ? prev
          : [...prev, zonaCreada]
      );
    }
    setClientes((prev) => [clienteCreado, ...prev]);
    setModalClienteOpen(false);
    aplicarClienteSeleccionado(clienteCreado, true);
  };

  const restaurarPrecioLinea = (idProducto: number) => {
    setPreciosEditadosRaw((prev) => {
      const next = { ...prev };
      delete next[idProducto];
      return next;
    });
  };

  const handleToggleEditarPrecios = () => {
    if (editandoPrecios) {
      // Normalizar al aplicar precios
      const normalizado: Record<number, string> = {};
      for (const linea of lineasActivas) {
        if (
          Math.abs(linea.precio_unitario_bs - linea.precio_lista_bs) >= 0.005
        ) {
          normalizado[linea.id_producto] = linea.precio_unitario_bs.toFixed(2);
        }
      }
      setPreciosEditadosRaw(normalizado);
      setEditandoPrecios(false);
    } else {
      setEditandoPrecios(true);
    }
  };

  const handleConfirmarPedido = async () => {
    if (!clienteSeleccionado) {
      setFeedbackBanner({
        tipo: 'error',
        mensaje: 'Seleccione un cliente antes de confirmar el pedido.',
      });
      setPasoActivo('cliente');
      return;
    }

    if (lineasActivas.length === 0) {
      setFeedbackBanner({
        tipo: 'error',
        mensaje: 'Agregue al menos un producto al pedido.',
      });
      setPasoActivo('catalogo');
      return;
    }

    const plazoNum =
      tipoVenta === 'CREDITO'
        ? Math.max(1, Math.trunc(Number.parseInt(plazoDias || '1', 10) || 1))
        : 0;

    setFeedbackBanner(null);
    setEnviandoPedido(true);

    try {
      const res = await registrarPedidoAdminAction({
        id_cliente: clienteSeleccionado.id_cliente,
        tipo_venta: tipoVenta,
        plazo_dias: plazoNum,
        observaciones: observaciones.trim(),
        items: lineasActivas.map((l) => ({
          id_producto: l.id_producto,
          kilos_estimados: l.kilos_estimados,
          precio_unitario_bs: l.precio_unitario_bs,
        })),
      });

      if (!res.ok) {
        setFeedbackBanner({
          tipo: 'error',
          mensaje: res.error,
        });
        return;
      }

      setFeedbackBanner({
        tipo: 'ok',
        idPedido: res.id_pedido,
        mensaje: `Pedido #${res.id_pedido} confirmado: ${clienteSeleccionado.nombre_comercial} · ${formatearKilos(totales.totalKilos)} kg · ${formatearBs(totales.totalBs)}`,
      });

      setClienteSeleccionado(null);
      setCantidadPorProducto({});
      setPreciosEditadosRaw({});
      setEditandoPrecios(false);
      setObservaciones('');
      setTipoVenta('CONTADO');
      setPlazoDias('0');
      setPasoActivo('cliente');
      router.refresh();
    } catch {
      setFeedbackBanner({
        tipo: 'error',
        mensaje: 'Error al registrar el pedido. Verifique su conexión.',
      });
    } finally {
      setEnviandoPedido(false);
    }
  };

  return (
    <div className="relative flex w-full flex-col overflow-x-hidden rounded-2xl bg-[#F1F5F9]/80 pb-28 text-slate-900 md:pb-24 lg:h-[calc(100dvh-5rem)] lg:max-h-[860px] lg:overflow-hidden lg:pb-0">
      <CharcuteriePatternBg variant="canvas" idSuffix="admin-pedido-bg" />

      <div className="relative z-10 flex h-full w-full flex-1 flex-col lg:overflow-hidden">
        {/* ==================================================================
            CABECERA COMPACTA
           ================================================================== */}
        <header className="mb-3 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-black tracking-tight text-slate-900 sm:text-lg">
                Nuevo Pedido
              </h1>
              <span className="rounded-md border border-red-200 bg-red-50 px-2 py-0.5 font-mono text-xs font-extrabold text-[#C8102E]">
                ADMINISTRACIÓN
              </span>
              <span className="hidden rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-600 sm:inline-block">
                {nombreAdmin}
              </span>
            </div>

            {/* Píldoras de Navegación PC/Tablet */}
            <div className="hidden items-center gap-2 md:flex">
              <button
                type="button"
                onClick={() => setPasoActivo('cliente')}
                className={`touch-manipulation flex min-h-[42px] items-center gap-2 rounded-xl border-2 px-3 text-xs font-black transition ${
                  pasoActivo === 'cliente'
                    ? 'border-[#C8102E] bg-[#C8102E] text-white shadow-sm'
                    : clienteSeleccionado
                      ? 'border-emerald-600/40 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="font-mono">01</span>
                <span className="max-w-[180px] truncate">
                  {clienteSeleccionado
                    ? clienteSeleccionado.nombre_comercial
                    : 'Cliente'}
                </span>
              </button>

              <ChevronRight className="h-4 w-4 text-slate-400" />

              <button
                type="button"
                onClick={() => setPasoActivo('catalogo')}
                className={`touch-manipulation flex min-h-[42px] items-center gap-2 rounded-xl border-2 px-3 text-xs font-black transition ${
                  pasoActivo === 'catalogo'
                    ? 'border-[#C8102E] bg-[#C8102E] text-white shadow-sm'
                    : lineasActivas.length > 0
                      ? 'border-amber-500/50 bg-amber-50 text-slate-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="font-mono">02</span>
                <span>
                  Productos ({formatearKilos(totales.totalKilos)} kg)
                </span>
              </button>

              <ChevronRight className="h-4 w-4 text-slate-400" />

              <button
                type="button"
                onClick={() => setPasoActivo('detalle')}
                className={`touch-manipulation flex min-h-[42px] items-center gap-2 rounded-xl border-2 px-3 text-xs font-black transition ${
                  pasoActivo === 'detalle'
                    ? 'border-[#C8102E] bg-[#C8102E] text-white shadow-sm'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="font-mono">03</span>
                <span>Resumen ({formatearBs(totales.totalBs)})</span>
              </button>
            </div>
          </div>

          {/* Navegación Móvil (< md) */}
          <div className="grid grid-cols-3 border-t border-slate-200 bg-slate-50/90 md:hidden">
            <button
              type="button"
              onClick={() => setPasoActivo('cliente')}
              className={`touch-manipulation flex min-h-[48px] flex-col items-center justify-center border-b-2 px-1.5 py-1 text-[11px] font-black transition ${
                pasoActivo === 'cliente'
                  ? 'border-[#C8102E] bg-white text-[#C8102E]'
                  : clienteSeleccionado
                    ? 'border-emerald-600 text-emerald-800'
                    : 'border-transparent text-slate-500'
              }`}
            >
              <span className="font-mono text-[10px]">01</span>
              <span className="max-w-[95px] truncate">
                {clienteSeleccionado
                  ? clienteSeleccionado.nombre_comercial
                  : 'Cliente'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPasoActivo('catalogo')}
              className={`touch-manipulation flex min-h-[48px] flex-col items-center justify-center border-b-2 px-1.5 py-1 text-[11px] font-black transition ${
                pasoActivo === 'catalogo'
                  ? 'border-[#C8102E] bg-white text-[#C8102E]'
                  : lineasActivas.length > 0
                    ? 'border-amber-500 text-slate-900'
                    : 'border-transparent text-slate-500'
              }`}
            >
              <span className="font-mono text-[10px]">
                02 · {formatearKilos(totales.totalKilos)} kg
              </span>
              <span>Productos</span>
            </button>

            <button
              type="button"
              onClick={() => setPasoActivo('detalle')}
              className={`touch-manipulation flex min-h-[48px] flex-col items-center justify-center border-b-2 px-1.5 py-1 text-[11px] font-black transition ${
                pasoActivo === 'detalle'
                  ? 'border-[#C8102E] bg-white text-[#C8102E]'
                  : 'border-transparent text-slate-500'
              }`}
            >
              <span className="font-mono text-[10px]">
                03 · {lineasActivas.length} Ítems
              </span>
              <span>Resumen</span>
            </button>
          </div>
        </header>

        {/* Feedback Banner */}
        {feedbackBanner && (
          <div
            role="status"
            className={`mb-2.5 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border-2 px-4 py-2.5 text-sm shadow-sm ${
              feedbackBanner.tipo === 'ok'
                ? 'border-emerald-400 bg-emerald-50 text-emerald-950'
                : 'border-red-300 bg-red-50 text-[#9E0B22]'
            }`}
          >
            <div className="flex items-center gap-2 font-bold">
              {feedbackBanner.tipo === 'ok' ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
              ) : (
                <AlertTriangle className="h-5 w-5 shrink-0 text-[#C8102E]" />
              )}
              <span>{feedbackBanner.mensaje}</span>
            </div>
            <div className="flex items-center gap-2">
              {feedbackBanner.tipo === 'ok' && (
                <Link
                  href="/admin/historial"
                  className="inline-flex min-h-[36px] items-center rounded-lg bg-slate-900 px-3 text-xs font-extrabold text-[#FFCD00]"
                >
                  Ver en Historial
                </Link>
              )}
              <button
                type="button"
                onClick={() => setFeedbackBanner(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* ==================================================================
            WORKSPACE DE 3 PANELES (Paso 01 / Paso 02 / Paso 03)
           ================================================================== */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row lg:items-stretch">
          {/* PANEL 01: CLIENTE Y CONDICIÓN DE VENTA */}
          <section
            aria-labelledby="admin-paso-cliente-titulo"
            className={`relative flex-col overflow-hidden rounded-2xl border-2 bg-white shadow-sm transition-all duration-300 ${
              pasoActivo === 'cliente'
                ? 'flex min-h-0 flex-1 border-[#C8102E] lg:h-full lg:min-w-0 lg:flex-1'
                : 'hidden border-slate-200/90 lg:flex lg:h-full lg:w-[270px] lg:shrink-0 xl:w-[300px]'
            }`}
          >
            <CharcuteriePatternBg variant="card" idSuffix="admin-card-cli" />
            <PlantCardHeaderStrip />

            <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#C8102E] font-mono text-xs font-black text-white">
                    01
                  </span>
                  <h2
                    id="admin-paso-cliente-titulo"
                    className="text-sm font-black uppercase tracking-tight text-slate-900"
                  >
                    Cliente y Condición
                  </h2>
                </div>
                {pasoActivo === 'cliente' && (
                  <button
                    type="button"
                    onClick={() => {
                      setNombreInicialModal('');
                      setModalResetKey((k) => k + 1);
                      setModalClienteOpen(true);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#C8102E]/25 bg-red-50 px-2.5 text-xs font-black text-[#C8102E]"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Nuevo</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setLimiteClientesVisibles(CLIENTES_PAGE_SIZE);
                  setSheetClienteOpen(true);
                }}
                className="touch-manipulation mt-3 flex min-h-[54px] w-full shrink-0 items-center justify-between gap-2 rounded-xl border-2 border-slate-300 bg-white px-3.5 py-2.5 text-left transition hover:border-[#C8102E]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-[#C8102E]">
                    <Search className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                      {clienteSeleccionado
                        ? 'Cliente (Tocar para cambiar)'
                        : `Cartera SAC (${clientes.length})`}
                    </span>
                    <span className="block truncate text-sm font-black text-slate-900">
                      {clienteSeleccionado
                        ? `${clienteSeleccionado.codigo_cliente_sac} — ${clienteSeleccionado.nombre_comercial}`
                        : 'Buscar cliente SAC...'}
                    </span>
                  </div>
                </div>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
              </button>

              {clienteSeleccionado && (
                <div className="mt-3 space-y-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-[11px] font-black text-[#C8102E]">
                          {clienteSeleccionado.codigo_cliente_sac}
                        </p>
                        <p className="text-sm font-black text-slate-950">
                          {clienteSeleccionado.nombre_comercial}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[10px] font-extrabold text-slate-700 ring-1 ring-slate-200">
                        <MapPin className="h-3 w-3 text-[#C8102E]" />
                        {etiquetaZonaCliente(clienteSeleccionado)}
                      </span>
                    </div>
                    {clienteSeleccionado.regla_cortesia_habitual?.trim() && (
                      <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-extrabold text-amber-950">
                        Cortesía habitual:{' '}
                        {clienteSeleccionado.regla_cortesia_habitual}
                      </p>
                    )}
                  </div>

                  {/* Condición de Venta (Contado / Crédito) */}
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <span className="mb-2 block text-[11px] font-black uppercase tracking-wider text-slate-600">
                      Condición de Venta
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTipoVenta('CONTADO');
                          setPlazoDias('0');
                        }}
                        className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 text-xs font-black transition ${
                          tipoVenta === 'CONTADO'
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                            : 'border-slate-200 bg-slate-50 text-slate-600'
                        }`}
                      >
                        <Banknote className="h-4 w-4" />
                        <span>CONTADO</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setTipoVenta('CREDITO');
                          if (Number(plazoDias) <= 0) {
                            setPlazoDias(
                              String(
                                Math.max(
                                  1,
                                  Number(clienteSeleccionado.plazo_dias || 7)
                                )
                              )
                            );
                          }
                        }}
                        className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 text-xs font-black transition ${
                          tipoVenta === 'CREDITO'
                            ? 'border-amber-500 bg-amber-50 text-amber-950'
                            : 'border-slate-200 bg-slate-50 text-slate-600'
                        }`}
                      >
                        <CreditCard className="h-4 w-4" />
                        <span>CRÉDITO</span>
                      </button>
                    </div>

                    {tipoVenta === 'CREDITO' && (
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2">
                        <label
                          htmlFor="admin-plazo-dias"
                          className="text-xs font-extrabold text-amber-950"
                        >
                          Plazo (días):
                        </label>
                        <input
                          id="admin-plazo-dias"
                          type="number"
                          min={1}
                          max={90}
                          value={plazoDias}
                          onChange={(e) => setPlazoDias(e.target.value)}
                          className="min-h-[38px] w-20 rounded-lg border border-amber-300 bg-white px-2 text-center font-mono text-sm font-black text-slate-950 focus:border-[#C8102E] focus:outline-none"
                        />
                      </div>
                    )}
                  </div>

                  {pasoActivo === 'cliente' && (
                    <button
                      type="button"
                      onClick={() => setPasoActivo('catalogo')}
                      className="touch-manipulation flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl border-b-4 border-slate-950 bg-slate-900 px-4 text-sm font-black uppercase text-[#FFCD00] shadow-sm transition active:translate-y-[1px]"
                    >
                      <ShoppingBag className="h-4 w-4" />
                      <span>Continuar a Productos</span>
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )}

              {!clienteSeleccionado && (
                <div className="mt-4 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-5 text-center">
                  <Store className="mx-auto h-8 w-8 text-slate-400" />
                  <p className="mt-2 text-sm font-black text-slate-800">
                    Selecciona un cliente
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Elige el cliente y condición de pago para empezar el pedido.
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* PANEL 02: PRODUCTOS Y KILOS (SIN EDICIÓN DE PRECIOS) */}
          <section
            aria-labelledby="admin-paso-catalogo-titulo"
            className={`relative flex-col overflow-hidden rounded-2xl border-2 bg-white shadow-sm transition-all duration-300 ${
              pasoActivo === 'catalogo'
                ? 'flex min-h-0 flex-1 border-[#C8102E] lg:h-full lg:min-w-0 lg:flex-1'
                : 'hidden border-slate-200/90 lg:flex lg:h-full lg:w-[250px] lg:shrink-0 xl:w-[270px]'
            }`}
          >
            <CharcuteriePatternBg variant="card" idSuffix="admin-card-cat" />
            <PlantCardHeaderStrip />

            {pasoActivo === 'catalogo' ? (
              <div className="relative z-10 flex min-h-0 flex-1 flex-col p-4">
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#C8102E] font-mono text-xs font-black text-white">
                      02
                    </span>
                    <h2
                      id="admin-paso-catalogo-titulo"
                      className="text-sm font-black uppercase tracking-tight text-slate-900"
                    >
                      Productos y Kilos
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['TODOS', 'GRANEL', 'VACIO'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setFiltroFormato(tab)}
                        className={`touch-manipulation min-h-[38px] rounded-xl border-2 px-2.5 text-xs font-black uppercase transition ${
                          filtroFormato === tab
                            ? 'border-slate-950 bg-slate-900 text-[#FFCD00]'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {tab === 'TODOS' ? 'Todos' : tab}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setPasoActivo('detalle')}
                      className="touch-manipulation inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-slate-900 bg-[#FFCD00] px-3 text-xs font-black text-slate-950 shadow-sm"
                    >
                      <span>
                        Resumen ({formatearKilos(totales.totalKilos)} kg)
                      </span>
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-2.5 shrink-0 space-y-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={busquedaProducto}
                      onChange={(e) => setBusquedaProducto(e.target.value)}
                      placeholder="Buscar por nombre o SKU..."
                      className="min-h-[44px] w-full rounded-xl border-2 border-slate-200 bg-white pr-9 pl-9 text-sm font-medium text-slate-900 focus:border-[#C8102E] focus:outline-none"
                    />
                    {busquedaProducto && (
                      <button
                        type="button"
                        onClick={() => setBusquedaProducto('')}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {categoriasDisponibles.length > 0 && (
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      <button
                        type="button"
                        onClick={() => setFiltroCategoria('TODAS')}
                        className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold ${
                          filtroCategoria === 'TODAS'
                            ? 'border-[#C8102E] bg-[#C8102E] text-white'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        Todas
                      </button>
                      {categoriasDisponibles.map((cat) => (
                        <button
                          key={cat.id_categoria}
                          type="button"
                          onClick={() => setFiltroCategoria(cat.id_categoria)}
                          className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold ${
                            filtroCategoria === cat.id_categoria
                              ? 'border-[#C8102E] bg-[#C8102E] text-white'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {cat.nombre_categoria}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-2 min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
                  {productosFiltrados.map((producto) => {
                    const esUnidad = esProductoPorUnidad(producto);
                    const pesoUnidad = getPesoUnidadKilos(producto);
                    const cantidadIngresada =
                      cantidadPorProducto[producto.id_producto] ?? 0;
                    const kilosEquivalentes = esUnidad
                      ? Number((cantidadIngresada * pesoUnidad).toFixed(3))
                      : cantidadIngresada;
                    const tieneCantidad = cantidadIngresada > 0;
                    const precioUnitCard = Number(
                      (producto.precio_kilo_bs * pesoUnidad).toFixed(2)
                    );

                    return (
                      <article
                        key={producto.id_producto}
                        className={`flex flex-col gap-2.5 rounded-xl border-2 px-3.5 py-3 transition ${
                          tieneCantidad
                            ? 'border-[#C8102E] bg-red-50/45 shadow-sm'
                            : 'border-slate-200 bg-white/95'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                              {producto.codigo_sku}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-black uppercase ${
                                producto.formato === 'VACIO'
                                  ? 'bg-sky-100 text-sky-900'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {producto.formato}
                            </span>
                            {esUnidad && (
                              <span className="inline-flex items-center gap-1 rounded bg-purple-100 px-1.5 py-0.5 font-mono text-[10px] font-black text-purple-950">
                                <Package className="h-3 w-3" />
                                {pesoUnidad.toFixed(3)} kg/u
                              </span>
                            )}
                            {(producto.categorias_nombres &&
                            producto.categorias_nombres.length > 0
                              ? producto.categorias_nombres
                              : producto.categorias_producto?.nombre_categoria
                                ? [producto.categorias_producto.nombre_categoria]
                                : []
                            ).map((catNombre) => (
                              <span
                                key={catNombre}
                                className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600"
                              >
                                {catNombre}
                              </span>
                            ))}
                          </div>
                          <span className="font-mono text-sm font-extrabold tabular-nums text-slate-900">
                            {esUnidad
                              ? `${formatearBs(precioUnitCard)} / unid.`
                              : `${formatearBs(producto.precio_kilo_bs)}/kg`}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-extrabold text-slate-900">
                            {producto.nombre_producto}
                          </h3>
                          {producto.stock_disponible_kilos <= 0 ? (
                            <span className="rounded-md border border-red-300 bg-red-100 px-2 py-0.5 font-mono text-xs font-black text-[#9E0B22]">
                              Stock: {formatearKilos(producto.stock_disponible_kilos)} kg · Req. Prod.
                            </span>
                          ) : (
                            <span className="rounded-md border border-emerald-300 bg-emerald-100 px-2 py-0.5 font-mono text-xs font-black text-emerald-950">
                              Disp.: {formatearKilos(producto.stock_disponible_kilos)} kg
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 border-t border-slate-100 pt-2">
                          <button
                            type="button"
                            onClick={() =>
                              incrementarCantidad(producto.id_producto, -1)
                            }
                            disabled={cantidadIngresada === 0}
                            className="touch-manipulation flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border-2 border-slate-300 bg-slate-100 text-slate-900 disabled:opacity-35"
                          >
                            <Minus className="h-5 w-5" strokeWidth={2.5} />
                          </button>

                          <div className="relative flex-1">
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              value={
                                cantidadIngresada === 0
                                  ? ''
                                  : String(cantidadIngresada)
                              }
                              placeholder="0"
                              onChange={(e) => {
                                const soloDigitos = e.target.value.replace(
                                  /\D/g,
                                  ''
                                );
                                actualizarCantidad(
                                  producto.id_producto,
                                  soloDigitos === ''
                                    ? 0
                                    : Number.parseInt(soloDigitos, 10)
                                );
                              }}
                              className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white px-3 pr-12 text-center font-mono text-lg font-bold tabular-nums text-slate-950 focus:border-[#C8102E] focus:outline-none"
                            />
                            <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 font-mono text-[10px] font-black text-slate-400">
                              {esUnidad ? 'UNID' : 'KG'}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              incrementarCantidad(producto.id_producto, 1)
                            }
                            className="touch-manipulation flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border-2 border-[#C8102E] bg-[#C8102E] text-white"
                          >
                            <Plus className="h-5 w-5" strokeWidth={2.5} />
                          </button>
                        </div>

                        {esUnidad && tieneCantidad && (
                          <p className="font-mono text-xs font-bold text-purple-900 tabular-nums">
                            Equivale a {kilosEquivalentes.toFixed(3)} kg
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="relative z-10 flex min-h-0 flex-1 flex-col p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-900 font-mono text-xs font-black text-[#FFCD00]">
                      02
                    </span>
                    <span className="text-xs font-black uppercase text-slate-800">
                      Productos ({lineasActivas.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPasoActivo('catalogo')}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-black text-[#C8102E]"
                  >
                    <Edit3 className="h-3 w-3" />
                    <span>{lineasActivas.length > 0 ? 'Editar' : 'Cargar'}</span>
                  </button>
                </div>

                {lineasActivas.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setPasoActivo('catalogo')}
                    className="mt-3 flex min-h-[54px] w-full items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-xs font-black text-slate-700"
                  >
                    + Agregar productos
                  </button>
                ) : (
                  <ul className="mt-3 flex-1 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs">
                    {lineasActivas.map((l) => (
                      <li
                        key={l.id_producto}
                        className="flex items-center justify-between gap-2 py-2"
                      >
                        <span className="truncate font-bold text-slate-900">
                          {l.nombre_producto}
                        </span>
                        <span className="shrink-0 rounded bg-[#FFCD00] px-1.5 py-0.5 font-mono font-black text-slate-950">
                          {l.kilos_estimados} kg
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          {/* PANEL 03: RESUMEN, EDICIÓN DE PRECIOS Y CONFIRMACIÓN */}
          <section
            aria-labelledby="admin-paso-resumen-titulo"
            className={`relative flex-col overflow-hidden rounded-2xl border-2 bg-white shadow-md transition-all duration-300 ${
              pasoActivo === 'detalle'
                ? 'flex min-h-0 flex-1 border-[#C8102E] lg:h-full lg:min-w-0 lg:flex-1'
                : 'hidden border-slate-200/90 lg:flex lg:h-full lg:w-[360px] lg:shrink-0 xl:w-[410px]'
            }`}
          >
            <CharcuteriePatternBg variant="card" idSuffix="admin-card-res" />
            <PlantCardHeaderStrip />

            <div className="relative z-10 flex min-h-0 flex-1 flex-col justify-between p-4">
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pr-0.5">
                <div className="flex shrink-0 items-center justify-between border-b border-slate-200 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#C8102E] font-mono text-xs font-black text-white">
                      03
                    </span>
                    <h2
                      id="admin-paso-resumen-titulo"
                      className="text-sm font-black uppercase tracking-tight text-slate-900"
                    >
                      Resumen y Confirmación
                    </h2>
                  </div>

                  {lineasActivas.length > 0 && (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                      {lineasActivas.length} ítems
                    </span>
                  )}
                </div>

                {/* Totales Resumen */}
                <div className="mt-2.5 shrink-0 rounded-xl border-2 border-[#FFCD00]/75 bg-amber-50/60 px-3 py-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase text-slate-600">
                      Kilos Estimados
                    </span>
                    <span className="font-mono text-sm font-black tabular-nums text-slate-950">
                      {formatearKilos(totales.totalKilos)} kg
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between border-t border-amber-200/80 pt-1">
                    <span className="text-[11px] font-black uppercase text-slate-800">
                      Total a Pagar (Bs.)
                    </span>
                    <span className="font-mono text-xl font-black tabular-nums text-slate-950">
                      {formatearBs(totales.totalBs)}
                    </span>
                  </div>
                  {totales.itemsAjustados > 0 && (
                    <div className="mt-1 flex items-center justify-between text-[11px] font-bold">
                      <span className="text-slate-600">
                        Catálogo base: {formatearBs(totales.totalListaBs)}
                      </span>
                      <span
                        className={
                          diferenciaTotalBs < 0
                            ? 'text-emerald-700'
                            : 'text-[#C8102E]'
                        }
                      >
                        Dif.: {diferenciaTotalBs >= 0 ? '+' : ''}
                        {formatearBs(diferenciaTotalBs)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Listado Completo de Productos en el Resumen */}
                {lineasActivas.length === 0 ? (
                  <div className="mt-3 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs font-bold text-slate-500">
                    Agrega productos en el Paso 02 para ver el resumen.
                  </div>
                ) : (
                  <ul className="mt-2.5 min-h-[120px] flex-1 divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200 bg-white px-3 py-1">
                    {lineasActivas.map((linea) => {
                      const subtotalLinea = Number(
                        (
                          linea.kilos_estimados * linea.precio_unitario_bs
                        ).toFixed(2)
                      );
                      const precioModificado =
                        Math.abs(
                          linea.precio_unitario_bs - linea.precio_lista_bs
                        ) >= 0.005;
                      const difPorKg = Number(
                        (
                          linea.precio_unitario_bs - linea.precio_lista_bs
                        ).toFixed(2)
                      );
                      const valorInput =
                        preciosEditadosRaw[linea.id_producto] !== undefined
                          ? preciosEditadosRaw[linea.id_producto]
                          : linea.precio_lista_bs.toFixed(2);

                      return (
                        <li key={linea.id_producto} className="space-y-1.5 py-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-black text-slate-900">
                                {linea.nombre_producto}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-600">
                                <span className="font-black text-[#C8102E]">
                                  {linea.es_por_unidad
                                    ? `${linea.unidades} unid. · ${linea.kilos_estimados.toFixed(3)} kg`
                                    : `${linea.kilos_estimados} kg`}
                                </span>
                                {!editandoPrecios && (
                                  <span>
                                    × {formatearBs(linea.precio_unitario_bs)}/kg
                                  </span>
                                )}
                                {precioModificado && !editandoPrecios && (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-950">
                                    Catálogo: {formatearBs(linea.precio_lista_bs)}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <span className="font-mono text-xs font-black tabular-nums text-slate-950">
                                {formatearBs(subtotalLinea)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  actualizarCantidad(linea.id_producto, 0)
                                }
                                aria-label={`Quitar ${linea.nombre_producto}`}
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-[#C8102E]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Fila de Edición de Precio por Kilo activa al presionar "Editar Precios" */}
                          {editandoPrecios && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50/75 px-2.5 py-1.5">
                              <div className="text-[11px]">
                                <span className="font-bold text-slate-700">
                                  Catálogo:{' '}
                                  <strong className="font-mono">
                                    {formatearBs(linea.precio_lista_bs)}
                                  </strong>
                                </span>
                                {precioModificado && (
                                  <span
                                    className={`ml-2 font-mono font-extrabold ${
                                      difPorKg < 0
                                        ? 'text-emerald-700'
                                        : 'text-[#C8102E]'
                                    }`}
                                  >
                                    ({difPorKg >= 0 ? '+' : ''}
                                    {difPorKg.toFixed(2)} Bs/kg)
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <label className="inline-flex items-center gap-1 rounded-lg border-2 border-slate-300 bg-white px-2 py-1 focus-within:border-[#C8102E]">
                                  <span className="font-mono text-[10px] font-bold text-slate-500">
                                    Bs.
                                  </span>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    inputMode="decimal"
                                    aria-label={`Precio por kilo de ${linea.nombre_producto}`}
                                    value={valorInput}
                                    onChange={(e) =>
                                      setPreciosEditadosRaw((prev) => ({
                                        ...prev,
                                        [linea.id_producto]: e.target.value,
                                      }))
                                    }
                                    className="w-20 bg-transparent text-right font-mono text-xs font-black tabular-nums text-slate-950 focus:outline-none"
                                  />
                                  <span className="font-mono text-[10px] font-bold text-slate-500">
                                    /kg
                                  </span>
                                </label>

                                {precioModificado && (
                                  <button
                                    type="button"
                                    title="Restaurar precio de catálogo"
                                    onClick={() =>
                                      restaurarPrecioLinea(linea.id_producto)
                                    }
                                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:border-red-300 hover:text-[#C8102E]"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* Observaciones */}
                <div className="mt-2.5 shrink-0">
                  <label
                    htmlFor="admin-obs-pedido"
                    className="mb-1 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-700"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#C8102E]" />
                    <span>Observaciones del pedido</span>
                  </label>
                  <input
                    id="admin-obs-pedido"
                    type="text"
                    maxLength={180}
                    value={observaciones}
                    onChange={(e) => setObservaciones(e.target.value)}
                    placeholder="Ej. Acuerdo gerencia / entrega prioritaria..."
                    className="min-h-[44px] w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-[#C8102E] focus:outline-none"
                  />
                </div>
              </div>

              {/* Botón Secundario "Editar Precios" / "Listo / Aplicar Precios" + Confirmar Pedido */}
              <div className="mt-3 hidden shrink-0 space-y-2 lg:block">
                {lineasActivas.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleEditarPrecios}
                    className={`touch-manipulation flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 px-4 text-xs font-black uppercase tracking-wide transition ${
                      editandoPrecios
                        ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'border-slate-300 bg-slate-100 text-slate-900 hover:border-[#C8102E] hover:bg-amber-50'
                    }`}
                  >
                    {editandoPrecios ? (
                      <>
                        <Check className="h-4 w-4 text-[#FFCD00]" />
                        <span>Listo / Aplicar Precios</span>
                      </>
                    ) : (
                      <>
                        <Pencil className="h-4 w-4 text-[#C8102E]" />
                        <span>Editar Precios</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  disabled={enviandoPedido}
                  onClick={handleConfirmarPedido}
                  className="touch-manipulation flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border-b-4 border-red-950 bg-gradient-to-b from-[#C8102E] to-[#9E0B22] px-4 text-sm font-black uppercase tracking-wide text-white shadow-lg transition hover:brightness-105 active:translate-y-[2px] disabled:opacity-50"
                >
                  <CheckCircle2
                    className="h-5 w-5 text-[#FFCD00]"
                    strokeWidth={2.5}
                  />
                  <span>
                    {enviandoPedido ? 'Confirmando...' : 'Confirmar Pedido'}
                  </span>
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* BARRA INFERIOR FIJA EN MÓVIL / TABLET */}
      <div className="no-print fixed inset-x-0 bottom-[74px] z-30 border-t-4 border-[#FFCD00] bg-white/95 px-3 py-2.5 shadow-lg backdrop-blur-md md:bottom-0 md:left-72 lg:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              setPasoActivo(pasoActivo === 'detalle' ? 'catalogo' : 'detalle')
            }
            className="touch-manipulation flex min-h-[50px] flex-col justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-left"
          >
            <div className="flex items-center gap-1.5">
              <Scale className="h-3.5 w-3.5 text-[#C8102E]" />
              <span className="rounded bg-[#FFCD00] px-1.5 py-0.5 font-mono text-xs font-black tabular-nums text-slate-950">
                {formatearKilos(totales.totalKilos)} kg
              </span>
            </div>
            <span className="mt-0.5 font-mono text-xs font-black tabular-nums text-slate-950">
              {formatearBs(totales.totalBs)}
            </span>
          </button>

          {pasoActivo === 'cliente' ? (
            <button
              type="button"
              onClick={() => setPasoActivo('catalogo')}
              className="touch-manipulation flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-xl border-b-4 border-slate-950 bg-slate-900 px-4 text-sm font-black uppercase text-[#FFCD00]"
            >
              <span>Siguiente: Productos</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : pasoActivo === 'catalogo' ? (
            <button
              type="button"
              onClick={() => setPasoActivo('detalle')}
              className="touch-manipulation flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-xl border-b-4 border-red-950 bg-[#C8102E] px-4 text-sm font-black uppercase text-white"
            >
              <span>Ver Resumen</span>
              <ChevronRight className="h-4 w-4 text-[#FFCD00]" />
            </button>
          ) : (
            <div className="flex flex-1 items-center gap-2">
              {lineasActivas.length > 0 && (
                <button
                  type="button"
                  onClick={handleToggleEditarPrecios}
                  className={`touch-manipulation flex min-h-[50px] items-center justify-center gap-1 rounded-xl border-2 px-3 text-xs font-black uppercase ${
                    editandoPrecios
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-300 bg-slate-100 text-slate-900'
                  }`}
                >
                  {editandoPrecios ? (
                    <>
                      <Check className="h-4 w-4 text-[#FFCD00]" />
                      <span>Aplicar</span>
                    </>
                  ) : (
                    <>
                      <Pencil className="h-4 w-4 text-[#C8102E]" />
                      <span>Precios</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                disabled={enviandoPedido}
                onClick={handleConfirmarPedido}
                className="touch-manipulation flex min-h-[50px] flex-1 items-center justify-center gap-1.5 rounded-xl border-b-4 border-red-950 bg-[#C8102E] px-3 text-xs font-black uppercase text-white disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4 text-[#FFCD00]" />
                <span>
                  {enviandoPedido ? 'Guardando...' : 'Confirmar Pedido'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* SHEET SELECTOR DE CLIENTES */}
      {sheetClienteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border-2 border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h3 className="text-base font-black text-slate-950">
                  Seleccionar Cliente SAC
                </h3>
                <p className="text-xs text-slate-500">
                  {clientesFiltrados.length} clientes disponibles
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSheetClienteOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 border-b border-slate-200 bg-slate-50 p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={busquedaCliente}
                  onChange={(e) => {
                    setBusquedaCliente(e.target.value);
                    setLimiteClientesVisibles(CLIENTES_PAGE_SIZE);
                  }}
                  placeholder="Buscar por nombre, código SAC, zona o teléfono..."
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pr-3 pl-9 text-sm font-medium focus:border-[#C8102E] focus:outline-none"
                />
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setFiltroZonaCliente('TODAS')}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                    filtroZonaCliente === 'TODAS'
                      ? 'border-[#C8102E] bg-[#C8102E] text-white'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  Todas
                </button>
                {opcionesZonaLocalidad.slice(0, 12).map((op) => (
                  <button
                    key={op.nombre}
                    type="button"
                    onClick={() => setFiltroZonaCliente(op.nombre)}
                    className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                      filtroZonaCliente === op.nombre
                        ? 'border-[#C8102E] bg-[#C8102E] text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {op.nombre} ({op.count})
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {clientesVisibles.map((cliente) => {
                const esActual =
                  clienteSeleccionado?.id_cliente === cliente.id_cliente;
                return (
                  <button
                    key={cliente.id_cliente}
                    type="button"
                    onClick={() => aplicarClienteSeleccionado(cliente, false)}
                    className={`flex w-full flex-col gap-1 rounded-xl border-2 p-3 text-left transition ${
                      esActual
                        ? 'border-[#C8102E] bg-red-50/75'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-black text-[#FFCD00]">
                        {cliente.codigo_cliente_sac}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
                        {cliente.forma_pago_habitual === 'CREDITO'
                          ? `Crédito ${cliente.plazo_dias || 7}d`
                          : 'Contado'}
                      </span>
                    </div>
                    <p className="text-sm font-black text-slate-950">
                      {cliente.nombre_comercial}
                    </p>
                    <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[#C8102E]" />
                        {etiquetaZonaCliente(cliente)}
                      </span>
                      {cliente.telefono && (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                          <Phone className="h-3 w-3" />
                          {cliente.telefono}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}

              {clientesFiltrados.length > clientesVisibles.length && (
                <button
                  type="button"
                  onClick={() =>
                    setLimiteClientesVisibles((prev) => prev + CLIENTES_PAGE_SIZE)
                  }
                  className="flex min-h-[44px] w-full items-center justify-center rounded-xl border-2 border-slate-300 bg-slate-50 text-xs font-black uppercase text-slate-800"
                >
                  Mostrar más (
                  {clientesFiltrados.length - clientesVisibles.length})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ModalNuevoCliente
        key={modalResetKey}
        open={modalClienteOpen}
        zonas={zonasLista}
        nombreInicial={nombreInicialModal}
        onClose={() => setModalClienteOpen(false)}
        onClienteCreado={handleClienteCreado}
      />
    </div>
  );
};
