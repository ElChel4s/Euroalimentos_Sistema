'use server';

import { revalidatePath } from 'next/cache';
import { getUsuarioConPerfilActivo } from '@/lib/auth/session';
import {
  createSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type {
  FormatoProductoEnum,
  TipoVenta,
  UnidadMedidaEnum,
} from '@/types/database.types';

/**
 * Ítem de catálogo seguro para el rol VENDEDOR.
 * Por regla de negocio RF-05 nunca expone `stock_fisico_kilos`
/**
 * Producto visible para Preventa Móvil con stock disponible en tiempo real.
 * Si stock <= 0 se alerta visualmente en rojo sin bloquear el registro del pedido.
 */
export interface ProductoPreventaItem {
  id_producto: number;
  codigo_sku: string;
  id_categoria: number;
  nombre_producto: string;
  formato: FormatoProductoEnum;
  unidad_medida?: UnidadMedidaEnum | (string & {});
  peso_unidad_kilos?: number;
  stock_minimo_alerta?: number;
  stock_disponible_kilos: number;
  precio_kilo_bs: number;
  requiere_produccion: boolean;
  categorias_producto?: { nombre_categoria: string };
}

export interface ZonaPreventaItem {
  id_zona: number;
  nombre_zona: string;
}

export interface CategoriaPreventaItem {
  id_categoria: number;
  nombre_categoria: string;
}

export interface ClientePreventaItem {
  id_cliente: number;
  codigo_cliente_sac: string;
  nombre_comercial: string;
  razon_social?: string | null;
  id_zona: number;
  zona: string;
  nit_ci: string | null;
  telefono: string | null;
  direccion?: string | null;
  localidad?: string | null;
  forma_pago_habitual?: TipoVenta;
  plazo_dias?: number;
  limite_credito_bs?: number;
  regla_cortesia_habitual?: string | null;
  observaciones?: string | null;
  zonas_mercado?: { id_zona: number; nombre_zona: string } | null;
}

export interface RegistrarPreventaItemInput {
  id_producto: number;
  kilos_estimados: number;
  precio_unitario_custom?: number;
}

export interface RegistrarPreventaInput {
  id_cliente: number;
  observaciones: string;
  observacion_preventa?: string;
  registrado_por_nombre?: string;
  usar_tarifa_especial?: boolean;
  items: RegistrarPreventaItemInput[];
  tipo_venta?: TipoVenta;
  plazo_dias?: number;
}

export type RegistrarPreventaResult =
  | { ok: true; id_pedido: number }
  | { ok: false; error: string };

export interface CrearClienteRapidoInput {
  nombre_comercial: string;
  razon_social?: string;
  id_zona?: number | null;
  nueva_zona_nombre?: string;
  nit_ci?: string;
  telefono?: string;
  direccion?: string;
  localidad?: string;
  forma_pago_habitual?: TipoVenta;
  plazo_dias?: number;
  limite_credito_bs?: number;
  regla_cortesia_habitual?: string;
  observaciones?: string;
  codigo_cliente_sac?: string;
}

export type CrearClienteRapidoResult =
  | {
      ok: true;
      cliente: ClientePreventaItem;
      zonaCreada?: ZonaPreventaItem;
    }
  | { ok: false; error: string };

interface ZonaRelationRaw {
  id_zona: number;
  nombre_zona: string;
}

interface ClienteInsertRowRaw {
  id_cliente: number;
  codigo_cliente_sac: string;
  nombre_comercial: string;
  razon_social: string | null;
  id_zona: number;
  nit_ci: string | null;
  telefono: string | null;
  direccion: string | null;
  localidad: string | null;
  forma_pago_habitual: TipoVenta;
  plazo_dias: number;
  limite_credito_bs: number;
  regla_cortesia_habitual: string | null;
  observaciones: string | null;
  zonas_mercado: ZonaRelationRaw | ZonaRelationRaw[] | null;
}

function normalizeZonaRelation(
  value: ZonaRelationRaw | ZonaRelationRaw[] | null | undefined
): ZonaRelationRaw | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/**
 * Obtiene el mapa de precios especiales configurados para un cliente (`id_producto -> precio_especial`).
 */
export async function obtenerPreciosEspecialesClientePreventaAction(
  idCliente: number
): Promise<
  { ok: true; precios: Record<number, number> } | { ok: false; error: string }
> {
  const usuario = await getUsuarioConPerfilActivo();
  if (
    !usuario ||
    (usuario.rol !== 'VENDEDOR' && usuario.rol !== 'ADMINISTRADOR')
  ) {
    return {
      ok: false,
      error: 'Sesión no autorizada para consultar tarifas del cliente.',
    };
  }

  if (!Number.isInteger(idCliente) || idCliente <= 0) {
    return { ok: true, precios: {} };
  }

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv()
    ? createSupabaseAdminClient()
    : supabase;

  const { data, error } = await dbClient
    .from('precios_especiales_cliente')
    .select('id_producto, precio_especial')
    .eq('id_cliente', idCliente);

  if (error) {
    const code = (error as { code?: string }).code;
    if (
      code === '42P01' ||
      error.message.includes('precios_especiales_cliente')
    ) {
      return { ok: true, precios: {} };
    }
    return { ok: false, error: error.message };
  }

  const precios: Record<number, number> = {};
  for (const row of (data ?? []) as {
    id_producto: number;
    precio_especial: number;
  }[]) {
    const idProd = Number(row.id_producto);
    const val = Number(row.precio_especial);
    if (idProd > 0 && Number.isFinite(val) && val >= 0) {
      precios[idProd] = Number(val.toFixed(2));
    }
  }

  return { ok: true, precios };
}

/**
 * Registra una preventa de forma transaccional en PostgreSQL mediante `rpc_registrar_preventa`,
 * congelando precios unitarios y reservando `stock_comprometido_kilos`.
 */
export async function registrarPreventaAction(
  input: RegistrarPreventaInput
): Promise<RegistrarPreventaResult> {
  const usuario = await getUsuarioConPerfilActivo();
  if (
    !usuario ||
    (usuario.rol !== 'VENDEDOR' && usuario.rol !== 'ADMINISTRADOR')
  ) {
    return {
      ok: false,
      error: 'Sesión no autorizada para registrar preventas.',
    };
  }

  if (!Number.isInteger(input.id_cliente) || input.id_cliente <= 0) {
    return {
      ok: false,
      error: 'Seleccione un cliente válido antes de confirmar la preventa.',
    };
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return {
      ok: false,
      error: 'Debe agregar al menos un producto con kilos estimados.',
    };
  }

  const itemsInvalidos = input.items.some(
    (item) =>
      !Number.isInteger(item.id_producto) ||
      item.id_producto <= 0 ||
      typeof item.kilos_estimados !== 'number' ||
      !Number.isFinite(item.kilos_estimados) ||
      item.kilos_estimados <= 0
  );

  if (itemsInvalidos) {
    return {
      ok: false,
      error:
        'Todos los productos deben tener una cantidad positiva mayor a 0 kg.',
    };
  }

  const itemsNormalizados = input.items.map((item) => ({
    id_producto: item.id_producto,
    kilos_estimados: Number(item.kilos_estimados.toFixed(3)),
  }));

  if (itemsNormalizados.some((item) => item.kilos_estimados <= 0)) {
    return {
      ok: false,
      error: 'Cada ítem debe tener un peso estimado mayor a 0.000 kg.',
    };
  }

  const registradoPorNombre = (input.registrado_por_nombre ?? '').trim();
  if (usuario.es_cuenta_compartida && !registradoPorNombre) {
    return {
      ok: false,
      error:
        'Esta cuenta es compartida: debes indicar el nombre de quien registra el pedido.',
    };
  }

  const observacionPreventa =
    (input.observacion_preventa ?? input.observaciones ?? '').trim() || null;

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv()
    ? createSupabaseAdminClient()
    : supabase;

  const aplicarTarifaEspecial = Boolean(input.usar_tarifa_especial);

  // Consultar tarifas especiales solo si el pedido confirmó usar tarifa especial
  const preciosEspecialesMap = new Map<number, number>();
  const productIds = Array.from(
    new Set(itemsNormalizados.map((item) => item.id_producto))
  );
  if (aplicarTarifaEspecial && productIds.length > 0) {
    const { data: especialesData, error: especialesErr } = await dbClient
      .from('precios_especiales_cliente')
      .select('id_producto, precio_especial')
      .eq('id_cliente', input.id_cliente)
      .in('id_producto', productIds);

    if (!especialesErr && Array.isArray(especialesData)) {
      for (const row of especialesData as {
        id_producto: number;
        precio_especial: number;
      }[]) {
        const val = Number(row.precio_especial);
        if (Number.isFinite(val) && val >= 0) {
          preciosEspecialesMap.set(
            Number(row.id_producto),
            Number(val.toFixed(2))
          );
        }
      }
    }
  }

  const { data, error } = await supabase.rpc('rpc_registrar_preventa', {
    p_id_cliente: input.id_cliente,
    p_id_vendedor: usuario.id_usuario,
    p_observaciones: observacionPreventa,
    p_items: itemsNormalizados,
    p_tipo_venta: 'CONTADO',
    p_plazo_dias: 0,
  });

  if (error) {
    console.error('[PREVENTA RPC ERROR]:', error.message, {
      code: error.code,
      details: error.details,
      hint: error.hint,
    });
    return {
      ok: false,
      error:
        error.message ||
        'No se pudo registrar la preventa en la base de datos.',
    };
  }

  const rawData = data as unknown;
  const idPedido =
    typeof rawData === 'number'
      ? rawData
      : typeof rawData === 'object' &&
          rawData !== null &&
          'id_pedido' in rawData
        ? Number((rawData as { id_pedido: unknown }).id_pedido)
        : Number(rawData ?? 0);

  if (Number.isFinite(idPedido) && idPedido > 0) {
    const camposPreventa: Record<string, string | null> = {
      observacion_preventa: observacionPreventa,
    };
    if (registradoPorNombre) {
      camposPreventa.registrado_por_nombre = registradoPorNombre;
    }

    const { error: updateExtraError } = await dbClient
      .from('pedidos')
      .update(camposPreventa)
      .eq('id_pedido', idPedido);

    if (updateExtraError) {
      console.error(
        '[PREVENTA EXTRA FIELDS WARN]:',
        updateExtraError.message
      );
    }

    // Congelar precio especial de cliente o precio manual editado por ADMINISTRADOR
    const esAdmin = usuario.rol === 'ADMINISTRADOR';
    const overrides: { id_producto: number; precio: number }[] = [];

    for (const item of input.items) {
      if (
        esAdmin &&
        typeof item.precio_unitario_custom === 'number' &&
        Number.isFinite(item.precio_unitario_custom) &&
        item.precio_unitario_custom >= 0
      ) {
        overrides.push({
          id_producto: item.id_producto,
          precio: Number(item.precio_unitario_custom.toFixed(2)),
        });
      } else if (
        aplicarTarifaEspecial &&
        preciosEspecialesMap.has(item.id_producto)
      ) {
        overrides.push({
          id_producto: item.id_producto,
          precio: preciosEspecialesMap.get(item.id_producto)!,
        });
      }
    }

    if (overrides.length > 0) {
      await Promise.all(
        overrides.map((ov) =>
          dbClient
            .from('detalle_pedidos')
            .update({ precio_unitario_congelado: ov.precio })
            .eq('id_pedido', idPedido)
            .eq('id_producto', ov.id_producto)
        )
      );
    }
  }

  revalidatePath('/vendedor/nueva-venta');
  revalidatePath('/vendedor/mis-pedidos');
  revalidatePath('/despacho');
  revalidatePath('/admin/historial');

  return {
    ok: true,
    id_pedido: Number.isFinite(idPedido) ? idPedido : 0,
  };
}

/**
 * Registra rápidamente un cliente nuevo desde la ruta de preventa móvil (CU-V01).
 */
export async function crearClienteRapidoAction(
  input: CrearClienteRapidoInput
): Promise<CrearClienteRapidoResult> {
  const usuario = await getUsuarioConPerfilActivo();
  if (
    !usuario ||
    (usuario.rol !== 'VENDEDOR' && usuario.rol !== 'ADMINISTRADOR')
  ) {
    return {
      ok: false,
      error: 'Sesión no autorizada para crear clientes.',
    };
  }

  const nombreComercial = input.nombre_comercial.trim();
  if (!nombreComercial) {
    return {
      ok: false,
      error: 'El nombre comercial del cliente es obligatorio.',
    };
  }

  const supabase = await createClient();

  let idZonaFinal: number | null =
    typeof input.id_zona === 'number' &&
    Number.isInteger(input.id_zona) &&
    input.id_zona > 0
      ? input.id_zona
      : null;
  let zonaCreada: ZonaPreventaItem | undefined;
  const nuevaZonaTexto = input.nueva_zona_nombre?.trim() ?? '';

  if (!idZonaFinal && nuevaZonaTexto) {
    const { data: zonaExistente } = await supabase
      .from('zonas_mercado')
      .select('id_zona, nombre_zona')
      .ilike('nombre_zona', nuevaZonaTexto)
      .maybeSingle<ZonaRelationRaw>();

    if (zonaExistente) {
      idZonaFinal = zonaExistente.id_zona;
    } else {
      const { data: zonaNueva, error: zonaError } = await supabase
        .from('zonas_mercado')
        .insert({
          nombre_zona: nuevaZonaTexto,
          activo: true,
        })
        .select('id_zona, nombre_zona')
        .maybeSingle<ZonaRelationRaw>();

      if (zonaError || !zonaNueva) {
        return {
          ok: false,
          error:
            zonaError?.message ||
            'No se pudo registrar la nueva zona de mercado.',
        };
      }

      idZonaFinal = zonaNueva.id_zona;
      zonaCreada = {
        id_zona: zonaNueva.id_zona,
        nombre_zona: zonaNueva.nombre_zona,
      };
    }
  }

  if (!idZonaFinal) {
    return {
      ok: false,
      error: 'Debe seleccionar o escribir una zona de mercado.',
    };
  }

  const codigoClienteSac =
    input.codigo_cliente_sac?.trim().toUpperCase() ||
    `CLI-${Date.now().toString().slice(-6)}`;

  const formaPagoRapida: TipoVenta =
    input.forma_pago_habitual === 'CREDITO' ? 'CREDITO' : 'CONTADO';
  const plazoRapido =
    formaPagoRapida === 'CREDITO'
      ? Math.max(0, Math.trunc(Number(input.plazo_dias ?? 0)))
      : 0;
  const limiteCreditoRapido =
    formaPagoRapida === 'CREDITO'
      ? Math.max(0, Number(Number(input.limite_credito_bs ?? 0).toFixed(2)))
      : 0;

  const { data, error } = await supabase
    .from('clientes')
    .insert({
      nombre_comercial: nombreComercial,
      razon_social: input.razon_social?.trim() || nombreComercial,
      id_zona: idZonaFinal,
      nit_ci: input.nit_ci?.trim() || null,
      telefono: input.telefono?.trim() || null,
      direccion: input.direccion?.trim() || null,
      localidad: input.localidad?.trim() || null,
      forma_pago_habitual: formaPagoRapida,
      plazo_dias: plazoRapido,
      limite_credito_bs: limiteCreditoRapido,
      regla_cortesia_habitual: input.regla_cortesia_habitual?.trim() || null,
      observaciones: input.observaciones?.trim() || null,
      codigo_cliente_sac: codigoClienteSac,
      activo: true,
    })
    .select(
      'id_cliente, codigo_cliente_sac, nombre_comercial, razon_social, id_zona, nit_ci, telefono, direccion, localidad, forma_pago_habitual, plazo_dias, limite_credito_bs, regla_cortesia_habitual, observaciones, zonas_mercado(id_zona, nombre_zona)'
    )
    .single<ClienteInsertRowRaw>();

  if (error || !data) {
    console.error('[CREAR CLIENTE RAPIDO ERROR]:', error?.message, {
      code: error?.code,
      details: error?.details,
    });
    return {
      ok: false,
      error:
        error?.message || 'No se pudo registrar el cliente. Intente nuevamente.',
    };
  }

  const zonaRelacion = normalizeZonaRelation(data.zonas_mercado);

  revalidatePath('/vendedor/nueva-venta');

  return {
    ok: true,
    zonaCreada,
    cliente: {
      id_cliente: data.id_cliente,
      codigo_cliente_sac: data.codigo_cliente_sac,
      nombre_comercial: data.nombre_comercial,
      razon_social: data.razon_social,
      id_zona: data.id_zona,
      zona: zonaRelacion?.nombre_zona ?? (nuevaZonaTexto || 'Sin zona'),
      nit_ci: data.nit_ci,
      telefono: data.telefono,
      direccion: data.direccion,
      localidad: data.localidad,
      forma_pago_habitual: data.forma_pago_habitual ?? 'CONTADO',
      plazo_dias: Number(data.plazo_dias ?? 0),
      limite_credito_bs: Number(data.limite_credito_bs ?? 0),
      regla_cortesia_habitual: data.regla_cortesia_habitual,
      observaciones: data.observaciones,
      zonas_mercado: zonaRelacion,
    },
  };
}
