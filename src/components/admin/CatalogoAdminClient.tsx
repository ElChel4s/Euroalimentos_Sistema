'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Ban,
  Banknote,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Gift,
  History,
  KeyRound,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Percent,
  Plus,
  Search,
  Store,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  crearReglaComisionClienteAction,
  desactivarReglaComisionClienteAction,
  guardarClienteAction,
  guardarProductoAction,
  guardarUsuarioAction,
  guardarZonaAction,
  habilitarCambioClaveUsuarioAction,
  obtenerHistorialPreciosProductoAction,
  toggleClienteActivoAction,
  toggleProductoActivoAction,
  toggleUsuarioActivoAction,
  type CategoriaProductoAdminRow,
  type ClienteSacAdminRow,
  type FormatoChorizoInput,
  type HistorialPrecioProductoAdminRow,
  type ProductoCatalogoAdminRow,
  type UsuarioSistemaAdminRow,
  type ZonaMercadoAdminRow,
} from '@/actions/admin.actions';
import type {
  AlcanceReglaComision,
  ReglaComisionCliente,
  RolUsuarioEnum,
  TipoVenta,
  UnidadMedidaEnum,
} from '@/types/database.types';

export type FiltroEstado = 'TODOS' | 'ACTIVOS' | 'INACTIVOS';

export interface CatalogoAdminClientProps {
  productosIniciales: ProductoCatalogoAdminRow[];
  categoriasIniciales: CategoriaProductoAdminRow[];
  usuariosIniciales: UsuarioSistemaAdminRow[];
  zonasIniciales: ZonaMercadoAdminRow[];
  clientesIniciales: ClienteSacAdminRow[];
  reglasComisionIniciales?: ReglaComisionCliente[];
  reglasComisionTablaPendiente?: boolean;
  tabInicial?: 'CHORIZOS' | 'USUARIOS' | 'CLIENTES';
  usuarioActualId: number;
  migracionPendiente?: boolean;
}

const DESCRIPCION_ROLES: Record<
  RolUsuarioEnum,
  { etiqueta: string; funcion: string; badgeClass: string }
