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
  categorias_ids?: number[];
  categorias_nombres?: string[];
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
}

export interface RegistrarPreventaInput {
  id_cliente: number;
  observaciones: string;
  observacion_preventa?: string;
  registrado_por_nombre?: string;
  items: RegistrarPreventaItemInput[];
  tipo_venta?: TipoVenta;
  plazo_dias?: number;
}

export interface RegistrarPedidoAdminItemInput {
  id_producto: number;
  kilos_estimados: number;
  precio_unitario_bs?: number;
}

export interface RegistrarPedidoAdminInput {
  id_cliente: number;
  tipo_venta: TipoVenta;
  plazo_dias: number;
  observaciones: string;
  items: RegistrarPedidoAdminItemInput[];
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
 * Registra una preventa de forma transaccional en PostgreSQL mediante `rpc_registrar_preventa`,
 * congelando precios de catálogo y reservando `stock_comprometido_kilos`.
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
  if (usuario.es_cuenta_compartida) {
    const palabrasNombre = registradoPorNombre.split(/\s+/).filter(Boolean);
    if (palabrasNombre.length < 2) {
      return {
        ok: false,
        error: 'Ingresa nombre y apellido completos (mínimo 2 palabras)',
      };
    }
  }

  const observacionPreventa =
    (input.observacion_preventa ?? input.observaciones ?? '').trim() || null;

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv()
    ? createSupabaseAdminClient()
    : supabase;

