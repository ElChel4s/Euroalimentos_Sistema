'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Banknote,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  Copy,
  CreditCard,
  Eye,
  FileText,
  Gift,
  Info,
  Layers,
  Lock,
  MapPin,
  Package,
  PackageCheck,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  agregarItemPedidoDespachoAction,
  confirmarDespachoAction,
  eliminarItemPedidoDespachoAction,
} from '@/actions/despacho.actions';
import {
  ModalAnularPedidoPendiente,
  type PedidoParaAnularPendiente,
} from '@/components/despacho/ModalAnularPedidoPendiente';
import { PlantCardHeaderStrip } from '@/components/forms/PreventaBrandDecor';
import {
  resolverNombreVendedorTicket,
  TicketTermicoEpson,
  type AnchoPapelTermico,
  type PedidoTicketTermico,
} from '@/components/tickets/TicketTermicoEpson';
import type {
  DetallePedidoDespachoItem,
  PedidoDespachoItem,
  PerfilDespachadorResumen,
  ProductoCatalogoPesajeItem,
} from '@/lib/despacho/mappers';
import type { FormatoProductoEnum } from '@/types/database.types';

export interface EstacionPesajeClientProps {
  pedido: PedidoDespachoItem;
  productosCatalogo: ProductoCatalogoPesajeItem[];
  perfilDespachador: PerfilDespachadorResumen;
}

interface LineaCortesia {
  id_temp: string;
  id_producto: number;
  kilos_reales: string;
}

function roundTo(num: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((num + Number.EPSILON) * factor) / factor;
}

function formatKg(val: number): string {
  if (Number.isNaN(val)) return '0.000';
  return val.toFixed(3);
}

