import { Suspense } from 'react';
import { AlertTriangle } from 'lucide-react';
import { ModuleLoadingSkeleton } from '@/components/ui/ModuleLoadingSkeleton';
import {
  VendedorDashboardClient,
  type DetallePedidoDashboardVendedor,
  type PedidoDashboardVendedor,
} from '@/components/vendedor/VendedorDashboardClient';
import { requireRolesUsuario } from '@/lib/auth/session';
import {
  combinarCategoriasProducto,
  TASA_COMISION_BASE_DEFAULT,
} from '@/lib/comisiones';
import {
  createSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type {
  AlcanceReglaComision,
  EstadoPedidoEnum,
  ReglaComisionCliente,
} from '@/types/database.types';

const TIMEZONE_BOLIVIA = 'America/La_Paz';

interface ClienteRelRaw {
  id_cliente: number;
  codigo_cliente_sac: string;
  nombre_comercial: string;
}

interface ProductoCatRelRaw {
  id_categoria: number;
}

interface ProductoRelRaw {
  id_producto: number;
  codigo_sku: string;
  nombre_producto: string;
  id_categoria: number;
  producto_categorias?: ProductoCatRelRaw[] | null;
}

interface DetalleRelRaw {
  id_detalle: number;
  id_producto: number;
  kilos_estimados: number;
  kilos_reales: number | null;
  es_cortesia: boolean;
  precio_unitario_congelado: number;
  productos: ProductoRelRaw | ProductoRelRaw[] | null;
}

interface PedidoDashboardRaw {
  id_pedido: number;
  nro_nota_venta: number | null;
  estado: EstadoPedidoEnum;
  es_pedido_cortesia_pura: boolean;
  fecha_preventa: string;
  fecha_despacho: string | null;
  id_cliente: number;
  clientes: ClienteRelRaw | ClienteRelRaw[] | null;
  detalle_pedidos: DetalleRelRaw[] | null;
}

interface ReglaComisionRaw {
  id_regla: number;
  id_cliente: number;
  alcance: string;
  id_categoria: number | null;
  id_producto: number | null;
  porcentaje_comision: number;
  motivo: string | null;
  activo: boolean;
  creado_en: string | null;
}

function normalizeRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function toBoliviaDateYmd(isoOrDate: string | Date): string {
  try {
    const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: TIMEZONE_BOLIVIA,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return typeof isoOrDate === 'string' ? isoOrDate.slice(0, 10) : '';
  }
}

function getMondayYmd(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  const day = d.getUTCDay(); // 0=Dom..6=Sab
  const diff = (day + 6) % 7;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

function subtractDaysYmd(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

async function VendedorDashboardContent() {
  const usuario = await requireRolesUsuario(['VENDEDOR', 'ADMINISTRADOR']);

  const hoyYmd = toBoliviaDateYmd(new Date());
  const lunesSemanaYmd = getMondayYmd(hoyYmd);
  const inicioMesYmd = `${hoyYmd.slice(0, 7)}-01`;
  const fechaMinimaYmd =
    lunesSemanaYmd < inicioMesYmd ? lunesSemanaYmd : inicioMesYmd;
  const fechaQueryBufferIso = `${subtractDaysYmd(fechaMinimaYmd, 1)}T00:00:00.000Z`;

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv()
    ? createSupabaseAdminClient()
    : supabase;

  const [pedidosRes, reglasRes] = await Promise.all([
    dbClient
      .from('pedidos')
      .select(
        `
        id_pedido,
        nro_nota_venta,
        estado,
        es_pedido_cortesia_pura,
        fecha_preventa,
        fecha_despacho,
        id_cliente,
        clientes (
          id_cliente,
          codigo_cliente_sac,
          nombre_comercial
        ),
        detalle_pedidos (
          id_detalle,
          id_producto,
          kilos_estimados,
          kilos_reales,
          es_cortesia,
          precio_unitario_congelado,
          productos (
            id_producto,
            codigo_sku,
            nombre_producto,
            id_categoria,
            producto_categorias (
              id_categoria
            )
          )
        )
      `
      )
      .eq('id_vendedor', usuario.id_usuario)
      .gte('fecha_preventa', fechaQueryBufferIso)
      .order('fecha_preventa', { ascending: false }),
    dbClient
      .from('reglas_comision_cliente')
      .select(
        'id_regla, id_cliente, alcance, id_categoria, id_producto, porcentaje_comision, motivo, activo, creado_en'
      )
      .eq('activo', true),
  ]);

  if (pedidosRes.error) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-2xl rounded-2xl border-2 border-red-200 bg-white p-6 text-center shadow-sm"
      >
        <AlertTriangle className="mx-auto h-10 w-10 text-[#C8102E]" />
        <h1 className="mt-2 text-lg font-black text-slate-900">
          Error al cargar resumen del vendedor
        </h1>
        <p className="mt-1 text-sm text-slate-600">{pedidosRes.error.message}</p>
      </div>
    );
  }

  let reglasTablaPendiente = false;
  let reglasComision: ReglaComisionCliente[] = [];

  if (reglasRes.error) {
    const msgLower = (reglasRes.error.message ?? '').toLowerCase();
    if (
      reglasRes.error.code === '42P01' ||
      reglasRes.error.code === 'PGRST205' ||
      msgLower.includes('reglas_comision_cliente')
    ) {
      reglasTablaPendiente = true;
    } else {
      console.warn('[REGLAS COMISION VENDEDOR WARN]:', reglasRes.error.message);
    }
  } else {
    reglasComision = ((reglasRes.data ?? []) as ReglaComisionRaw[]).map(
      (r) => ({
        id_regla: Number(r.id_regla),
        id_cliente: Number(r.id_cliente),
        alcance: (r.alcance === 'PRODUCTO' || r.alcance === 'CATEGORIA'
          ? r.alcance
          : 'TODOS') as AlcanceReglaComision,
        id_categoria: r.id_categoria !== null ? Number(r.id_categoria) : null,
        id_producto: r.id_producto !== null ? Number(r.id_producto) : null,
        porcentaje_comision: Number(r.porcentaje_comision ?? 0),
        motivo: r.motivo ?? null,
        activo: Boolean(r.activo),
        creado_en: r.creado_en ?? null,
      })
    );
  }

  const pedidos: PedidoDashboardVendedor[] = (
    (pedidosRes.data ?? []) as unknown as PedidoDashboardRaw[]
  ).map((row) => {
    const clienteRel = normalizeRelation(row.clientes);
    const detalles: DetallePedidoDashboardVendedor[] = (
      row.detalle_pedidos ?? []
    ).map((det) => {
      const prodRel = normalizeRelation(det.productos);
      return {
        id_detalle: Number(det.id_detalle),
        id_producto: Number(det.id_producto),
        nombre_producto: prodRel?.nombre_producto ?? `Producto #${det.id_producto}`,
        codigo_sku: prodRel?.codigo_sku ?? '',
        categorias_ids: combinarCategoriasProducto(
          prodRel?.id_categoria,
          prodRel?.producto_categorias
        ),
        kilos_estimados: Number(det.kilos_estimados ?? 0),
        kilos_reales:
          det.kilos_reales !== null && det.kilos_reales !== undefined
            ? Number(det.kilos_reales)
            : null,
        es_cortesia: Boolean(det.es_cortesia),
        precio_unitario_congelado: Number(det.precio_unitario_congelado ?? 0),
      };
    });

    return {
      id_pedido: Number(row.id_pedido),
      nro_nota_venta:
        row.nro_nota_venta !== null && row.nro_nota_venta !== undefined
          ? Number(row.nro_nota_venta)
          : null,
      estado: row.estado,
      es_pedido_cortesia_pura: Boolean(row.es_pedido_cortesia_pura),
      fecha_preventa: row.fecha_preventa,
      fecha_despacho: row.fecha_despacho,
      fecha_bolivia_ymd: toBoliviaDateYmd(row.fecha_preventa),
      id_cliente: Number(row.id_cliente),
      cliente_codigo_sac:
        clienteRel?.codigo_cliente_sac ?? `CLI-${row.id_cliente}`,
      cliente_nombre:
        clienteRel?.nombre_comercial ?? `Cliente #${row.id_cliente}`,
      detalles,
    };
  });

  const tasaPerfilRaw = Number(usuario.perfil_vendedor?.porcentaje_comision ?? 0);
  const tasaBaseVendedor =
    Number.isFinite(tasaPerfilRaw) && tasaPerfilRaw > 0
      ? tasaPerfilRaw
      : TASA_COMISION_BASE_DEFAULT;

  const codigoVendedor =
    usuario.perfil_vendedor?.codigo_vendedor ??
    (usuario.rol === 'ADMINISTRADOR'
      ? `ADM-${usuario.id_usuario}`
      : `VND-${usuario.id_usuario}`);

  return (
    <VendedorDashboardClient
      pedidos={pedidos}
      reglasComision={reglasComision}
      tasaBaseVendedor={tasaBaseVendedor}
      codigoVendedor={codigoVendedor}
      nombreVendedor={usuario.nombre_completo}
      hoyYmd={hoyYmd}
      lunesSemanaYmd={lunesSemanaYmd}
      inicioMesYmd={inicioMesYmd}
      reglasTablaPendiente={reglasTablaPendiente}
    />
  );
}

export default function VendedorHomePage() {
  return (
    <Suspense
      fallback={
        <ModuleLoadingSkeleton modulo="Calculando ventas y comisiones del período..." />
      }
    >
      <VendedorDashboardContent />
    </Suspense>
  );
}
