'use server';

import { revalidatePath } from 'next/cache';
import { getUsuarioConPerfilActivo } from '@/lib/auth/session';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type {
  EstadoCobro,
  FormatoProductoEnum,
  ModalidadVenta,
  UnidadMedidaEnum,
} from '@/types/database.types';

export interface DetalleRepartoItem {
  id_detalle: number;
  id_producto: number;
  codigo_sku: string;
  nombre_producto: string;
  formato: FormatoProductoEnum;
  unidad_medida: UnidadMedidaEnum | (string & {});
  peso_unidad_kilos: number;
  kilos_reales: number;
  es_cortesia: boolean;
  precio_unitario_congelado: number;
  subtotal_bs: number;
}

export interface PedidoRepartoItem {
  id_pedido: number;
  nro_nota_venta: number | null;
  nro_documento_sac: number | null;
  fecha_preventa: string;
  fecha_despacho: string | null;
  fecha_entrega: string | null;
  es_pedido_cortesia_pura: boolean;
  registrado_por_nombre: string | null;
  observacion_preventa: string | null;
  observaciones: string | null;
  id_repartidor: number | null;
  repartidor_nombre: string | null;
  modalidad_venta: ModalidadVenta | null;
  plazo_credito_dias: number;
  estado_cobro: EstadoCobro;
  monto_cobrado_bs: number | null;
  observacion_entrega: string | null;
  total_bs: number;
  total_kilos_entregados: number;
  cliente: {
    id_cliente: number;
    codigo_cliente_sac: string;
    nombre_comercial: string;
    direccion: string | null;
    telefono: string | null;
    localidad: string | null;
    zona: string;
  };
  vendedor_nombre: string;
  detalles: DetalleRepartoItem[];
}

export interface RegistrarEntregaRepartidorInput {
  id_pedido: number;
  modalidad_venta: ModalidadVenta;
  plazo_credito_dias: number;
  estado_cobro: Exclude<EstadoCobro, 'PENDIENTE'>;
  monto_cobrado_bs: number;
  observacion_entrega: string;
}

export interface RegistrarEntregaRepartidorData {
  id_pedido: number;
  id_repartidor: number;
  repartidor_nombre: string;
  modalidad_venta: ModalidadVenta;
  plazo_credito_dias: number;
  estado_cobro: EstadoCobro;
  monto_cobrado_bs: number;
  observacion_entrega: string | null;
  fecha_entrega: string;
}

export type RegistrarEntregaRepartidorResult =
  | { ok: true; data: RegistrarEntregaRepartidorData }
  | { ok: false; error: string };

const ESTADOS_COBRO_PERMITIDOS = new Set<Exclude<EstadoCobro, 'PENDIENTE'>>([
  'EFECTIVO',
  'QR',
  'POR_COBRAR',
]);

/**
 * Registra la entrega en calle y liquidación de cobro por el rol REPARTIDOR
 * sobre una nota ya pesada y despachada (`DESPACHADO`).
 */
export async function registrarEntregaRepartidor(
  input: RegistrarEntregaRepartidorInput
): Promise<RegistrarEntregaRepartidorResult> {
  const usuario = await getUsuarioConPerfilActivo();
  if (
    !usuario ||
    (usuario.rol !== 'REPARTIDOR' && usuario.rol !== 'ADMINISTRADOR')
  ) {
    return {
      ok: false,
      error: 'Solo un usuario REPARTIDOR o ADMINISTRADOR puede registrar cobros en ruta.',
    };
  }

  if (!Number.isInteger(input.id_pedido) || input.id_pedido <= 0) {
    return {
      ok: false,
      error: 'Identificador de pedido inválido.',
    };
  }

  const modalidad: ModalidadVenta =
    input.modalidad_venta === 'CREDITO' ? 'CREDITO' : 'CONTADO';

  const plazoCredito =
    modalidad === 'CREDITO'
      ? Math.trunc(Number(input.plazo_credito_dias ?? 0))
      : 0;

  if (modalidad === 'CREDITO' && (plazoCredito < 1 || plazoCredito > 3)) {
    return {
      ok: false,
      error:
        'Para modalidad CRÉDITO en ruta el plazo permitido es estrictamente de 1, 2 o 3 días.',
    };
  }

  if (!ESTADOS_COBRO_PERMITIDOS.has(input.estado_cobro)) {
    return {
      ok: false,
      error: 'Estado de cobro inválido. Seleccione EFECTIVO, QR o POR COBRAR.',
    };
  }

  const montoRaw = Number(input.monto_cobrado_bs);
  if (!Number.isFinite(montoRaw) || montoRaw < 0) {
    return {
      ok: false,
      error: 'El monto cobrado en Bs. debe ser un valor numérico válido mayor o igual a 0.',
    };
  }
  const montoCobrado = Number(montoRaw.toFixed(2));

  const supabase = await createClient();
  const dbClient = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createSupabaseAdminClient()
    : supabase;

  const { data: pedidoRow, error: pedidoErr } = await dbClient
    .from('pedidos')
    .select('id_pedido, estado')
    .eq('id_pedido', input.id_pedido)
    .maybeSingle<{ id_pedido: number; estado: string }>();

  if (pedidoErr || !pedidoRow) {
    return {
      ok: false,
      error: pedidoErr?.message || 'No se encontró la nota de venta solicitada.',
    };
  }

  if (pedidoRow.estado !== 'DESPACHADO') {
    return {
      ok: false,
      error: `Solo se pueden registrar entregas sobre pedidos DESPACHADO (estado actual: ${pedidoRow.estado}).`,
    };
  }

  const observacionEntrega = input.observacion_entrega.trim() || null;
  const fechaEntrega = new Date().toISOString();

  const { error: updateErr } = await dbClient
    .from('pedidos')
    .update({
      id_repartidor: usuario.id_usuario,
      modalidad_venta: modalidad,
      plazo_credito_dias: plazoCredito,
      estado_cobro: input.estado_cobro,
      monto_cobrado_bs: montoCobrado,
      observacion_entrega: observacionEntrega,
      fecha_entrega: fechaEntrega,
      tipo_venta: modalidad,
      plazo_dias: plazoCredito,
    })
    .eq('id_pedido', input.id_pedido);

  if (updateErr) {
    return {
      ok: false,
      error:
        updateErr.message ||
        'No se pudo registrar la entrega y cobro en la base de datos.',
    };
  }

  revalidatePath('/repartidor');
  revalidatePath('/admin/historial');
  revalidatePath('/admin/reportes');
  revalidatePath('/vendedor/mis-pedidos');

  return {
    ok: true,
    data: {
      id_pedido: input.id_pedido,
      id_repartidor: usuario.id_usuario,
      repartidor_nombre: usuario.nombre_completo,
      modalidad_venta: modalidad,
      plazo_credito_dias: plazoCredito,
      estado_cobro: input.estado_cobro,
      monto_cobrado_bs: montoCobrado,
      observacion_entrega: observacionEntrega,
      fecha_entrega: fechaEntrega,
    },
  };
}
