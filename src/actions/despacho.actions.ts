'use server';

import { revalidatePath } from 'next/cache';
import { getUsuarioConPerfilActivo } from '@/lib/auth/session';
import type { DetallePedidoDespachoItem } from '@/lib/despacho/mappers';
import {
  createSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type { FormatoProductoEnum } from '@/types/database.types';

export interface AgregarItemPedidoDespachoInput {
  id_pedido: number;
  id_producto: number;
  kilos_reales: number;
  es_cortesia?: boolean;
}

export type AgregarItemPedidoDespachoResult =
  | { ok: true; detalle: DetallePedidoDespachoItem }
  | { ok: false; error: string };

export interface EliminarItemAgregadoDespachoInput {
  id_pedido: number;
  id_detalle: number;
}

export type EliminarItemAgregadoDespachoResult =
  | { ok: true; id_detalle: number }
  | { ok: false; error: string };

export interface ConfirmarDespachoDetalleInput {
  id_detalle: number;
  kilos_reales: number;
}

export interface ConfirmarDespachoCortesiaInput {
  id_producto: number;
  kilos_reales: number;
}

export interface ConfirmarDespachoInput {
  id_pedido: number;
  detalles_pesados: ConfirmarDespachoDetalleInput[];
  cortesias: ConfirmarDespachoCortesiaInput[];
  nro_documento_sac?: number | null;
}

export type ConfirmarDespachoResult =
  | {
      ok: true;
      nro_nota_venta: number;
      nro_documento_sac: number | null;
      id_pedido: number;
    }
  | { ok: false; error: string };

function redondearKilos3Decimales(valor: number): number {
  return Number(valor.toFixed(3));
}

/**
 * Permite a Despacho agregar un producto del catálogo vigente a un pedido `PENDIENTE`
 * (sin modificar precios de catálogo), guardando `kilos_estimados = 0` y
 * `kilos_reales` exactos para su posterior descarga atómica en Kardex.
 */
export async function agregarItemPedidoDespachoAction(
  input: AgregarItemPedidoDespachoInput
): Promise<AgregarItemPedidoDespachoResult> {
  const usuario = await getUsuarioConPerfilActivo();
  if (
    !usuario ||
    (usuario.rol !== 'DESPACHADOR' && usuario.rol !== 'ADMINISTRADOR')
  ) {
    return {
      ok: false,
      error: 'Sesión no autorizada para modificar ítems en despacho.',
    };
  }

  if (!Number.isInteger(input.id_pedido) || input.id_pedido <= 0) {
    return { ok: false, error: 'Identificador de pedido inválido.' };
  }
  if (!Number.isInteger(input.id_producto) || input.id_producto <= 0) {
    return { ok: false, error: 'Seleccione un producto válido del catálogo.' };
  }
  if (
    typeof input.kilos_reales !== 'number' ||
    !Number.isFinite(input.kilos_reales)
  ) {
    return { ok: false, error: 'Cantidad o peso real inválido.' };
  }

  const kilosReales = redondearKilos3Decimales(input.kilos_reales);
  if (kilosReales <= 0) {
    return {
      ok: false,
      error: 'La cantidad/peso a agregar debe ser mayor a 0.000 kg.',
    };
  }

  const esCortesia = Boolean(input.es_cortesia);
  if (esCortesia) {
    const autorizadoCortesias =
      usuario.rol === 'ADMINISTRADOR' ||
      usuario.perfil_despachador?.autorizado_cortesias === true;
    if (!autorizadoCortesias) {
      return {
        ok: false,
        error:
          'Su perfil de despachador no está autorizado para agregar ítems de cortesía.',
      };
    }
  }

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv()
    ? createSupabaseAdminClient()
    : supabase;

  const [pedidoRes, productoRes] = await Promise.all([
    dbClient
      .from('pedidos')
      .select('id_pedido, estado')
      .eq('id_pedido', input.id_pedido)
      .maybeSingle(),
    dbClient
      .from('productos')
      .select(
        'id_producto, codigo_sku, nombre_producto, formato, unidad_medida, peso_unidad_kilos, precio_kilo_bs, stock_fisico_kilos, stock_comprometido_kilos, activo'
      )
      .eq('id_producto', input.id_producto)
      .maybeSingle(),
  ]);

  if (pedidoRes.error || !pedidoRes.data) {
    return {
      ok: false,
      error:
        pedidoRes.error?.message ||
        'No se encontró el pedido especificado en la base de datos.',
    };
  }

  if (pedidoRes.data.estado !== 'PENDIENTE') {
    return {
      ok: false,
      error:
        'Solo se pueden agregar productos a pedidos que aún están en estado PENDIENTE.',
    };
  }

  if (productoRes.error || !productoRes.data) {
    return {
      ok: false,
      error:
        productoRes.error?.message ||
        'No se encontró el producto seleccionado en el catálogo.',
    };
  }

  if (productoRes.data.activo === false) {
    return {
      ok: false,
      error: 'El producto seleccionado ya no está activo en el catálogo.',
    };
  }

  const precioCongelado = Number(
    Number(productoRes.data.precio_kilo_bs ?? 0).toFixed(2)
  );

  const { data: insertado, error: insertError } = await dbClient
    .from('detalle_pedidos')
    .insert({
      id_pedido: input.id_pedido,
      id_producto: input.id_producto,
      kilos_estimados: 0,
      kilos_reales: kilosReales,
      es_cortesia: esCortesia,
      precio_unitario_congelado: precioCongelado,
      precio_lista_bs: precioCongelado,
    })
    .select(
      'id_detalle, id_producto, kilos_estimados, kilos_reales, es_cortesia, precio_unitario_congelado, subtotal_bs'
    )
    .single();

  if (insertError || !insertado) {
    return {
      ok: false,
      error:
        insertError?.message ||
        'No se pudo agregar el producto al detalle del pedido.',
    };
  }

  const detalleCreado: DetallePedidoDespachoItem = {
    id_detalle: Number(insertado.id_detalle),
    id_producto: Number(insertado.id_producto),
    kilos_estimados: Number(insertado.kilos_estimados ?? 0),
    kilos_reales:
      insertado.kilos_reales !== null && insertado.kilos_reales !== undefined
        ? Number(insertado.kilos_reales)
        : kilosReales,
    es_cortesia: Boolean(insertado.es_cortesia),
    precio_unitario_congelado: Number(
      insertado.precio_unitario_congelado ?? precioCongelado
    ),
    subtotal_bs:
      insertado.subtotal_bs !== null && insertado.subtotal_bs !== undefined
        ? Number(insertado.subtotal_bs)
        : esCortesia
          ? 0
          : Number((kilosReales * precioCongelado).toFixed(2)),
    producto: {
      id_producto: Number(productoRes.data.id_producto),
      codigo_sku: String(productoRes.data.codigo_sku),
      nombre_producto: String(productoRes.data.nombre_producto),
      formato: productoRes.data.formato as FormatoProductoEnum,
      unidad_medida: String(productoRes.data.unidad_medida ?? 'KILO'),
      peso_unidad_kilos: Number(productoRes.data.peso_unidad_kilos ?? 1),
      stock_fisico_kilos: Number(productoRes.data.stock_fisico_kilos ?? 0),
      stock_comprometido_kilos: Number(
        productoRes.data.stock_comprometido_kilos ?? 0
      ),
    },
  };

  revalidatePath('/despacho');
  revalidatePath(`/despacho/${input.id_pedido}`);
  revalidatePath('/vendedor/mis-pedidos');
  revalidatePath('/admin/historial');

  return { ok: true, detalle: detalleCreado };
}

/**
 * Elimina de `detalle_pedidos` una línea agregada desde Despacho (`kilos_estimados === 0`)
 * mientras el pedido siga en estado `PENDIENTE`.
 */
export async function eliminarItemAgregadoDespachoAction(
  input: EliminarItemAgregadoDespachoInput
): Promise<EliminarItemAgregadoDespachoResult> {
  const usuario = await getUsuarioConPerfilActivo();
  if (
    !usuario ||
    (usuario.rol !== 'DESPACHADOR' && usuario.rol !== 'ADMINISTRADOR')
  ) {
    return {
      ok: false,
      error: 'Sesión no autorizada para eliminar ítems en despacho.',
    };
  }

  if (
    !Number.isInteger(input.id_pedido) ||
    input.id_pedido <= 0 ||
    !Number.isInteger(input.id_detalle) ||
    input.id_detalle <= 0
  ) {
    return { ok: false, error: 'Identificadores de pedido/detalle inválidos.' };
  }

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv()
    ? createSupabaseAdminClient()
    : supabase;

  const [pedidoRes, detRes] = await Promise.all([
    dbClient
      .from('pedidos')
      .select('id_pedido, estado')
      .eq('id_pedido', input.id_pedido)
      .maybeSingle(),
    dbClient
      .from('detalle_pedidos')
      .select('id_detalle, id_pedido, kilos_estimados')
      .eq('id_detalle', input.id_detalle)
      .eq('id_pedido', input.id_pedido)
      .maybeSingle(),
  ]);

  if (pedidoRes.error || !pedidoRes.data) {
    return { ok: false, error: 'Pedido no encontrado.' };
  }
  if (pedidoRes.data.estado !== 'PENDIENTE') {
    return {
      ok: false,
      error: 'Solo se pueden quitar ítems en pedidos PENDIENTES.',
    };
  }
  if (detRes.error || !detRes.data) {
    return { ok: false, error: 'No se encontró la línea del pedido.' };
  }
  if (Number(detRes.data.kilos_estimados ?? 0) > 0) {
    return {
      ok: false,
      error:
        'Solo se pueden quitar líneas agregadas en despacho; las líneas originales de preventa deben pesarse.',
    };
  }

  const { error: delError } = await dbClient
    .from('detalle_pedidos')
    .delete()
    .eq('id_detalle', input.id_detalle)
    .eq('id_pedido', input.id_pedido);

  if (delError) {
    return {
      ok: false,
      error: delError.message || 'No se pudo quitar la línea del pedido.',
    };
  }

  revalidatePath('/despacho');
  revalidatePath(`/despacho/${input.id_pedido}`);
  revalidatePath('/vendedor/mis-pedidos');
  revalidatePath('/admin/historial');

  return { ok: true, id_detalle: input.id_detalle };
}

/**
 * Confirma de forma atómica el pesaje real en gancho, cortesías autorizadas,
 * asignación de correlativo `nro_nota_venta` y descarga en Kardex (CU-D04).
 */
export async function confirmarDespachoAction(
  input: ConfirmarDespachoInput
): Promise<ConfirmarDespachoResult> {
  const usuario = await getUsuarioConPerfilActivo();
  if (
    !usuario ||
    (usuario.rol !== 'DESPACHADOR' && usuario.rol !== 'ADMINISTRADOR')
  ) {
    return {
      ok: false,
      error: 'Sesión no autorizada para confirmar despachos en cámara.',
    };
  }

  if (!Number.isInteger(input.id_pedido) || input.id_pedido <= 0) {
    return {
      ok: false,
      error: 'Identificador de pedido inválido.',
    };
  }

  if (
    !Array.isArray(input.detalles_pesados) ||
    input.detalles_pesados.length === 0
  ) {
    return {
      ok: false,
      error: 'Debe pesar al menos una línea del pedido antes de confirmar.',
    };
  }

  const detallesNormalizados: ConfirmarDespachoDetalleInput[] = [];
  for (const det of input.detalles_pesados) {
    if (
      !Number.isInteger(det.id_detalle) ||
      det.id_detalle <= 0 ||
      typeof det.kilos_reales !== 'number' ||
      !Number.isFinite(det.kilos_reales)
    ) {
      return {
        ok: false,
        error: 'Existen líneas de detalle con peso o identificador inválido.',
      };
    }
    const kilosRedondeados = redondearKilos3Decimales(det.kilos_reales);
    if (kilosRedondeados <= 0) {
      return {
        ok: false,
        error:
          'Todos los productos facturados deben tener un peso real mayor a 0.000 kg.',
      };
    }
    detallesNormalizados.push({
      id_detalle: det.id_detalle,
      kilos_reales: kilosRedondeados,
    });
  }

  const cortesiasInput = Array.isArray(input.cortesias) ? input.cortesias : [];
  if (cortesiasInput.length > 0) {
    const autorizadoCortesias =
      usuario.rol === 'ADMINISTRADOR' ||
      usuario.perfil_despachador?.autorizado_cortesias === true;

    if (!autorizadoCortesias) {
      return {
        ok: false,
        error:
          'Su perfil de despachador no cuenta con autorización para emitir cortesías.',
      };
    }
  }

  const cortesiasNormalizadas: ConfirmarDespachoCortesiaInput[] = [];
  for (const cort of cortesiasInput) {
    if (
      !Number.isInteger(cort.id_producto) ||
      cort.id_producto <= 0 ||
      typeof cort.kilos_reales !== 'number' ||
      !Number.isFinite(cort.kilos_reales)
    ) {
      return {
        ok: false,
        error:
          'Existen líneas de cortesía con producto o peso real inválido.',
      };
    }
    const kilosRedondeados = redondearKilos3Decimales(cort.kilos_reales);
    if (kilosRedondeados <= 0) {
      return {
        ok: false,
        error:
          'Todas las líneas de cortesía deben tener un peso real mayor a 0.000 kg.',
      };
    }
    cortesiasNormalizadas.push({
      id_producto: cort.id_producto,
      kilos_reales: kilosRedondeados,
    });
  }

  let nroDocumentoSac: number | null = null;
  if (
    input.nro_documento_sac !== undefined &&
    input.nro_documento_sac !== null
  ) {
    if (
      !Number.isInteger(input.nro_documento_sac) ||
      input.nro_documento_sac <= 0
    ) {
      return {
        ok: false,
        error:
          'El número de documento SAC debe ser un entero positivo mayor a 0.',
      };
    }
    nroDocumentoSac = input.nro_documento_sac;
  }

  const supabase = await createClient();

  if (nroDocumentoSac !== null) {
    const { data: docExistente } = await supabase
      .from('pedidos')
      .select('id_pedido')
      .eq('nro_documento_sac', nroDocumentoSac)
      .neq('id_pedido', input.id_pedido)
      .maybeSingle();

    if (docExistente) {
      return {
        ok: false,
        error: `El N° Documento SAC ${nroDocumentoSac} ya está asignado a otro pedido (#${docExistente.id_pedido}).`,
      };
    }
  }

  const { data, error } = await supabase.rpc('rpc_confirmar_despacho', {
    p_id_pedido: input.id_pedido,
    p_id_despachador: usuario.id_usuario,
    p_detalles_pesados: detallesNormalizados,
    p_cortesias: cortesiasNormalizadas,
  });

  if (error) {
    console.error('[CONFIRMAR DESPACHO RPC ERROR]:', error.message, {
      code: error.code,
      details: error.details,
      hint: error.hint,
    });
    return {
      ok: false,
      error:
        error.message ||
        'No se pudo confirmar el despacho atómico en la base de datos.',
    };
  }

  if (nroDocumentoSac !== null) {
    const { error: sacErr } = await supabase
      .from('pedidos')
      .update({ nro_documento_sac: nroDocumentoSac })
      .eq('id_pedido', input.id_pedido);

    if (sacErr) {
      console.error('[DESPACHO NRO_DOC_SAC UPDATE ERROR]:', sacErr.message);
      return {
        ok: false,
        error: `El despacho se confirmó, pero no se pudo guardar el N° Documento SAC ${nroDocumentoSac}: ${sacErr.message}`,
      };
    }
  }

  const rawData = data as unknown;
  const nroNotaVenta =
    typeof rawData === 'number'
      ? rawData
      : typeof rawData === 'object' &&
          rawData !== null &&
          'nro_nota_venta' in rawData
        ? Number((rawData as { nro_nota_venta: unknown }).nro_nota_venta)
        : Number(rawData ?? 0);

  revalidatePath('/despacho');
  revalidatePath(`/despacho/${input.id_pedido}`);
  revalidatePath(`/despacho/imprimir/${input.id_pedido}`);
  revalidatePath('/vendedor/mis-pedidos');
  revalidatePath('/produccion/lotes');
  revalidatePath('/admin/historial');
  revalidatePath('/admin/reportes');
  revalidatePath('/admin/kardex');

  return {
    ok: true,
    nro_nota_venta: Number.isFinite(nroNotaVenta) ? nroNotaVenta : 0,
    nro_documento_sac: nroDocumentoSac,
    id_pedido: input.id_pedido,
  };
}

