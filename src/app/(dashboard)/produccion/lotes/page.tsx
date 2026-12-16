import { Suspense } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  IngresoLotesClient,
  type PerfilProduccionResumen,
  type ProductoProduccionItem,
} from '@/components/produccion/IngresoLotesClient';
import { ModuleLoadingSkeleton } from '@/components/ui/ModuleLoadingSkeleton';
import { requireRolesUsuario } from '@/lib/auth/session';
import {
  createSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type { FormatoProductoEnum, UnidadMedidaEnum } from '@/types/database.types';

interface ProductoQueryRow {
  id_producto: number;
  codigo_sku: string;
  nombre_producto: string;
  formato: FormatoProductoEnum;
  unidad_medida: UnidadMedidaEnum | (string & {}) | null;
  peso_unidad_kilos: number | null;
  stock_fisico_kilos: number;
  stock_comprometido_kilos: number;
  stock_disponible_kilos: number | null;
}

function obtenerFechaYCodigoInicialBolivia(): {
  fechaHoyBolivia: string;
  codigoLoteInicial: string;
} {
  const ahora = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(ahora);

  const getPart = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? '00';

  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  const hour = getPart('hour');
  const minute = getPart('minute');

  return {
    fechaHoyBolivia: `${year}-${month}-${day}`,
    codigoLoteInicial: `LOT-${year}${month}${day}-${hour}${minute}`,
  };
}

async function ProduccionLotesContent() {
  const usuario = await requireRolesUsuario(['PRODUCCION', 'ADMINISTRADOR']);

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv()
    ? createSupabaseAdminClient()
    : supabase;

  const [productosRes, pedidosPendientesRes] = await Promise.all([
    dbClient
      .from('productos')
      .select(
        'id_producto, codigo_sku, nombre_producto, formato, unidad_medida, peso_unidad_kilos, stock_fisico_kilos, stock_comprometido_kilos, stock_disponible_kilos'
      )
      .eq('activo', true)
      .order('stock_disponible_kilos', { ascending: true })
      .order('nombre_producto', { ascending: true }),
    dbClient
      .from('pedidos')
      .select('id_pedido, detalle_pedidos(id_producto, kilos_estimados)')
      .eq('estado', 'PENDIENTE'),
  ]);

  const { data, error } = productosRes;

  if (error) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-2xl rounded-2xl border-2 border-red-200 bg-white p-6 text-center shadow-sm"
      >
        <AlertTriangle className="mx-auto h-10 w-10 text-[#C8102E]" />
        <h1 className="mt-2 text-lg font-black text-slate-900">
          Error al cargar productos de planta
        </h1>
        <p className="mt-1 text-sm text-slate-600">{error.message}</p>
      </div>
    );
  }

  // Comprometido real: únicamente la suma de kilos_estimados de pedidos actualmente PENDIENTE
  const comprometidoPorProducto = new Map<number, number>();
  const tienePedidosPendientesOk = !pedidosPendientesRes.error;
  if (tienePedidosPendientesOk) {
    for (const ped of (pedidosPendientesRes.data ?? []) as {
      id_pedido: number;
      detalle_pedidos:
        | { id_producto: number; kilos_estimados: number }[]
        | null;
    }[]) {
      for (const det of ped.detalle_pedidos ?? []) {
        const idProd = Number(det.id_producto);
        const kilosEst = Number(det.kilos_estimados ?? 0);
        if (idProd > 0 && Number.isFinite(kilosEst) && kilosEst > 0) {
          comprometidoPorProducto.set(
            idProd,
            Number(
              ((comprometidoPorProducto.get(idProd) ?? 0) + kilosEst).toFixed(3)
            )
          );
        }
      }
    }
  }

  const rows = (data ?? []) as ProductoQueryRow[];
  const productos: ProductoProduccionItem[] = rows.map((row) => {
    const stockFisico = Number(row.stock_fisico_kilos ?? 0);
    const stockComprometido = tienePedidosPendientesOk
      ? Number((comprometidoPorProducto.get(row.id_producto) ?? 0).toFixed(3))
      : Number(row.stock_comprometido_kilos ?? 0);
    const stockDisponible = Number(
      (stockFisico - stockComprometido).toFixed(3)
    );

    return {
      id_producto: row.id_producto,
      codigo_sku: row.codigo_sku,
      nombre_producto: row.nombre_producto,
      formato: row.formato,
      unidad_medida: row.unidad_medida ?? 'KILO',
      peso_unidad_kilos: Number(row.peso_unidad_kilos ?? 1),
      stock_fisico_kilos: stockFisico,
      stock_comprometido_kilos: stockComprometido,
      stock_disponible_kilos: stockDisponible,
    };
  });

  const perfilProduccion: PerfilProduccionResumen = {
    turno_planta: usuario.perfil_produccion?.turno_planta ?? 'MAÑANA',
    responsable_camara_frio:
      usuario.perfil_produccion?.responsable_camara_frio ?? true,
    tolerancia_merma_max_pct: Number(
      usuario.perfil_produccion?.tolerancia_merma_max_pct ?? 5.0
    ),
  };

  const { fechaHoyBolivia, codigoLoteInicial } =
    obtenerFechaYCodigoInicialBolivia();

  return (
    <IngresoLotesClient
      productos={productos}
      perfilProduccion={perfilProduccion}
      fechaHoyBolivia={fechaHoyBolivia}
      codigoLoteInicial={codigoLoteInicial}
    />
  );
}

export default function ProduccionLotesPage() {
  return (
    <Suspense
      fallback={
        <ModuleLoadingSkeleton modulo="Cargando monitor de producción..." />
      }
    >
      <ProduccionLotesContent />
    </Suspense>
  );
}