function formatBs(val: number): string {
  if (Number.isNaN(val)) return '0.00';
  return val.toLocaleString('es-BO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatFechaPreventa(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-BO', {
    timeZone: 'America/La_Paz',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function sanitizeDecimalInput(raw: string): string {
  let cleaned = raw.replace(',', '.').replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length > 2) {
    cleaned = `${parts[0]}.${parts.slice(1).join('')}`;
  }
  if (parts[1] && parts[1].length > 3) {
    cleaned = `${parts[0]}.${parts[1].slice(0, 3)}`;
  }
  return cleaned;
}

function badgeFormatoClass(formato: FormatoProductoEnum): string {
  switch (formato) {
    case 'GRANEL':
      return 'border border-amber-300 bg-[#FFCD00]/30 text-amber-950';
    case 'VACIO':
      return 'border border-sky-300 bg-sky-100 text-sky-900';
    case 'UNIDAD':
      return 'border border-purple-300 bg-purple-100 text-purple-900';
  }
}

export const EstacionPesajeClient: React.FC<EstacionPesajeClientProps> = ({
  pedido,
  productosCatalogo,
  perfilDespachador,
}) => {
  const router = useRouter();
  const esPedidoEditable = pedido.estado === 'PENDIENTE';
  const [pedidoParaAnular, setPedidoParaAnular] =
    useState<PedidoParaAnularPendiente | null>(null);

  // Estado de líneas sincronizadas con props del servidor + altas/bajas en Despacho
  const [detallesSync, setDetallesSync] = useState<{
    base: DetallePedidoDespachoItem[];
    added: DetallePedidoDespachoItem[];
    removedIds: number[];
  }>({ base: pedido.detalle_pedidos, added: [], removedIds: [] });

  const detallesActivos = useMemo(() => {
    const sameBase = detallesSync.base === pedido.detalle_pedidos;
    const removedSet = new Set(sameBase ? detallesSync.removedIds : []);
    const baseFiltrados = pedido.detalle_pedidos.filter(
      (d) => !removedSet.has(d.id_detalle)
    );
    if (!sameBase || detallesSync.added.length === 0) {
      return baseFiltrados;
    }
    const existingIds = new Set(baseFiltrados.map((d) => d.id_detalle));
    const extras = detallesSync.added.filter(
      (d) => !existingIds.has(d.id_detalle)
    );
    return [...baseFiltrados, ...extras];
  }, [pedido.detalle_pedidos, detallesSync]);

  // Productos elegibles para cortesías y para agregar al pedido: catálogo activo completo
  const productosCortesiaElegibles = useMemo(
    () => productosCatalogo,
    [productosCatalogo]
  );

  // Estado para modal "+ Agregar producto" en Despacho
  const [modalAgregarProdAbierto, setModalAgregarProdAbierto] = useState(false);
  const [busquedaAgregarProd, setBusquedaAgregarProd] = useState('');
  const [formatoAgregarFiltro, setFormatoAgregarFiltro] = useState<
    'TODOS' | 'GRANEL' | 'VACIO'
  >('TODOS');
  const [productoAgregarSeleccionado, setProductoAgregarSeleccionado] =
    useState<ProductoCatalogoPesajeItem | null>(null);
  const [modoIngresoAgregar, setModoIngresoAgregar] = useState<
    'UNIDADES' | 'KILOS'
  >('KILOS');
  const [cantidadAgregarRaw, setCantidadAgregarRaw] = useState('');
  const [agregarEsCortesia, setAgregarEsCortesia] = useState(false);
  const [guardandoNuevoItem, setGuardandoNuevoItem] = useState(false);
  const [errorModalAgregar, setErrorModalAgregar] = useState<string | null>(
    null
  );
  const [eliminandoDetalleId, setEliminandoDetalleId] = useState<number | null>(
    null
  );
  const [detalleParaEliminar, setDetalleParaEliminar] = useState<{
    id_detalle: number;
    nombre_producto: string;
    codigo_sku: string;
    formato: FormatoProductoEnum;
    kilos_estimados: number;
    kilos_reales: number;
    es_cortesia: boolean;
  } | null>(null);

  // Estado de pesos reales por id_detalle (vacío al iniciar para forzar pesaje en gancho)
  const [pesosReales, setPesosReales] = useState<Record<number, string>>(() => {
    const initial: Record<number, string> = {};
    pedido.detalle_pedidos.forEach((item) => {
      initial[item.id_detalle] =
        item.kilos_reales !== null && item.kilos_reales > 0
          ? item.kilos_reales.toFixed(3)
          : '';
    });
    return initial;
  });
  // Borrador temporal del campo "Paquetes / Unidades" para productos UNIDAD
  const [unidadesDraft, setUnidadesDraft] = useState<Record<number, string>>(
    {}
  );

  // Estado de líneas de cortesía / degustación (RF-08 / CU-D03)
  const [cortesias, setCortesias] = useState<LineaCortesia[]>([]);
  const [cortesiaModalLineId, setCortesiaModalLineId] = useState<string | null>(
    null
  );
  const [busquedaCortesiaProd, setBusquedaCortesiaProd] = useState<string>('');
  const [formatoCortesiaFiltro, setFormatoCortesiaFiltro] = useState<
    'TODOS' | 'GRANEL' | 'VACIO'
  >('TODOS');

  // N° Documento SAC opcional ingresado manualmente tras facturación en SAC
  const [nroDocSac, setNroDocSac] = useState<string>(() =>
    pedido.nro_documento_sac ? String(pedido.nro_documento_sac) : ''
  );

  // Estados de UI, vista previa y confirmación atómica
  const [enviando, setEnviando] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [modalConfirmacionAbierto, setModalConfirmacionAbierto] =
    useState(false);
  const [modalPreviewAbierto, setModalPreviewAbierto] = useState(false);
  const [anchoPreviewMm, setAnchoPreviewMm] = useState<AnchoPapelTermico>(() =>
    perfilDespachador.ancho_papel_mm === 58 ? 58 : 80
  );

  // Refs para navegación secuencial con Enter
  const inputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  const productosCortesiaFiltrados = useMemo(() => {
    const q = busquedaCortesiaProd.trim().toLowerCase();
    return productosCortesiaElegibles.filter((prod) => {
      if (
        formatoCortesiaFiltro !== 'TODOS' &&
        prod.formato !== formatoCortesiaFiltro
      ) {
        return false;
      }
      if (!q) return true;
      return (
        prod.codigo_sku.toLowerCase().includes(q) ||
        prod.nombre_producto.toLowerCase().includes(q)
      );
    });
  }, [productosCortesiaElegibles, busquedaCortesiaProd, formatoCortesiaFiltro]);

  const productosAgregarFiltrados = useMemo(() => {
    const q = busquedaAgregarProd.trim().toLowerCase();
    return productosCatalogo.filter((prod) => {
      if (
        formatoAgregarFiltro !== 'TODOS' &&
        prod.formato !== formatoAgregarFiltro
      ) {
        return false;
      }
      if (!q) return true;
      return (
        prod.codigo_sku.toLowerCase().includes(q) ||
        prod.nombre_producto.toLowerCase().includes(q)
      );
    });
  }, [productosCatalogo, busquedaAgregarProd, formatoAgregarFiltro]);

  const lineaCortesiaActivaModal = useMemo(
    () =>
      cortesiaModalLineId
        ? (cortesias.find((c) => c.id_temp === cortesiaModalLineId) ?? null)
        : null,
    [cortesias, cortesiaModalLineId]
  );

  const handleKeyDownEnter = (
    e: React.KeyboardEvent<HTMLInputElement>,
    currentIndex: number
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const nextInput = inputRefs.current[currentIndex + 1];
      if (nextInput) {
        nextInput.focus();
        nextInput.select();
      }
    }
  };

  const handleCambioPesoFacturado = (idDetalle: number, valor: string) => {
    const limpio = sanitizeDecimalInput(valor);
    setErrorBanner(null);
    setUnidadesDraft((prev) => {
      if (!(idDetalle in prev)) return prev;
      const next = { ...prev };
      delete next[idDetalle];
      return next;
    });
    setPesosReales((prev) => ({
      ...prev,
      [idDetalle]: limpio,
    }));
  };

  const handleCambioUnidadesFacturado = (
    idDetalle: number,
    valor: string,
    pesoUnidadKg: number
  ) => {
    const limpio = sanitizeDecimalInput(valor);
    const num = parseFloat(limpio);
    const kilosConvertidos =
      !Number.isNaN(num) && num > 0 && pesoUnidadKg > 0
        ? roundTo(num * pesoUnidadKg, 3).toFixed(3)
        : '';

    setErrorBanner(null);
    setUnidadesDraft((prev) => ({
      ...prev,
      [idDetalle]: limpio,
    }));
    setPesosReales((prev) => ({
      ...prev,
      [idDetalle]: kilosConvertidos,
    }));
  };

  const handleAjustarGramos = (
    idDetalle: number,
    deltaKg: number,
    kilosBaseSiVacio = 0
  ) => {
    setErrorBanner(null);
    setUnidadesDraft((prev) => {
      if (!(idDetalle in prev)) return prev;
      const next = { ...prev };
      delete next[idDetalle];
      return next;
    });
    setPesosReales((prev) => {
      const actualStr = prev[idDetalle] ?? '';
      const actualNum =
        actualStr === '' ? kilosBaseSiVacio : parseFloat(actualStr) || 0;
      const nuevoValor = Math.max(0, roundTo(actualNum + deltaKg, 3));
      return {
        ...prev,
        [idDetalle]: nuevoValor > 0 ? nuevoValor.toFixed(3) : '',
      };
    });
  };

  const handleAjustarUnidades = (
    idDetalle: number,
    deltaUnid: number,
    pesoUnidadKg: number
  ) => {
    if (pesoUnidadKg <= 0) return;
    setErrorBanner(null);
    setUnidadesDraft((prev) => {
      if (!(idDetalle in prev)) return prev;
      const next = { ...prev };
      delete next[idDetalle];
      return next;
    });
    setPesosReales((prev) => {
      const actualStr = prev[idDetalle] ?? '';
      const actualKg = actualStr === '' ? 0 : parseFloat(actualStr) || 0;
      const nuevoValor = Math.max(
        0,
        roundTo(actualKg + deltaUnid * pesoUnidadKg, 3)
      );
      return {
        ...prev,
        [idDetalle]: nuevoValor > 0 ? nuevoValor.toFixed(3) : '',
      };
    });
  };

  const handleCopiarEstimado = (idDetalle: number, kilosEstimados: number) => {
    setErrorBanner(null);
    setUnidadesDraft((prev) => {
      if (!(idDetalle in prev)) return prev;
      const next = { ...prev };
      delete next[idDetalle];
      return next;
    });
    setPesosReales((prev) => ({
      ...prev,
      [idDetalle]: kilosEstimados.toFixed(3),
    }));
  };

  const handleCopiarTodosEstimados = () => {
    setErrorBanner(null);
    setUnidadesDraft({});
    setPesosReales((prev) => {
      const nuevoMapa: Record<number, string> = {};
      detallesActivos.forEach((item) => {
        if (item.kilos_estimados > 0) {
          nuevoMapa[item.id_detalle] = item.kilos_estimados.toFixed(3);
        } else if (prev[item.id_detalle]) {
          nuevoMapa[item.id_detalle] = prev[item.id_detalle];
        }
      });
      return nuevoMapa;
    });
  };

  const abrirModalAgregarProducto = () => {
    setBusquedaAgregarProd('');
    setFormatoAgregarFiltro('TODOS');
    setProductoAgregarSeleccionado(null);
    setModoIngresoAgregar('KILOS');
    setCantidadAgregarRaw('');
    setAgregarEsCortesia(false);
    setErrorModalAgregar(null);
    setModalAgregarProdAbierto(true);
  };

  const handleSeleccionarProductoAgregar = (
    prod: ProductoCatalogoPesajeItem
  ) => {
    const esUnid =
      String(prod.unidad_medida ?? 'KILO').toUpperCase() === 'UNIDAD' &&
      prod.peso_unidad_kilos > 0;
    setProductoAgregarSeleccionado(prod);
    setModoIngresoAgregar(esUnid ? 'UNIDADES' : 'KILOS');
    setCantidadAgregarRaw(esUnid ? '1' : '');
    setAgregarEsCortesia(false);
    setErrorModalAgregar(null);
  };

  const calculosAgregarModal = useMemo(() => {
    if (!productoAgregarSeleccionado) {
      return {
        esUnidad: false,
        pesoUnidadKg: 1,
        cantidadNum: 0,
        kilosCalculados: 0,
        subtotalBs: 0,
      };
    }
    const esUnidad =
      String(
        productoAgregarSeleccionado.unidad_medida ?? 'KILO'
      ).toUpperCase() === 'UNIDAD' &&
      productoAgregarSeleccionado.peso_unidad_kilos > 0;
    const pesoUnidadKg = esUnidad
      ? productoAgregarSeleccionado.peso_unidad_kilos
      : 1;
    const rawNum = parseFloat(cantidadAgregarRaw);
    const cantidadNum = !Number.isNaN(rawNum) && rawNum > 0 ? rawNum : 0;
    const kilosCalculados =
      esUnidad && modoIngresoAgregar === 'UNIDADES'
        ? roundTo(cantidadNum * pesoUnidadKg, 3)
        : roundTo(cantidadNum, 3);
    const subtotalBs = agregarEsCortesia
      ? 0
      : Number(
          (kilosCalculados * productoAgregarSeleccionado.precio_kilo_bs).toFixed(
            2
          )
        );
    return {
      esUnidad,
      pesoUnidadKg,
      cantidadNum,
      kilosCalculados,
      subtotalBs,
    };
  }, [
    productoAgregarSeleccionado,
    cantidadAgregarRaw,
    modoIngresoAgregar,
    agregarEsCortesia,
  ]);

  const handleConfirmarAgregarProducto = async () => {
    if (
      !productoAgregarSeleccionado ||
      calculosAgregarModal.kilosCalculados <= 0 ||
      guardandoNuevoItem
    ) {
      setErrorModalAgregar(
        'Ingresa una cantidad o peso mayor a 0.000 kg antes de agregar.'
      );
      return;
    }
    setGuardandoNuevoItem(true);
    setErrorModalAgregar(null);

    try {
      const resultado = await agregarItemPedidoDespachoAction({
        id_pedido: pedido.id_pedido,
        id_producto: productoAgregarSeleccionado.id_producto,
        kilos_reales: calculosAgregarModal.kilosCalculados,
        es_cortesia: agregarEsCortesia,
      });

      if (!resultado.ok) {
        setErrorModalAgregar(resultado.error);
        return;
      }

      const nuevoDetalle = resultado.detalle;
      setDetallesSync((prev) => ({
        base: pedido.detalle_pedidos,
        added: [
          ...(prev.base === pedido.detalle_pedidos ? prev.added : []),
          nuevoDetalle,
        ],
        removedIds: prev.base === pedido.detalle_pedidos ? prev.removedIds : [],
      }));
      setPesosReales((prev) => ({
        ...prev,
        [nuevoDetalle.id_detalle]: Number(
          nuevoDetalle.kilos_reales ?? calculosAgregarModal.kilosCalculados
        ).toFixed(3),
      }));
      setModalAgregarProdAbierto(false);
      router.refresh();
    } catch {
      setErrorModalAgregar(
        'No se pudo guardar el producto en el pedido. Verifica tu conexión.'
      );
    } finally {
      setGuardandoNuevoItem(false);
    }
  };

  const handleQuitarItemAgregado = async (idDetalle: number) => {
    if (!esPedidoEditable || eliminandoDetalleId !== null) return;
    setEliminandoDetalleId(idDetalle);
    setErrorBanner(null);

    try {
      const resultado = await eliminarItemPedidoDespachoAction({
        id_pedido: pedido.id_pedido,
        id_detalle: idDetalle,
      });

      if (!resultado.ok) {
        setErrorBanner(resultado.error);
        return;
      }

      setDetallesSync((prev) => ({
        base: pedido.detalle_pedidos,
        added: (prev.base === pedido.detalle_pedidos ? prev.added : []).filter(
          (d) => d.id_detalle !== idDetalle
        ),
        removedIds: [
          ...(prev.base === pedido.detalle_pedidos ? prev.removedIds : []),
          idDetalle,
        ],
      }));
      setPesosReales((prev) => {
        const next = { ...prev };
        delete next[idDetalle];
        return next;
      });
      setUnidadesDraft((prev) => {
        const next = { ...prev };
        delete next[idDetalle];
        return next;
      });
      router.refresh();
      setDetalleParaEliminar(null);
    } catch {
      setErrorBanner('No se pudo eliminar la línea del pedido.');
      setDetalleParaEliminar(null);
    } finally {
      setEliminandoDetalleId(null);
    }
  };

  const handleAgregarCortesia = (
    kilosIniciales = '',
    idProductoPreferido?: number
  ) => {
    if (!perfilDespachador.autorizado_cortesias) return;
    const productoDefault =
      (idProductoPreferido
        ? productosCortesiaElegibles.find(
            (p) => p.id_producto === idProductoPreferido
          )
        : undefined) ?? productosCortesiaElegibles[0];
    if (!productoDefault) return;

    setErrorBanner(null);
    const nuevaLinea: LineaCortesia = {
      id_temp: `cort-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      id_producto: productoDefault.id_producto,
      kilos_reales: kilosIniciales,
    };
    setCortesias((prev) => [...prev, nuevaLinea]);
  };

  const abrirModalCortesiaProducto = (idTemp: string) => {
    setBusquedaCortesiaProd('');
    setFormatoCortesiaFiltro('TODOS');
    setCortesiaModalLineId(idTemp);
  };

  const handleActualizarCortesiaProducto = (
    idTemp: string,
    idProducto: number
  ) => {
    setErrorBanner(null);
    setCortesias((prev) =>
      prev.map((c) =>
        c.id_temp === idTemp ? { ...c, id_producto: idProducto } : c
      )
    );
  };

  const handleActualizarCortesiaKilos = (idTemp: string, valor: string) => {
    setErrorBanner(null);
    const limpio = sanitizeDecimalInput(valor);
    setCortesias((prev) =>
      prev.map((c) =>
        c.id_temp === idTemp ? { ...c, kilos_reales: limpio } : c
      )
    );
  };

  const handleAjustarCortesiaUnidades = (
    idTemp: string,
    deltaUnid: number,
    pesoUnidadKg: number
  ) => {
    if (pesoUnidadKg <= 0) return;
    setErrorBanner(null);
    setCortesias((prev) =>
      prev.map((c) => {
        if (c.id_temp !== idTemp) return c;
        const actualKg =
          c.kilos_reales === '' ? 0 : parseFloat(c.kilos_reales) || 0;
        const nuevoKg = Math.max(
          0,
          roundTo(actualKg + deltaUnid * pesoUnidadKg, 3)
        );
        return {
          ...c,
          kilos_reales: nuevoKg > 0 ? nuevoKg.toFixed(3) : '',
        };
      })
    );
  };

  const handleEliminarCortesia = (idTemp: string) => {
    setErrorBanner(null);
    setCortesias((prev) => prev.filter((c) => c.id_temp !== idTemp));
  };

  // ============================================================================
  // CÁLCULOS EN VIVO (TABULAR-NUMS + VERIFICACIÓN DE STOCK FÍSICO)
  // ============================================================================

  const calculos = useMemo(() => {
    const detallesProcesados = detallesActivos.map((det) => {
      const rawStr = pesosReales[det.id_detalle] ?? '';
      const kilosInputNum = parseFloat(rawStr);
      const valido = !Number.isNaN(kilosInputNum) && kilosInputNum > 0;
      const kilosEfectivos = valido ? roundTo(kilosInputNum, 3) : 0;
      const subtotalBs =
        det.es_cortesia || pedido.es_pedido_cortesia_pura
          ? 0
          : Number((kilosEfectivos * det.precio_unitario_congelado).toFixed(2));
      const variacionKg = roundTo(kilosEfectivos - det.kilos_estimados, 3);

      return {
        ...det,
        rawStr,
        kilosEfectivos,
        valido,
        subtotalBs,
        variacionKg,
      };
    });

    const cortesiasProcesadas = cortesias.map((cort) => {
      const prod =
        productosCatalogo.find((p) => p.id_producto === cort.id_producto) ??
        productosCortesiaElegibles[0];
      const kilosNum = parseFloat(cort.kilos_reales);
      const valido = !Number.isNaN(kilosNum) && kilosNum > 0;
      const kilosEfectivos = valido ? roundTo(kilosNum, 3) : 0;

      return {
        ...cort,
        producto: prod,
        kilosEfectivos,
        valido,
      };
    });

    let totalKilosEstimados = 0;
    let totalKilosFacturados = 0;
    let totalCobrarBs = 0;
    let lineasPesadasCount = 0;
    const consumoPorProducto: Record<number, number> = {};

    for (const det of detallesProcesados) {
      if (det.valido) {
        lineasPesadasCount += 1;
      }
      totalKilosEstimados = roundTo(
        totalKilosEstimados + det.kilos_estimados,
        3
      );
      totalKilosFacturados = roundTo(
        totalKilosFacturados + det.kilosEfectivos,
        3
      );
      totalCobrarBs = Number((totalCobrarBs + det.subtotalBs).toFixed(2));
      consumoPorProducto[det.id_producto] = roundTo(
        (consumoPorProducto[det.id_producto] ?? 0) + det.kilosEfectivos,
        3
      );
    }

    let totalKilosCortesia = 0;
    for (const cort of cortesiasProcesadas) {
      totalKilosCortesia = roundTo(
        totalKilosCortesia + cort.kilosEfectivos,
        3
      );
      if (cort.producto) {
        consumoPorProducto[cort.producto.id_producto] = roundTo(
          (consumoPorProducto[cort.producto.id_producto] ?? 0) +
            cort.kilosEfectivos,
          3
        );
      }
    }

    let hayExcesoStock = false;
    for (const [idProdStr, kilosTotales] of Object.entries(
      consumoPorProducto
    )) {
      const idProd = Number(idProdStr);
      const prodCatalogo = productosCatalogo.find(
        (p) => p.id_producto === idProd
      );
      const stockRef =
        prodCatalogo?.stock_fisico_kilos ??
        detallesActivos.find((d) => d.id_producto === idProd)?.producto
          .stock_fisico_kilos;
      if (stockRef !== undefined && kilosTotales > stockRef) {
        hayExcesoStock = true;
        break;
      }
    }

    const todasLineasFacturadasValidas =
      detallesProcesados.length > 0 &&
      detallesProcesados.every((d) => d.valido);
    const todasCortesiasValidas = cortesiasProcesadas.every((c) => c.valido);

    const totalKilosFisicos = roundTo(
      totalKilosFacturados + totalKilosCortesia,
      3
    );
    const formularioListo =
      esPedidoEditable &&
      todasLineasFacturadasValidas &&
      todasCortesiasValidas;

    return {
      detallesProcesados,
      cortesiasProcesadas,
      consumoPorProducto,
      totalKilosEstimados,
      totalKilosFacturados,
      totalKilosCortesia,
      totalKilosFisicos,
      totalCobrarBs,
      lineasPesadasCount,
      totalLineasFacturadas: detallesActivos.length,
      formularioListo,
      hayExcesoStock,
    };
  }, [
    detallesActivos,
    esPedidoEditable,
    pedido.es_pedido_cortesia_pura,
    pesosReales,
    cortesias,
    productosCatalogo,
    productosCortesiaElegibles,
  ]);

  const nroDocSacNumerico = useMemo(() => {
    const limpio = nroDocSac.trim();
    if (!limpio) return null;
    const parsed = Number.parseInt(limpio, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }, [nroDocSac]);

  const pedidoVistaPrevia = useMemo<PedidoTicketTermico>(() => {
    const detallesFacturados = calculos.detallesProcesados.map((det) => ({
      id_detalle: det.id_detalle,
      id_producto: det.id_producto,
      codigo_sku: det.producto.codigo_sku,
      nombre_producto: det.producto.nombre_producto,
      formato: det.producto.formato,
      unidad_medida: det.producto.unidad_medida,
      peso_unidad_kilos: det.producto.peso_unidad_kilos,
      kilos_estimados: det.kilos_estimados,
      kilos_reales: det.kilosEfectivos,
      precio_unitario_congelado: det.precio_unitario_congelado,
      es_cortesia: det.es_cortesia,
      subtotal_bs: det.subtotalBs,
    }));

    const detallesCortesia = calculos.cortesiasProcesadas
      .filter((cort) => Boolean(cort.producto))
      .map((cort, idx) => ({
        id_detalle: -(idx + 1),
        id_producto: cort.producto!.id_producto,
        codigo_sku: cort.producto!.codigo_sku,
        nombre_producto: cort.producto!.nombre_producto,
        formato: cort.producto!.formato,
        unidad_medida: cort.producto!.unidad_medida,
        peso_unidad_kilos: cort.producto!.peso_unidad_kilos,
        kilos_estimados: 0,
        kilos_reales: cort.kilosEfectivos,
        precio_unitario_congelado: 0,
        es_cortesia: true,
        subtotal_bs: 0,
      }));

    return {
      id_pedido: pedido.id_pedido,
      nro_nota_venta: pedido.nro_nota_venta,
      nro_documento_sac: nroDocSacNumerico,
      estado: pedido.estado,
      tipo_venta: pedido.tipo_venta,
      plazo_dias: pedido.plazo_dias,
      es_pedido_cortesia_pura: pedido.es_pedido_cortesia_pura,
      fecha_preventa: pedido.fecha_preventa,
      fecha_despacho: null,
      observaciones: pedido.observaciones,
      registrado_por_nombre: pedido.registrado_por_nombre ?? null,
      cliente: {
        codigo_cliente_sac: pedido.cliente.codigo_cliente_sac,
        nombre_comercial: pedido.cliente.nombre_comercial,
        nit_ci: pedido.cliente.nit_ci,
        telefono: pedido.cliente.telefono,
      },
      zona: {
        nombre_zona: pedido.cliente.zona.nombre_zona,
        ciudad: pedido.cliente.zona.ciudad,
      },
      vendedor: {
        codigo_vendedor: pedido.vendedor.codigo_vendedor,
        nombre_completo: pedido.vendedor.nombre_completo,
      },
      despachador: {
        nombre_completo: perfilDespachador.nombre_operador,
        identificador_balanza: perfilDespachador.identificador_balanza,
      },
      detalles: [...detallesFacturados, ...detallesCortesia],
    };
  }, [calculos, nroDocSacNumerico, pedido, perfilDespachador]);

  const ejecutarConfirmacionFinal = async () => {
    if (!calculos.formularioListo || enviando) return;
    setEnviando(true);
    setErrorBanner(null);

    try {
      const resultado = await confirmarDespachoAction({
        id_pedido: pedido.id_pedido,
        nro_documento_sac: nroDocSacNumerico,
        detalles_pesados: calculos.detallesProcesados.map((d) => ({
          id_detalle: d.id_detalle,
          kilos_reales: d.kilosEfectivos,
        })),
        cortesias: calculos.cortesiasProcesadas.map((c) => ({
          id_producto: c.id_producto,
          kilos_reales: c.kilosEfectivos,
        })),
      });

      if (!resultado.ok) {
        setModalConfirmacionAbierto(false);
        setErrorBanner(resultado.error);
        return;
      }

      setModalConfirmacionAbierto(false);
      router.push(`/despacho/imprimir/${pedido.id_pedido}?autoprint=1`);
      router.refresh();
    } catch {
      setModalConfirmacionAbierto(false);
      setErrorBanner(
        'Error inesperado de red al confirmar el despacho. Intente nuevamente.'
      );
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="relative mx-auto w-full max-w-[1440px] min-w-0 space-y-5 pb-24 lg:pb-8 text-slate-900 antialiased selection:bg-[#FFCD00] selection:text-slate-950">
      {/* =====================================================================
          1. BARRA DE CONTEXTO OPERATIVO DE ESTACIÓN (SIN HEADER ROJO DUPLICADO)
         ===================================================================== */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs sm:px-5">
        {/* Izquierda: Identidad Operativa */}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Link
            href="/despacho"
            className="touch-manipulation flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
          >
            <ArrowLeft className="h-4 w-4 text-[#C8102E]" strokeWidth={2.2} />
            <span className="hidden sm:inline">Bandeja</span>
          </Link>

          <div className="min-w-0 flex-1">
            <span className="block truncate font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#C8102E]">
              Cámara y Balanza
            </span>
            <h1 className="break-words text-base font-black tracking-tight text-slate-900 sm:text-lg">
              Estación de Pesaje en Gancho y Cortesías
            </h1>
          </div>
        </div>

        {/* Derecha: Telemetría Balanza / Impresora */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <div className="hidden items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 xl:flex">
            <div className="flex items-center gap-1.5">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              <Scale className="h-4 w-4 text-[#C8102E]" strokeWidth={2.2} />
              <span className="font-mono text-xs font-bold tracking-tight text-slate-800">
                {perfilDespachador.identificador_balanza}
              </span>
            </div>
            <span className="text-slate-300">•</span>
            <div className="flex items-center gap-1.5">
              <Printer className="h-4 w-4 text-slate-600" strokeWidth={2.2} />
              <span className="font-mono text-xs font-semibold text-slate-700">
                {perfilDespachador.impresora_termica_modelo} (
                {perfilDespachador.ancho_papel_mm}mm)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
            <ShieldCheck
              className="h-4 w-4 shrink-0 text-[#C8102E]"
              strokeWidth={2.2}
            />
            <div className="min-w-0 leading-tight">
              <p className="font-mono text-[10px] font-bold uppercase text-slate-500">
                {perfilDespachador.rol}
              </p>
              <p className="truncate text-xs font-bold text-slate-900">
                {perfilDespachador.nombre_operador}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* =====================================================================
          2. CONTENIDO PRINCIPAL
         ===================================================================== */}
      <div className="w-full min-w-0 space-y-5">
        {errorBanner && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-2xl border-2 border-[#C8102E] bg-red-50 px-4 py-3 text-sm font-bold text-red-950 shadow-sm"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#C8102E]" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              aria-label="Cerrar alerta"
              className="rounded-lg p-1 text-red-700 hover:bg-red-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* TARJETA DE CABECERA DE ORDEN Y CLIENTE */}
        <section className="overflow-hidden rounded-2xl border-2 border-slate-200/90 bg-white shadow-sm">
          <PlantCardHeaderStrip />

          <div className="p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-3.5 lg:flex-row lg:items-center">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <Link
                  href="/despacho"
                  className="touch-manipulation inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-black text-slate-800 transition hover:border-slate-300 hover:bg-slate-100"
                >
                  <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2.4} />
                  <span>Volver a Bandeja</span>
                </Link>

                <div className="flex items-center gap-2 rounded-xl border-2 border-slate-900 bg-slate-900 px-3.5 py-1.5 text-white">
                  <Tag className="h-4 w-4 text-[#FFCD00]" strokeWidth={2.2} />
                  <span className="font-mono text-lg font-black tracking-tight tabular-nums sm:text-xl">
                    #PED-{pedido.id_pedido}
                  </span>
                </div>

                <span className="inline-flex items-center gap-1.5 rounded-lg border-2 border-amber-400 bg-[#FFCD00]/25 px-3 py-1.5 font-mono text-xs font-black uppercase tracking-wider text-amber-950">
                  <span className="h-2 w-2 rounded-full bg-amber-600" />
                  {pedido.estado} DE PESAJE
                </span>

                {pedido.es_pedido_cortesia_pura && (
                  <span className="rounded-lg bg-purple-700 px-3 py-1.5 font-mono text-xs font-black uppercase text-white">
                    PEDIDO CORTESÍA PURA
                  </span>
                )}

                {pedido.tipo_venta === 'CREDITO' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-100 px-3 py-1.5 font-mono text-xs font-black uppercase text-amber-950">
                    <CreditCard className="h-3.5 w-3.5" strokeWidth={2.2} />
                    CRÉDITO • {pedido.plazo_dias} días
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-100 px-3 py-1.5 font-mono text-xs font-black uppercase text-emerald-950">
                    <Banknote className="h-3.5 w-3.5" strokeWidth={2.2} />
                    CONTADO
                  </span>
                )}

                <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600">
                  <Clock className="h-3.5 w-3.5 text-slate-500" strokeWidth={2} />
                  <span>Preventa:</span>
                  <span className="font-mono font-bold tabular-nums text-slate-900">
                    {formatFechaPreventa(pedido.fecha_preventa)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700 xl:hidden">
                  <Scale className="h-4 w-4 text-[#C8102E]" strokeWidth={2.2} />
                  <span className="font-bold">
                    {perfilDespachador.identificador_balanza}
                  </span>
                  <span>•</span>
                  <span>{perfilDespachador.ancho_papel_mm}mm</span>
                </div>

                <button
                  type="button"
                  onClick={() => setModalPreviewAbierto(true)}
                  className="touch-manipulation inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-slate-900 bg-white px-3.5 py-2 text-xs font-black text-slate-900 shadow-xs transition hover:bg-slate-900 hover:text-[#FFCD00] active:translate-y-[1px]"
                >
                  <Eye className="h-4 w-4" strokeWidth={2.2} />
                  <span>Vista Previa Ticket (58mm/80mm)</span>
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
              {/* Cliente */}
              <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    CLIENTE DESTINO
                  </span>
                  <span className="rounded bg-slate-200/80 px-2 py-0.5 font-mono text-xs font-extrabold text-slate-800">
                    {pedido.cliente.codigo_cliente_sac}
                  </span>
                </div>
                <p className="mt-1 break-words text-base font-black text-slate-900 sm:text-lg">
                  {pedido.cliente.nombre_comercial}
                </p>
                {pedido.cliente.razon_social &&
                  pedido.cliente.razon_social.trim().toUpperCase() !==
                    pedido.cliente.nombre_comercial.trim().toUpperCase() && (
                    <p className="mt-0.5 truncate text-xs font-medium text-slate-500">
                      Razón Social: {pedido.cliente.razon_social}
                    </p>
                  )}
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-600">
                  <span className="flex items-center gap-1">
                    <FileText
                      className="h-3.5 w-3.5 shrink-0 text-slate-400"
                      strokeWidth={2}
                    />
                    NIT/CI:{' '}
                    <strong className="font-mono text-slate-900">
                      {pedido.cliente.nit_ci || 'S/N'}
                    </strong>
                  </span>
                  <span className="flex items-center gap-1">
                    <MapPin
                      className="h-3.5 w-3.5 shrink-0 text-[#C8102E]"
                      strokeWidth={2}
                    />
                    {pedido.cliente.zona.nombre_zona}
                    {pedido.cliente.localidad
                      ? ` (${pedido.cliente.localidad})`
                      : pedido.cliente.zona.ciudad
                        ? ` · ${pedido.cliente.zona.ciudad}`
                        : ''}
                  </span>
                </div>
                {pedido.cliente.direccion && (
                  <p className="mt-1 text-xs text-slate-500">
                    Dir.: {pedido.cliente.direccion}
                  </p>
                )}
              </div>

              {/* Vendedor */}
              <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  PREVENTISTA / VENDEDOR
                </span>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#C8102E]/10 text-[#C8102E]">
                    <User className="h-4 w-4" strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {resolverNombreVendedorTicket(pedido)}
                    </p>
                    <p className="font-mono text-xs font-semibold text-slate-500">
                      {pedido.vendedor.codigo_vendedor}
                    </p>
                  </div>
                </div>
              </div>

              {/* Observaciones */}
              <div className="min-w-0 rounded-xl border border-y border-r border-amber-200 border-l-4 border-l-[#FFCD00] bg-amber-50/80 p-3.5">
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-amber-900">
                  <Info className="h-3.5 w-3.5 shrink-0 text-amber-700" strokeWidth={2.2} />
                  OBSERVACIONES
                </div>
                {pedido.observaciones ? (
                  <p className="mt-1 break-words text-xs font-semibold leading-relaxed text-amber-950">
                    <span className="font-bold">Pedido:</span>{' '}
                    {pedido.observaciones}
                  </p>
                ) : (
                  <p className="mt-1 text-xs italic text-amber-800/70">
                    Sin observaciones de preventa.
                  </p>
                )}
                {pedido.cliente.observaciones && (
                  <p className="mt-1.5 break-words border-t border-amber-200/70 pt-1.5 text-xs font-semibold leading-relaxed text-amber-950">
                    <span className="font-bold">Ficha Cliente:</span>{' '}
                    {pedido.cliente.observaciones}
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>

        {pedido.cliente.regla_cortesia_habitual?.trim() && (
          <div
            role="note"
            className="w-full rounded-xl border border-amber-300 border-l-4 border-l-amber-500 bg-amber-50 p-3.5 shadow-xs"
          >
            <div className="flex items-start gap-3">
              <Gift
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
                strokeWidth={2.3}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-mono text-[11px] font-black uppercase tracking-wider text-amber-900">
                  CORTESÍA HABITUAL DEL CLIENTE (REGLA SAC)
                </p>
                <p className="break-words text-sm font-bold leading-snug text-amber-950">
                  {pedido.cliente.regla_cortesia_habitual}
                </p>
                <p className="text-xs font-medium text-amber-800">
                  Regla informativa — Agregue manualmente la línea de cortesía
                  abajo si corresponde.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* GRID OPERATIVO: ZONA IZQUIERDA (PESAJE + CORTESÍAS) | ZONA DERECHA (LIQUIDACIÓN) */}
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
          <div className="min-w-0 space-y-5 xl:col-span-8">
            {/* BLOQUE A: PESAJE EN GANCHO — LÍNEAS SOLICITADAS (RF-07, CU-D02) */}
            <section className="overflow-hidden rounded-2xl border-2 border-slate-200/90 bg-white shadow-sm">
              <PlantCardHeaderStrip />

              <div className="border-b border-slate-200 bg-slate-50/90 px-4 py-3.5 sm:px-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C8102E] text-white shadow-sm">
                      <Scale className="h-5 w-5" strokeWidth={2.2} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="break-words text-base font-black text-slate-900">
                          1. Pesaje en Gancho — Líneas Solicitadas
                        </h2>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-xs font-black tabular-nums ${
                            calculos.lineasPesadasCount ===
                            calculos.totalLineasFacturadas
                              ? 'bg-emerald-600 text-white'
                              : 'bg-amber-200 text-amber-950'
                          }`}
                        >
                          {calculos.lineasPesadasCount}/
                          {calculos.totalLineasFacturadas} PESADOS
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs font-medium text-slate-500">
                        Ingrese peso real (3 decimales) y presione{' '}
                        <kbd className="rounded border border-slate-300 bg-white px-1 font-mono text-[10px] font-bold">
                          Enter
                        </kbd>{' '}
                        para saltar a la siguiente línea.
                      </p>
                    </div>
                  </div>

                  {esPedidoEditable && (
                    <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
                      <button
                        type="button"
                        onClick={abrirModalAgregarProducto}
                        className="touch-manipulation flex min-h-[46px] w-full shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-slate-900 bg-[#FFCD00] px-3.5 py-2 text-xs font-black text-slate-950 shadow-sm transition hover:bg-amber-400 active:translate-y-[1px] sm:w-auto"
                      >
                        <Plus
                          className="h-4 w-4 text-[#C8102E]"
                          strokeWidth={2.6}
                        />
                        <span>+ Agregar producto</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleCopiarTodosEstimados}
                        className="touch-manipulation flex min-h-[46px] w-full shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-3.5 py-2 text-xs font-black text-slate-800 shadow-sm transition hover:border-[#C8102E] hover:bg-red-50/40 hover:text-[#C8102E] active:translate-y-[1px] sm:w-auto"
                      >
                        <CheckCheck
                          className="h-4 w-4 text-[#C8102E]"
                          strokeWidth={2.4}
                        />
                        <span>Copiar Todos los Estimados</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full bg-gradient-to-r from-[#C8102E] to-emerald-500 transition-all duration-300"
                    style={{
                      width: `${
                        calculos.totalLineasFacturadas > 0
                          ? (calculos.lineasPesadasCount /
                              calculos.totalLineasFacturadas) *
                            100
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              {/* Lista Responsiva Unificada (sin tablas rígidas ni scroll horizontal) */}
              <div className="divide-y divide-slate-200">
                {calculos.detallesProcesados.map((item, idx) => {
                  const consumoTotalSku =
                    calculos.consumoPorProducto[item.id_producto] ?? 0;
                  const stockProducto =
                    productosCatalogo.find(
                      (p) => p.id_producto === item.id_producto
                    )?.stock_fisico_kilos ??
                    item.producto.stock_fisico_kilos;
                  const superaStock = consumoTotalSku > stockProducto;
                  const esPorUnidadItem =
                    String(
                      item.producto.unidad_medida ?? 'KILO'
                    ).toUpperCase() === 'UNIDAD' &&
                    item.producto.peso_unidad_kilos > 0;
                  const pesoUnidadKgItem = esPorUnidadItem
                    ? item.producto.peso_unidad_kilos
                    : 1;
                  const unidadesEstimadasItem = esPorUnidadItem
                    ? item.kilos_estimados / pesoUnidadKgItem
                    : 0;
                  const unidadesEstimadasLabel = Number.isInteger(
                    Math.round(unidadesEstimadasItem * 10) / 10
                  )
                    ? `${Math.round(unidadesEstimadasItem)} unid.`
                    : `${unidadesEstimadasItem.toFixed(1)} unid.`;
                  const unidadesInputValue =
                    unidadesDraft[item.id_detalle] !== undefined
                      ? unidadesDraft[item.id_detalle]
                      : item.valido && esPorUnidadItem
                        ? (() => {
                            const u = roundTo(
                              item.kilosEfectivos / pesoUnidadKgItem,
                              2
                            );
                            return Number.isInteger(u)
                              ? String(u)
                              : u.toFixed(2);
                          })()
                        : '';

                  return (
                    <div
                      key={item.id_detalle}
                      className={`flex flex-col justify-between gap-4 p-4 transition-colors sm:p-5 md:flex-row md:items-center ${
                        item.valido
                          ? 'bg-white hover:bg-slate-50/70'
                          : 'bg-amber-50/35'
                      }`}
                    >
                      {/* Bloque izquierdo: Identidad, Precio y Estimado */}
                      <div className="min-w-0 flex-1 space-y-2">
                        {(() => {
                          const esPorUnidad =
                            String(
                              item.producto.unidad_medida ?? 'KILO'
                            ).toUpperCase() === 'UNIDAD';
                          const pesoUnidadKg =
                            item.producto.peso_unidad_kilos > 0
                              ? item.producto.peso_unidad_kilos
                              : 0.5;
                          const precioUnitarioPieza =
                            item.precio_unitario_congelado * pesoUnidadKg;
                          const unidadesEstimadas =
                            pesoUnidadKg > 0
                              ? item.kilos_estimados / pesoUnidadKg
                              : 0;

                          return (
                            <>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-xs font-bold text-slate-500">
                                  {item.producto.codigo_sku}
                                </span>
                                <span
                                  className={`rounded px-2 py-0.5 font-mono text-[10px] font-black uppercase tracking-wider ${badgeFormatoClass(
                                    item.producto.formato
                                  )}`}
                                >
                                  {item.producto.formato}
                                </span>
                                {esPorUnidad && (
                                  <span className="inline-flex items-center gap-1 rounded border border-purple-300 bg-purple-50 px-2 py-0.5 font-mono text-[10px] font-black uppercase text-purple-900">
                                    <Package
                                      className="h-3 w-3"
                                      strokeWidth={2.2}
                                    />
                                    PAQ. {Math.round(pesoUnidadKg * 1000)}g
                                  </span>
                                )}
                                {item.es_cortesia && (
                                  <span className="rounded bg-purple-100 px-2 py-0.5 font-mono text-[10px] font-black text-purple-900">
                                    CORTESÍA (0.00 Bs)
                                  </span>
                                )}
                                {item.kilos_estimados === 0 && (
                                  <span className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-black uppercase text-emerald-900">
                                    AGREGADO EN DESPACHO
                                  </span>
                                )}
                              </div>

                              <h3 className="break-words text-sm font-black leading-snug text-slate-900 sm:text-base">
                                {item.producto.nombre_producto}
                              </h3>

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-xs tabular-nums text-slate-600">
                                {esPorUnidad ? (
                                  <>
                                    <span>
                                      P.U.:{' '}
                                      <strong className="text-slate-900">
                                        {item.es_cortesia
                                          ? '0.00 Bs'
                                          : `Bs. ${formatBs(precioUnitarioPieza)} / unid.`}
                                      </strong>{' '}
                                      <span className="text-[11px] text-slate-400">
                                        (Bs.{' '}
                                        {formatBs(
                                          item.precio_unitario_congelado
                                        )}
                                        /kg)
                                      </span>
                                    </span>
                                    <span>
                                      Estimado:{' '}
                                      <strong className="text-[#C8102E]">
                                        {Number.isInteger(
                                          Math.round(unidadesEstimadas * 10) /
                                            10
                                        )
                                          ? Math.round(unidadesEstimadas)
                                          : unidadesEstimadas.toFixed(1)}{' '}
                                        unid. ({formatKg(item.kilos_estimados)}{' '}
                                        kg)
                                      </strong>
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <span>
                                      P.U.:{' '}
                                      <strong className="text-slate-900">
                                        {item.es_cortesia
                                          ? '0.00 Bs'
                                          : `Bs. ${formatBs(item.precio_unitario_congelado)}/kg`}
                                      </strong>
                                    </span>
                                    <span>
                                      Estimado:{' '}
                                      <strong className="text-[#C8102E]">
                                        {formatKg(item.kilos_estimados)} kg
                                      </strong>
                                    </span>
                                  </>
                                )}
                                <span>
                                  Cámara:{' '}
                                  <strong className="text-slate-800">
                                    {formatKg(stockProducto)} kg
                                  </strong>
                                </span>
                              </div>
                            </>
                          );
                        })()}

                        {esPedidoEditable && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {item.kilos_estimados > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopiarEstimado(
                                    item.id_detalle,
                                    item.kilos_estimados
                                  )
                                }
                                className="touch-manipulation inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border-2 border-slate-200 bg-slate-50 px-3 py-1 text-xs font-extrabold text-slate-700 transition hover:border-[#C8102E] hover:bg-[#C8102E]/5 hover:text-[#C8102E]"
                                title="Copiar Estimado"
                              >
                                <Copy className="h-3.5 w-3.5" strokeWidth={2.2} />
                                <span>
                                  {esPorUnidadItem
                                    ? `Copiar Est. (${unidadesEstimadasLabel} · ${formatKg(item.kilos_estimados)} kg)`
                                    : `Copiar Est. (${formatKg(item.kilos_estimados)} kg)`}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={
                                eliminandoDetalleId === item.id_detalle ||
                                calculos.totalLineasFacturadas <= 1
                              }
                              onClick={() =>
                                setDetalleParaEliminar({
                                  id_detalle: item.id_detalle,
                                  nombre_producto: item.producto.nombre_producto,
                                  codigo_sku: item.producto.codigo_sku,
                                  formato: item.producto.formato,
                                  kilos_estimados: item.kilos_estimados,
                                  kilos_reales: item.kilosEfectivos,
                                  es_cortesia: item.es_cortesia,
                                })
                              }
                              title={
                                calculos.totalLineasFacturadas <= 1
                                  ? 'El pedido debe conservar al menos 1 producto activo. Usa "Anular Pedido" para cancelar todo.'
                                  : 'Eliminar línea del pedido'
                              }
                              className="touch-manipulation inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border-2 border-red-200 bg-red-50/70 px-3 py-1 text-xs font-extrabold text-[#C8102E] transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={2.2} />
                              <span>
                                {eliminandoDetalleId === item.id_detalle
                                  ? 'Eliminando...'
                                  : 'Eliminar línea'}
                              </span>
                            </button>

                            {superaStock && (
                              <span className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-bold text-[#C8102E]">
                                <AlertTriangle
                                  className="h-3.5 w-3.5 shrink-0"
                                  strokeWidth={2.2}
                                />
                                <span>
                                  Excede stock ({formatKg(consumoTotalSku)} /{' '}
                                  {formatKg(stockProducto)} kg)
                                </span>
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Bloque derecho: Input Gancho / Paquetes + Botones de ajuste + Subtotal */}
                      <div className="w-full shrink-0 space-y-2.5 md:w-[340px] lg:w-[360px]">
                        {esPorUnidadItem ? (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              <div className="relative min-w-0 flex-1">
                                <label
                                  htmlFor={`unid-${item.id_detalle}`}
                                  className="mb-1 block font-mono text-[10px] font-black uppercase text-purple-900"
                                >
                                  Paquetes / Unid. ({Math.round(pesoUnidadKgItem * 1000)}g)
                                </label>
                                <div className="relative">
                                  <input
                                    id={`unid-${item.id_detalle}`}
                                    ref={(el) => {
                                      inputRefs.current[idx] = el;
                                    }}
                                    type="number"
                                    inputMode="decimal"
                                    step="1"
                                    min="0"
                                    disabled={!esPedidoEditable}
                                    placeholder="0"
                                    aria-label={`Paquetes o unidades reales para ${item.producto.nombre_producto}`}
                                    value={unidadesInputValue}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) =>
                                      handleCambioUnidadesFacturado(
                                        item.id_detalle,
                                        e.target.value,
                                        pesoUnidadKgItem
                                      )
                                    }
                                    onKeyDown={(e) => handleKeyDownEnter(e, idx)}
                                    className={`min-h-[52px] w-full rounded-xl border-2 px-3 pr-12 text-right font-mono text-xl font-black tabular-nums shadow-inner transition focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#FFCD00]/40 ${
                                      item.valido
                                        ? 'border-purple-500/80 bg-purple-50/35 text-slate-950 focus:border-[#C8102E]'
                                        : 'border-amber-400 bg-amber-50/60 text-slate-900 focus:border-[#C8102E]'
                                    }`}
                                  />
                                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[11px] font-black text-purple-700">
                                    unid
                                  </span>
                                </div>
                              </div>

                              <div className="w-[116px] shrink-0">
                                <label
                                  htmlFor={`kg-real-${item.id_detalle}`}
                                  className="mb-1 block font-mono text-[10px] font-bold uppercase text-slate-500"
                                >
                                  Kilos Kardex
                                </label>
                                <div className="relative">
                                  <input
                                    id={`kg-real-${item.id_detalle}`}
                                    type="number"
                                    inputMode="decimal"
                                    step="0.001"
                                    min="0"
                                    disabled={!esPedidoEditable}
                                    placeholder="0.000"
                                    aria-label={`Kilos reales para ${item.producto.nombre_producto}`}
                                    value={item.rawStr}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) =>
                                      handleCambioPesoFacturado(
                                        item.id_detalle,
                                        e.target.value
                                      )
                                    }
                                    className={`min-h-[52px] w-full rounded-xl border-2 px-2 pr-7 text-right font-mono text-sm font-black tabular-nums shadow-inner transition focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#FFCD00]/40 ${
                                      item.valido
                                        ? 'border-emerald-500/70 bg-emerald-50/25 text-slate-950 focus:border-[#C8102E]'
                                        : 'border-amber-400 bg-amber-50/60 text-slate-900 focus:border-[#C8102E]'
                                    }`}
                                  />
                                  <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[10px] font-extrabold text-slate-500">
                                    kg
                                  </span>
                                </div>
                              </div>

                              {esPedidoEditable && item.rawStr !== '' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCambioPesoFacturado(
                                      item.id_detalle,
                                      ''
                                    )
                                  }
                                  className="mt-5 flex h-[52px] w-[42px] shrink-0 items-center justify-center rounded-xl border-2 border-slate-200 bg-white text-slate-400 transition hover:border-red-300 hover:bg-red-50 hover:text-[#C8102E]"
                                  title="Limpiar peso"
                                >
                                  <RotateCcw className="h-4 w-4" />
                                </button>
                              )}
                            </div>

                            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                              <span className="font-mono text-[11px] font-bold text-slate-600">
                                {item.valido
                                  ? `${unidadesInputValue || '0'} paq. = ${formatKg(item.kilosEfectivos)} kg reales`
                                  : `1 paq. = ${formatKg(pesoUnidadKgItem)} kg`}
                              </span>
                              <span
                                className={`font-mono text-base font-black tabular-nums ${
                                  item.valido ? 'text-slate-900' : 'text-slate-400'
                                }`}
                              >
                                Bs. {formatBs(item.subtotalBs)}
                              </span>
                            </div>

                            {/* Botones rápidos de paquetes/unidades */}
                            {esPedidoEditable && (
                              <div className="flex flex-wrap gap-1.5">
                                {[
                                  { label: '-1 unid', delta: -1, neg: true },
                                  { label: '+1 unid', delta: 1, neg: false },
                                  { label: '+2 unid', delta: 2, neg: false },
                                  { label: '+5 unid', delta: 5, neg: false },
                                  { label: '+10 unid', delta: 10, neg: false },
                                ].map((btn) => (
                                  <button
                                    key={btn.label}
                                    type="button"
                                    onClick={() =>
                                      handleAjustarUnidades(
                                        item.id_detalle,
                                        btn.delta,
                                        pesoUnidadKgItem
                                      )
                                    }
                                    className={`min-h-[38px] flex-1 rounded-lg border px-2.5 py-2 font-mono text-xs font-bold whitespace-nowrap transition active:scale-95 ${
                                      btn.neg
                                        ? 'border-red-200 bg-red-50/80 text-[#C8102E] hover:bg-red-100'
                                        : 'border-purple-300 bg-purple-50/80 text-purple-900 hover:bg-purple-100'
                                    }`}
                                  >
                                    {btn.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-2">
                              <div className="relative min-w-0 flex-1">
                                <input
                                  ref={(el) => {
                                    inputRefs.current[idx] = el;
                                  }}
                                  type="number"
                                  inputMode="decimal"
                                  step="0.001"
                                  min="0"
                                  disabled={!esPedidoEditable}
                                  placeholder="0.000"
                                  aria-label={`Kilos reales para ${item.producto.nombre_producto}`}
                                  value={item.rawStr}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) =>
                                    handleCambioPesoFacturado(
                                      item.id_detalle,
                                      e.target.value
                                    )
                                  }
                                  onKeyDown={(e) => handleKeyDownEnter(e, idx)}
                                  className={`min-h-[52px] w-full rounded-xl border-2 px-3 pr-9 text-right font-mono text-xl font-black tabular-nums shadow-inner transition focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#FFCD00]/40 ${
                                    item.valido
                                      ? 'border-emerald-500/70 bg-emerald-50/25 text-slate-950 focus:border-[#C8102E]'
                                      : 'border-amber-400 bg-amber-50/60 text-slate-900 focus:border-[#C8102E]'
                                  }`}
                                />
                                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs font-extrabold text-slate-400">
                                  kg
                                </span>
                              </div>

                              {esPedidoEditable && item.rawStr !== '' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCambioPesoFacturado(
                                      item.id_detalle,
                                      ''
                                    )
                                  }
                                  className="flex h-[52px] w-[46px] shrink-0 items-center justify-center rounded-xl border-2 border-slate-200 bg-white text-slate-400 transition hover:border-red-300 hover:bg-red-50 hover:text-[#C8102E]"
                                  title="Limpiar peso"
                                >
                                  <RotateCcw className="h-4 w-4" />
                                </button>
                              )}

                              <div className="min-w-[92px] shrink-0 text-right">
                                <span className="block font-mono text-[10px] font-bold uppercase text-slate-400">
                                  Subtotal
                                </span>
                                <span
                                  className={`font-mono text-base font-black tabular-nums ${
                                    item.valido ? 'text-slate-900' : 'text-slate-400'
                                  }`}
                                >
                                  Bs. {formatBs(item.subtotalBs)}
                                </span>
                              </div>
                            </div>

                            {/* Botones rápidos de gramos con flex-wrap para evitar recorte en 360px-390px */}
                            {esPedidoEditable && (
                              <div className="flex flex-wrap gap-1.5">
                                {[
                                  { label: '-100g', delta: -0.1, neg: true },
                                  { label: '-50g', delta: -0.05, neg: true },
                                  { label: '+50g', delta: 0.05, neg: false },
                                  { label: '+100g', delta: 0.1, neg: false },
                                  { label: '+500g', delta: 0.5, neg: false },
                                ].map((btn) => (
                                  <button
                                    key={btn.label}
                                    type="button"
                                    onClick={() =>
                                      handleAjustarGramos(
                                        item.id_detalle,
                                        btn.delta,
                                        item.kilos_estimados
                                      )
                                    }
                                    className={`min-h-[38px] flex-1 rounded-lg border px-2.5 py-2 font-mono text-xs font-bold whitespace-nowrap transition active:scale-95 ${
                                      btn.neg
                                        ? 'border-red-200 bg-red-50/80 text-[#C8102E] hover:bg-red-100'
                                        : 'border-emerald-300 bg-emerald-50/80 text-emerald-900 hover:bg-emerald-100'
                                    }`}
                                  >
                                    {btn.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          {String(
                            item.producto.unidad_medida ?? 'KILO'
                          ).toUpperCase() === 'UNIDAD' &&
                          item.valido &&
                          item.producto.peso_unidad_kilos > 0 ? (
                            <span className="inline-flex items-center rounded bg-purple-100 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-purple-900">
                              Equiv.:{' '}
                              {(
                                item.kilosEfectivos /
                                item.producto.peso_unidad_kilos
                              ).toFixed(1)}{' '}
                              unid.
                            </span>
                          ) : (
                            <span />
                          )}
                          {item.valido ? (
                            <span
                              className={`inline-flex items-center rounded px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                                item.variacionKg === 0
                                  ? 'bg-slate-100 text-slate-600'
                                  : item.variacionKg > 0
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {item.variacionKg > 0
                                ? `+${formatKg(item.variacionKg)} kg vs est.`
                                : item.variacionKg < 0
                                  ? `${formatKg(item.variacionKg)} kg vs est.`
                                  : 'Exacto (0.000 kg)'}
                            </span>
                          ) : (
                            <span className="font-mono text-[11px] font-bold text-amber-700">
                              Pendiente pesar
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* BLOQUE B: CORTESÍAS Y DEGUSTACIONES SIN COSTO (RF-08 / CU-D03) */}
            <section className="overflow-hidden rounded-2xl border-2 border-amber-300/90 bg-gradient-to-b from-amber-50/70 to-white shadow-sm">
              <div className="flex flex-col gap-3 border-b border-amber-200/90 bg-amber-100/60 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-slate-950 shadow-sm">
                    <Gift className="h-5 w-5" strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="break-words text-base font-black text-slate-900">
                        2. Bonificaciones / Cortesías sin Costo (0.00 Bs)
                      </h2>
                      <span className="shrink-0 rounded-md bg-emerald-700 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-white">
                        KARDEX FÍSICO ACTIVO
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-amber-950/80">
                      Degustación o bonificación comercial. Suma{' '}
                      <strong>0.00 Bs</strong> al cobro, pero{' '}
                      <strong>sí descuenta stock físico</strong> de cámara.
                    </p>
                  </div>
                </div>

                {esPedidoEditable && perfilDespachador.autorizado_cortesias ? (
                  <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
                    <button
                      type="button"
                      onClick={() => handleAgregarCortesia('0.400')}
                      className="touch-manipulation flex min-h-[46px] flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl border-2 border-amber-500 bg-white px-3 py-2 font-mono text-xs font-black text-amber-950 shadow-sm transition hover:bg-amber-50 active:translate-y-[1px] sm:flex-initial"
                    >
                      <Plus
                        className="h-4 w-4 text-amber-600"
                        strokeWidth={2.5}
                      />
                      <span>+0.400 kg</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAgregarCortesia('')}
                      className="touch-manipulation flex min-h-[46px] flex-1 shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-amber-600 bg-[#FFCD00] px-4 py-2 text-sm font-black text-slate-950 shadow-sm transition hover:bg-amber-400 active:translate-y-[1px] sm:flex-initial"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2.5} />
                      <span>Agregar Cortesía</span>
                    </button>
                  </div>
                ) : (
                  <span className="self-start rounded-lg border border-slate-300 bg-slate-100 px-3 py-1.5 font-mono text-xs font-bold text-slate-500 sm:self-center">
                    SIN PERMISO DE CORTESÍAS
                  </span>
                )}
              </div>

              <div className="p-4 sm:p-5">
                {!perfilDespachador.autorizado_cortesias ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-xs font-semibold text-slate-600">
                    Este perfil de despachador no está habilitado para registrar
                    cortesías o degustaciones.
                  </div>
                ) : cortesias.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-amber-300/80 bg-white/70 px-4 py-6 text-center">
                    <ClipboardList
                      className="h-6 w-6 text-amber-600"
                      strokeWidth={2.2}
                    />
                    <p className="mt-1.5 text-sm font-bold text-slate-700">
                      Sin cortesías o bonificaciones añadidas en este despacho
                    </p>
                    <p className="mt-0.5 max-w-md text-xs text-slate-500">
                      Si el cliente recibe muestra o yapa sin cargo, utilice{' '}
                      <strong>&ldquo;+ Agregar Cortesía&rdquo;</strong> e
                      ingrese el peso real en gancho.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {calculos.cortesiasProcesadas.map((cort, cIdx) => {
                      const inputRefIndex =
                        detallesActivos.length + cIdx;
                      const consumoTotalSku = cort.producto
                        ? (calculos.consumoPorProducto[
                            cort.producto.id_producto
                          ] ?? 0)
                        : 0;
                      const superaStock =
                        cort.producto &&
                        consumoTotalSku > cort.producto.stock_fisico_kilos;

                      return (
                        <div
                          key={cort.id_temp}
                          className="flex flex-col justify-between gap-3 rounded-xl border-2 border-amber-300 bg-white p-3.5 shadow-sm lg:flex-row lg:items-center"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="mb-1.5 flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-black text-emerald-900">
                                CORTESÍA (0.00 Bs)
                              </span>
                              {cort.producto && (
                                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-slate-600">
                                  {cort.producto.formato} • Stock:{' '}
                                  {formatKg(cort.producto.stock_fisico_kilos)} kg
                                </span>
                              )}
                              {cort.producto &&
                                String(
                                  cort.producto.unidad_medida ?? 'KILO'
                                ).toUpperCase() === 'UNIDAD' &&
                                cort.kilosEfectivos > 0 &&
                                cort.producto.peso_unidad_kilos > 0 && (
                                  <span className="rounded bg-purple-100 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-purple-900">
                                    {(
                                      cort.kilosEfectivos /
                                      cort.producto.peso_unidad_kilos
                                    ).toFixed(1)}{' '}
                                    unid.
                                  </span>
                                )}
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                abrirModalCortesiaProducto(cort.id_temp)
                              }
                              aria-label="Seleccionar producto para cortesía"
                              className="touch-manipulation flex min-h-[48px] w-full items-center justify-between gap-2.5 rounded-xl border-2 border-slate-200 bg-slate-50/70 px-3 py-2 text-left transition hover:border-[#C8102E] hover:bg-white focus:border-[#C8102E] focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                            >
                              {cort.producto ? (
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
                                      {cort.producto.codigo_sku}
                                    </span>
                                    <span
                                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-black uppercase ${badgeFormatoClass(
                                        cort.producto.formato
                                      )}`}
                                    >
                                      {cort.producto.formato}
                                    </span>
                                    {String(
                                      cort.producto.unidad_medida ?? 'KILO'
                                    ).toUpperCase() === 'UNIDAD' && (
                                      <span className="inline-flex items-center gap-1 rounded border border-purple-300 bg-purple-50 px-1.5 py-0.5 font-mono text-[10px] font-black text-purple-900">
                                        <Package className="h-3 w-3" />
                                        UNIDAD{' '}
                                        {Math.round(
                                          (cort.producto.peso_unidad_kilos ||
                                            0.5) * 1000
                                        )}
                                        g
                                      </span>
                                    )}
                                    <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-500">
                                      Stock:{' '}
                                      {formatKg(
                                        cort.producto.stock_fisico_kilos
                                      )}{' '}
                                      kg
                                    </span>
                                  </div>
                                  <p className="break-words text-sm font-bold leading-snug text-slate-900">
                                    {cort.producto.nombre_producto}
                                  </p>
                                </div>
                              ) : (
                                <span className="text-sm font-semibold text-slate-500">
                                  Toque para elegir producto...
                                </span>
                              )}
                              <ChevronDown
                                className="h-4 w-4 shrink-0 text-slate-500"
                                strokeWidth={2.2}
                              />
                            </button>

                            {superaStock && (
                              <p className="mt-1 flex items-center gap-1 text-xs font-bold text-[#C8102E]">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                Atención: El total combinado supera el stock
                                físico en cámara.
                              </p>
                            )}
                          </div>

                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <div className="flex flex-wrap items-end justify-end gap-3">
                              <div className="w-40 sm:w-44">
                                <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-slate-500">
                                  Peso Gancho (Kg)
                                </label>
                                <div className="relative">
                                  <input
                                    ref={(el) => {
                                      inputRefs.current[inputRefIndex] = el;
                                    }}
                                    type="number"
                                    inputMode="decimal"
                                    step="0.001"
                                    min="0"
                                    disabled={!esPedidoEditable}
                                    placeholder="0.000"
                                    value={cort.kilos_reales}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) =>
                                      handleActualizarCortesiaKilos(
                                        cort.id_temp,
                                        e.target.value
                                      )
                                    }
                                    onKeyDown={(e) =>
                                      handleKeyDownEnter(e, inputRefIndex)
                                    }
                                    className="min-h-[48px] w-full rounded-xl border-2 border-amber-400 bg-amber-50/40 px-3 pr-9 text-right font-mono text-lg font-bold tabular-nums text-slate-950 focus:border-[#C8102E] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#FFCD00]/35"
                                  />
                                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-slate-500">
                                    kg
                                  </span>
                                </div>
                              </div>

                              <div className="min-w-[78px] text-right">
                                <span className="block font-mono text-[10px] font-bold uppercase text-emerald-700">
                                  Subtotal
                                </span>
                                <span className="font-mono text-sm font-black tabular-nums text-emerald-800">
                                  Bs. 0.00
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  handleEliminarCortesia(cort.id_temp)
                                }
                                className="flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-xl border-2 border-slate-200 bg-slate-50 text-slate-500 transition hover:border-red-300 hover:bg-red-50 hover:text-[#C8102E]"
                                title="Quitar línea de cortesía"
                              >
                                <Trash2 className="h-5 w-5" strokeWidth={2.2} />
                              </button>
                            </div>
                            {cort.producto &&
                              String(
                                cort.producto.unidad_medida ?? 'KILO'
                              ).toUpperCase() === 'UNIDAD' &&
                              cort.producto.peso_unidad_kilos > 0 && (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAjustarCortesiaUnidades(
                                        cort.id_temp,
                                        1,
                                        cort.producto!.peso_unidad_kilos
                                      )
                                    }
                                    className="rounded-lg border border-purple-300 bg-purple-50 px-2 py-1 font-mono text-[11px] font-bold text-purple-900 hover:bg-purple-100"
                                  >
                                    +1 unid. (
                                    {formatKg(cort.producto.peso_unidad_kilos)}{' '}
                                    kg)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAjustarCortesiaUnidades(
                                        cort.id_temp,
                                        2,
                                        cort.producto!.peso_unidad_kilos
                                      )
                                    }
                                    className="rounded-lg border border-purple-300 bg-purple-50 px-2 py-1 font-mono text-[11px] font-bold text-purple-900 hover:bg-purple-100"
                                  >
                                    +2 unid.
                                  </button>
                                </div>
                              )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* ZONA DERECHA (4 COLS EN XL): PANEL DE LIQUIDACIÓN ATÓMICA (RF-09) */}
          <aside className="min-w-0 xl:sticky xl:top-6 xl:col-span-4">
            <div className="overflow-hidden rounded-2xl border-2 border-slate-300 bg-white shadow-md">
              <PlantCardHeaderStrip />

              <div className="border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Receipt
                      className="h-5 w-5 text-[#FFCD00]"
                      strokeWidth={2.2}
                    />
                    <h2 className="text-base font-black tracking-tight">
                      Liquidación y Cierre de Nota
                    </h2>
                  </div>
                  <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#FFCD00]">
                    CU-D04
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  Verificación de pesos reales antes de descontar inventario y
                  emitir ticket.
                </p>
              </div>

              <div className="space-y-4 p-5">
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-slate-600">
                      Kilos Facturados:
                    </span>
                    <span className="font-mono text-base font-extrabold tabular-nums text-slate-900">
                      {formatKg(calculos.totalKilosFacturados)} kg
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-1.5 font-semibold text-amber-800">
                      <Gift className="h-4 w-4 text-amber-600" strokeWidth={2} />
                      Kilos Cortesía:
                    </span>
                    <span className="font-mono text-base font-extrabold tabular-nums text-amber-800">
                      {formatKg(calculos.totalKilosCortesia)} kg
                    </span>
                  </div>

                  <div className="border-t border-dashed border-slate-300 pt-2.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="block text-xs font-black uppercase tracking-wide text-slate-800">
                          Total Físico a Descontar
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Salida real de cámara frigorífica
                        </span>
                      </div>
                      <span className="rounded-lg bg-[#FFCD00]/35 px-2.5 py-1 font-mono text-base font-black tabular-nums text-slate-950">
                        {formatKg(calculos.totalKilosFisicos)} kg
                      </span>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border-2 border-[#C8102E]/25 bg-gradient-to-br from-red-50/80 via-white to-amber-50/50 p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-slate-600">
                      TOTAL A COBRAR (BS.)
                    </span>
                    <span className="rounded bg-[#C8102E] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      NOTA DE ENTREGA
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between">
                    <span className="font-mono text-lg font-extrabold text-slate-500">
                      Bs.
                    </span>
                    <span className="font-mono text-3xl font-black tracking-tight tabular-nums text-[#C8102E] sm:text-4xl">
                      {formatBs(calculos.totalCobrarBs)}
                    </span>
                  </div>
                </div>

                {!calculos.formularioListo && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                      strokeWidth={2.2}
                    />
                    <span>
                      Complete todos los pesos reales en gancho (mayores a{' '}
                      <strong>0.000 kg</strong>) para confirmar el despacho.
                    </span>
                  </div>
                )}

                {calculos.hayExcesoStock && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-semibold text-[#C8102E]">
                    <Layers className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.2} />
                    <span>
                      Uno o más productos superan el stock físico registrado.
                      Verifique existencia física en cámara antes de confirmar.
                    </span>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
                  <label
                    htmlFor="nro-doc-sac-input"
                    className="mb-1.5 flex items-center justify-between font-mono text-[11px] font-bold uppercase tracking-wider text-slate-600"
                  >
                    <span>N° Doc. SAC (Opcional)</span>
                    <span className="text-[10px] font-semibold text-slate-400">
                      Referencia SAC
                    </span>
                  </label>
                  <input
                    id="nro-doc-sac-input"
                    type="text"
                    inputMode="numeric"
                    placeholder="Ej: 45892"
                    value={nroDocSac}
                    onChange={(e) =>
                      setNroDocSac(e.target.value.replace(/[^0-9]/g, ''))
                    }
                    className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm font-bold tabular-nums text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#FFCD00]/40"
                  />
                </div>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setModalPreviewAbierto(true)}
                    className="touch-manipulation flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border-2 border-slate-900 bg-white px-4 py-2.5 text-sm font-black text-slate-900 shadow-xs transition hover:bg-slate-900 hover:text-[#FFCD00] active:translate-y-[1px]"
                  >
                    <Eye className="h-4 w-4" strokeWidth={2.2} />
                    <span>Vista Previa Ticket (58mm/80mm)</span>
                  </button>

                  {esPedidoEditable && (
                    <button
                      type="button"
                      disabled={!calculos.formularioListo || enviando}
                      onClick={() => setModalConfirmacionAbierto(true)}
                      className="touch-manipulation flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-xl border-b-4 border-red-950 bg-gradient-to-b from-[#C8102E] to-[#9E0B22] px-4 py-3 text-sm font-black uppercase tracking-wide text-white shadow-md transition hover:brightness-105 active:translate-y-[2px] active:border-b-2 disabled:cursor-not-allowed disabled:border-slate-300 disabled:from-slate-300 disabled:to-slate-400 disabled:text-slate-600 disabled:shadow-none"
                    >
                      <CheckCircle2
                        className="h-5 w-5 text-[#FFCD00]"
                        strokeWidth={2.4}
                      />
                      <span>
                        {enviando
                          ? 'Procesando Despacho...'
                          : 'CONFIRMAR DESPACHO Y GENERAR NOTA'}
                      </span>
                    </button>
                  )}

                  <Link
                    href="/despacho"
                    className="touch-manipulation flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border-2 border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-4 w-4" strokeWidth={2.2} />
                    <span>Volver a Bandeja</span>
                  </Link>

                  {esPedidoEditable && (
                    <button
                      type="button"
                      disabled={enviando}
                      onClick={() =>
                        setPedidoParaAnular({
                          id_pedido: pedido.id_pedido,
                          clienteNombre: pedido.cliente.nombre_comercial,
                          totalKilosEstimados: calculos.totalKilosEstimados,
                        })
                      }
                      className="touch-manipulation flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border-2 border-red-300 bg-red-50/70 px-4 py-2.5 text-xs font-black uppercase tracking-wide text-[#C8102E] transition hover:bg-[#C8102E] hover:text-white disabled:opacity-50"
                    >
                      <Ban className="h-4 w-4" strokeWidth={2.3} />
                      <span>Anular Pedido</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* MODAL DE VISTA PREVIA DEL TICKET TÉRMICO EN TIEMPO REAL */}
      {modalPreviewAbierto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs print:static print:overflow-visible print:bg-transparent print:p-0 print:backdrop-blur-none"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-preview-ticket-titulo"
        >
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border-2 border-slate-300 bg-white shadow-2xl print:max-h-none print:overflow-visible print:border-0 print:bg-transparent print:shadow-none">
            <div className="no-print">
              <PlantCardHeaderStrip />
            </div>

            {/* Cabecera del Modal */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-900 px-4 py-3 text-white sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C8102E] text-[#FFCD00]">
                  <Printer className="h-5 w-5" strokeWidth={2.2} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3
                      id="modal-preview-ticket-titulo"
                      className="truncate text-sm font-black sm:text-base"
                    >
                      Vista Previa Ticket Térmico
                    </h3>
                    {pedido.estado === 'PENDIENTE' && (
                      <span className="rounded bg-[#FFCD00] px-2 py-0.5 font-mono text-[10px] font-black uppercase text-slate-950">
                        [BORRADOR / VISTA PREVIA]
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-[11px] text-slate-300">
                    #PED-{pedido.id_pedido} •{' '}
                    {formatKg(calculos.totalKilosFisicos)} kg físicos • Bs.{' '}
                    {formatBs(calculos.totalCobrarBs)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-xl border border-white/20 bg-slate-800 p-1">
                  {([58, 80] as AnchoPapelTermico[]).map((mm) => {
                    const activo = anchoPreviewMm === mm;
                    return (
                      <button
                        key={mm}
                        type="button"
                        onClick={() => setAnchoPreviewMm(mm)}
                        className={`touch-manipulation min-h-[36px] rounded-lg px-3 py-1 font-mono text-xs font-black transition ${
                          activo
                            ? 'bg-[#FFCD00] text-slate-950 shadow-xs'
                            : 'text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        {mm}mm
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setModalPreviewAbierto(false)}
                  aria-label="Cerrar vista previa del ticket"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/10 text-white transition hover:bg-white/20"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Cuerpo Scrolleable con el Ticket Térmico en Vivo */}
            <div className="flex-1 overflow-y-auto bg-slate-100 p-3 sm:p-5 print:overflow-visible print:bg-transparent print:p-0">
              <TicketTermicoEpson
                key={anchoPreviewMm}
                pedido={pedidoVistaPrevia}
                anchoPapelMm={anchoPreviewMm}
                autoPrint={false}
                esVistaPrevia={pedido.estado === 'PENDIENTE'}
                soloTicket={true}
              />
            </div>

            {/* Pie del Modal */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3 sm:px-5">
              <p className="text-xs font-medium text-slate-500">
                Esta vista previa no descuenta inventario ni cierra el pedido.
              </p>
              <button
                type="button"
                onClick={() => setModalPreviewAbierto(false)}
                className="touch-manipulation min-h-[44px] rounded-xl border-2 border-slate-200 bg-white px-4 py-2 text-xs font-black text-slate-700 transition hover:bg-slate-50"
              >
                Cerrar Vista Previa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMACIÓN ATÓMICA */}
      {modalConfirmacionAbierto && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-confirmacion-despacho-titulo"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border-2 border-slate-300 bg-white shadow-2xl">
            <PlantCardHeaderStrip />

            <div className="p-6">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#C8102E]/10 text-[#C8102E]">
                  <PackageCheck className="h-7 w-7" strokeWidth={2.2} />
                </div>
                <div>
                  <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-[#C8102E]">
                    TRANSACCIÓN ATÓMICA DE DESPACHO
                  </span>
                  <h3
                    id="modal-confirmacion-despacho-titulo"
                    className="text-lg font-black text-slate-900"
                  >
                    ¿Confirmar Pesaje y Emitir Nota de Entrega?
                  </h3>
                </div>
              </div>

              <p className="mt-3 text-sm text-slate-600">
                Esta acción cerrará el pedido{' '}
                <strong>#PED-{pedido.id_pedido}</strong> para{' '}
                <strong>{pedido.cliente.nombre_comercial}</strong>, descontará
                el inventario físico en Kardex y abrirá el ticket de{' '}
                <span className="font-mono text-xs font-bold text-slate-800">
                  {perfilDespachador.impresora_termica_modelo} (
                  {perfilDespachador.ancho_papel_mm}mm)
                </span>
                .
              </p>

              <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Kilos Facturados:</span>
                  <span className="font-bold tabular-nums text-slate-900">
                    {formatKg(calculos.totalKilosFacturados)} kg
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-amber-800">
                    Kilos Cortesía (0.00 Bs):
                  </span>
                  <span className="font-bold tabular-nums text-amber-800">
                    {formatKg(calculos.totalKilosCortesia)} kg
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="font-bold text-slate-800">
                    Total Salida Cámara:
                  </span>
                  <span className="font-black tabular-nums text-slate-950">
                    {formatKg(calculos.totalKilosFisicos)} kg
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base">
                  <span className="font-black text-slate-900">
                    TOTAL A COBRAR:
                  </span>
                  <span className="font-black tabular-nums text-[#C8102E]">
                    Bs. {formatBs(calculos.totalCobrarBs)}
                  </span>
                </div>
                {nroDocSacNumerico !== null && (
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-xs">
                    <span className="font-semibold text-slate-600">
                      N° Doc. SAC:
                    </span>
                    <span className="font-mono font-bold tabular-nums text-slate-900">
                      {nroDocSacNumerico}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={enviando}
                  onClick={() => setModalConfirmacionAbierto(false)}
                  className="min-h-[48px] rounded-xl border-2 border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Revisar Pesos
                </button>
                <button
                  type="button"
                  disabled={enviando}
                  onClick={ejecutarConfirmacionFinal}
                  className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-b-4 border-red-950 bg-gradient-to-b from-[#C8102E] to-[#9E0B22] px-5 py-2.5 text-sm font-black text-white shadow transition active:translate-y-[2px] disabled:opacity-60"
                >
                  <Printer
                    className="h-4 w-4 text-[#FFCD00]"
                    strokeWidth={2.2}
                  />
                  <span>
                    {enviando
                      ? 'Procesando Kardex...'
                      : 'Sí, Confirmar e Imprimir'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: + AGREGAR PRODUCTO AL PEDIDO PENDIENTE (PRECIO BLOQUEADO + SOPORTE UNIDAD) */}
      {modalAgregarProdAbierto && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-agregar-producto-titulo"
        >
          <div
            className="fixed inset-0"
            onClick={() =>
              !guardandoNuevoItem && setModalAgregarProdAbierto(false)
            }
          />

          <div className="relative z-10 flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border-2 border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex h-1.5 w-full shrink-0">
              <div className="w-2/3 bg-[#C8102E]" />
              <div className="w-1/3 bg-[#FFCD00]" />
            </div>

            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3.5">
              <div className="min-w-0">
                <h3
                  id="modal-agregar-producto-titulo"
                  className="text-base font-black tracking-tight text-slate-900"
                >
                  Agregar Producto al Pedido #PED-{pedido.id_pedido}
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Precio oficial bloqueado de catálogo (solo lectura). El
                  descuento en Kardex se ejecutará al confirmar el despacho.
                </p>
              </div>
              <button
                type="button"
                disabled={guardandoNuevoItem}
                onClick={() => setModalAgregarProdAbierto(false)}
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                aria-label="Cerrar modal agregar producto"
              >
                <X className="h-5 w-5" strokeWidth={2.2} />
              </button>
            </div>

            {!productoAgregarSeleccionado ? (
              <>
                <div className="space-y-2.5 border-b border-slate-200 bg-white p-3.5">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-slate-400"
                      strokeWidth={2}
                    />
                    <input
                      type="text"
                      autoFocus
                      value={busquedaAgregarProd}
                      onChange={(e) => setBusquedaAgregarProd(e.target.value)}
                      placeholder="Buscar por SKU (ej. CHMOR001) o nombre..."
                      className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/70 pr-9 pl-11 text-base text-slate-900 shadow-inner transition focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                    />
                    {busquedaAgregarProd && (
                      <button
                        type="button"
                        onClick={() => setBusquedaAgregarProd('')}
                        aria-label="Limpiar búsqueda"
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['TODOS', 'GRANEL', 'VACIO'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setFormatoAgregarFiltro(fmt)}
                        className={`min-h-[38px] rounded-xl border px-3 font-mono text-xs font-bold transition ${
                          formatoAgregarFiltro === fmt
                            ? 'border-slate-900 bg-slate-900 text-[#FFCD00]'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {fmt === 'TODOS' ? 'Todos' : fmt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto p-3.5">
                  {productosAgregarFiltrados.length === 0 ? (
                    <div className="py-10 text-center text-slate-500">
                      <p className="text-sm font-semibold">
                        No se encontraron productos con &ldquo;
                        {busquedaAgregarProd}&rdquo;
                      </p>
                    </div>
                  ) : (
                    productosAgregarFiltrados.map((prod) => {
                      const esUnid =
                        String(prod.unidad_medida ?? 'KILO').toUpperCase() ===
                          'UNIDAD' && prod.peso_unidad_kilos > 0;
                      const pesoUnit = esUnid ? prod.peso_unidad_kilos : 1;
                      const precioPaq = Number(
                        (prod.precio_kilo_bs * pesoUnit).toFixed(2)
                      );

                      return (
                        <button
                          key={prod.id_producto}
                          type="button"
                          onClick={() => handleSeleccionarProductoAgregar(prod)}
                          className="flex min-h-[56px] w-full items-start justify-between gap-3 rounded-xl border-2 border-slate-200 bg-white p-3 text-left transition hover:border-[#C8102E] hover:bg-red-50/30"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
                                {prod.codigo_sku}
                              </span>
                              <span
                                className={`rounded px-2 py-0.5 font-mono text-[10px] font-black uppercase ${badgeFormatoClass(
                                  prod.formato
                                )}`}
                              >
                                {prod.formato}
                              </span>
                              {esUnid && (
                                <span className="inline-flex items-center gap-1 rounded border border-purple-300 bg-purple-50 px-1.5 py-0.5 font-mono text-[10px] font-black text-purple-900">
                                  <Package className="h-3 w-3" />
                                  UNIDAD ({formatKg(pesoUnit)} kg/paq.)
                                </span>
                              )}
                            </div>
                            <p className="break-words text-sm font-bold leading-snug text-slate-900">
                              {prod.nombre_producto}
                            </p>
                          </div>

                          <div className="shrink-0 text-right font-mono tabular-nums">
                            <span className="block text-xs font-black text-slate-900">
                              {esUnid
                                ? `Bs. ${formatBs(precioPaq)} / paq.`
                                : `Bs. ${formatBs(prod.precio_kilo_bs)} / kg`}
                            </span>
                            <span className="block text-[11px] font-semibold text-slate-500">
                              Stock: {formatKg(prod.stock_fisico_kilos)} kg
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
                {errorModalAgregar && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border-2 border-[#C8102E] bg-red-50 p-3 text-xs font-bold text-red-950"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#C8102E]" />
                    <span>{errorModalAgregar}</span>
                  </div>
                )}

                <div className="rounded-xl border-2 border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
                          {productoAgregarSeleccionado.codigo_sku}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[10px] font-black uppercase ${badgeFormatoClass(
                            productoAgregarSeleccionado.formato
                          )}`}
                        >
                          {productoAgregarSeleccionado.formato}
                        </span>
                        {calculosAgregarModal.esUnidad && (
                          <span className="inline-flex items-center gap-1 rounded border border-purple-300 bg-purple-100 px-2 py-0.5 font-mono text-[10px] font-black text-purple-900">
                            <Package className="h-3 w-3" />
                            1 paq. = {formatKg(calculosAgregarModal.pesoUnidadKg)} kg
                          </span>
                        )}
                      </div>
                      <h4 className="text-base font-black text-slate-900">
                        {productoAgregarSeleccionado.nombre_producto}
                      </h4>
                    </div>

                    <button
                      type="button"
                      disabled={guardandoNuevoItem}
                      onClick={() => {
                        setProductoAgregarSeleccionado(null);
                        setErrorModalAgregar(null);
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-700 hover:bg-slate-100"
                    >
                      Cambiar
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600">
                      <Lock className="h-3.5 w-3.5 text-slate-500" />
                      Precio Catálogo (Solo lectura):
                    </span>
                    <div className="text-right font-mono tabular-nums">
                      <span className="text-sm font-black text-slate-900">
                        Bs. {formatBs(productoAgregarSeleccionado.precio_kilo_bs)}{' '}
                        / kg
                      </span>
                      {calculosAgregarModal.esUnidad && (
                        <span className="ml-2 text-xs font-bold text-purple-900">
                          (Bs.{' '}
                          {formatBs(
                            productoAgregarSeleccionado.precio_kilo_bs *
                              calculosAgregarModal.pesoUnidadKg
                          )}{' '}
                          / paq.)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {calculosAgregarModal.esUnidad && (
                  <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setModoIngresoAgregar('UNIDADES');
                        setCantidadAgregarRaw('1');
                      }}
                      className={`flex-1 rounded-lg py-2 text-xs font-black transition ${
                        modoIngresoAgregar === 'UNIDADES'
                          ? 'bg-purple-700 text-white shadow-xs'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      Por Paquetes / Unid.
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setModoIngresoAgregar('KILOS');
                        setCantidadAgregarRaw(
                          calculosAgregarModal.kilosCalculados > 0
                            ? calculosAgregarModal.kilosCalculados.toFixed(3)
                            : ''
                        );
                      }}
                      className={`flex-1 rounded-lg py-2 text-xs font-black transition ${
                        modoIngresoAgregar === 'KILOS'
                          ? 'bg-slate-900 text-[#FFCD00] shadow-xs'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      Por Kilos Directos (kg)
                    </button>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="cantidad-agregar-despacho"
                    className="mb-1.5 block font-mono text-xs font-black uppercase text-slate-700"
                  >
                    {calculosAgregarModal.esUnidad &&
                    modoIngresoAgregar === 'UNIDADES'
                      ? `Cantidad en Paquetes (${Math.round(calculosAgregarModal.pesoUnidadKg * 1000)}g c/u)`
                      : 'Peso Real a Despachar (kg)'}
                  </label>
                  <div className="flex items-center gap-3">
                    <div className="relative flex-1">
                      <input
                        id="cantidad-agregar-despacho"
                        type="number"
                        inputMode="decimal"
                        step={
                          calculosAgregarModal.esUnidad &&
                          modoIngresoAgregar === 'UNIDADES'
                            ? '1'
                            : '0.001'
                        }
                        min="0"
                        autoFocus
                        value={cantidadAgregarRaw}
                        onChange={(e) =>
                          setCantidadAgregarRaw(
                            sanitizeDecimalInput(e.target.value)
                          )
                        }
                        placeholder="0"
                        className="min-h-[54px] w-full rounded-xl border-2 border-slate-300 bg-white px-4 pr-14 text-right font-mono text-2xl font-black tabular-nums text-slate-950 focus:border-[#C8102E] focus:outline-none focus:ring-4 focus:ring-[#FFCD00]/35"
                      />
                      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 font-mono text-xs font-black text-slate-500">
                        {calculosAgregarModal.esUnidad &&
                        modoIngresoAgregar === 'UNIDADES'
                          ? 'paq'
                          : 'kg'}
                      </span>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-right font-mono tabular-nums">
                      <span className="block text-[10px] font-bold uppercase text-slate-500">
                        Equivalencia
                      </span>
                      <span className="text-sm font-black text-slate-900">
                        {formatKg(calculosAgregarModal.kilosCalculados)} kg
                      </span>
                    </div>
                  </div>

                  {calculosAgregarModal.esUnidad &&
                  modoIngresoAgregar === 'UNIDADES' ? (
                    <div className="mt-2 grid grid-cols-4 gap-2">
                      {[1, 2, 3, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCantidadAgregarRaw(String(n))}
                          className="min-h-[40px] rounded-lg border border-purple-300 bg-purple-50 font-mono text-xs font-black text-purple-900 hover:bg-purple-100"
                        >
                          {n} paq. ({(n * calculosAgregarModal.pesoUnidadKg).toFixed(3)} kg)
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-2 grid grid-cols-4 gap-2">
                      {[0.5, 1, 2, 5].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setCantidadAgregarRaw(k.toFixed(3))}
                          className="min-h-[40px] rounded-lg border border-slate-300 bg-slate-50 font-mono text-xs font-black text-slate-800 hover:bg-slate-100"
                        >
                          {k.toFixed(1)} kg
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {perfilDespachador.autorizado_cortesias && (
                  <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-amber-300 bg-amber-50/70 p-3 text-xs font-bold text-amber-950">
                    <input
                      type="checkbox"
                      checked={agregarEsCortesia}
                      onChange={(e) => setAgregarEsCortesia(e.target.checked)}
                      className="h-5 w-5 rounded border-amber-400 text-[#C8102E] focus:ring-[#FFCD00]"
                    />
                    <span>
                      Marcar este ítem como <strong>Cortesía (0.00 Bs)</strong>{' '}
                      — sí descuenta de inventario físico.
                    </span>
                  </label>
                )}

                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-900 px-4 py-3 text-white font-mono tabular-nums">
                  <div>
                    <span className="block text-[10px] font-bold uppercase text-slate-400">
                      Kilos Reales a Guardar
                    </span>
                    <span className="text-base font-black text-[#FFCD00]">
                      {formatKg(calculosAgregarModal.kilosCalculados)} kg
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">
                      Subtotal Línea
                    </span>
                    <span className="text-lg font-black">
                      Bs. {formatBs(calculosAgregarModal.subtotalBs)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    disabled={guardandoNuevoItem}
                    onClick={() => setModalAgregarProdAbierto(false)}
                    className="min-h-[48px] rounded-xl border-2 border-slate-200 bg-white px-4 text-xs font-extrabold text-slate-700 hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={
                      guardandoNuevoItem ||
                      calculosAgregarModal.kilosCalculados <= 0
                    }
                    onClick={handleConfirmarAgregarProducto}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-b-4 border-red-950 bg-gradient-to-b from-[#C8102E] to-[#9E0B22] px-5 text-sm font-black uppercase text-white shadow-md transition hover:brightness-105 disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4 text-[#FFCD00]" strokeWidth={2.5} />
                    <span>
                      {guardandoNuevoItem
                        ? 'Agregando...'
                        : 'Agregar al Pedido'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <ModalAnularPedidoPendiente
        key={pedidoParaAnular?.id_pedido ?? 'none'}
        pedido={pedidoParaAnular}
        onClose={() => setPedidoParaAnular(null)}
        onAnulado={() => {
          setPedidoParaAnular(null);
          router.push('/despacho');
          router.refresh();
        }}
      />

      {/* MODAL / BOTTOM-SHEET BUSCADOR DE PRODUCTOS PARA CORTESÍA */}
      {cortesiaModalLineId && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-selector-cortesia-titulo"
        >
          <div
            className="fixed inset-0"
            onClick={() => setCortesiaModalLineId(null)}
          />

          <div className="relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border-2 border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex h-1.5 w-full shrink-0">
              <div className="w-2/3 bg-[#C8102E]" />
              <div className="w-1/3 bg-[#FFCD00]" />
            </div>

            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3.5">
              <div className="min-w-0">
                <h3
                  id="modal-selector-cortesia-titulo"
                  className="text-base font-extrabold tracking-tight text-slate-900"
                >
                  Seleccionar Producto de Cortesía
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Descuento físico en cámara a 0.00 Bs (todos los SKUs activos)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCortesiaModalLineId(null)}
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-100 active:scale-95"
                aria-label="Cerrar selector de producto de cortesía"
              >
                <X className="h-5 w-5" strokeWidth={2.2} />
              </button>
            </div>

            <div className="space-y-2.5 border-b border-slate-200 bg-white p-3.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-slate-400"
                  strokeWidth={2}
                />
                <input
                  type="text"
                  autoFocus
                  value={busquedaCortesiaProd}
                  onChange={(e) => setBusquedaCortesiaProd(e.target.value)}
                  placeholder="Buscar por código SKU o nombre de producto..."
                  className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/70 pr-9 pl-11 text-base text-slate-900 shadow-inner transition focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                />
                {busquedaCortesiaProd && (
                  <button
                    type="button"
                    onClick={() => setBusquedaCortesiaProd('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['TODOS', 'GRANEL', 'VACIO'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormatoCortesiaFiltro(fmt)}
                    className={`min-h-[38px] rounded-xl border px-3 font-mono text-xs font-bold transition ${
                      formatoCortesiaFiltro === fmt
                        ? 'border-slate-900 bg-slate-900 text-[#FFCD00]'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {fmt === 'TODOS' ? 'Todos' : fmt}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-3.5">
              {productosCortesiaFiltrados.length === 0 ? (
                <div className="py-10 text-center text-slate-500">
                  <p className="text-sm font-semibold">
                    No se encontraron productos con &ldquo;{busquedaCortesiaProd}
                    &rdquo;
                  </p>
                </div>
              ) : (
                productosCortesiaFiltrados.map((prod) => {
                  const isSelected =
                    lineaCortesiaActivaModal?.id_producto === prod.id_producto;
                  const esPorUnidad =
                    String(prod.unidad_medida ?? 'KILO').toUpperCase() ===
                    'UNIDAD';
                  const pesoGr = Math.round(
                    (prod.peso_unidad_kilos || 0.5) * 1000
                  );

                  return (
                    <button
                      key={prod.id_producto}
                      type="button"
                      onClick={() => {
                        handleActualizarCortesiaProducto(
                          cortesiaModalLineId,
                          prod.id_producto
                        );
                        setCortesiaModalLineId(null);
                      }}
                      className={`flex min-h-[52px] w-full items-start justify-between gap-3 rounded-xl border-2 p-3 text-left transition ${
                        isSelected
                          ? 'border-[#C8102E] bg-red-50/40 ring-2 ring-[#FFCD00]/50'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
                            {prod.codigo_sku}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 font-mono text-[10px] font-black uppercase ${badgeFormatoClass(
                              prod.formato
                            )}`}
                          >
                            {prod.formato}
                          </span>
                          {esPorUnidad && (
                            <span className="inline-flex items-center gap-1 rounded border border-purple-300 bg-purple-50 px-1.5 py-0.5 font-mono text-[10px] font-black text-purple-900">
                              <Package className="h-3 w-3" />
                              UNIDAD {pesoGr}g
                            </span>
                          )}
                        </div>
                        <p className="break-words text-sm font-bold leading-snug text-slate-900">
                          {prod.nombre_producto}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-col items-end justify-between text-right">
                        <span className="font-mono text-[10px] font-bold uppercase text-slate-400">
                          Físico
                        </span>
                        <span className="font-mono text-xs font-black tabular-nums text-slate-900">
                          {formatKg(prod.stock_fisico_kilos)} kg
                        </span>
                        {isSelected && (
                          <span className="mt-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#C8102E] text-white">
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMACIÓN SEGURA AL ELIMINAR UN PRODUCTO DEL PEDIDO */}
      {detalleParaEliminar && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-confirmar-eliminar-item-titulo"
          onClick={() =>
            eliminandoDetalleId === null && setDetalleParaEliminar(null)
          }
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-t-2xl border-2 border-[#C8102E] bg-white shadow-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-2 w-full bg-[#C8102E]" />

            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-red-50/70 px-5 py-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C8102E] text-white">
                  <Trash2 className="h-5 w-5" strokeWidth={2.3} />
                </div>
                <div>
                  <span className="font-mono text-[11px] font-black uppercase tracking-wider text-[#C8102E]">
                    CONFIRMAR ELIMINACIÓN
                  </span>
                  <h3
                    id="modal-confirmar-eliminar-item-titulo"
                    className="text-base font-black text-slate-900 sm:text-lg"
                  >
                    ¿Estás seguro de eliminar este producto?
                  </h3>
                </div>
              </div>

              <button
                type="button"
                disabled={eliminandoDetalleId !== null}
                onClick={() => setDetalleParaEliminar(null)}
                aria-label="Cerrar confirmación de eliminación"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="rounded-xl border-2 border-slate-200 bg-slate-50 p-3.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
                    {detalleParaEliminar.codigo_sku}
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 font-mono text-[10px] font-black uppercase ${badgeFormatoClass(
                      detalleParaEliminar.formato
                    )}`}
                  >
                    {detalleParaEliminar.formato}
                  </span>
                  {detalleParaEliminar.es_cortesia && (
                    <span className="rounded bg-purple-100 px-2 py-0.5 font-mono text-[10px] font-black text-purple-900">
                      CORTESÍA
                    </span>
                  )}
                </div>
                <p className="mt-2 text-base font-black text-slate-950">
                  {detalleParaEliminar.nombre_producto}
                </p>
                <p className="mt-1 font-mono text-xs font-bold text-slate-600">
                  {detalleParaEliminar.kilos_estimados > 0
                    ? `Cantidad solicitada: ${formatKg(detalleParaEliminar.kilos_estimados)} kg`
                    : `Cantidad agregada en despacho: ${formatKg(detalleParaEliminar.kilos_reales)} kg`}
                </p>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  Esta acción quitará el producto del pedido{' '}
                  <strong>#PED-{pedido.id_pedido}</strong> y liberará su
                  reserva en cámara. Si solo quieres cambiar la cantidad,
                  cancela y ajusta los kilos/paquetes.
                </span>
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={eliminandoDetalleId !== null}
                  onClick={() => setDetalleParaEliminar(null)}
                  className="min-h-[48px] rounded-xl border-2 border-slate-300 bg-white px-4 text-xs font-extrabold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  No, Mantener Producto
                </button>
                <button
                  type="button"
                  disabled={eliminandoDetalleId !== null}
                  onClick={() =>
                    handleQuitarItemAgregado(detalleParaEliminar.id_detalle)
                  }
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-b-4 border-red-950 bg-[#C8102E] px-5 text-xs font-black uppercase text-white shadow transition hover:bg-[#a60d26] disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4 text-[#FFCD00]" strokeWidth={2.3} />
                  <span>
                    {eliminandoDetalleId !== null
                      ? 'Eliminando...'
                      : 'Sí, Eliminar Producto'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default EstacionPesajeClient;

