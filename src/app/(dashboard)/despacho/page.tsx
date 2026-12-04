import { Suspense } from 'react';
import { BandejaDespachoClient } from '@/components/despacho/BandejaDespachoClient';
import { ModuleLoadingSkeleton } from '@/components/ui/ModuleLoadingSkeleton';
import { requireRolesUsuario } from '@/lib/auth/session';
import {
  buildPerfilDespachadorResumen,
  mapPedidoDespachoRow,
  mapProductosCatalogoPesaje,
  PEDIDO_DESPACHO_SELECT,
  type PedidoDespachoRowRaw,
  type ProductoCatalogoRowRaw,
} from '@/lib/despacho/mappers';
import {
  createSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

async function DespachoContent() {
  const usuario = await requireRolesUsuario(['DESPACHADOR', 'ADMINISTRADOR']);

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv()
    ? createSupabaseAdminClient()
    : supabase;

  const [pedidosRes, productosRes] = await Promise.all([
    dbClient
      .from('pedidos')
      .select(PEDIDO_DESPACHO_SELECT)
      .eq('estado', 'PENDIENTE')
      .order('fecha_preventa', { ascending: true }),
    dbClient
      .from('productos')
      .select(
        'id_producto, codigo_sku, nombre_producto, formato, unidad_medida, peso_unidad_kilos, precio_kilo_bs, stock_fisico_kilos'
      )
      .eq('activo', true)
      .order('nombre_producto', { ascending: true }),
  ]);

  const rawPedidos = (
    (pedidosRes.data ?? []) as unknown as PedidoDespachoRowRaw[]
  );

  const missingSellerIds = Array.from(
    new Set(
      rawPedidos
        .filter((r) => {
          const v = Array.isArray(r.vendedor) ? r.vendedor[0] : r.vendedor;
          return !v && typeof r.id_vendedor === 'number' && r.id_vendedor > 0;
        })
        .map((r) => Number(r.id_vendedor))
    )
  );

  if (missingSellerIds.length > 0) {
    const { data: sellersData } = await dbClient
      .from('usuarios')
      .select('id_usuario, nombre_completo, perfil_vendedor(codigo_vendedor)')
      .in('id_usuario', missingSellerIds);
    const sellerMap = new Map<
      number,
      NonNullable<PedidoDespachoRowRaw['vendedor']>
    >();
    for (const s of (sellersData ?? []) as {
      id_usuario: number;
      nombre_completo: string;
      perfil_vendedor:
        | { codigo_vendedor: string }
        | { codigo_vendedor: string }[]
        | null;
    }[]) {
      sellerMap.set(Number(s.id_usuario), s);
    }
    for (const r of rawPedidos) {
      const v = Array.isArray(r.vendedor) ? r.vendedor[0] : r.vendedor;
      if (!v && r.id_vendedor && sellerMap.has(Number(r.id_vendedor))) {
        r.vendedor = sellerMap.get(Number(r.id_vendedor)) ?? null;
      }
    }
  }

  const pedidosPendientes = rawPedidos.map(mapPedidoDespachoRow);

  const productosCatalogo = mapProductosCatalogoPesaje(
    (productosRes.data ?? []) as unknown as ProductoCatalogoRowRaw[]
  );

  const perfilDespachador = buildPerfilDespachadorResumen(usuario);

  return (
    <div className="space-y-4">
      {(pedidosRes.error || productosRes.error) && (
        <div
          role="alert"
          className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-950"
        >
          No se pudo consultar completamente la bandeja de despacho:{' '}
          {pedidosRes.error?.message || productosRes.error?.message}
        </div>
      )}

      <BandejaDespachoClient
        pedidosPendientes={pedidosPendientes}
        productosCatalogo={productosCatalogo}
        perfilDespachador={perfilDespachador}
      />
    </div>
  );
}

export default function DespachoPage() {
  return (
    <Suspense
      fallback={
        <ModuleLoadingSkeleton modulo="Sincronizando bandeja de despacho con cámara..." />
      }
    >
      <DespachoContent />
    </Suspense>
  );
}
