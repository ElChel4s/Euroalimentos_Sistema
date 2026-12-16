import { Suspense } from 'react';
import { AlertTriangle } from 'lucide-react';
import type {
  DetalleRepartoItem,
  PedidoRepartoItem,
} from '@/actions/repartidor.actions';
import {
  RepartidorRutaClient,
  type PerfilRepartidorResumen,
} from '@/components/repartidor/RepartidorRutaClient';
import { ModuleLoadingSkeleton } from '@/components/ui/ModuleLoadingSkeleton';
import { requireRolesUsuario } from '@/lib/auth/session';
import {
  createSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from '@/lib/supabase/admin';
import { completarProductosClientesZonasPedidos } from '@/lib/supabase/pedido-relations';
import { createClient } from '@/lib/supabase/server';
import type {
  EstadoCobro,
  FormatoProductoEnum,
  ModalidadVenta,
  UnidadMedidaEnum,
} from '@/types/database.types';

interface ZonaRelRaw {
  id_zona: number;
  nombre_zona: string;
}

interface ClienteRelRaw {
  id_cliente: number;
  codigo_cliente_sac: string;
  nombre_comercial: string;
  id_zona?: number | null;
  direccion: string | null;
  telefono: string | null;
  localidad: string | null;
  zonas_mercado: ZonaRelRaw | ZonaRelRaw[] | null;
}

interface UsuarioRelRaw {
  id_usuario: number;
  nombre_completo: string;
}

interface ProductoRelRaw {
  id_producto: number;
  codigo_sku: string;
  nombre_producto: string;
  formato: FormatoProductoEnum;
  unidad_medida?: UnidadMedidaEnum | (string & {});
  peso_unidad_kilos?: number;
}

interface DetalleRelRaw {
  id_detalle: number;
  id_producto: number;
  kilos_estimados: number;
  kilos_reales: number | null;
  es_cortesia: boolean;
  precio_unitario_congelado: number;
  subtotal_bs: number | null;
  productos: ProductoRelRaw | ProductoRelRaw[] | null;
}

interface PedidoRepartoRowRaw {
  id_pedido: number;
  nro_nota_venta: number | null;
  nro_documento_sac: number | null;
  id_cliente?: number | null;
  fecha_preventa: string;
  fecha_despacho: string | null;
  fecha_entrega: string | null;
  es_pedido_cortesia_pura: boolean;
  registrado_por_nombre: string | null;
  observacion_preventa: string | null;
  observaciones: string | null;
  id_repartidor: number | null;
  modalidad_venta: ModalidadVenta | null;
  plazo_credito_dias: number | null;
  estado_cobro: EstadoCobro | null;
  monto_cobrado_bs: number | null;
  observacion_entrega: string | null;
  clientes: ClienteRelRaw | ClienteRelRaw[] | null;
  vendedor: UsuarioRelRaw | UsuarioRelRaw[] | null;
  detalle_pedidos: DetalleRelRaw[] | null;
}

function normalizeRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

async function RepartidorContent() {
  const usuario = await requireRolesUsuario(['REPARTIDOR', 'ADMINISTRADOR']);

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv()
    ? createSupabaseAdminClient()
    : supabase;

  const { data, error } = await dbClient
    .from('pedidos')
    .select(
      `
      id_pedido,
      nro_nota_venta,
      nro_documento_sac,
      id_cliente,
      fecha_preventa,
      fecha_despacho,
      fecha_entrega,
      es_pedido_cortesia_pura,
      registrado_por_nombre,
      observacion_preventa,
      observaciones,
      id_repartidor,
      modalidad_venta,
      plazo_credito_dias,
      estado_cobro,
      monto_cobrado_bs,
      observacion_entrega,
      clientes (
        id_cliente,
        codigo_cliente_sac,
        nombre_comercial,
        id_zona,
        direccion,
        telefono,
        localidad,
        zonas_mercado (
          id_zona,
          nombre_zona
        )
      ),
      vendedor:usuarios!pedidos_id_vendedor_fkey (
        id_usuario,
        nombre_completo
      ),
      detalle_pedidos (
        id_detalle,
        id_producto,
        kilos_estimados,
        kilos_reales,
        es_cortesia,
        precio_unitario_congelado,
        subtotal_bs,
        productos (
          id_producto,
          codigo_sku,
          nombre_producto,
          formato,
          unidad_medida,
          peso_unidad_kilos
        )
      )
    `
    )
    .eq('estado', 'DESPACHADO')
    .order('fecha_despacho', { ascending: false, nullsFirst: false })
    .order('id_pedido', { ascending: false })
    .limit(200);

  if (error) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-xl rounded-2xl border-2 border-red-200 bg-white p-6 text-center shadow-sm"
      >
        <AlertTriangle className="mx-auto h-10 w-10 text-[#C8102E]" />
        <h1 className="mt-2 text-lg font-black text-slate-900">
          Error al cargar notas de reparto
        </h1>
        <p className="mt-1 text-sm text-slate-600">{error.message}</p>
      </div>
    );
  }

  const rows = await completarProductosClientesZonasPedidos(
    (data ?? []) as unknown as PedidoRepartoRowRaw[],
    dbClient,
    supabase
  );

  const repartidorIds = Array.from(
    new Set(
      rows
        .map((r) => r.id_repartidor)
        .filter((id): id is number => typeof id === 'number' && id > 0)
    )
  );

  const repartidorNombreMap = new Map<number, string>();
  if (repartidorIds.length > 0) {
    const { data: repsData } = await dbClient
      .from('usuarios')
      .select('id_usuario, nombre_completo')
      .in('id_usuario', repartidorIds);

    for (const r of (repsData ?? []) as {
      id_usuario: number;
      nombre_completo: string;
    }[]) {
      repartidorNombreMap.set(Number(r.id_usuario), r.nombre_completo);
    }
  }

  const pedidosIniciales: PedidoRepartoItem[] = rows.map((row) => {
    const clienteRel = normalizeRelation(row.clientes);
    const zonaRel = normalizeRelation(clienteRel?.zonas_mercado);
    const vendedorRel = normalizeRelation(row.vendedor);

    const detalles: DetalleRepartoItem[] = (row.detalle_pedidos ?? [])
      .map((det) => {
        const prodRel = normalizeRelation(det.productos);
        const kilosReales = Number(
          det.kilos_reales ?? det.kilos_estimados ?? 0
        );
        const esCort = Boolean(det.es_cortesia || row.es_pedido_cortesia_pura);
        const precioUnit = Number(det.precio_unitario_congelado ?? 0);
        const subtotal = esCort
          ? 0
          : det.subtotal_bs !== null && det.subtotal_bs !== undefined
            ? Number(det.subtotal_bs)
            : Number((kilosReales * precioUnit).toFixed(2));

        return {
          id_detalle: det.id_detalle,
          id_producto: det.id_producto,
          codigo_sku: prodRel?.codigo_sku ?? 'SIN-SKU',
          nombre_producto: prodRel?.nombre_producto ?? 'Producto',
          formato: prodRel?.formato ?? 'GRANEL',
          unidad_medida: prodRel?.unidad_medida ?? 'KILO',
          peso_unidad_kilos: Number(prodRel?.peso_unidad_kilos ?? 1),
          kilos_reales: Number(kilosReales.toFixed(3)),
          es_cortesia: esCort,
          precio_unitario_congelado: precioUnit,
          subtotal_bs: subtotal,
        };
      })
      .sort((a, b) => a.id_detalle - b.id_detalle);

    const totalBs = Number(
      detalles.reduce((acc, d) => acc + d.subtotal_bs, 0).toFixed(2)
    );
    const totalKilos = Number(
      detalles.reduce((acc, d) => acc + d.kilos_reales, 0).toFixed(3)
    );

    const estadoCobro: EstadoCobro =
      row.estado_cobro === 'EFECTIVO' ||
      row.estado_cobro === 'QR' ||
      row.estado_cobro === 'POR_COBRAR'
        ? row.estado_cobro
        : 'PENDIENTE';

    return {
      id_pedido: row.id_pedido,
      nro_nota_venta: row.nro_nota_venta,
      nro_documento_sac:
        row.nro_documento_sac !== null && row.nro_documento_sac !== undefined
          ? Number(row.nro_documento_sac)
          : null,
      fecha_preventa: row.fecha_preventa,
      fecha_despacho: row.fecha_despacho,
      fecha_entrega: row.fecha_entrega,
      es_pedido_cortesia_pura: Boolean(row.es_pedido_cortesia_pura),
      registrado_por_nombre: row.registrado_por_nombre ?? null,
      observacion_preventa: row.observacion_preventa ?? null,
      observaciones: row.observaciones ?? null,
      id_repartidor: row.id_repartidor ?? null,
      repartidor_nombre: row.id_repartidor
        ? (repartidorNombreMap.get(row.id_repartidor) ?? null)
        : null,
      modalidad_venta:
        row.modalidad_venta === 'CREDITO' || row.modalidad_venta === 'CONTADO'
          ? row.modalidad_venta
          : null,
      plazo_credito_dias: Number(row.plazo_credito_dias ?? 0),
      estado_cobro: estadoCobro,
      monto_cobrado_bs:
        row.monto_cobrado_bs !== null && row.monto_cobrado_bs !== undefined
          ? Number(row.monto_cobrado_bs)
          : null,
      observacion_entrega: row.observacion_entrega ?? null,
      total_bs: totalBs,
      total_kilos_entregados: totalKilos,
      cliente: {
        id_cliente: clienteRel?.id_cliente ?? 0,
        codigo_cliente_sac: clienteRel?.codigo_cliente_sac ?? 'S/C',
        nombre_comercial: clienteRel?.nombre_comercial ?? 'Cliente sin nombre',
        direccion: clienteRel?.direccion ?? null,
        telefono: clienteRel?.telefono ?? null,
        localidad: clienteRel?.localidad ?? null,
        zona:
          zonaRel?.nombre_zona?.trim() ||
          clienteRel?.localidad?.trim() ||
          'Sin zona',
      },
      vendedor_nombre: vendedorRel?.nombre_completo ?? 'Vendedor',
      detalles,
    };
  });

  const perfilRepartidor: PerfilRepartidorResumen = {
    id_usuario: usuario.id_usuario,
    nombre_completo: usuario.nombre_completo,
    rol: usuario.rol,
    placa_vehiculo: usuario.perfil_repartidor?.placa_vehiculo ?? null,
    zona_ruta_habitual: usuario.perfil_repartidor?.zona_ruta_habitual ?? null,
    puede_editar_monto_cobrado:
      usuario.rol === 'ADMINISTRADOR'
        ? true
        : (usuario.perfil_repartidor?.puede_editar_monto_cobrado ?? true),
  };

  return (
    <RepartidorRutaClient
      pedidosIniciales={pedidosIniciales}
      perfilRepartidor={perfilRepartidor}
    />
  );
}

export default function RepartidorPage() {
  return (
    <Suspense
      fallback={
        <ModuleLoadingSkeleton modulo="Cargando notas despachadas para reparto y cobro..." />
      }
    >
      <RepartidorContent />
    </Suspense>
  );
}