  const productIds = Array.from(
    new Set(itemsNormalizados.map((item) => item.id_producto))
  );
  const precioListaMap = new Map<number, number>();
  const productosActivosSet = new Set<number>();
  if (productIds.length > 0) {
    const { data: prodsData, error: prodsError } = await dbClient
      .from('productos')
      .select('id_producto, precio_kilo_bs, activo')
      .in('id_producto', productIds);
    if (prodsError) {
      return {
        ok: false,
        error:
          prodsError.message ||
          'No se pudo validar el catálogo de productos antes de guardar.',
      };
    }
    for (const row of (prodsData ?? []) as {
      id_producto: number;
      precio_kilo_bs: number;
      activo?: boolean;
    }[]) {
      const idProd = Number(row.id_producto);
      precioListaMap.set(idProd, Number(Number(row.precio_kilo_bs ?? 0).toFixed(2)));
      if (row.activo !== false) {
        productosActivosSet.add(idProd);
      }
    }
    if (productIds.some((id) => !productosActivosSet.has(id))) {
      return {
        ok: false,
        error:
          'Uno o más productos del carrito no existen o ya no están activos en el catálogo. Recarga la página e intenta nuevamente.',
      };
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
    const camposPreventa: Record<string, string | number | null> = {
      id_vendedor: usuario.id_usuario,
      observacion_preventa: observacionPreventa,
    };
    if (usuario.es_cuenta_compartida && registradoPorNombre) {
      camposPreventa.registrado_por_nombre = registradoPorNombre;
    } else if (registradoPorNombre) {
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

    if (precioListaMap.size > 0) {
      await Promise.all(
        Array.from(precioListaMap.entries()).map(([idProd, precioLista]) =>
          dbClient
            .from('detalle_pedidos')
            .update({ precio_lista_bs: precioLista })
            .eq('id_pedido', idPedido)
            .eq('id_producto', idProd)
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
 * Registra un pedido desde Administración (`/admin/nueva-venta`), permitiendo ajustar precios unitarios
 * por producto en el resumen y auditando diferencias en `public.historial_precios_producto`.
 */
export async function registrarPedidoAdminAction(
  input: RegistrarPedidoAdminInput
): Promise<RegistrarPreventaResult> {
  const usuario = await getUsuarioConPerfilActivo();
  if (!usuario || usuario.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error:
        'Acceso denegado: solo un usuario ADMINISTRADOR puede registrar pedidos desde Administración.',
    };
  }

  if (!Number.isInteger(input.id_cliente) || input.id_cliente <= 0) {
    return {
      ok: false,
      error: 'Seleccione un cliente válido antes de confirmar el pedido.',
    };
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return {
      ok: false,
      error: 'Debe agregar al menos un producto con kilos estimados.',
    };
  }

  for (const item of input.items) {
    if (
      !Number.isInteger(item.id_producto) ||
      item.id_producto <= 0 ||
      typeof item.kilos_estimados !== 'number' ||
      !Number.isFinite(item.kilos_estimados) ||
      item.kilos_estimados <= 0
    ) {
      return {
        ok: false,
        error:
          'Todos los productos deben tener una cantidad positiva mayor a 0 kg.',
      };
    }
    if (
      item.precio_unitario_bs !== undefined &&
      (typeof item.precio_unitario_bs !== 'number' ||
        !Number.isFinite(item.precio_unitario_bs) ||
        item.precio_unitario_bs < 0)
    ) {
      return {
        ok: false,
        error: 'Uno de los precios editados no es un monto válido en Bs.',
      };
    }
  }

  const itemsNormalizados = input.items.map((item) => ({
    id_producto: item.id_producto,
    kilos_estimados: Number(item.kilos_estimados.toFixed(3)),
  }));

  const tipoVenta: TipoVenta =
    input.tipo_venta === 'CREDITO' ? 'CREDITO' : 'CONTADO';
  const plazoDias =
    tipoVenta === 'CREDITO'
      ? Math.max(1, Math.trunc(Number(input.plazo_dias || 1)))
      : 0;
  const obsLimpia = (input.observaciones ?? '').trim() || null;

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv()
    ? createSupabaseAdminClient()
    : supabase;

  const productIds = Array.from(
    new Set(itemsNormalizados.map((item) => item.id_producto))
  );
  const precioListaMap = new Map<number, number>();

  const { data: prodsData, error: prodsError } = await dbClient
    .from('productos')
    .select('id_producto, precio_kilo_bs, activo')
    .in('id_producto', productIds);

  if (prodsError) {
    return {
      ok: false,
      error: prodsError.message || 'No se pudo consultar el catálogo vigente.',
    };
  }

  const productosActivosAdminSet = new Set<number>();
  for (const row of (prodsData ?? []) as {
    id_producto: number;
    precio_kilo_bs: number;
    activo?: boolean;
  }[]) {
    const idProd = Number(row.id_producto);
    precioListaMap.set(
      idProd,
      Number(Number(row.precio_kilo_bs ?? 0).toFixed(2))
    );
    if (row.activo !== false) {
      productosActivosAdminSet.add(idProd);
    }
  }

  if (productIds.some((id) => !productosActivosAdminSet.has(id))) {
    return {
      ok: false,
      error:
        'Uno o más productos seleccionados no existen o están inactivos en el catálogo.',
    };
  }

  const { data, error } = await supabase.rpc('rpc_registrar_preventa', {
    p_id_cliente: input.id_cliente,
    p_id_vendedor: usuario.id_usuario,
    p_observaciones: obsLimpia,
    p_items: itemsNormalizados,
    p_tipo_venta: tipoVenta,
    p_plazo_dias: plazoDias,
  });

  if (error) {
    return {
      ok: false,
      error:
        error.message || 'No se pudo registrar el pedido en la base de datos.',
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
    await dbClient
      .from('pedidos')
      .update({
        id_vendedor: usuario.id_usuario,
        observacion_preventa: obsLimpia,
        tipo_venta: tipoVenta,
        plazo_dias: plazoDias,
      })
      .eq('id_pedido', idPedido);

    const historialRows: {
      id_producto: number;
      tipo_registro: 'VENTA_ADMIN_ESPECIAL';
      precio_anterior_bs: number;
      precio_nuevo_bs: number;
      id_pedido: number;
      id_cliente: number;
      id_usuario: number;
      motivo: string;
    }[] = [];

    await Promise.all(
      input.items.map(async (item) => {
        const precioLista = precioListaMap.get(item.id_producto) ?? 0;
        const precioFinal =
          item.precio_unitario_bs !== undefined
            ? Number(item.precio_unitario_bs.toFixed(2))
            : precioLista;

        await dbClient
          .from('detalle_pedidos')
          .update({
            precio_lista_bs: precioLista,
            precio_unitario_congelado: precioFinal,
          })
          .eq('id_pedido', idPedido)
          .eq('id_producto', item.id_producto);

        if (Math.abs(precioFinal - precioLista) >= 0.005) {
          historialRows.push({
            id_producto: item.id_producto,
            tipo_registro: 'VENTA_ADMIN_ESPECIAL',
            precio_anterior_bs: precioLista,
            precio_nuevo_bs: precioFinal,
            id_pedido: idPedido,
            id_cliente: input.id_cliente,
            id_usuario: usuario.id_usuario,
            motivo: obsLimpia
              ? `Pedido #${idPedido} · ${obsLimpia}`
              : `Precio ajustado en Pedido #${idPedido} desde Administración`,
          });
        }
      })
    );

    if (historialRows.length > 0) {
      const { error: histErr } = await dbClient
        .from('historial_precios_producto')
        .insert(historialRows);
      if (histErr) {
        console.error(
          '[HISTORIAL PRECIOS VENTA ADMIN WARN]:',
          histErr.message
        );
      }
    }
  }

  revalidatePath('/admin/nueva-venta');
  revalidatePath('/admin/historial');
  revalidatePath('/admin/catalogo');
  revalidatePath('/despacho');
  revalidatePath('/produccion/lotes');
  revalidatePath('/vendedor/mis-pedidos');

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