> = {
  VENDEDOR: {
    etiqueta: 'VENDEDOR',
    funcion: 'Preventa en calle',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  DESPACHADOR: {
    etiqueta: 'DESPACHADOR',
    funcion: 'Pesaje e impresión de tickets',
    badgeClass: 'border-sky-300 bg-sky-50 text-sky-900',
  },
  PRODUCCION: {
    etiqueta: 'PRODUCCION',
    funcion: 'Ingreso de lotes y empaque al vacío',
    badgeClass: 'border-purple-300 bg-purple-50 text-purple-900',
  },
  REPARTIDOR: {
    etiqueta: 'REPARTIDOR',
    funcion: 'Entrega en calle y registro de cobros',
    badgeClass: 'border-orange-300 bg-orange-50 text-orange-900',
  },
  ADMINISTRADOR: {
    etiqueta: 'ADMINISTRADOR',
    funcion: 'Auditoría y reportes SAC',
    badgeClass: 'border-red-300 bg-red-50 text-[#C8102E]',
  },
};

function ActiveSwitch({
  checked,
  onChange,
  disabled = false,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-bold transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${
        checked
          ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
          : 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200'
      }`}
    >
      <span
        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-emerald-600' : 'bg-slate-400'
        }`}
      >
        <span
          className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-3.5' : 'translate-x-0.5'
          }`}
        />
      </span>
      <span>{label ?? (checked ? 'Activo' : 'Inactivo')}</span>
    </button>
  );
}

function PaginationBar({
  totalItems,
  pageSize,
  currentPage,
  onPageChange,
  onPageSizeChange,
}: {
  totalItems: number;
  pageSize: number;
  currentPage: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, safePage * pageSize);

  return (
    <div className="flex flex-col gap-3 border-t-2 border-slate-200 bg-slate-50/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
        <span className="font-mono tabular-nums">
          Mostrando {startIdx}–{endIdx} de {totalItems} registros
        </span>
        <span className="text-slate-300">|</span>
        <span className="text-slate-500">Por página:</span>
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
          {[15, 30, 50].map((size) => (
            <button
              key={size}
              type="button"
              onClick={() => {
                onPageSizeChange(size);
                onPageChange(1);
              }}
              className={`min-h-[32px] min-w-[36px] rounded-md px-2 font-mono text-xs font-bold tabular-nums transition-colors ${
                pageSize === size
                  ? 'bg-[#0F172A] text-[#FFCD00]'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {size}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={2.2} />
          <span>Anterior</span>
        </button>
        <span className="px-2 font-mono text-xs font-bold tabular-nums text-slate-800">
          {safePage} / {totalPages}
        </span>
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span>Siguiente</span>
          <ChevronRight className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}

export function CatalogoAdminClient({
  productosIniciales,
  categoriasIniciales,
  usuariosIniciales,
  zonasIniciales,
  clientesIniciales,
  reglasComisionIniciales = [],
  reglasComisionTablaPendiente = false,
  tabInicial = 'CHORIZOS',
  usuarioActualId,
  migracionPendiente = false,
}: CatalogoAdminClientProps) {
  const router = useRouter();

  const [productos, setProductos] =
    useState<ProductoCatalogoAdminRow[]>(productosIniciales);
  const [usuarios, setUsuarios] =
    useState<UsuarioSistemaAdminRow[]>(usuariosIniciales);
  const [zonas, setZonas] = useState<ZonaMercadoAdminRow[]>(zonasIniciales);
  const [clientes, setClientes] =
    useState<ClienteSacAdminRow[]>(clientesIniciales);
  const [reglasComision, setReglasComision] = useState<ReglaComisionCliente[]>(
    reglasComisionIniciales
  );

  const [tabActiva, setTabActiva] = useState<
    'CHORIZOS' | 'USUARIOS' | 'CLIENTES'
  >(tabInicial);
  const [guardandoGlobal, setGuardandoGlobal] = useState(false);

  const [toastMsg, setToastMsg] = useState<{
    tipo: 'ok' | 'warn';
    texto: string;
  } | null>(null);

  const notificar = (texto: string, tipo: 'ok' | 'warn' = 'ok') => {
    setToastMsg({ tipo, texto });
  };

  // ==========================================================================
  // PESTAÑA 1: CHORIZOS Y PRECIOS
  // ==========================================================================
  const [busquedaProd, setBusquedaProd] = useState('');
  const [filtroFormatoProd, setFiltroFormatoProd] = useState<
    'TODOS' | FormatoChorizoInput
  >('TODOS');
  const [filtroEstadoProd, setFiltroEstadoProd] =
    useState<FiltroEstado>('TODOS');
  const [pageProd, setPageProd] = useState(1);
  const [pageSizeProd, setPageSizeProd] = useState(15);

  const [precioInlineId, setPrecioInlineId] = useState<number | null>(null);
  const [precioInlineValor, setPrecioInlineValor] = useState<string>('');

  const [modalProdAbierto, setModalProdAbierto] = useState(false);
  const [errorModalProd, setErrorModalProd] = useState<string | null>(null);
  const [prodEditando, setProdEditando] =
    useState<ProductoCatalogoAdminRow | null>(null);
  const [formProd, setFormProd] = useState<{
    codigo_sku: string;
    nombre_producto: string;
    formato: FormatoChorizoInput;
    categorias_ids: number[];
    unidad_medida: UnidadMedidaEnum;
    peso_unidad_kilos: string;
    costo_unitario_bs: string;
    precio_kilo_bs: string;
    stock_minimo_alerta: string;
    activo: boolean;
  }>({
    codigo_sku: '',
    nombre_producto: '',
    formato: 'GRANEL',
    categorias_ids: categoriasIniciales[0]
      ? [categoriasIniciales[0].id_categoria]
      : [],
    unidad_medida: 'KILO',
    peso_unidad_kilos: '1.000',
    costo_unitario_bs: '0.00',
    precio_kilo_bs: '',
    stock_minimo_alerta: '10.000',
    activo: true,
  });

  // ==========================================================================
  // PESTAÑA 2: USUARIOS DEL SISTEMA
  // ==========================================================================
  const [busquedaUsr, setBusquedaUsr] = useState('');
  const [filtroRolUsr, setFiltroRolUsr] = useState<'TODOS' | RolUsuarioEnum>(
    'TODOS'
  );
  const [filtroEstadoUsr, setFiltroEstadoUsr] =
    useState<FiltroEstado>('TODOS');
  const [pageUsr, setPageUsr] = useState(1);
  const [pageSizeUsr, setPageSizeUsr] = useState(15);

  const [modalUsrAbierto, setModalUsrAbierto] = useState(false);
  const [usrEditando, setUsrEditando] =
    useState<UsuarioSistemaAdminRow | null>(null);
  const [formUsr, setFormUsr] = useState<{
    codigo_empleado_sac: string;
    nombre_completo: string;
    username: string;
    password: string;
    telefono: string;
    es_cuenta_compartida: boolean;
    placa_vehiculo: string;
    zona_ruta_habitual: string;
    rol: RolUsuarioEnum;
    activo: boolean;
  }>({
    codigo_empleado_sac: '',
    nombre_completo: '',
    username: '',
    password: '',
    telefono: '',
    es_cuenta_compartida: false,
    placa_vehiculo: '',
    zona_ruta_habitual: '',
    rol: 'VENDEDOR',
    activo: true,
  });

  const [usuarioConfirmCambioClave, setUsuarioConfirmCambioClave] =
    useState<UsuarioSistemaAdminRow | null>(null);

  // ==========================================================================
  // PESTAÑA 3: CLIENTES Y ZONAS SAC (352 REGISTROS)
  // ==========================================================================
  const [busquedaCli, setBusquedaCli] = useState('');
  const [filtroZonaCli, setFiltroZonaCli] = useState<string>('TODAS');
  const [filtroPagoCli, setFiltroPagoCli] = useState<'TODOS' | TipoVenta>(
    'TODOS'
  );
  const [filtroEstadoCli, setFiltroEstadoCli] =
    useState<FiltroEstado>('TODOS');
  const [pageCli, setPageCli] = useState(1);
  const [pageSizeCli, setPageSizeCli] = useState(15);

  const [modalCliAbierto, setModalCliAbierto] = useState(false);
  const [cliEditando, setCliEditando] = useState<ClienteSacAdminRow | null>(
    null
  );
  const [formCli, setFormCli] = useState<{
    codigo_cliente_sac: string;
    nombre_comercial: string;
    razon_social: string;
    nit_ci: string;
    telefono: string;
    direccion: string;
    localidad: string;
    id_zona: number;
    forma_pago_habitual: TipoVenta;
    plazo_dias: string;
    limite_credito_bs: string;
    regla_cortesia_habitual: string;
    observaciones: string;
    activo: boolean;
  }>({
    codigo_cliente_sac: '',
    nombre_comercial: '',
    razon_social: '',
    nit_ci: '',
    telefono: '',
    direccion: '',
    localidad: '',
    id_zona: zonas[0]?.id_zona ?? 0,
    forma_pago_habitual: 'CONTADO',
    plazo_dias: '0',
    limite_credito_bs: '0.00',
    regla_cortesia_habitual: '',
    observaciones: '',
    activo: true,
  });

  const [modalZonasAbierto, setModalZonasAbierto] = useState(false);
  const [zonaEditandoId, setZonaEditandoId] = useState<number | null>(null);
  const [formZona, setFormZona] = useState({
    nombre_zona: '',
    ciudad: 'La Paz',
    activo: true,
  });

  // Historial de Precios por Producto
  const [prodHistorial, setProdHistorial] =
    useState<ProductoCatalogoAdminRow | null>(null);
  const [historialPrecios, setHistorialPrecios] = useState<
    HistorialPrecioProductoAdminRow[]
  >([]);
  const [cargandoHistorialPrecios, setCargandoHistorialPrecios] =
    useState(false);

  // Reglas de Comisión por Cliente
  const [guardandoReglaComision, setGuardandoReglaComision] = useState(false);
  const [formReglaComision, setFormReglaComision] = useState<{
    alcance: AlcanceReglaComision;
    id_categoria: string;
    id_producto: string;
    porcentaje_comision: string;
    motivo: string;
  }>({
    alcance: 'TODOS',
    id_categoria: String(categoriasIniciales[0]?.id_categoria ?? ''),
    id_producto: String(
      productosIniciales.find((p) => p.activo)?.id_producto ??
        productosIniciales[0]?.id_producto ??
        ''
    ),
    porcentaje_comision: '0',
    motivo: '',
  });

  const reglasCountPorCliente = useMemo(() => {
    const map = new Map<number, number>();
    for (const r of reglasComision) {
      if (!r.activo) continue;
      map.set(r.id_cliente, (map.get(r.id_cliente) ?? 0) + 1);
    }
    return map;
  }, [reglasComision]);

  const categoriaNombrePorId = useMemo(() => {
    const map = new Map<number, string>();
    for (const cat of categoriasIniciales) {
      map.set(cat.id_categoria, cat.nombre_categoria);
    }
    return map;
  }, [categoriasIniciales]);

  const productoPorId = useMemo(() => {
    const map = new Map<number, ProductoCatalogoAdminRow>();
    for (const p of productos) {
      map.set(p.id_producto, p);
    }
    return map;
  }, [productos]);

  const reglasDelClienteEditando = useMemo(() => {
    if (!cliEditando) return [];
    return reglasComision.filter(
      (r) => r.activo && r.id_cliente === cliEditando.id_cliente
    );
  }, [reglasComision, cliEditando]);

  // ==========================================================================
  // FILTROS Y PAGINACIÓN
  // ==========================================================================
  const productosFiltrados = useMemo(() => {
    const q = busquedaProd.trim().toLowerCase();
    return productos.filter((p) => {
      const matchTexto =
        !q ||
        p.codigo_sku.toLowerCase().includes(q) ||
        p.nombre_producto.toLowerCase().includes(q);
      const matchFmt =
        filtroFormatoProd === 'TODOS' || p.formato === filtroFormatoProd;
      const matchEst =
        filtroEstadoProd === 'TODOS' ||
        (filtroEstadoProd === 'ACTIVOS' && p.activo) ||
        (filtroEstadoProd === 'INACTIVOS' && !p.activo);
      return matchTexto && matchFmt && matchEst;
    });
  }, [productos, busquedaProd, filtroFormatoProd, filtroEstadoProd]);

  const productosPaginados = useMemo(() => {
    const totalPages = Math.max(
      1,
      Math.ceil(productosFiltrados.length / pageSizeProd)
    );
    const safePage = Math.min(pageProd, totalPages);
    const start = (safePage - 1) * pageSizeProd;
    return productosFiltrados.slice(start, start + pageSizeProd);
  }, [productosFiltrados, pageProd, pageSizeProd]);

  const usuariosFiltrados = useMemo(() => {
    const q = busquedaUsr.trim().toLowerCase();
    return usuarios.filter((u) => {
      const matchTexto =
        !q ||
        u.nombre_completo.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.codigo_empleado_sac ?? '').toLowerCase().includes(q) ||
        u.telefono.toLowerCase().includes(q);
      const matchRol = filtroRolUsr === 'TODOS' || u.rol === filtroRolUsr;
      const matchEst =
        filtroEstadoUsr === 'TODOS' ||
        (filtroEstadoUsr === 'ACTIVOS' && u.activo) ||
        (filtroEstadoUsr === 'INACTIVOS' && !u.activo);
      return matchTexto && matchRol && matchEst;
    });
  }, [usuarios, busquedaUsr, filtroRolUsr, filtroEstadoUsr]);

  const usuariosPaginados = useMemo(() => {
    const totalPages = Math.max(
      1,
      Math.ceil(usuariosFiltrados.length / pageSizeUsr)
    );
    const safePage = Math.min(pageUsr, totalPages);
    const start = (safePage - 1) * pageSizeUsr;
    return usuariosFiltrados.slice(start, start + pageSizeUsr);
  }, [usuariosFiltrados, pageUsr, pageSizeUsr]);

  const clientesFiltrados = useMemo(() => {
    const q = busquedaCli.trim().toLowerCase();
    return clientes.filter((c) => {
      const matchTexto =
        !q ||
        c.nombre_comercial.toLowerCase().includes(q) ||
        (c.razon_social ?? '').toLowerCase().includes(q) ||
        c.codigo_cliente_sac.toLowerCase().includes(q) ||
        (c.localidad ?? '').toLowerCase().includes(q) ||
        c.nit_ci.toLowerCase().includes(q) ||
        c.telefono.toLowerCase().includes(q);
      const matchZona =
        filtroZonaCli === 'TODAS' || String(c.id_zona) === filtroZonaCli;
      const formaPago =
        c.forma_pago_habitual === 'CREDITO' ? 'CREDITO' : 'CONTADO';
      const matchPago =
        filtroPagoCli === 'TODOS' || formaPago === filtroPagoCli;
      const matchEst =
        filtroEstadoCli === 'TODOS' ||
        (filtroEstadoCli === 'ACTIVOS' && c.activo) ||
        (filtroEstadoCli === 'INACTIVOS' && !c.activo);
      return matchTexto && matchZona && matchPago && matchEst;
    });
  }, [clientes, busquedaCli, filtroZonaCli, filtroPagoCli, filtroEstadoCli]);

  const clientesPaginados = useMemo(() => {
    const totalPages = Math.max(
      1,
      Math.ceil(clientesFiltrados.length / pageSizeCli)
    );
    const safePage = Math.min(pageCli, totalPages);
    const start = (safePage - 1) * pageSizeCli;
    return clientesFiltrados.slice(start, start + pageSizeCli);
  }, [clientesFiltrados, pageCli, pageSizeCli]);

  // ==========================================================================
  // HANDLERS CHORIZOS
  // ==========================================================================
  const abrirModalNuevoChorizo = () => {
    setProdEditando(null);
    setErrorModalProd(null);
    setFormProd({
      codigo_sku: '',
      nombre_producto: '',
      formato: 'GRANEL',
      categorias_ids: categoriasIniciales[0]
        ? [categoriasIniciales[0].id_categoria]
        : [],
      unidad_medida: 'KILO',
      peso_unidad_kilos: '1.000',
      costo_unitario_bs: '0.00',
      precio_kilo_bs: '',
      stock_minimo_alerta: '10.000',
      activo: true,
    });
    setModalProdAbierto(true);
  };

  const abrirModalEditarChorizo = (prod: ProductoCatalogoAdminRow) => {
    setProdEditando(prod);
    setErrorModalProd(null);
    const catsActuales =
      prod.categorias_ids && prod.categorias_ids.length > 0
        ? prod.categorias_ids
        : prod.id_categoria && prod.id_categoria > 0
          ? [prod.id_categoria]
          : categoriasIniciales[0]
            ? [categoriasIniciales[0].id_categoria]
            : [];
    setFormProd({
      codigo_sku: prod.codigo_sku,
      nombre_producto: prod.nombre_producto,
      formato: prod.formato,
      categorias_ids: catsActuales,
      unidad_medida:
        String(prod.unidad_medida ?? 'KILO').toUpperCase() === 'UNIDAD'
          ? 'UNIDAD'
          : 'KILO',
      peso_unidad_kilos: (prod.peso_unidad_kilos ?? 1).toFixed(3),
      costo_unitario_bs: Number(prod.costo_unitario_bs ?? 0).toString(),
      precio_kilo_bs: prod.precio_kilo_bs.toFixed(2),
      stock_minimo_alerta: (prod.stock_minimo_alerta ?? 10).toFixed(3),
      activo: prod.activo,
    });
    setModalProdAbierto(true);
  };

  const toggleCategoriaFormProd = (idCategoria: number) => {
    setFormProd((prev) => {
      const existe = prev.categorias_ids.includes(idCategoria);
      const next = existe
        ? prev.categorias_ids.filter((id) => id !== idCategoria)
        : [...prev.categorias_ids, idCategoria];
      return { ...prev, categorias_ids: next };
    });
  };

  const guardarChorizoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorModalProd(null);
    const precioNum = parseFloat(formProd.precio_kilo_bs);
    const pesoUnidadNum = parseFloat(formProd.peso_unidad_kilos);
    const costoNum = parseFloat(formProd.costo_unitario_bs || '0');
    const stockMinNum = parseFloat(formProd.stock_minimo_alerta || '0');

    if (
      !formProd.codigo_sku.trim() ||
      !formProd.nombre_producto.trim() ||
      Number.isNaN(precioNum) ||
      precioNum <= 0
    ) {
      const msg = 'Verifica el SKU, variedad de chorizo y precio válido en Bs.';
      setErrorModalProd(msg);
      notificar(msg, 'warn');
      return;
    }

    if (Number.isNaN(pesoUnidadNum) || pesoUnidadNum <= 0) {
      const msg = 'El peso por unidad debe ser mayor a 0.000 kg.';
      setErrorModalProd(msg);
      notificar(msg, 'warn');
      return;
    }

    if (Number.isNaN(costoNum) || costoNum < 0) {
      const msg = 'El costo unitario en Bs. no puede ser negativo.';
      setErrorModalProd(msg);
      notificar(msg, 'warn');
      return;
    }

    if (Number.isNaN(stockMinNum) || stockMinNum < 0) {
      const msg = 'El stock mínimo de alerta no puede ser negativo.';
      setErrorModalProd(msg);
      notificar(msg, 'warn');
      return;
    }

    if (formProd.categorias_ids.length === 0) {
      const msg = 'Selecciona al menos una categoría para el producto.';
      setErrorModalProd(msg);
      notificar(msg, 'warn');
      return;
    }

    setGuardandoGlobal(true);
    try {
      const res = await guardarProductoAction({
        id_producto: prodEditando?.id_producto,
        codigo_sku: formProd.codigo_sku.trim().toUpperCase(),
        nombre_producto: formProd.nombre_producto.trim(),
        formato: formProd.formato,
        categorias_ids: formProd.categorias_ids,
        unidad_medida: formProd.unidad_medida,
        peso_unidad_kilos: Number(pesoUnidadNum.toFixed(3)),
        costo_unitario_bs: Number(costoNum.toFixed(5)),
        precio_kilo_bs: Number(precioNum.toFixed(2)),
        stock_minimo_alerta: Number(stockMinNum.toFixed(3)),
        activo: formProd.activo,
      });

      if (!res.ok) {
        setErrorModalProd(res.error);
        notificar(res.error, 'warn');
        return;
      }

      if (prodEditando) {
        setProductos((prev) =>
          prev.map((p) =>
            p.id_producto === res.producto.id_producto ? res.producto : p
          )
        );
        notificar(`Chorizo ${res.producto.codigo_sku} actualizado.`);
      } else {
        setProductos((prev) => [res.producto, ...prev]);
        notificar(`Variedad ${res.producto.codigo_sku} agregada al catálogo.`);
      }
      setErrorModalProd(null);
      setModalProdAbierto(false);
      router.refresh();
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
            ? err
            : '';
      if (/failed to find server action/i.test(errMsg)) {
        setErrorModalProd('El sistema se actualizó. Recargando...');
        window.location.reload();
        return;
      }
      const msg = errMsg.trim()
        ? `No se pudo guardar el producto: ${errMsg}`
        : 'No se pudo conectar con el servidor para guardar el producto.';
      setErrorModalProd(msg);
      notificar(msg, 'warn');
    } finally {
      setGuardandoGlobal(false);
    }
  };

  const handleToggleChorizo = async (
    prod: ProductoCatalogoAdminRow,
    nuevoEstado: boolean
  ) => {
    const res = await toggleProductoActivoAction(prod.id_producto, nuevoEstado);
    if (!res.ok) {
      notificar(res.error, 'warn');
      return;
    }
    setProductos((prev) =>
      prev.map((p) =>
        p.id_producto === prod.id_producto ? { ...p, activo: nuevoEstado } : p
      )
    );
    notificar(
      `${prod.codigo_sku} marcado como ${nuevoEstado ? 'ACTIVO' : 'INACTIVO'}.`
    );
    router.refresh();
  };

  const guardarPrecioInline = async (prod: ProductoCatalogoAdminRow) => {
    const val = parseFloat(precioInlineValor);
    if (Number.isNaN(val) || val <= 0) {
      setPrecioInlineId(null);
      return;
    }
    const precioFinal = Number(val.toFixed(2));
    const res = await guardarProductoAction({
      id_producto: prod.id_producto,
      codigo_sku: prod.codigo_sku,
      nombre_producto: prod.nombre_producto,
      formato: prod.formato,
      precio_kilo_bs: precioFinal,
      activo: prod.activo,
    });

    setPrecioInlineId(null);
    if (!res.ok) {
      notificar(res.error, 'warn');
      return;
    }
    setProductos((prev) =>
      prev.map((p) =>
        p.id_producto === res.producto.id_producto ? res.producto : p
      )
    );
    notificar(
      `Precio de ${prod.codigo_sku} actualizado a Bs. ${precioFinal.toFixed(2)} / Kg.`
    );
    router.refresh();
  };

  // ==========================================================================
  // HANDLERS USUARIOS
  // ==========================================================================
  const abrirModalNuevoUsuario = () => {
    setUsrEditando(null);
    setFormUsr({
      codigo_empleado_sac: '',
      nombre_completo: '',
      username: '',
      password: '',
      telefono: '',
      es_cuenta_compartida: false,
      placa_vehiculo: '',
      zona_ruta_habitual: '',
      rol: 'VENDEDOR',
      activo: true,
    });
    setModalUsrAbierto(true);
  };

  const abrirModalEditarUsuario = (u: UsuarioSistemaAdminRow) => {
    setUsrEditando(u);
    setFormUsr({
      codigo_empleado_sac: u.codigo_empleado_sac ?? '',
      nombre_completo: u.nombre_completo,
      username: u.username,
      password: '',
      telefono: u.telefono,
      es_cuenta_compartida: Boolean(u.es_cuenta_compartida),
      placa_vehiculo: u.perfil_repartidor?.placa_vehiculo ?? '',
      zona_ruta_habitual: u.perfil_repartidor?.zona_ruta_habitual ?? '',
      rol: u.rol,
      activo: u.activo,
    });
    setModalUsrAbierto(true);
  };

  const guardarUsuarioSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const usernameLimpio = formUsr.username
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '');

    if (!formUsr.nombre_completo.trim() || usernameLimpio.length < 3) {
      notificar(
        'Completa el nombre completo y un username de al menos 3 caracteres.',
        'warn'
      );
      return;
    }
    if (!usrEditando && formUsr.password.trim().length < 6) {
      notificar(
        'La contraseña inicial debe tener al menos 6 caracteres.',
        'warn'
      );
      return;
    }

    setGuardandoGlobal(true);
    try {
      const res = await guardarUsuarioAction({
        id_usuario: usrEditando?.id_usuario,
        codigo_empleado_sac:
          formUsr.codigo_empleado_sac.trim().toUpperCase() || null,
        nombre_completo: formUsr.nombre_completo.trim(),
        username: usernameLimpio,
        telefono: formUsr.telefono.trim(),
        es_cuenta_compartida: formUsr.es_cuenta_compartida,
        placa_vehiculo:
          formUsr.rol === 'REPARTIDOR'
            ? formUsr.placa_vehiculo.trim().toUpperCase() || null
            : null,
        zona_ruta_habitual:
          formUsr.rol === 'REPARTIDOR'
            ? formUsr.zona_ruta_habitual.trim() || null
            : null,
        rol: formUsr.rol,
        activo: formUsr.activo,
        password: formUsr.password.trim() || undefined,
      });

      if (!res.ok) {
        notificar(res.error, 'warn');
        return;
      }

      if (usrEditando) {
        setUsuarios((prev) =>
          prev.map((u) =>
            u.id_usuario === res.usuario.id_usuario ? res.usuario : u
          )
        );
        notificar(`Cuenta de @${res.usuario.username} actualizada.`);
      } else {
        setUsuarios((prev) => [res.usuario, ...prev]);
        notificar(
          `Usuario @${res.usuario.username} creado con rol ${res.usuario.rol}.`
        );
      }
      setModalUsrAbierto(false);
      router.refresh();
    } finally {
      setGuardandoGlobal(false);
    }
  };

  const handleToggleUsuario = async (
    u: UsuarioSistemaAdminRow,
    nuevoEstado: boolean
  ) => {
    if (u.id_usuario === usuarioActualId && !nuevoEstado) {
      notificar(
        'No puedes desactivar tu propia cuenta de administrador.',
        'warn'
      );
      return;
    }
    const res = await toggleUsuarioActivoAction(u.id_usuario, nuevoEstado);
    if (!res.ok) {
      notificar(res.error, 'warn');
      return;
    }
    setUsuarios((prev) =>
      prev.map((item) =>
        item.id_usuario === u.id_usuario
          ? { ...item, activo: nuevoEstado }
          : item
      )
    );
    notificar(
      `Acceso de @${u.username} ${nuevoEstado ? 'habilitado' : 'desactivado'}.`
    );
    router.refresh();
  };

  const confirmarCambioClaveFlag = async () => {
    if (!usuarioConfirmCambioClave) return;
    const target = usuarioConfirmCambioClave;
    const habilitar = !target.requiere_cambio_clave;

    setGuardandoGlobal(true);
    try {
      const res = await habilitarCambioClaveUsuarioAction(
        target.id_usuario,
        habilitar
      );
      if (!res.ok) {
        notificar(res.error, 'warn');
        return;
      }

      setUsuarios((prev) =>
        prev.map((u) =>
          u.id_usuario === target.id_usuario
            ? { ...u, requiere_cambio_clave: habilitar }
            : u
        )
      );
      notificar(
        habilitar
          ? `Cambio de clave habilitado para @${target.username} en su próximo inicio de sesión.`
          : `Solicitud de cambio de clave cancelada para @${target.username}.`
      );
      setUsuarioConfirmCambioClave(null);
      router.refresh();
    } finally {
      setGuardandoGlobal(false);
    }
  };

  // ==========================================================================
  // HANDLERS CLIENTES Y ZONAS
  // ==========================================================================
  const calcularSiguienteCodigoSac = () => {
    const maxNum = clientes.reduce((acc, c) => {
      const match = c.codigo_cliente_sac.match(/(\d+)$/);
      const num = match ? parseInt(match[1], 10) : 0;
      return num > acc ? num : acc;
    }, 0);
    return `CL-${String(maxNum + 1).padStart(5, '0')}`;
  };

  const sugerirCodigoSAC = () => {
    setFormCli((prev) => ({
      ...prev,
      codigo_cliente_sac: calcularSiguienteCodigoSac(),
    }));
  };

  const abrirModalNuevoCliente = () => {
    setCliEditando(null);
    const zonaActivaDefault =
      zonas.find((z) => z.activo)?.id_zona ?? zonas[0]?.id_zona ?? 0;
    setFormCli({
      codigo_cliente_sac: calcularSiguienteCodigoSac(),
      nombre_comercial: '',
      razon_social: '',
      nit_ci: '',
      telefono: '',
      direccion: '',
      localidad: '',
      id_zona: zonaActivaDefault,
      forma_pago_habitual: 'CONTADO',
      plazo_dias: '0',
      limite_credito_bs: '0.00',
      regla_cortesia_habitual: '',
      observaciones: '',
      activo: true,
    });
    setModalCliAbierto(true);
  };

  const abrirModalEditarCliente = (cli: ClienteSacAdminRow) => {
    setCliEditando(cli);
    setFormCli({
      codigo_cliente_sac: cli.codigo_cliente_sac,
      nombre_comercial: cli.nombre_comercial,
      razon_social: cli.razon_social ?? '',
      nit_ci: cli.nit_ci,
      telefono: cli.telefono,
      direccion: cli.direccion ?? '',
      localidad: cli.localidad ?? '',
      id_zona: cli.id_zona,
      forma_pago_habitual:
        cli.forma_pago_habitual === 'CREDITO' ? 'CREDITO' : 'CONTADO',
      plazo_dias: String(cli.plazo_dias ?? 0),
      limite_credito_bs: Number(cli.limite_credito_bs ?? 0).toFixed(2),
      regla_cortesia_habitual: cli.regla_cortesia_habitual ?? '',
      observaciones: cli.observaciones ?? '',
      activo: cli.activo,
    });
    setFormReglaComision({
      alcance: 'TODOS',
      id_categoria: String(categoriasIniciales[0]?.id_categoria ?? ''),
      id_producto: String(
        productos.find((p) => p.activo)?.id_producto ??
          productos[0]?.id_producto ??
          ''
      ),
      porcentaje_comision: '0',
      motivo: '',
    });
    setModalCliAbierto(true);
  };

  const agregarReglaComisionHandler = async () => {
    if (!cliEditando) return;
    const pctNum = Number(formReglaComision.porcentaje_comision);
    if (!Number.isFinite(pctNum) || pctNum < 0 || pctNum > 100) {
      notificar('Ingresa un porcentaje de comisión válido (0 a 100).', 'warn');
      return;
    }

    const idCat =
      formReglaComision.alcance === 'CATEGORIA'
        ? Number(formReglaComision.id_categoria)
        : null;
    const idProd =
      formReglaComision.alcance === 'PRODUCTO'
        ? Number(formReglaComision.id_producto)
        : null;

    if (formReglaComision.alcance === 'CATEGORIA' && (!idCat || idCat <= 0)) {
      notificar('Selecciona una categoría válida.', 'warn');
      return;
    }
    if (formReglaComision.alcance === 'PRODUCTO' && (!idProd || idProd <= 0)) {
      notificar('Selecciona un producto válido.', 'warn');
      return;
    }

    setGuardandoReglaComision(true);
    try {
      const res = await crearReglaComisionClienteAction({
        id_cliente: cliEditando.id_cliente,
        alcance: formReglaComision.alcance,
        id_categoria: idCat,
        id_producto: idProd,
        porcentaje_comision: pctNum,
        motivo: formReglaComision.motivo.trim() || null,
      });

      if (!res.ok) {
        notificar(res.error, 'warn');
        return;
      }

      const desactivadasSet = new Set(res.desactivadasIds);
      setReglasComision((prev) => [
        res.regla,
        ...prev.filter((r) => !desactivadasSet.has(r.id_regla)),
      ]);
      setFormReglaComision((prev) => ({
        ...prev,
        porcentaje_comision: '0',
        motivo: '',
      }));
      notificar('Regla de comisión agregada al cliente.');
      router.refresh();
    } finally {
      setGuardandoReglaComision(false);
    }
  };

  const desactivarReglaComisionHandler = async (id_regla: number) => {
    setGuardandoReglaComision(true);
    try {
      const res = await desactivarReglaComisionClienteAction(id_regla);
      if (!res.ok) {
        notificar(res.error, 'warn');
        return;
      }
      setReglasComision((prev) => prev.filter((r) => r.id_regla !== id_regla));
      notificar('Regla de comisión eliminada.');
      router.refresh();
    } finally {
      setGuardandoReglaComision(false);
    }
  };

  const guardarClienteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCli.codigo_cliente_sac.trim() || !formCli.nombre_comercial.trim()) {
      notificar(
        'El Código Cliente SAC y Nombre Comercial son obligatorios.',
        'warn'
      );
      return;
    }

    const plazoNum = parseInt(formCli.plazo_dias || '0', 10);
    const limiteNum = parseFloat(formCli.limite_credito_bs || '0');

    setGuardandoGlobal(true);
    try {
      const res = await guardarClienteAction({
        id_cliente: cliEditando?.id_cliente,
        codigo_cliente_sac: formCli.codigo_cliente_sac.trim().toUpperCase(),
        nombre_comercial: formCli.nombre_comercial.trim(),
        razon_social:
          formCli.razon_social.trim() || formCli.nombre_comercial.trim(),
        nit_ci: formCli.nit_ci.trim(),
        telefono: formCli.telefono.trim(),
        direccion: formCli.direccion.trim() || null,
        localidad: formCli.localidad.trim() || null,
        id_zona: formCli.id_zona,
        forma_pago_habitual: formCli.forma_pago_habitual,
        plazo_dias:
          formCli.forma_pago_habitual === 'CONTADO'
            ? 0
            : Number.isNaN(plazoNum) || plazoNum < 0
              ? 0
              : plazoNum,
        limite_credito_bs:
          Number.isNaN(limiteNum) || limiteNum < 0
            ? 0
            : Number(limiteNum.toFixed(2)),
        regla_cortesia_habitual:
          formCli.regla_cortesia_habitual.trim() || null,
        observaciones: formCli.observaciones.trim() || null,
        activo: formCli.activo,
      });

      if (!res.ok) {
        notificar(res.error, 'warn');
        return;
      }

      if (cliEditando) {
        setClientes((prev) =>
          prev.map((c) =>
            c.id_cliente === res.cliente.id_cliente ? res.cliente : c
          )
        );
        notificar(`Cliente ${res.cliente.codigo_cliente_sac} actualizado.`);
      } else {
        setClientes((prev) => [res.cliente, ...prev]);
        notificar(
          `Cliente ${res.cliente.codigo_cliente_sac} registrado en cartera SAC.`
        );
      }
      setModalCliAbierto(false);
      router.refresh();
    } finally {
      setGuardandoGlobal(false);
    }
  };

  const handleToggleCliente = async (
    cli: ClienteSacAdminRow,
    nuevoEstado: boolean
  ) => {
    const res = await toggleClienteActivoAction(cli.id_cliente, nuevoEstado);
    if (!res.ok) {
      notificar(res.error, 'warn');
      return;
    }
    setClientes((prev) =>
      prev.map((c) =>
        c.id_cliente === cli.id_cliente ? { ...c, activo: nuevoEstado } : c
      )
    );
    notificar(
      `${cli.nombre_comercial} marcado como ${nuevoEstado ? 'ACTIVO' : 'INACTIVO'}.`
    );
    router.refresh();
  };

  const guardarZonaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formZona.nombre_zona.trim() || !formZona.ciudad.trim()) return;

    setGuardandoGlobal(true);
    try {
      const res = await guardarZonaAction({
        id_zona: zonaEditandoId ?? undefined,
        nombre_zona: formZona.nombre_zona.trim(),
        ciudad: formZona.ciudad.trim(),
        activo: formZona.activo,
      });

      if (!res.ok) {
        notificar(res.error, 'warn');
        return;
      }

      if (zonaEditandoId) {
        setZonas((prev) =>
          prev.map((z) => (z.id_zona === res.zona.id_zona ? res.zona : z))
        );
        notificar('Zona de mercado actualizada.');
      } else {
        setZonas((prev) => [...prev, res.zona]);
        notificar('Nueva zona de mercado agregada.');
      }
      setZonaEditandoId(null);
      setFormZona({ nombre_zona: '', ciudad: 'La Paz', activo: true });
      router.refresh();
    } finally {
      setGuardandoGlobal(false);
    }
  };

  const getZonaCliente = (idZona: number) =>
    zonas.find((z) => z.id_zona === idZona);

  const abrirModalHistorialPrecios = async (prod: ProductoCatalogoAdminRow) => {
    setProdHistorial(prod);
    setHistorialPrecios([]);
    setCargandoHistorialPrecios(true);
    try {
      const res = await obtenerHistorialPreciosProductoAction(prod.id_producto);
      if (!res.ok) {
        notificar(res.error, 'warn');
        setProdHistorial(null);
        return;
      }
      setHistorialPrecios(res.historial);
    } finally {
      setCargandoHistorialPrecios(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 pb-10">
      {toastMsg && (
        <div
          role="status"
          className={`fixed right-4 bottom-4 z-50 flex max-w-sm items-center gap-3 rounded-xl border-2 px-4 py-3 shadow-xl transition-all ${
            toastMsg.tipo === 'ok'
              ? 'border-[#FFCD00] bg-[#0F172A] text-white'
              : 'border-amber-400 bg-amber-950 text-amber-100'
          }`}
        >
          {toastMsg.tipo === 'ok' ? (
            <CheckCircle2
              className="h-5 w-5 shrink-0 text-[#FFCD00]"
              strokeWidth={2.2}
            />
          ) : (
            <Ban
              className="h-5 w-5 shrink-0 text-amber-400"
              strokeWidth={2.2}
            />
          )}
          <p className="flex-1 text-xs font-semibold leading-snug">
            {toastMsg.texto}
          </p>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            aria-label="Cerrar notificación"
            className="rounded p-1 text-white/70 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {migracionPendiente && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950 shadow-2xs"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            La columna{' '}
            <code className="font-mono font-bold">requiere_cambio_clave</code>{' '}
            aún no existe en Supabase. Ejecuta{' '}
            <code className="font-mono font-bold">
              supabase/migrations/add_requiere_cambio_clave.sql
            </code>{' '}
            en el SQL Editor para habilitar el cambio de clave autorizado en 2
            pasos.
          </div>
        </div>
      )}

      {/* ====================================================================
          BARRA DE CONTEXTO COMPACTA + SELECTOR DE 3 PESTAÑAS
         ==================================================================== */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm sm:px-6 sm:py-4">
        <div className="absolute inset-x-0 top-0 flex h-1.5 w-full">
          <div className="w-2/3 bg-[#C8102E]" />
          <div className="w-1/3 bg-[#FFCD00]" />
        </div>

        <div className="relative pt-1">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-[#FFCD00]">
                  CU-A04 • MAESTROS
                </span>
                <span className="font-mono text-[11px] font-semibold text-slate-500">
                  PLANTA DE CHORIZOS • BOLIVIA
                </span>
              </div>
              <h1 className="mt-1 text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
                Gestión Maestra del Sistema
              </h1>
              <p className="text-xs text-slate-600 sm:text-sm">
                Administración de catálogo de chorizos, cuentas de usuario y
                cartera de clientes SAC
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center">
              <div className="rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-1.5 text-center sm:text-left">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500">
                  Chorizos
                </div>
                <div className="font-mono text-sm font-extrabold tabular-nums text-slate-900">
                  {productos.filter((p) => p.activo).length}/{productos.length}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-1.5 text-center sm:text-left">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500">
                  Usuarios
                </div>
                <div className="font-mono text-sm font-extrabold tabular-nums text-slate-900">
                  {usuarios.filter((u) => u.activo).length}/{usuarios.length}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-1.5 text-center sm:text-left">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500">
                  Clientes SAC
                </div>
                <div className="font-mono text-sm font-extrabold tabular-nums text-slate-900">
                  {clientes.filter((c) => c.activo).length}/{clientes.length}
                </div>
              </div>
            </div>
          </div>

          <nav
            aria-label="Secciones de Gestión Maestra"
            className="mt-4 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <button
              type="button"
              onClick={() => setTabActiva('CHORIZOS')}
              className={`inline-flex min-h-[48px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border-2 px-4 py-2.5 text-sm font-bold transition-all ${
                tabActiva === 'CHORIZOS'
                  ? 'border-[#C8102E] bg-[#C8102E] text-white shadow-sm'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white'
              }`}
            >
              <Package className="h-4 w-4 shrink-0" strokeWidth={2.2} />
              <span>Chorizos y Precios</span>
              <span
                className={`ml-1 rounded-md px-1.5 py-0.5 font-mono text-xs tabular-nums ${
                  tabActiva === 'CHORIZOS'
                    ? 'bg-[#FFCD00] font-extrabold text-slate-950'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {productos.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTabActiva('USUARIOS')}
              className={`inline-flex min-h-[48px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border-2 px-4 py-2.5 text-sm font-bold transition-all ${
                tabActiva === 'USUARIOS'
                  ? 'border-[#C8102E] bg-[#C8102E] text-white shadow-sm'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white'
              }`}
            >
              <Users className="h-4 w-4 shrink-0" strokeWidth={2.2} />
              <span>Usuarios del Sistema</span>
              <span
                className={`ml-1 rounded-md px-1.5 py-0.5 font-mono text-xs tabular-nums ${
                  tabActiva === 'USUARIOS'
                    ? 'bg-[#FFCD00] font-extrabold text-slate-950'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {usuarios.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTabActiva('CLIENTES')}
              className={`inline-flex min-h-[48px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border-2 px-4 py-2.5 text-sm font-bold transition-all ${
                tabActiva === 'CLIENTES'
                  ? 'border-[#C8102E] bg-[#C8102E] text-white shadow-sm'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white'
              }`}
            >
              <Store className="h-4 w-4 shrink-0" strokeWidth={2.2} />
              <span>Clientes y Zonas SAC</span>
              <span
                className={`ml-1 rounded-md px-1.5 py-0.5 font-mono text-xs tabular-nums ${
                  tabActiva === 'CLIENTES'
                    ? 'bg-[#FFCD00] font-extrabold text-slate-950'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {clientes.length}
              </span>
            </button>
          </nav>
        </div>
      </section>

      {/* ====================================================================
          PESTAÑA 1 — CHORIZOS Y PRECIOS
         ==================================================================== */}
      {tabActiva === 'CHORIZOS' && (
        <section className="overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-sm">
          <div className="space-y-3 border-b-2 border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative max-w-md flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                  strokeWidth={2.2}
                />
                <input
                  type="text"
                  value={busquedaProd}
                  onChange={(e) => {
                    setBusquedaProd(e.target.value);
                    setPageProd(1);
                  }}
                  placeholder="Buscar por SKU o variedad de chorizo..."
                  className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 pr-4 pl-10 text-base text-slate-900 shadow-inner transition focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={abrirModalNuevoChorizo}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border-b-4 border-red-950 bg-gradient-to-b from-[#C8102E] to-[#9E0B22] px-5 text-sm font-extrabold text-white shadow-sm transition hover:brightness-105 active:translate-y-[2px] active:border-b-2"
              >
                <Plus className="h-4 w-4 text-[#FFCD00]" strokeWidth={2.5} />
                <span>Nuevo Chorizo</span>
              </button>
            </div>

            <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(['TODOS', 'GRANEL', 'VACIO'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => {
                      setFiltroFormatoProd(fmt);
                      setPageProd(1);
                    }}
                    className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl border px-3.5 font-mono text-xs font-bold transition ${
                      filtroFormatoProd === fmt
                        ? 'border-slate-900 bg-slate-900 text-[#FFCD00]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {fmt === 'TODOS' ? 'Presentación: Todos' : fmt}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(['TODOS', 'ACTIVOS', 'INACTIVOS'] as const).map((est) => (
                  <button
                    key={est}
                    type="button"
                    onClick={() => {
                      setFiltroEstadoProd(est);
                      setPageProd(1);
                    }}
                    className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl border px-3.5 text-xs font-bold transition ${
                      filtroEstadoProd === est
                        ? 'border-slate-800 bg-slate-800 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {est === 'TODOS'
                      ? 'Estado: Todos'
                      : est === 'ACTIVOS'
                        ? 'Activos'
                        : 'Inactivos'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-slate-200 bg-slate-100/80 font-mono text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  <th className="px-4 py-3.5">SKU</th>
                  <th className="px-4 py-3.5">Variedad / Medida</th>
                  <th className="px-4 py-3.5">Presentación</th>
                  <th className="px-4 py-3.5 text-right">Costo Unit. (Bs.)</th>
                  <th className="px-4 py-3.5 text-right">Precio / Kg (Bs.)</th>
                  <th className="px-4 py-3.5 text-right">
                    Stock Cámara / Mín.
                  </th>
                  <th className="px-4 py-3.5 text-right">Estado y Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {productosPaginados.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-10 text-center text-sm font-medium text-slate-500"
                    >
                      No se encontraron variedades de chorizo con los filtros
                      actuales.
                    </td>
                  </tr>
                ) : (
                  productosPaginados.map((prod) => {
                    const sinDisponible = prod.stock_disponible_kilos <= 0;
                    const esPorUnidad =
                      String(prod.unidad_medida ?? 'KILO').toUpperCase() ===
                      'UNIDAD';
                    const pesoUnidad = Number(prod.peso_unidad_kilos ?? 1);
                    const costoUnit = Number(prod.costo_unitario_bs ?? 0);
                    const stockMin = Number(prod.stock_minimo_alerta ?? 10);
                    const bajoMinimo = prod.stock_fisico_kilos <= stockMin;
                    return (
                      <tr
                        key={prod.id_producto}
                        className={`transition-colors hover:bg-slate-50/90 ${
                          !prod.activo ? 'bg-slate-50/50 opacity-75' : ''
                        }`}
                      >
                        <td className="px-4 py-3.5 align-middle">
                          <span className="inline-block rounded-md border border-slate-300 bg-slate-100 px-2.5 py-1 font-mono text-xs font-extrabold tracking-wide text-slate-900">
                            {prod.codigo_sku}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 align-middle">
                          <div className="font-bold text-slate-900">
                            {prod.nombre_producto}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                            <span
                              className={`rounded border px-1.5 py-0.5 font-bold ${
                                esPorUnidad
                                  ? 'border-purple-300 bg-purple-50 text-purple-900'
                                  : 'border-slate-200 bg-slate-100 text-slate-700'
                              }`}
                            >
                              {esPorUnidad ? 'UNIDAD' : 'KILO'}
                            </span>
                            <span className="tabular-nums text-slate-500">
                              Peso unid.: {pesoUnidad.toFixed(3)} kg
                            </span>
                            {(prod.categorias_nombres ?? []).map((catNombre) => (
                              <span
                                key={catNombre}
                                className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-900"
                              >
                                {catNombre}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-middle">
                          <span
                            className={`inline-flex rounded-md border px-2.5 py-0.5 font-mono text-xs font-bold ${
                              prod.formato === 'GRANEL'
                                ? 'border-amber-300 bg-amber-50 text-amber-900'
                                : 'border-sky-300 bg-sky-50 text-sky-900'
                            }`}
                          >
                            {prod.formato}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 text-right align-middle font-mono text-xs font-bold tabular-nums text-slate-700">
                          Bs. {costoUnit.toFixed(2)}
                        </td>

                        <td className="px-4 py-3.5 text-right align-middle">
                          {precioInlineId === prod.id_producto ? (
                            <div className="inline-flex items-center justify-end gap-1">
                              <input
                                type="number"
                                step="0.01"
                                min="0.1"
                                inputMode="decimal"
                                autoFocus
                                value={precioInlineValor}
                                onChange={(e) =>
                                  setPrecioInlineValor(e.target.value)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter')
                                    guardarPrecioInline(prod);
                                  if (e.key === 'Escape')
                                    setPrecioInlineId(null);
                                }}
                                className="w-24 rounded-lg border-2 border-[#C8102E] bg-white px-2 py-1 text-right font-mono text-sm font-bold tabular-nums text-slate-900 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => guardarPrecioInline(prod)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                                title="Confirmar precio"
                              >
                                <Check className="h-4 w-4" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setPrecioInlineId(prod.id_producto);
                                setPrecioInlineValor(
                                  prod.precio_kilo_bs.toFixed(2)
                                );
                              }}
                              title="Clic para ajustar precio por kilo"
                              className="group inline-flex items-center gap-1.5 rounded-lg border border-transparent px-2 py-1 font-mono text-sm font-extrabold tabular-nums text-slate-900 hover:border-slate-300 hover:bg-white"
                            >
                              <span>Bs. {prod.precio_kilo_bs.toFixed(2)}</span>
                              <Pencil className="h-3.5 w-3.5 text-slate-400 opacity-0 transition group-hover:opacity-100" />
                            </button>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right align-middle">
                          <div className="inline-flex flex-col items-end gap-0.5">
                            <div className="inline-flex items-center justify-end gap-2">
                              <span
                                className={`font-mono text-sm font-bold tabular-nums ${
                                  bajoMinimo ? 'text-amber-700' : 'text-slate-900'
                                }`}
                              >
                                {prod.stock_fisico_kilos.toFixed(3)} Kg
                              </span>
                              {sinDisponible && (
                                <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-100 px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#C8102E]">
                                  <Ban className="h-3 w-3" /> SIN DISP.
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[11px] tabular-nums text-slate-500">
                              Alerta mín.: {stockMin.toFixed(3)} Kg
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-right align-middle">
                          <div className="inline-flex items-center justify-end gap-2">
                            <ActiveSwitch
                              checked={prod.activo}
                              onChange={(val) => handleToggleChorizo(prod, val)}
                            />
                            <button
                              type="button"
                              onClick={() => abrirModalHistorialPrecios(prod)}
                              title="Ver historial de precios del producto"
                              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-amber-300 bg-amber-50 px-3 text-xs font-extrabold text-amber-950 transition hover:border-amber-400 hover:bg-[#FFCD00]/40"
                            >
                              <History
                                className="h-3.5 w-3.5 text-[#C8102E]"
                                strokeWidth={2.2}
                              />
                              <span>Historial</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => abrirModalEditarChorizo(prod)}
                              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:border-[#C8102E] hover:text-[#C8102E]"
                            >
                              <Pencil className="h-3.5 w-3.5" strokeWidth={2.2} />
                              <span>Editar</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:hidden">
            {productosPaginados.length === 0 ? (
              <div className="col-span-full py-8 text-center text-sm text-slate-500">
                No se encontraron variedades de chorizo con los filtros
                actuales.
              </div>
            ) : (
              productosPaginados.map((prod) => {
                const sinDisponible = prod.stock_disponible_kilos <= 0;
                return (
                  <article
                    key={prod.id_producto}
                    className={`rounded-xl border-2 border-slate-200 bg-white p-3.5 shadow-sm ${
                      !prod.activo ? 'opacity-75' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-xs font-extrabold text-slate-900">
                          {prod.codigo_sku}
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 font-mono text-[11px] font-bold ${
                            prod.formato === 'GRANEL'
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-sky-300 bg-sky-50 text-sky-900'
                          }`}
                        >
                          {prod.formato}
                        </span>
                      </div>
                      <ActiveSwitch
                        checked={prod.activo}
                        onChange={(val) => handleToggleChorizo(prod, val)}
                      />
                    </div>

                    <h3 className="mt-2 text-sm font-extrabold leading-snug text-slate-900">
                      {prod.nombre_producto}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                      <span
                        className={`rounded border px-1.5 py-0.5 font-bold ${
                          String(prod.unidad_medida ?? 'KILO').toUpperCase() ===
                          'UNIDAD'
                            ? 'border-purple-300 bg-purple-50 text-purple-900'
                            : 'border-slate-200 bg-slate-100 text-slate-700'
                        }`}
                      >
                        {String(prod.unidad_medida ?? 'KILO').toUpperCase()}
                      </span>
                      <span className="text-slate-500">
                        Peso: {Number(prod.peso_unidad_kilos ?? 1).toFixed(3)}{' '}
                        kg
                      </span>
                      <span className="text-slate-500">
                        • Mín.:{' '}
                        {Number(prod.stock_minimo_alerta ?? 10).toFixed(1)} kg
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                      <div>
                        <span className="block font-mono text-[10px] font-bold uppercase text-slate-500">
                          Costo Unit.
                        </span>
                        <span className="font-mono text-xs font-extrabold tabular-nums text-slate-800">
                          Bs. {Number(prod.costo_unitario_bs ?? 0).toFixed(2)}
                        </span>
                      </div>
                      <div>
                        <span className="block font-mono text-[10px] font-bold uppercase text-slate-500">
                          Precio / Kg
                        </span>
                        <span className="font-mono text-sm font-extrabold tabular-nums text-[#C8102E]">
                          Bs. {prod.precio_kilo_bs.toFixed(2)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="block font-mono text-[10px] font-bold uppercase text-slate-500">
                          Stock Físico
                        </span>
                        <span className="font-mono text-xs font-bold tabular-nums text-slate-900">
                          {prod.stock_fisico_kilos.toFixed(3)} Kg
                        </span>
                        {sinDisponible && (
                          <span className="mt-0.5 inline-block rounded bg-red-100 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#C8102E]">
                            SIN DISP.
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => abrirModalHistorialPrecios(prod)}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border-2 border-amber-300 bg-amber-50 px-3 text-xs font-extrabold text-amber-950 hover:bg-[#FFCD00]/40"
                      >
                        <History
                          className="h-4 w-4 text-[#C8102E]"
                          strokeWidth={2.2}
                        />
                        <span>Historial</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => abrirModalEditarChorizo(prod)}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border-2 border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 hover:border-[#C8102E] hover:text-[#C8102E]"
                      >
                        <Pencil className="h-4 w-4" strokeWidth={2.2} />
                        <span>Editar</span>
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          <PaginationBar
            totalItems={productosFiltrados.length}
            pageSize={pageSizeProd}
            currentPage={pageProd}
            onPageChange={setPageProd}
            onPageSizeChange={setPageSizeProd}
          />
        </section>
      )}

      {/* ====================================================================
          PESTAÑA 2 — USUARIOS DEL SISTEMA
         ==================================================================== */}
      {tabActiva === 'USUARIOS' && (
        <section className="overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-sm">
          <div className="space-y-3 border-b-2 border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative max-w-md flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                  strokeWidth={2.2}
                />
                <input
                  type="text"
                  value={busquedaUsr}
                  onChange={(e) => {
                    setBusquedaUsr(e.target.value);
                    setPageUsr(1);
                  }}
                  placeholder="Buscar por nombre, usuario o teléfono..."
                  className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 pr-4 pl-10 text-base text-slate-900 shadow-inner transition focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={abrirModalNuevoUsuario}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border-b-4 border-red-950 bg-gradient-to-b from-[#C8102E] to-[#9E0B22] px-5 text-sm font-extrabold text-white shadow-sm transition hover:brightness-105 active:translate-y-[2px] active:border-b-2"
              >
                <Plus className="h-4 w-4 text-[#FFCD00]" strokeWidth={2.5} />
                <span>Nuevo Usuario</span>
              </button>
            </div>

            <div className="flex flex-col gap-2 pt-1 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(
                  [
                    'TODOS',
                    'VENDEDOR',
                    'DESPACHADOR',
                    'PRODUCCION',
                    'REPARTIDOR',
                    'ADMINISTRADOR',
                  ] as const
                ).map((rol) => (
                  <button
                    key={rol}
                    type="button"
                    onClick={() => {
                      setFiltroRolUsr(rol);
                      setPageUsr(1);
                    }}
                    className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl border px-3.5 font-mono text-xs font-bold transition ${
                      filtroRolUsr === rol
                        ? 'border-slate-900 bg-slate-900 text-[#FFCD00]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {rol === 'TODOS' ? 'Todos' : rol}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(['TODOS', 'ACTIVOS', 'INACTIVOS'] as const).map((est) => (
                  <button
                    key={est}
                    type="button"
                    onClick={() => {
                      setFiltroEstadoUsr(est);
                      setPageUsr(1);
                    }}
                    className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl border px-3.5 text-xs font-bold transition ${
                      filtroEstadoUsr === est
                        ? 'border-slate-800 bg-slate-800 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {est === 'TODOS'
                      ? 'Estado: Todos'
                      : est === 'ACTIVOS'
                        ? 'Activos'
                        : 'Inactivos'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-slate-200 bg-slate-100/80 font-mono text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  <th className="px-4 py-3.5">Nombre Completo</th>
                  <th className="px-4 py-3.5">Usuario de Acceso</th>
                  <th className="px-4 py-3.5">Rol Operativo</th>
                  <th className="px-4 py-3.5">Estado</th>
                  <th className="px-4 py-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {usuariosPaginados.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-10 text-center text-sm font-medium text-slate-500"
                    >
                      No se encontraron usuarios con los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  usuariosPaginados.map((u) => {
                    const rolMeta = DESCRIPCION_ROLES[u.rol];
                    return (
                      <tr
                        key={u.id_usuario}
                        className={`transition-colors hover:bg-slate-50/90 ${
                          !u.activo ? 'bg-slate-50/50 opacity-75' : ''
                        }`}
                      >
                        <td className="px-4 py-3.5 align-middle">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {u.codigo_empleado_sac && (
                              <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-slate-800">
                                {u.codigo_empleado_sac}
                              </span>
                            )}
                            <span className="font-bold text-slate-900">
                              {u.nombre_completo}
                            </span>
                            {u.es_cuenta_compartida && (
                              <span className="rounded border border-sky-300 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-sky-900">
                                Cuenta compartida
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
                            Tel: {u.telefono || '—'}
                            {u.rol === 'REPARTIDOR' &&
                              (u.perfil_repartidor?.placa_vehiculo ||
                                u.perfil_repartidor?.zona_ruta_habitual) && (
                                <span className="ml-2 text-orange-800">
                                  · {u.perfil_repartidor?.placa_vehiculo || 'S/P'}{' '}
                                  {u.perfil_repartidor?.zona_ruta_habitual
                                    ? `(${u.perfil_repartidor.zona_ruta_habitual})`
                                    : ''}
                                </span>
                              )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-middle">
                          <span className="font-mono text-xs font-bold text-slate-800">
                            {u.username}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 align-middle">
                          <div className="flex flex-col items-start gap-0.5">
                            <span
                              className={`inline-flex rounded-md border px-2.5 py-0.5 font-mono text-xs font-extrabold tracking-wide ${rolMeta.badgeClass}`}
                            >
                              {rolMeta.etiqueta}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {rolMeta.funcion}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-middle">
                          <div className="flex flex-col items-start gap-1.5">
                            <ActiveSwitch
                              checked={u.activo}
                              disabled={u.id_usuario === usuarioActualId}
                              onChange={(val) => handleToggleUsuario(u, val)}
                            />
                            {u.requiere_cambio_clave && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-950">
                                <KeyRound className="h-3 w-3 text-amber-700" />
                                Cambio de clave pendiente
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-right align-middle">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => abrirModalEditarUsuario(u)}
                              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:border-[#C8102E] hover:text-[#C8102E]"
                            >
                              <Pencil className="h-3.5 w-3.5" strokeWidth={2.2} />
                              <span>Editar</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setUsuarioConfirmCambioClave(u)}
                              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                                u.requiere_cambio_clave
                                  ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200'
                                  : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-amber-400 hover:bg-amber-50 hover:text-amber-950'
                              }`}
                            >
                              <KeyRound
                                className="h-3.5 w-3.5"
                                strokeWidth={2.2}
                              />
                              <span>
                                {u.requiere_cambio_clave
                                  ? 'Cancelar Cambio Clave'
                                  : 'Habilitar cambio de contraseña'}
                              </span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:hidden">
            {usuariosPaginados.map((u) => {
              const rolMeta = DESCRIPCION_ROLES[u.rol];
              return (
                <article
                  key={u.id_usuario}
                  className={`rounded-xl border-2 border-slate-200 bg-white p-3.5 shadow-sm ${
                    !u.activo ? 'opacity-75' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex rounded-md border px-2.5 py-0.5 font-mono text-xs font-extrabold ${rolMeta.badgeClass}`}
                    >
                      {rolMeta.etiqueta}
                    </span>
                    <ActiveSwitch
                      checked={u.activo}
                      disabled={u.id_usuario === usuarioActualId}
                      onChange={(val) => handleToggleUsuario(u, val)}
                    />
                  </div>

                  <h3 className="mt-2 flex flex-wrap items-center gap-1.5 text-sm font-extrabold text-slate-900">
                    {u.codigo_empleado_sac && (
                      <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-slate-800">
                        {u.codigo_empleado_sac}
                      </span>
                    )}
                    <span>{u.nombre_completo}</span>
                    {u.es_cuenta_compartida && (
                      <span className="rounded border border-sky-300 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-sky-900">
                        Cuenta compartida
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-slate-500">{rolMeta.funcion}</p>
                  {u.rol === 'REPARTIDOR' &&
                    (u.perfil_repartidor?.placa_vehiculo ||
                      u.perfil_repartidor?.zona_ruta_habitual) && (
                      <p className="mt-1 font-mono text-[11px] font-bold text-orange-800">
                        {u.perfil_repartidor?.placa_vehiculo || 'S/P'}{' '}
                        {u.perfil_repartidor?.zona_ruta_habitual
                          ? `· ${u.perfil_repartidor.zona_ruta_habitual}`
                          : ''}
                      </p>
                    )}

                  {u.requiere_cambio_clave && (
                    <div className="mt-2 inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-950">
                      <KeyRound className="h-3 w-3 text-amber-700" />
                      Cambio de clave pendiente
                    </div>
                  )}

                  <div className="mt-2.5 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs">
                    <span className="font-bold text-slate-900">
                      {u.username}
                    </span>
                    <span className="tabular-nums text-slate-600">
                      {u.telefono || '—'}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => abrirModalEditarUsuario(u)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 hover:border-[#C8102E] hover:text-[#C8102E]"
                    >
                      <Pencil className="h-4 w-4" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setUsuarioConfirmCambioClave(u)}
                      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
                        u.requiere_cambio_clave
                          ? 'border-amber-400 bg-amber-100 text-amber-950'
                          : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-amber-50'
                      }`}
                    >
                      <KeyRound className="h-4 w-4" />
                      <span>
                        {u.requiere_cambio_clave
                          ? 'Cancelar Cambio Clave'
                          : 'Habilitar cambio de contraseña'}
                      </span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <PaginationBar
            totalItems={usuariosFiltrados.length}
            pageSize={pageSizeUsr}
            currentPage={pageUsr}
            onPageChange={setPageUsr}
            onPageSizeChange={setPageSizeUsr}
          />
        </section>
      )}

      {/* ====================================================================
          PESTAÑA 3 — CLIENTES Y ZONAS SAC
         ==================================================================== */}
      {tabActiva === 'CLIENTES' && (
        <section className="overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-sm">
          <div className="space-y-3 border-b-2 border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative max-w-md flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                  strokeWidth={2.2}
                />
                <input
                  type="text"
                  value={busquedaCli}
                  onChange={(e) => {
                    setBusquedaCli(e.target.value);
                    setPageCli(1);
                  }}
                  placeholder="Buscar por código CL-, comercio, razón social, localidad o NIT/CI..."
                  className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 pr-4 pl-10 text-base text-slate-900 shadow-inner transition focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setZonaEditandoId(null);
                    setFormZona({
                      nombre_zona: '',
                      ciudad: 'La Paz',
                      activo: true,
                    });
                    setModalZonasAbierto(true);
                  }}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 transition hover:border-slate-400 hover:bg-slate-100 active:translate-y-[1px] sm:flex-initial"
                >
                  <MapPin
                    className="h-4 w-4 text-[#C8102E]"
                    strokeWidth={2.2}
                  />
                  <span>Zonas de Mercado</span>
                </button>

                <button
                  type="button"
                  onClick={abrirModalNuevoCliente}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border-b-4 border-red-950 bg-gradient-to-b from-[#C8102E] to-[#9E0B22] px-5 text-sm font-extrabold text-white shadow-sm transition hover:brightness-105 active:translate-y-[2px] active:border-b-2 sm:flex-initial"
                >
                  <Plus className="h-4 w-4 text-[#FFCD00]" strokeWidth={2.5} />
                  <span>Nuevo Cliente SAC</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px]">
                  <MapPin className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <select
                    aria-label="Filtrar clientes por zona de mercado"
                    value={filtroZonaCli}
                    onChange={(e) => {
                      setFiltroZonaCli(e.target.value);
                      setPageCli(1);
                    }}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white pr-3 pl-9 text-xs font-bold text-slate-800 focus:border-[#C8102E] focus:outline-none"
                  >
                    <option value="TODAS">
                      Todas las Zonas ({zonas.length})
                    </option>
                    {zonas.map((z) => (
                      <option key={z.id_zona} value={String(z.id_zona)}>
                        {z.nombre_zona} ({z.ciudad})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'TODOS', label: 'Pago: Todos' },
                      { id: 'CONTADO', label: 'CONTADO' },
                      { id: 'CREDITO', label: 'CRÉDITO' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setFiltroPagoCli(opt.id);
                        setPageCli(1);
                      }}
                      className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                        filtroPagoCli === opt.id
                          ? 'border-[#C8102E] bg-[#C8102E] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {opt.id === 'CONTADO' && (
                        <Banknote className="h-3.5 w-3.5" />
                      )}
                      {opt.id === 'CREDITO' && (
                        <CreditCard className="h-3.5 w-3.5" />
                      )}
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(['TODOS', 'ACTIVOS', 'INACTIVOS'] as const).map((est) => (
                  <button
                    key={est}
                    type="button"
                    onClick={() => {
                      setFiltroEstadoCli(est);
                      setPageCli(1);
                    }}
                    className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl border px-3.5 text-xs font-bold transition ${
                      filtroEstadoCli === est
                        ? 'border-slate-800 bg-slate-800 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {est === 'TODOS'
                      ? 'Estado: Todos'
                      : est === 'ACTIVOS'
                        ? 'Activos'
                        : 'Inactivos'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-slate-200 bg-slate-100/80 font-mono text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  <th className="px-4 py-3.5">Cód. SAC</th>
                  <th className="px-4 py-3.5">Cliente / Condición</th>
                  <th className="px-4 py-3.5">NIT / CI • Tel.</th>
                  <th className="px-4 py-3.5">Zona / Localidad</th>
                  <th className="px-4 py-3.5 text-right">Estado y Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {clientesPaginados.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-10 text-center text-sm font-medium text-slate-500"
                    >
                      No se encontraron clientes SAC con los filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  clientesPaginados.map((cli) => {
                    const zona = getZonaCliente(cli.id_zona);
                    const esCredito = cli.forma_pago_habitual === 'CREDITO';
                    const tieneCortesia = Boolean(
                      cli.regla_cortesia_habitual?.trim()
                    );
                    return (
                      <tr
                        key={cli.id_cliente}
                        className={`transition-colors hover:bg-slate-50/90 ${
                          !cli.activo ? 'bg-slate-50/50 opacity-75' : ''
                        }`}
                      >
                        <td className="px-4 py-3.5 align-middle">
                          <span className="inline-block rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 font-mono text-xs font-extrabold tracking-wide text-slate-900">
                            {cli.codigo_cliente_sac}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 align-middle">
                          <div className="font-bold text-slate-900">
                            {cli.nombre_comercial}
                          </div>
                          {cli.razon_social &&
                            cli.razon_social.trim().toUpperCase() !==
                              cli.nombre_comercial.trim().toUpperCase() && (
                              <div className="text-xs text-slate-500">
                                {cli.razon_social}
                              </div>
                            )}
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {esCredito ? (
                              <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-950">
                                <CreditCard className="h-3 w-3" />
                                CRÉDITO • {cli.plazo_dias ?? 0}d
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-emerald-950">
                                <Banknote className="h-3 w-3" />
                                CONTADO
                              </span>
                            )}
                            {tieneCortesia && (
                              <span
                                title={cli.regla_cortesia_habitual ?? ''}
                                className="inline-flex items-center gap-1 rounded border border-amber-400 bg-[#FFCD00]/40 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-950"
                              >
                                <Gift className="h-3 w-3 text-[#C8102E]" />
                                Cortesía habitual
                              </span>
                            )}
                            {(reglasCountPorCliente.get(cli.id_cliente) ?? 0) >
                              0 && (
                              <span className="inline-flex items-center gap-1 rounded border border-sky-300 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-sky-900">
                                <Percent className="h-3 w-3 text-sky-700" />
                                {reglasCountPorCliente.get(cli.id_cliente)}{' '}
                                {(reglasCountPorCliente.get(cli.id_cliente) ??
                                  0) === 1
                                  ? 'regla com.'
                                  : 'reglas com.'}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-middle font-mono text-xs tabular-nums">
                          <div className="font-semibold text-slate-800">
                            NIT: {cli.nit_ci || '—'}
                          </div>
                          <div className="text-slate-500">
                            Tel: {cli.telefono || '—'}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-middle">
                          <div className="font-semibold text-slate-800">
                            {zona?.nombre_zona || 'Sin zona'}
                          </div>
                          <div className="font-mono text-[11px] font-bold uppercase text-slate-500">
                            {cli.localidad || zona?.ciudad || 'Bolivia'}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-right align-middle">
                          <div className="inline-flex items-center justify-end gap-2.5">
                            <ActiveSwitch
                              checked={cli.activo}
                              onChange={(val) => handleToggleCliente(cli, val)}
                            />
                            <button
                              type="button"
                              onClick={() => abrirModalEditarCliente(cli)}
                              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:border-[#C8102E] hover:text-[#C8102E]"
                            >
                              <Pencil className="h-3.5 w-3.5" strokeWidth={2.2} />
                              <span>Editar</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:hidden">
            {clientesPaginados.map((cli) => {
              const zona = getZonaCliente(cli.id_zona);
              return (
                <article
                  key={cli.id_cliente}
                  className={`rounded-xl border-2 border-slate-200 bg-white p-3.5 shadow-sm ${
                    !cli.activo ? 'opacity-75' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-xs font-extrabold text-slate-900">
                      {cli.codigo_cliente_sac}
                    </span>
                    <ActiveSwitch
                      checked={cli.activo}
                      onChange={(val) => handleToggleCliente(cli, val)}
                    />
                  </div>

                  <h3 className="mt-2 text-sm font-extrabold text-slate-900">
                    {cli.nombre_comercial}
                  </h3>
                  {cli.razon_social &&
                    cli.razon_social.trim().toUpperCase() !==
                      cli.nombre_comercial.trim().toUpperCase() && (
                      <p className="text-xs text-slate-500">
                        {cli.razon_social}
                      </p>
                    )}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {cli.forma_pago_habitual === 'CREDITO' ? (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-950">
                        <CreditCard className="h-3 w-3" />
                        CRÉDITO • {cli.plazo_dias ?? 0}d
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-emerald-950">
                        <Banknote className="h-3 w-3" />
                        CONTADO
                      </span>
                    )}
                    {cli.regla_cortesia_habitual?.trim() && (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-400 bg-[#FFCD00]/40 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-950">
                        <Gift className="h-3 w-3 text-[#C8102E]" />
                        Cortesía habitual
                      </span>
                    )}
                    {(reglasCountPorCliente.get(cli.id_cliente) ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1 rounded border border-sky-300 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-sky-900">
                        <Percent className="h-3 w-3 text-sky-700" />
                        {reglasCountPorCliente.get(cli.id_cliente)}{' '}
                        {(reglasCountPorCliente.get(cli.id_cliente) ?? 0) === 1
                          ? 'regla com.'
                          : 'reglas com.'}
                      </span>
                    )}
                  </div>

                  <div className="mt-2 space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                    <div className="flex justify-between font-mono tabular-nums">
                      <span className="text-slate-500">NIT / CI:</span>
                      <span className="font-bold text-slate-900">
                        {cli.nit_ci || '—'}
                      </span>
                    </div>
                    <div className="flex justify-between font-mono tabular-nums">
                      <span className="text-slate-500">Teléfono:</span>
                      <span className="font-bold text-slate-900">
                        {cli.telefono || '—'}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-1">
                      <span className="text-slate-500">Zona / Localidad:</span>
                      <span className="text-right font-bold text-slate-800">
                        {zona
                          ? `${zona.nombre_zona} (${cli.localidad || zona.ciudad})`
                          : cli.localidad || 'Sin zona'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => abrirModalEditarCliente(cli)}
                    className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:border-[#C8102E] hover:text-[#C8102E]"
                  >
                    <Pencil className="h-4 w-4" />
                    <span>Editar Cliente SAC</span>
                  </button>
                </article>
              );
            })}
          </div>

          <PaginationBar
            totalItems={clientesFiltrados.length}
            pageSize={pageSizeCli}
            currentPage={pageCli}
            onPageChange={setPageCli}
            onPageSizeChange={setPageSizeCli}
          />
        </section>
      )}

      {/* ====================================================================
          MODAL 1: CREAR / EDITAR CHORIZO
         ==================================================================== */}
      {modalProdAbierto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-t-2xl border-2 border-slate-300 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex h-1.5 w-full">
              <div className="w-2/3 bg-[#C8102E]" />
              <div className="w-1/3 bg-[#FFCD00]" />
            </div>

            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <span className="font-mono text-[11px] font-bold uppercase text-[#C8102E]">
                  CATÁLOGO DE CHORIZOS
                </span>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {prodEditando
                    ? `Editar SKU ${prodEditando.codigo_sku}`
                    : 'Nuevo Chorizo'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalProdAbierto(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={guardarChorizoSubmit}
              className="max-h-[82vh] space-y-4 overflow-y-auto p-5"
            >
              {errorModalProd && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border-2 border-[#C8102E] bg-red-50 p-3 text-xs font-extrabold text-red-950"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#C8102E]" />
                  <span>{errorModalProd}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Código SKU *
                  </label>
                  <input
                    type="text"
                    required
                    value={formProd.codigo_sku}
                    onChange={(e) =>
                      setFormProd({
                        ...formProd,
                        codigo_sku: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="CH-PAR-VA"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 font-mono text-base font-bold uppercase text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Precio / Kg (Bs.) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    inputMode="decimal"
                    required
                    value={formProd.precio_kilo_bs}
                    onChange={(e) =>
                      setFormProd({
                        ...formProd,
                        precio_kilo_bs: e.target.value,
                      })
                    }
                    placeholder="38.00"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 font-mono text-base font-bold tabular-nums text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                  Variedad de Chorizo *
                </label>
                <input
                  type="text"
                  required
                  value={formProd.nombre_producto}
                  onChange={(e) =>
                    setFormProd({
                      ...formProd,
                      nombre_producto: e.target.value,
                    })
                  }
                  placeholder="Ej: Chorizo Parrillero Tradicional (Al Vacío)"
                  className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 text-base font-semibold text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="font-mono text-xs font-bold uppercase text-slate-700">
                    Categorías del Producto * (Multi-selección)
                  </label>
                  <span className="font-mono text-[11px] font-bold text-slate-500">
                    {formProd.categorias_ids.length} seleccionada(s)
                  </span>
                </div>
                {categoriasIniciales.length === 0 ? (
                  <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                    No existen categorías registradas en categorias_producto.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {categoriasIniciales.map((cat) => {
                      const seleccionada = formProd.categorias_ids.includes(
                        cat.id_categoria
                      );
                      const esPrincipal =
                        formProd.categorias_ids[0] === cat.id_categoria;
                      return (
                        <button
                          key={cat.id_categoria}
                          type="button"
                          onClick={() =>
                            toggleCategoriaFormProd(cat.id_categoria)
                          }
                          aria-pressed={seleccionada}
                          className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-left text-xs font-bold transition ${
                            seleccionada
                              ? 'border-[#C8102E] bg-red-50/70 text-slate-950'
                              : 'border-slate-200 bg-slate-50/60 text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                seleccionada
                                  ? 'border-[#C8102E] bg-[#C8102E] text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {seleccionada && (
                                <Check className="h-3 w-3" strokeWidth={3} />
                              )}
                            </span>
                            <span className="truncate">
                              {cat.nombre_categoria}
                            </span>
                          </span>
                          {esPrincipal && (
                            <span className="shrink-0 rounded bg-[#FFCD00] px-1.5 py-0.5 font-mono text-[9px] font-black uppercase text-slate-950">
                              Principal
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                  Presentación *
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['GRANEL', 'VACIO'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setFormProd({ ...formProd, formato: fmt })}
                      className={`min-h-[48px] rounded-xl border-2 font-mono text-sm font-extrabold transition ${
                        formProd.formato === fmt
                          ? 'border-slate-900 bg-slate-900 text-[#FFCD00]'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Unidad de Medida *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['KILO', 'UNIDAD'] as const).map((um) => (
                      <button
                        key={um}
                        type="button"
                        onClick={() =>
                          setFormProd({
                            ...formProd,
                            unidad_medida: um,
                            peso_unidad_kilos:
                              um === 'KILO'
                                ? '1.000'
                                : formProd.peso_unidad_kilos === '1.000'
                                  ? '0.500'
                                  : formProd.peso_unidad_kilos,
                          })
                        }
                        className={`min-h-[48px] rounded-xl border-2 font-mono text-xs font-extrabold transition ${
                          formProd.unidad_medida === um
                            ? 'border-[#C8102E] bg-red-50 text-[#C8102E]'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {um}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Peso / Unidad (Kg) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    inputMode="decimal"
                    required
                    value={formProd.peso_unidad_kilos}
                    onChange={(e) =>
                      setFormProd({
                        ...formProd,
                        peso_unidad_kilos: e.target.value,
                      })
                    }
                    placeholder="0.500"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 font-mono text-base font-bold tabular-nums text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Costo Unitario (Bs.)
                  </label>
                  <input
                    type="number"
                    step="0.00001"
                    min="0"
                    inputMode="decimal"
                    value={formProd.costo_unitario_bs}
                    onChange={(e) =>
                      setFormProd({
                        ...formProd,
                        costo_unitario_bs: e.target.value,
                      })
                    }
                    placeholder="25.00"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 font-mono text-base font-bold tabular-nums text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Stock Mínimo Alerta (Kg)
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    inputMode="decimal"
                    value={formProd.stock_minimo_alerta}
                    onChange={(e) =>
                      setFormProd({
                        ...formProd,
                        stock_minimo_alerta: e.target.value,
                      })
                    }
                    placeholder="10.000"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 font-mono text-base font-bold tabular-nums text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Estado Operativo
                  </div>
                  <div className="text-xs text-slate-500">
                    El stock físico solo se modifica desde Producción y
                    Despacho.
                  </div>
                </div>
                <ActiveSwitch
                  checked={formProd.activo}
                  onChange={(val) => setFormProd({ ...formProd, activo: val })}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={guardandoGlobal}
                  onClick={() => setModalProdAbierto(false)}
                  className="min-h-[48px] rounded-xl border-2 border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoGlobal}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border-b-4 border-red-950 bg-gradient-to-b from-[#C8102E] to-[#9E0B22] px-6 text-sm font-extrabold text-white shadow-sm active:translate-y-[2px] active:border-b-2 disabled:opacity-60"
                >
                  {guardandoGlobal && (
                    <Loader2 className="h-4 w-4 animate-spin text-[#FFCD00]" />
                  )}
                  <span>Guardar Chorizo</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL 2: CREAR / EDITAR USUARIO DEL SISTEMA
         ==================================================================== */}
      {modalUsrAbierto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-t-2xl border-2 border-slate-300 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex h-1.5 w-full">
              <div className="w-2/3 bg-[#C8102E]" />
              <div className="w-1/3 bg-[#FFCD00]" />
            </div>

            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <span className="font-mono text-[11px] font-bold uppercase text-[#C8102E]">
                  CUENTAS Y ROLES DEL SISTEMA
                </span>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {usrEditando
                    ? `Editar Usuario ${usrEditando.username}`
                    : 'Nuevo Usuario'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalUsrAbierto(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={guardarUsuarioSubmit}
              className="max-h-[84vh] space-y-4 overflow-y-auto p-5"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Nombre Completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={formUsr.nombre_completo}
                    onChange={(e) =>
                      setFormUsr({
                        ...formUsr,
                        nombre_completo: e.target.value,
                      })
                    }
                    placeholder="Ej: Carlos Mendoza Quispe"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 text-base font-semibold text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Cód. Empleado SAC
                  </label>
                  <input
                    type="text"
                    value={formUsr.codigo_empleado_sac}
                    onChange={(e) =>
                      setFormUsr({
                        ...formUsr,
                        codigo_empleado_sac: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="EM-01"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 font-mono text-base font-bold uppercase text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Usuario (username) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formUsr.username}
                    onChange={(e) =>
                      setFormUsr({
                        ...formUsr,
                        username: e.target.value
                          .toLowerCase()
                          .replace(/\s+/g, ''),
                      })
                    }
                    placeholder="cmendoza"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 font-mono text-base font-bold text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Teléfono
                  </label>
                  <input
                    type="tel"
                    value={formUsr.telefono}
                    onChange={(e) =>
                      setFormUsr({ ...formUsr, telefono: e.target.value })
                    }
                    placeholder="71548920"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 font-mono text-base tabular-nums text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                  Contraseña {usrEditando ? '(Opcional al editar)' : '*'}
                </label>
                <input
                  type="password"
                  required={!usrEditando}
                  minLength={usrEditando ? undefined : 6}
                  value={formUsr.password}
                  onChange={(e) =>
                    setFormUsr({ ...formUsr, password: e.target.value })
                  }
                  placeholder={
                    usrEditando
                      ? 'Dejar vacío para conservar clave actual'
                      : 'Mínimo 6 caracteres'
                  }
                  className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 text-base text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                  Rol del Sistema *
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(
                    [
                      'VENDEDOR',
                      'DESPACHADOR',
                      'PRODUCCION',
                      'REPARTIDOR',
                      'ADMINISTRADOR',
                    ] as const
                  ).map((rolOption) => {
                    const info = DESCRIPCION_ROLES[rolOption];
                    const seleccionado = formUsr.rol === rolOption;
                    return (
                      <button
                        key={rolOption}
                        type="button"
                        onClick={() =>
                          setFormUsr({ ...formUsr, rol: rolOption })
                        }
                        className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl border-2 px-3.5 py-2 text-left transition ${
                          seleccionado
                            ? 'border-[#C8102E] bg-red-50/60 text-slate-900 shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="font-mono text-xs font-extrabold">
                            {info.etiqueta}
                          </span>
                          {seleccionado && (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#C8102E]" />
                          )}
                        </div>
                        <span className="mt-0.5 text-[11px] font-medium text-slate-500">
                          {info.funcion}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {formUsr.rol === 'REPARTIDOR' && (
                <div className="grid grid-cols-1 gap-4 rounded-xl border-2 border-orange-200 bg-orange-50/60 p-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-orange-950">
                      Placa del Vehículo
                    </label>
                    <input
                      type="text"
                      value={formUsr.placa_vehiculo}
                      onChange={(e) =>
                        setFormUsr({
                          ...formUsr,
                          placa_vehiculo: e.target.value.toUpperCase(),
                        })
                      }
                      placeholder="Ej: 4582-KLP"
                      className="min-h-[46px] w-full rounded-xl border-2 border-orange-200 bg-white px-3.5 font-mono text-sm font-bold uppercase text-slate-900 focus:border-[#C8102E] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-orange-950">
                      Zona / Ruta Habitual
                    </label>
                    <input
                      type="text"
                      value={formUsr.zona_ruta_habitual}
                      onChange={(e) =>
                        setFormUsr({
                          ...formUsr,
                          zona_ruta_habitual: e.target.value,
                        })
                      }
                      placeholder="Ej: Villa Fátima / El Alto"
                      className="min-h-[46px] w-full rounded-xl border-2 border-orange-200 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-[#C8102E] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <div>
                  <span className="block text-sm font-bold text-slate-900">
                    Cuenta Compartida (Multi-Vendedor)
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">
                    Para cuentas tipo VENDEDOR VARIOS; exige indicar quién
                    registra cada preventa.
                  </span>
                </div>
                <ActiveSwitch
                  checked={formUsr.es_cuenta_compartida}
                  label={formUsr.es_cuenta_compartida ? 'Sí' : 'No'}
                  onChange={(val) =>
                    setFormUsr({ ...formUsr, es_cuenta_compartida: val })
                  }
                />
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <span className="text-sm font-bold text-slate-900">
                  Estado de la Cuenta
                </span>
                <ActiveSwitch
                  checked={formUsr.activo}
                  disabled={usrEditando?.id_usuario === usuarioActualId}
                  onChange={(val) => setFormUsr({ ...formUsr, activo: val })}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={guardandoGlobal}
                  onClick={() => setModalUsrAbierto(false)}
                  className="min-h-[48px] rounded-xl border-2 border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoGlobal}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border-b-4 border-red-950 bg-gradient-to-b from-[#C8102E] to-[#9E0B22] px-6 text-sm font-extrabold text-white shadow-sm active:translate-y-[2px] active:border-b-2 disabled:opacity-60"
                >
                  {guardandoGlobal && (
                    <Loader2 className="h-4 w-4 animate-spin text-[#FFCD00]" />
                  )}
                  <span>Guardar Usuario</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL 3: CONFIRMACIÓN LIGERA HABILITAR / CANCELAR CAMBIO DE CLAVE
         ==================================================================== */}
      {usuarioConfirmCambioClave && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="w-full max-w-md overflow-hidden rounded-t-2xl border-2 border-slate-300 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex h-1.5 w-full">
              <div className="w-2/3 bg-[#C8102E]" />
              <div className="w-1/3 bg-[#FFCD00]" />
            </div>

            <div className="space-y-4 p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-[#C8102E]" />
                  <h2 className="text-base font-extrabold text-slate-900">
                    {usuarioConfirmCambioClave.requiere_cambio_clave
                      ? 'Cancelar Cambio de Clave'
                      : 'Habilitar Cambio de Clave'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setUsuarioConfirmCambioClave(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                {usuarioConfirmCambioClave.requiere_cambio_clave ? (
                  <p>
                    ¿Deseas cancelar la autorización de cambio de contraseña
                    para{' '}
                    <strong>
                      {usuarioConfirmCambioClave.nombre_completo} (@
                      {usuarioConfirmCambioClave.username})
                    </strong>
                    ? El operador seguirá ingresando con su clave habitual.
                  </p>
                ) : (
                  <p>
                    Al habilitar esta opción para{' '}
                    <strong>
                      {usuarioConfirmCambioClave.nombre_completo} (@
                      {usuarioConfirmCambioClave.username})
                    </strong>
                    , el usuario será redirigido obligatoriamente a{' '}
                    <code className="font-mono font-bold">/cambiar-clave</code>{' '}
                    al iniciar sesión o navegar para definir su nueva contraseña
                    (mínimo 6 caracteres) antes de operar.
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={guardandoGlobal}
                  onClick={() => setUsuarioConfirmCambioClave(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  disabled={guardandoGlobal}
                  onClick={confirmarCambioClaveFlag}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#C8102E] px-5 text-xs font-extrabold text-white hover:bg-[#9E0B22] disabled:opacity-60"
                >
                  {guardandoGlobal && (
                    <Loader2 className="h-4 w-4 animate-spin text-[#FFCD00]" />
                  )}
                  <span>
                    {usuarioConfirmCambioClave.requiere_cambio_clave
                      ? 'Confirmar Cancelación'
                      : 'Habilitar en Próximo Login'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL 4: CREAR / EDITAR CLIENTE SAC
         ==================================================================== */}
      {modalCliAbierto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-t-2xl border-2 border-slate-300 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex h-1.5 w-full">
              <div className="w-2/3 bg-[#C8102E]" />
              <div className="w-1/3 bg-[#FFCD00]" />
            </div>

            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <span className="font-mono text-[11px] font-bold uppercase text-[#C8102E]">
                  CARTERA DE CLIENTES SAC
                </span>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {cliEditando
                    ? `Editar ${cliEditando.codigo_cliente_sac}`
                    : 'Nuevo Cliente SAC'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalCliAbierto(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={guardarClienteSubmit}
              className="max-h-[82vh] space-y-4 overflow-y-auto p-5"
            >
              <div>
                <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                  Código Cliente SAC *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={formCli.codigo_cliente_sac}
                    onChange={(e) =>
                      setFormCli({
                        ...formCli,
                        codigo_cliente_sac: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="CL-00010"
                    className="min-h-[48px] flex-1 rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 font-mono text-base font-extrabold uppercase text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={sugerirCodigoSAC}
                    className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl border-2 border-amber-300 bg-amber-50 px-3.5 text-xs font-extrabold text-amber-950 hover:bg-amber-100"
                  >
                    Sugerir Código
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Nombre Comercial *
                  </label>
                  <input
                    type="text"
                    required
                    value={formCli.nombre_comercial}
                    onChange={(e) =>
                      setFormCli({
                        ...formCli,
                        nombre_comercial: e.target.value,
                      })
                    }
                    placeholder="Ej: Fiambrería La Suprema"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 text-sm font-semibold text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Razón Social
                  </label>
                  <input
                    type="text"
                    value={formCli.razon_social}
                    onChange={(e) =>
                      setFormCli({ ...formCli, razon_social: e.target.value })
                    }
                    placeholder="Razón social SAC"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 text-sm font-semibold text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    NIT / CI
                  </label>
                  <input
                    type="text"
                    value={formCli.nit_ci}
                    onChange={(e) =>
                      setFormCli({ ...formCli, nit_ci: e.target.value })
                    }
                    placeholder="4892310014"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 font-mono text-sm tabular-nums text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Teléfono
                  </label>
                  <input
                    type="tel"
                    value={formCli.telefono}
                    onChange={(e) =>
                      setFormCli({ ...formCli, telefono: e.target.value })
                    }
                    placeholder="71290451"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 font-mono text-sm tabular-nums text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Dirección
                  </label>
                  <input
                    type="text"
                    value={formCli.direccion}
                    onChange={(e) =>
                      setFormCli({ ...formCli, direccion: e.target.value })
                    }
                    placeholder="Av. / Calle / Nro."
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 text-sm text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Localidad
                  </label>
                  <input
                    type="text"
                    value={formCli.localidad}
                    onChange={(e) =>
                      setFormCli({ ...formCli, localidad: e.target.value })
                    }
                    placeholder="Ej: EL ALTO / CENTRO"
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 text-sm text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                  Zona / Mercado *
                </label>
                <select
                  required
                  value={formCli.id_zona}
                  onChange={(e) =>
                    setFormCli({ ...formCli, id_zona: Number(e.target.value) })
                  }
                  className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 text-sm font-bold text-slate-900 focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                >
                  {zonas
                    .filter((z) => z.activo || z.id_zona === formCli.id_zona)
                    .map((z) => (
                      <option key={z.id_zona} value={z.id_zona}>
                        {z.nombre_zona} ({z.ciudad})
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Forma de Pago *
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['CONTADO', 'CREDITO'] as const).map((fp) => (
                      <button
                        key={fp}
                        type="button"
                        onClick={() =>
                          setFormCli({
                            ...formCli,
                            forma_pago_habitual: fp,
                            plazo_dias:
                              fp === 'CONTADO'
                                ? '0'
                                : formCli.plazo_dias === '0'
                                  ? '15'
                                  : formCli.plazo_dias,
                          })
                        }
                        className={`min-h-[48px] rounded-xl border-2 font-mono text-[11px] font-extrabold transition ${
                          formCli.forma_pago_habitual === fp
                            ? 'border-[#C8102E] bg-red-50 text-[#C8102E]'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {fp}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Plazo (Días)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    disabled={formCli.forma_pago_habitual === 'CONTADO'}
                    value={formCli.plazo_dias}
                    onChange={(e) =>
                      setFormCli({ ...formCli, plazo_dias: e.target.value })
                    }
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3 font-mono text-sm font-bold tabular-nums text-slate-900 focus:border-[#C8102E] focus:bg-white focus:outline-none disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                    Límite Créd. (Bs.)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={formCli.limite_credito_bs}
                    onChange={(e) =>
                      setFormCli({
                        ...formCli,
                        limite_credito_bs: e.target.value,
                      })
                    }
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3 font-mono text-sm font-bold tabular-nums text-slate-900 focus:border-[#C8102E] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                  Regla de Cortesía Habitual
                </label>
                <input
                  type="text"
                  value={formCli.regla_cortesia_habitual}
                  onChange={(e) =>
                    setFormCli({
                      ...formCli,
                      regla_cortesia_habitual: e.target.value,
                    })
                  }
                  placeholder="Ej: 200 GRS. DE CORTESIA EN CADA PEDIDO"
                  className="min-h-[48px] w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 text-sm font-medium text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-xs font-bold uppercase text-slate-700">
                  Observaciones Comerciales
                </label>
                <textarea
                  rows={2}
                  value={formCli.observaciones}
                  onChange={(e) =>
                    setFormCli({ ...formCli, observaciones: e.target.value })
                  }
                  placeholder="Notas internas de cobranza, horarios o entrega..."
                  className="w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 shadow-inner focus:border-[#C8102E] focus:bg-white focus:ring-4 focus:ring-[#FFCD00]/30 focus:outline-none"
                />
              </div>

              {/* Sección: Reglas de Comisión por Cliente */}
              <div className="space-y-3 rounded-xl border-2 border-sky-200 bg-sky-50/50 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Percent className="h-4 w-4 text-sky-700" />
                    <h3 className="font-mono text-xs font-black uppercase text-slate-900">
                      Reglas de Comisión
                    </h3>
                  </div>
                  {cliEditando && (
                    <span className="rounded bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600 ring-1 ring-slate-200">
                      {reglasDelClienteEditando.length} activa(s)
                    </span>
                  )}
                </div>

                {!cliEditando ? (
                  <p className="text-xs font-medium text-slate-600">
                    Guarda primero el cliente SAC para configurar reglas de
                    comisión personalizadas.
                  </p>
                ) : (
                  <>
                    {reglasComisionTablaPendiente && (
                      <p className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950">
                        Ejecuta{' '}
                        <code className="font-mono font-bold">
                          supabase/migrations/reglas_comision_cliente.sql
                        </code>{' '}
                        en Supabase para persistir reglas de comisión.
                      </p>
                    )}

                    {reglasDelClienteEditando.length === 0 ? (
                      <p className="text-xs font-medium text-slate-500">
                        Sin excepciones activas (aplica comisión base del
                        vendedor).
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {reglasDelClienteEditando.map((regla) => {
                          let descripcionRegla = 'Todo el cliente';
                          if (regla.alcance === 'CATEGORIA') {
                            const nombreCat = regla.id_categoria
                              ? categoriaNombrePorId.get(regla.id_categoria)
                              : null;
                            descripcionRegla = `Categoría: ${nombreCat ?? `#${regla.id_categoria ?? '?'}`}`;
                          } else if (regla.alcance === 'PRODUCTO') {
                            const prod = regla.id_producto
                              ? productoPorId.get(regla.id_producto)
                              : null;
                            descripcionRegla = prod
                              ? `Producto: ${prod.codigo_sku} (${prod.nombre_producto})`
                              : `Producto #${regla.id_producto ?? '?'}`;
                          }

                          return (
                            <li
                              key={regla.id_regla}
                              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 font-bold text-slate-900">
                                  <span>{descripcionRegla}</span>
                                  <span className="text-slate-400">→</span>
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px] font-black text-amber-950">
                                    {Number(regla.porcentaje_comision)}%
                                  </span>
                                </div>
                                {regla.motivo && (
                                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                                    {regla.motivo}
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={guardandoReglaComision}
                                onClick={() =>
                                  desactivarReglaComisionHandler(regla.id_regla)
                                }
                                title="Eliminar / desactivar regla"
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-[#C8102E] transition hover:bg-red-100 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {/* Formulario rápido para agregar regla */}
                    <div className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-2.5">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-slate-600">
                            Alcance
                          </label>
                          <select
                            value={formReglaComision.alcance}
                            onChange={(e) =>
                              setFormReglaComision({
                                ...formReglaComision,
                                alcance: e.target.value as AlcanceReglaComision,
                              })
                            }
                            className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-slate-900 focus:border-[#C8102E] focus:bg-white focus:outline-none"
                          >
                            <option value="TODOS">
                              Todo el cliente (TODOS)
                            </option>
                            <option value="CATEGORIA">
                              Por Categoría (CATEGORIA)
                            </option>
                            <option value="PRODUCTO">
                              Por Producto específico (PRODUCTO)
                            </option>
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-slate-600">
                            Porcentaje (%)
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={formReglaComision.porcentaje_comision}
                            onChange={(e) =>
                              setFormReglaComision({
                                ...formReglaComision,
                                porcentaje_comision: e.target.value,
                              })
                            }
                            className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 font-mono text-xs font-bold tabular-nums text-slate-900 focus:border-[#C8102E] focus:bg-white focus:outline-none"
                          />
                        </div>
                      </div>

                      {formReglaComision.alcance === 'CATEGORIA' && (
                        <div>
                          <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-slate-600">
                            Categoría de Producto
                          </label>
                          <select
                            value={formReglaComision.id_categoria}
                            onChange={(e) =>
                              setFormReglaComision({
                                ...formReglaComision,
                                id_categoria: e.target.value,
                              })
                            }
                            className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-slate-900 focus:border-[#C8102E] focus:bg-white focus:outline-none"
                          >
                            {categoriasIniciales.map((cat) => (
                              <option
                                key={cat.id_categoria}
                                value={cat.id_categoria}
                              >
                                {cat.nombre_categoria}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {formReglaComision.alcance === 'PRODUCTO' && (
                        <div>
                          <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-slate-600">
                            Producto Específico
                          </label>
                          <select
                            value={formReglaComision.id_producto}
                            onChange={(e) =>
                              setFormReglaComision({
                                ...formReglaComision,
                                id_producto: e.target.value,
                              })
                            }
                            className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-slate-900 focus:border-[#C8102E] focus:bg-white focus:outline-none"
                          >
                            {productos.map((prod) => (
                              <option
                                key={prod.id_producto}
                                value={prod.id_producto}
                              >
                                {prod.codigo_sku} — {prod.nombre_producto} [
                                {prod.formato}]
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                        <div className="flex-1">
                          <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-slate-600">
                            Motivo (opcional)
                          </label>
                          <input
                            type="text"
                            value={formReglaComision.motivo}
                            onChange={(e) =>
                              setFormReglaComision({
                                ...formReglaComision,
                                motivo: e.target.value,
                              })
                            }
                            placeholder="Ej: Convenio especial planta / precio neto"
                            className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs text-slate-900 focus:border-[#C8102E] focus:bg-white focus:outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={guardandoReglaComision}
                          onClick={agregarReglaComisionHandler}
                          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-extrabold text-[#FFCD00] transition hover:bg-slate-800 disabled:opacity-50"
                        >
                          {guardandoReglaComision ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          <span>Agregar Regla</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <span className="text-sm font-bold text-slate-900">
                  Cliente Activo
                </span>
                <ActiveSwitch
                  checked={formCli.activo}
                  onChange={(val) => setFormCli({ ...formCli, activo: val })}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={guardandoGlobal}
                  onClick={() => setModalCliAbierto(false)}
                  className="min-h-[48px] rounded-xl border-2 border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoGlobal}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border-b-4 border-red-950 bg-gradient-to-b from-[#C8102E] to-[#9E0B22] px-6 text-sm font-extrabold text-white shadow-sm active:translate-y-[2px] active:border-b-2 disabled:opacity-60"
                >
                  {guardandoGlobal && (
                    <Loader2 className="h-4 w-4 animate-spin text-[#FFCD00]" />
                  )}
                  <span>Guardar Cliente SAC</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL 5: ZONAS DE MERCADO SAC
         ==================================================================== */}
      {modalZonasAbierto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-t-2xl border-2 border-slate-300 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex h-1.5 w-full">
              <div className="w-2/3 bg-[#C8102E]" />
              <div className="w-1/3 bg-[#FFCD00]" />
            </div>

            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <span className="font-mono text-[11px] font-bold uppercase text-[#C8102E]">
                  RUTAS Y MERCADOS BOLIVIA
                </span>
                <h2 className="text-lg font-extrabold text-slate-900">
                  Zonas de Mercado SAC
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalZonasAbierto(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[82vh] space-y-4 overflow-y-auto p-5">
              <form
                onSubmit={guardarZonaSubmit}
                className="space-y-3 rounded-xl border-2 border-slate-200 bg-slate-50 p-3.5"
              >
                <div className="font-mono text-xs font-extrabold uppercase text-slate-700">
                  {zonaEditandoId
                    ? 'Editando Zona de Mercado'
                    : 'Nueva Zona de Mercado'}
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={formZona.nombre_zona}
                    onChange={(e) =>
                      setFormZona({ ...formZona, nombre_zona: e.target.value })
                    }
                    placeholder="Nombre Zona / Mercado"
                    className="min-h-[46px] rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-semibold text-slate-900 focus:border-[#C8102E] focus:outline-none sm:col-span-2"
                  />
                  <input
                    type="text"
                    required
                    value={formZona.ciudad}
                    onChange={(e) =>
                      setFormZona({ ...formZona, ciudad: e.target.value })
                    }
                    placeholder="Ciudad (La Paz)"
                    className="min-h-[46px] rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-semibold text-slate-900 focus:border-[#C8102E] focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <ActiveSwitch
                    checked={formZona.activo}
                    onChange={(val) =>
                      setFormZona({ ...formZona, activo: val })
                    }
                  />
                  <div className="flex gap-2">
                    {zonaEditandoId && (
                      <button
                        type="button"
                        onClick={() => {
                          setZonaEditandoId(null);
                          setFormZona({
                            nombre_zona: '',
                            ciudad: 'La Paz',
                            activo: true,
                          });
                        }}
                        className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
                      >
                        Cancelar
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={guardandoGlobal}
                      className="min-h-[42px] rounded-xl bg-slate-900 px-4 text-xs font-extrabold text-[#FFCD00] hover:bg-slate-800 disabled:opacity-60"
                    >
                      {zonaEditandoId ? 'Actualizar Zona' : 'Agregar Zona'}
                    </button>
                  </div>
                </div>
              </form>

              <div className="space-y-2">
                {zonas.map((z) => (
                  <div
                    key={z.id_zona}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {z.nombre_zona}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {z.ciudad} •{' '}
                        <span
                          className={
                            z.activo
                              ? 'font-bold text-emerald-700'
                              : 'text-slate-400'
                          }
                        >
                          {z.activo ? 'ACTIVA' : 'INACTIVA'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setZonaEditandoId(z.id_zona);
                        setFormZona({
                          nombre_zona: z.nombre_zona,
                          ciudad: z.ciudad,
                          activo: z.activo,
                        });
                      }}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:border-[#C8102E] hover:text-[#C8102E]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Editar</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL 6: HISTORIAL DE PRECIOS DEL PRODUCTO
         ==================================================================== */}
      {prodHistorial && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-xs sm:p-4"
        >
          <div className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b-2 border-[#FFCD00] bg-[#0F172A] px-5 py-4 text-white">
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#FFCD00]">
                  HISTORIAL DE PRECIOS · {prodHistorial.codigo_sku}
                </p>
                <h3 className="truncate text-base font-extrabold">
                  {prodHistorial.nombre_producto}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setProdHistorial(null)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-slate-200 hover:bg-white/20"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-xs">
              <span className="font-semibold text-slate-600">
                Precio vigente actual en catálogo:
              </span>
              <span className="rounded-lg bg-[#FFCD00] px-2.5 py-1 font-mono text-sm font-black text-slate-950">
                Bs. {prodHistorial.precio_kilo_bs.toFixed(2)} / Kg
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
              {cargandoHistorialPrecios ? (
                <div className="flex items-center justify-center gap-2 py-12 text-sm font-bold text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin text-[#C8102E]" />
                  <span>Consultando auditoría histórica de precios...</span>
                </div>
              ) : historialPrecios.length === 0 ? (
                <div className="py-10 text-center text-sm font-semibold text-slate-500">
                  Este producto aún no registra cambios de precio ni ventas con
                  precio ajustado.
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {historialPrecios.map((h) => {
                    const esVentaAdmin =
                      h.tipo_registro === 'VENTA_ADMIN_ESPECIAL';
                    const diff = Number(
                      (h.precio_nuevo_bs - h.precio_anterior_bs).toFixed(2)
                    );
                    const fechaStr = new Date(
                      h.fecha_registro
                    ).toLocaleString('es-BO', {
                      timeZone: 'America/La_Paz',
                      dateStyle: 'short',
                      timeStyle: 'short',
                    });

                    return (
                      <div key={h.id_historial} className="space-y-1 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded px-2 py-0.5 font-mono text-[10px] font-black uppercase ${
                                esVentaAdmin
                                  ? 'border border-amber-300 bg-amber-100 text-amber-950'
                                  : 'border border-sky-300 bg-sky-100 text-sky-950'
                              }`}
                            >
                              {esVentaAdmin
                                ? 'VENTA ADMIN AJUSTADA'
                                : 'CAMBIO CATÁLOGO'}
                            </span>
                            <span className="font-mono text-xs font-semibold text-slate-500">
                              {fechaStr}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 font-mono text-xs font-extrabold tabular-nums">
                            <span className="text-slate-500">
                              Bs. {h.precio_anterior_bs.toFixed(2)}
                            </span>
                            <span className="text-slate-400">→</span>
                            <span className="text-slate-950">
                              Bs. {h.precio_nuevo_bs.toFixed(2)}
                            </span>
                            <span
                              className={
                                diff < 0
                                  ? 'text-emerald-700'
                                  : diff > 0
                                    ? 'text-[#C8102E]'
                                    : 'text-slate-500'
                              }
                            >
                              ({diff >= 0 ? '+' : ''}
                              {diff.toFixed(2)})
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span>
                            Responsable:{' '}
                            <strong className="text-slate-900">
                              {h.usuario_nombre}
                            </strong>
                          </span>
                          {h.cliente_nombre && (
                            <span>
                              Cliente:{' '}
                              <strong className="text-slate-900">
                                {h.codigo_cliente_sac
                                  ? `${h.codigo_cliente_sac} · `
                                  : ''}
                                {h.cliente_nombre}
                              </strong>
                            </span>
                          )}
                          {h.id_pedido && (
                            <span className="font-mono font-bold text-[#C8102E]">
                              {h.nro_nota_venta
                                ? `Nota N° ${String(h.nro_nota_venta).padStart(6, '0')}`
                                : `Pedido #${h.id_pedido}`}
                            </span>
                          )}
                        </div>

                        {h.motivo && (
                          <p className="text-xs italic text-slate-500">
                            {h.motivo}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setProdHistorial(null)}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold text-slate-700 hover:bg-slate-100"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

