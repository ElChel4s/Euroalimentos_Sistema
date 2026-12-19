'use server';

import { revalidatePath } from 'next/cache';
import { getUsuarioConPerfilActivo } from '@/lib/auth/session';
import {
  createAdminClient,
  hasSupabaseAdminEnv,
} from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type {
  AlcanceReglaComision,
  EstadoPedidoEnum,
  ReglaComisionCliente,
  RolUsuarioEnum,
  TipoMovimientoEnum,
  TipoVenta,
  UnidadMedidaEnum,
  VwVentasDesglosadasSac,
} from '@/types/database.types';

export interface AnularPedidoReboteInput {
  id_pedido: number;
  motivo_rebote: string;
}

export interface AnularPedidoReboteData {
  id_anulacion: number;
  kilos_reingresados_total: number;
}

export type AnularPedidoReboteResult =
  | { ok: true; data: AnularPedidoReboteData }
  | { ok: false; error: string };

/**
 * Ejecuta la anulación por rebote (Soft Delete) de un pedido `DESPACHADO`,
 * devolviendo los kilos reales al stock físico de planta vía Kardex (`CU-A02`).
 */
export async function anularPedidoPorReboteAction(
  input: AnularPedidoReboteInput
): Promise<AnularPedidoReboteResult> {
  try {
    const usuario = await getUsuarioConPerfilActivo();
    if (!usuario || usuario.rol !== 'ADMINISTRADOR') {
      return {
        ok: false,
        error: 'Solo un usuario con rol ADMINISTRADOR puede anular pedidos.',
      };
    }

    if (usuario.perfil_administrador?.puede_anular_despachos !== true) {
      return {
        ok: false,
        error:
          'Tu perfil gerencial no tiene habilitado el permiso de anulación de despachos.',
      };
    }

    if (!Number.isInteger(input.id_pedido) || input.id_pedido <= 0) {
      return {
        ok: false,
        error: 'Identificador de pedido inválido para anulación.',
      };
    }

    const motivoLimpio = (input.motivo_rebote ?? '').trim();
    if (motivoLimpio.length < 10) {
      return {
        ok: false,
        error:
          'El motivo de rebote debe contener al menos 10 caracteres descriptivos.',
      };
    }

    const supabase = await createClient();
    const dbClient = hasSupabaseAdminEnv() ? createAdminClient() : supabase;

    const { data, error } = await dbClient.rpc('rpc_anular_pedido_rebote', {
      p_id_pedido: input.id_pedido,
      p_id_administrador: usuario.id_usuario,
      p_motivo_rebote: motivoLimpio,
    });

    if (error) {
      console.error('[ANULAR PEDIDO REBOTE RPC ERROR]:', error.message, {
        code: error.code,
        details: error.details,
        hint: error.hint,
      });

      const msgLower = (error.message ?? '').toLowerCase();
      if (
        error.code === 'PGRST202' ||
        msgLower.includes('could not find the function') ||
        msgLower.includes('does not exist')
      ) {
        return {
          ok: false,
          error:
            'El RPC rpc_anular_pedido_rebote aún no está desplegado en Supabase. Ejecuta supabase/migrations/fix_rls_admin_catalogo_anulaciones.sql en el SQL Editor.',
        };
      }

      return {
        ok: false,
        error:
          error.message ||
          'No se pudo ejecutar la anulación por rebote en la base de datos.',
      };
    }

    const parsedData =
      typeof data === 'string'
        ? (JSON.parse(data) as Partial<AnularPedidoReboteData>)
        : Array.isArray(data)
          ? ((data[0] ?? {}) as Partial<AnularPedidoReboteData>)
          : ((data ?? {}) as Partial<AnularPedidoReboteData>);

    const idAnulacion = Number(parsedData.id_anulacion ?? 0);
    const kilosReingresadosTotal = Number(
      parsedData.kilos_reingresados_total ?? 0
    );

    revalidatePath('/admin/historial');
    revalidatePath('/admin/reportes');
    revalidatePath('/admin/kardex');
    revalidatePath('/produccion/lotes');
    revalidatePath('/despacho');
    revalidatePath('/despacho/historial');
    revalidatePath('/vendedor/mis-pedidos');

    return {
      ok: true,
      data: {
        id_anulacion: Number.isFinite(idAnulacion) ? idAnulacion : 0,
        kilos_reingresados_total: Number.isFinite(kilosReingresadosTotal)
          ? kilosReingresadosTotal
          : 0,
      },
    };
  } catch (err) {
    console.error('[ANULAR PEDIDO REBOTE UNEXPECTED ERROR]:', err);
    return {
      ok: false,
      error:
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Error interno al procesar la anulación por rebote en el servidor.',
    };
  }
}

export interface EditarDetalleAdminInput {
  id_detalle: number;
  kilos_estimados: number;
  kilos_reales: number | null;
}

export interface EditarPedidoAdminInput {
  id_pedido: number;
  observaciones: string | null;
  detalles: EditarDetalleAdminInput[];
}

export interface DetalleActualizadoRow {
  id_detalle: number;
  kilos_estimados: number;
  kilos_reales: number | null;
  subtotal_bs: number | null;
}

export type EditarPedidoAdminResult =
  | {
      ok: true;
      observaciones: string | null;
      detalles: DetalleActualizadoRow[];
    }
  | { ok: false; error: string };

/**
 * Permite al ADMINISTRADOR ajustar observaciones o pesos registrados en órdenes
 * no anuladas (`PENDIENTE` o `DESPACHADO`), leyendo de vuelta los subtotales
 * generados en PostgreSQL (`subtotal_bs`).
 */
export async function editarPedidoAdminAction(
  input: EditarPedidoAdminInput
): Promise<EditarPedidoAdminResult> {
  const usuario = await getUsuarioConPerfilActivo();
  if (!usuario || usuario.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede editar órdenes de auditoría.',
    };
  }

  if (!Number.isInteger(input.id_pedido) || input.id_pedido <= 0) {
    return {
      ok: false,
      error: 'Identificador de pedido inválido.',
    };
  }

  const supabase = await createClient();

  const { data: pedidoActual, error: pedidoError } = await supabase
    .from('pedidos')
    .select('id_pedido, estado')
    .eq('id_pedido', input.id_pedido)
    .maybeSingle();

  if (pedidoError || !pedidoActual) {
    return {
      ok: false,
      error: pedidoError?.message || 'No se encontró la orden solicitada.',
    };
  }

  if (pedidoActual.estado === 'ANULADO') {
    return {
      ok: false,
      error: 'No se pueden editar órdenes en estado ANULADO.',
    };
  }

  const obsLimpia = input.observaciones?.trim() || null;

  const { error: updatePedidoErr } = await supabase
    .from('pedidos')
    .update({ observaciones: obsLimpia })
    .eq('id_pedido', input.id_pedido);

  if (updatePedidoErr) {
    return {
      ok: false,
      error:
        updatePedidoErr.message ||
        'No se pudieron guardar las observaciones de la orden.',
    };
  }

  for (const det of input.detalles) {
    if (!Number.isInteger(det.id_detalle) || det.id_detalle <= 0) continue;

    const est = Number(Number(det.kilos_estimados ?? 0).toFixed(3));
    if (!Number.isFinite(est) || est <= 0) {
      return {
        ok: false,
        error: 'Los kilos estimados deben ser mayores a 0.000 kg.',
      };
    }

    const payloadDetalle: { kilos_estimados: number; kilos_reales?: number } = {
      kilos_estimados: est,
    };

    if (pedidoActual.estado === 'DESPACHADO') {
      const real = Number(Number(det.kilos_reales ?? 0).toFixed(3));
      if (!Number.isFinite(real) || real <= 0) {
        return {
          ok: false,
          error:
            'En órdenes despachadas, los kilos reales deben ser mayores a 0.000 kg.',
        };
      }
      payloadDetalle.kilos_reales = real;
    }

    let detallePrevio: { id_producto: number; kilos_estimados: number } | null =
      null;
    if (pedidoActual.estado === 'PENDIENTE') {
      const { data: prevDet } = await supabase
        .from('detalle_pedidos')
        .select('id_producto, kilos_estimados')
        .eq('id_detalle', det.id_detalle)
        .eq('id_pedido', input.id_pedido)
        .maybeSingle();
      if (prevDet) {
        detallePrevio = {
          id_producto: Number(prevDet.id_producto),
          kilos_estimados: Number(prevDet.kilos_estimados ?? 0),
        };
      }
    }

    const { error: detErr } = await supabase
      .from('detalle_pedidos')
      .update(payloadDetalle)
      .eq('id_detalle', det.id_detalle)
      .eq('id_pedido', input.id_pedido);

    if (detErr) {
      return {
        ok: false,
        error:
          detErr.message ||
          `No se pudo actualizar la línea #${det.id_detalle} del pedido.`,
      };
    }

    if (pedidoActual.estado === 'PENDIENTE' && detallePrevio) {
      const deltaComprometido = Number(
        (est - detallePrevio.kilos_estimados).toFixed(3)
      );
      if (Math.abs(deltaComprometido) >= 0.001) {
        const { data: prodRow } = await supabase
          .from('productos')
          .select('stock_comprometido_kilos')
          .eq('id_producto', detallePrevio.id_producto)
          .maybeSingle();

        if (prodRow) {
          const nuevoComprometido = Math.max(
            0,
            Number(
              (
                Number(prodRow.stock_comprometido_kilos ?? 0) +
                deltaComprometido
              ).toFixed(3)
            )
          );
          await supabase
            .from('productos')
            .update({ stock_comprometido_kilos: nuevoComprometido })
            .eq('id_producto', detallePrevio.id_producto);
        }
      }
    }
  }

  const { data: detallesRefrescados, error: fetchDetErr } = await supabase
    .from('detalle_pedidos')
    .select('id_detalle, kilos_estimados, kilos_reales, subtotal_bs')
    .eq('id_pedido', input.id_pedido)
    .order('id_detalle', { ascending: true });

  if (fetchDetErr) {
    return {
      ok: false,
      error: fetchDetErr.message,
    };
  }

  revalidatePath('/admin/historial');
  revalidatePath('/admin/reportes');
  revalidatePath('/admin/kardex');
  revalidatePath('/despacho');
  revalidatePath('/despacho/historial');
  revalidatePath('/vendedor/mis-pedidos');

  return {
    ok: true,
    observaciones: obsLimpia,
    detalles: (detallesRefrescados ?? []).map((row) => ({
      id_detalle: Number(row.id_detalle),
      kilos_estimados: Number(row.kilos_estimados ?? 0),
      kilos_reales:
        row.kilos_reales !== null && row.kilos_reales !== undefined
          ? Number(row.kilos_reales)
          : null,
      subtotal_bs:
        row.subtotal_bs !== null && row.subtotal_bs !== undefined
          ? Number(row.subtotal_bs)
          : null,
    })),
  };
}

// ============================================================================
// GESTIÓN MAESTRA DEL SISTEMA (/admin/catalogo — CU-A04)
// ============================================================================

export type FormatoChorizoInput = 'GRANEL' | 'VACIO';

export interface CategoriaProductoAdminRow {
  id_categoria: number;
  nombre_categoria: string;
}

export interface GuardarProductoInput {
  id_producto?: number;
  codigo_sku: string;
  nombre_producto: string;
  formato: FormatoChorizoInput;
  categorias_ids?: number[];
  precio_kilo_bs: number;
  unidad_medida?: UnidadMedidaEnum | (string & {});
  peso_unidad_kilos?: number;
  costo_unitario_bs?: number;
  stock_minimo_alerta?: number;
  activo: boolean;
}

export interface ProductoCatalogoAdminRow {
  id_producto: number;
  codigo_sku: string;
  id_categoria?: number;
  categorias_ids?: number[];
  categorias_nombres?: string[];
  nombre_producto: string;
  formato: FormatoChorizoInput;
  precio_kilo_bs: number;
  unidad_medida?: UnidadMedidaEnum | (string & {});
  peso_unidad_kilos?: number;
  costo_unitario_bs?: number;
  stock_minimo_alerta?: number;
  stock_fisico_kilos: number;
  stock_disponible_kilos: number;
  activo: boolean;
}

export async function guardarProductoAction(
  input: GuardarProductoInput
): Promise<
  { ok: true; producto: ProductoCatalogoAdminRow } | { ok: false; error: string }
> {
  try {
    const usuario = await getUsuarioConPerfilActivo();
    if (!usuario || usuario.rol !== 'ADMINISTRADOR') {
      return {
        ok: false,
        error: 'Solo un ADMINISTRADOR puede gestionar el catálogo de chorizos.',
      };
    }

  const codigoSku = (input.codigo_sku ?? '').trim().toUpperCase();
  const nombreProducto = (input.nombre_producto ?? '').trim();
  const precio = Number(Number(input.precio_kilo_bs ?? 0).toFixed(2));

  if (!codigoSku || !nombreProducto) {
    return {
      ok: false,
      error: 'El código SKU y el nombre de la variedad son obligatorios.',
    };
  }

  if (input.formato !== 'GRANEL' && input.formato !== 'VACIO') {
    return {
      ok: false,
      error: 'La presentación debe ser GRANEL o VACIO.',
    };
  }

  if (!Number.isFinite(precio) || precio <= 0) {
    return {
      ok: false,
      error: 'El precio por kilo debe ser mayor a Bs. 0.00.',
    };
  }

  const unidadMedidaNormalizada =
    input.unidad_medida !== undefined
      ? (input.unidad_medida.trim().toUpperCase() || 'KILO')
      : undefined;
  const pesoUnidadNormalizado =
    input.peso_unidad_kilos !== undefined
      ? Number(Number(input.peso_unidad_kilos).toFixed(3))
      : undefined;
  const costoUnitarioNormalizado =
    input.costo_unitario_bs !== undefined
      ? Number(Number(input.costo_unitario_bs).toFixed(5))
      : undefined;
  const stockMinimoNormalizado =
    input.stock_minimo_alerta !== undefined
      ? Number(Number(input.stock_minimo_alerta).toFixed(3))
      : undefined;

  if (
    pesoUnidadNormalizado !== undefined &&
    (!Number.isFinite(pesoUnidadNormalizado) || pesoUnidadNormalizado <= 0)
  ) {
    return {
      ok: false,
      error: 'El peso por unidad en kilos debe ser mayor a 0.000 kg.',
    };
  }

  if (
    costoUnitarioNormalizado !== undefined &&
    (!Number.isFinite(costoUnitarioNormalizado) || costoUnitarioNormalizado < 0)
  ) {
    return {
      ok: false,
      error: 'El costo unitario en Bs. no puede ser negativo.',
    };
  }

  if (
    stockMinimoNormalizado !== undefined &&
    (!Number.isFinite(stockMinimoNormalizado) || stockMinimoNormalizado < 0)
  ) {
    return {
      ok: false,
      error: 'El stock mínimo de alerta no puede ser negativo.',
    };
  }

  const categoriasIdsInput = Array.isArray(input.categorias_ids)
    ? Array.from(
        new Set(
          input.categorias_ids
            .map((id) => Number(id))
            .filter((id) => Number.isInteger(id) && id > 0)
        )
      )
    : undefined;

  if (categoriasIdsInput !== undefined && categoriasIdsInput.length === 0) {
    return {
      ok: false,
      error: 'Debes seleccionar al menos una categoría para el producto.',
    };
  }

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv() ? createAdminClient() : supabase;
  const PRODUCTO_SELECT =
    'id_producto, codigo_sku, id_categoria, nombre_producto, formato, unidad_medida, peso_unidad_kilos, precio_kilo_bs, costo_unitario_bs, stock_minimo_alerta, stock_fisico_kilos, stock_disponible_kilos, activo';

  const resolverNombresCategorias = async (
    ids: number[]
  ): Promise<string[]> => {
    if (ids.length === 0) return [];
    const { data: catsRows } = await dbClient
      .from('categorias_producto')
      .select('id_categoria, nombre_categoria')
      .in('id_categoria', ids);
    const map = new Map<number, string>();
    for (const c of (catsRows ?? []) as {
      id_categoria: number;
      nombre_categoria: string;
    }[]) {
      map.set(Number(c.id_categoria), String(c.nombre_categoria ?? ''));
    }
    return ids.map((id) => map.get(id)).filter((n): n is string => Boolean(n));
  };

  if (input.id_producto && input.id_producto > 0) {
    const { data: prevProd } = await dbClient
      .from('productos')
      .select('precio_kilo_bs')
      .eq('id_producto', input.id_producto)
      .maybeSingle();
    const precioAnterior =
      prevProd?.precio_kilo_bs !== undefined &&
      prevProd?.precio_kilo_bs !== null
        ? Number(Number(prevProd.precio_kilo_bs).toFixed(2))
        : null;

    const updatePayload: {
      codigo_sku: string;
      nombre_producto: string;
      formato: FormatoChorizoInput;
      id_categoria?: number;
      precio_kilo_bs: number;
      activo: boolean;
      unidad_medida?: string;
      peso_unidad_kilos?: number;
      costo_unitario_bs?: number;
      stock_minimo_alerta?: number;
    } = {
      codigo_sku: codigoSku,
      nombre_producto: nombreProducto,
      formato: input.formato,
      precio_kilo_bs: precio,
      activo: Boolean(input.activo),
    };

    if (categoriasIdsInput && categoriasIdsInput.length > 0) {
      updatePayload.id_categoria = categoriasIdsInput[0];
    }
    if (unidadMedidaNormalizada !== undefined) {
      updatePayload.unidad_medida = unidadMedidaNormalizada;
    }
    if (pesoUnidadNormalizado !== undefined) {
      updatePayload.peso_unidad_kilos = pesoUnidadNormalizado;
    }
    if (costoUnitarioNormalizado !== undefined) {
      updatePayload.costo_unitario_bs = costoUnitarioNormalizado;
    }
    if (stockMinimoNormalizado !== undefined) {
      updatePayload.stock_minimo_alerta = stockMinimoNormalizado;
    }

    const { data, error } = await dbClient
      .from('productos')
      .update(updatePayload)
      .eq('id_producto', input.id_producto)
      .select(PRODUCTO_SELECT)
      .maybeSingle();

    if (error || !data) {
      return {
        ok: false,
        error:
          error?.message || 'No se pudo actualizar la variedad en el catálogo.',
      };
    }

    let categoriasIdsFinales: number[] = [];
    if (categoriasIdsInput && categoriasIdsInput.length > 0) {
      await dbClient
        .from('producto_categorias')
        .delete()
        .eq('id_producto', input.id_producto);
      const { error: bridgeErr } = await dbClient
        .from('producto_categorias')
        .insert(
          categoriasIdsInput.map((id_categoria) => ({
            id_producto: input.id_producto!,
            id_categoria,
          }))
        );
      if (bridgeErr) {
        return {
          ok: false,
          error:
            bridgeErr.message ||
            'Producto actualizado, pero falló al sincronizar producto_categorias.',
        };
      }
      categoriasIdsFinales = categoriasIdsInput;
    } else {
      const { data: bridgeRows } = await dbClient
        .from('producto_categorias')
        .select('id_categoria')
        .eq('id_producto', input.id_producto);
      const puente = Array.from(
        new Set(
          ((bridgeRows ?? []) as { id_categoria: number }[])
            .map((r) => Number(r.id_categoria))
            .filter((id) => id > 0)
        )
      );
      categoriasIdsFinales =
        puente.length > 0
          ? puente
          : data.id_categoria
            ? [Number(data.id_categoria)]
            : [];
    }

    const categoriasNombresFinales =
      await resolverNombresCategorias(categoriasIdsFinales);

    if (
      precioAnterior !== null &&
      Math.abs(precioAnterior - precio) >= 0.005
    ) {
      const { error: histErr } = await dbClient
        .from('historial_precios_producto')
        .insert({
          id_producto: input.id_producto,
          tipo_registro: 'CAMBIO_CATALOGO',
          precio_anterior_bs: precioAnterior,
          precio_nuevo_bs: precio,
          id_usuario: usuario.id_usuario,
          motivo: `Actualización de precio base en catálogo (${codigoSku})`,
        });

      if (histErr) {
        console.error('[HISTORIAL PRECIO CATALOGO WARN]:', histErr.message);
      }
    }

    revalidatePath('/admin/catalogo');
    revalidatePath('/admin/nueva-venta');
    revalidatePath('/vendedor/nueva-venta');
    revalidatePath('/despacho');
    revalidatePath('/produccion/lotes');
    revalidatePath('/produccion/transformacion');

    return {
      ok: true,
      producto: {
        id_producto: Number(data.id_producto),
        codigo_sku: data.codigo_sku,
        id_categoria: Number(data.id_categoria),
        categorias_ids: categoriasIdsFinales,
        categorias_nombres: categoriasNombresFinales,
        nombre_producto: data.nombre_producto,
        formato: data.formato === 'VACIO' ? 'VACIO' : 'GRANEL',
        precio_kilo_bs: Number(data.precio_kilo_bs ?? 0),
        unidad_medida: data.unidad_medida ?? 'KILO',
        peso_unidad_kilos: Number(data.peso_unidad_kilos ?? 1),
        costo_unitario_bs: Number(data.costo_unitario_bs ?? 0),
        stock_minimo_alerta: Number(data.stock_minimo_alerta ?? 10),
        stock_fisico_kilos: Number(data.stock_fisico_kilos ?? 0),
        stock_disponible_kilos: Number(data.stock_disponible_kilos ?? 0),
        activo: Boolean(data.activo),
      },
    };
  }

  // Creación: usar primera categoría seleccionada o categoría base
  let categoriasParaCrear = categoriasIdsInput ?? [];
  let idCategoria = categoriasParaCrear[0] ?? 0;

  if (idCategoria <= 0) {
    const { data: catExistente } = await dbClient
      .from('categorias_producto')
      .select('id_categoria')
      .order('id_categoria', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (catExistente?.id_categoria) {
      idCategoria = Number(catExistente.id_categoria);
    } else {
      const { data: nuevaCat, error: catErr } = await dbClient
        .from('categorias_producto')
        .insert({
          nombre_categoria: 'Chorizos',
          descripcion: 'Categoría base de chorizos EUROALIMENTOS SRL',
        })
        .select('id_categoria')
        .maybeSingle();

      if (catErr || !nuevaCat?.id_categoria) {
        return {
          ok: false,
          error:
            catErr?.message ||
            'No se pudo asignar una categoría base al nuevo producto.',
        };
      }
      idCategoria = Number(nuevaCat.id_categoria);
    }
    categoriasParaCrear = [idCategoria];
  }

  const { data, error } = await dbClient
    .from('productos')
    .insert({
      codigo_sku: codigoSku,
      id_categoria: idCategoria,
      nombre_producto: nombreProducto,
      formato: input.formato,
      precio_kilo_bs: precio,
      unidad_medida: unidadMedidaNormalizada ?? 'KILO',
      peso_unidad_kilos: pesoUnidadNormalizado ?? 1.0,
      costo_unitario_bs: costoUnitarioNormalizado ?? 0,
      stock_minimo_alerta: stockMinimoNormalizado ?? 10.0,
      stock_fisico_kilos: 0,
      stock_comprometido_kilos: 0,
      activo: Boolean(input.activo),
    })
    .select(PRODUCTO_SELECT)
    .maybeSingle();

  if (error || !data) {
    const msgLower = (error?.message ?? '').toLowerCase();
    if (error?.code === '23505') {
      return {
        ok: false,
        error: `El código SKU ${codigoSku} ya existe en el catálogo.`,
      };
    }
    if (error?.code === '42501' || msgLower.includes('row-level security')) {
      return {
        ok: false,
        error: `${error?.message} (Ejecuta supabase/migrations/fix_rls_admin_catalogo_anulaciones.sql en Supabase).`,
      };
    }
    return {
      ok: false,
      error: error?.message || 'No se pudo crear el chorizo en el catálogo.',
    };
  }

  const nuevoIdProd = Number(data.id_producto);
  if (categoriasParaCrear.length > 0) {
    const { error: bridgeErr } = await dbClient
      .from('producto_categorias')
      .insert(
        categoriasParaCrear.map((id_categoria) => ({
          id_producto: nuevoIdProd,
          id_categoria,
        }))
      );
    if (bridgeErr) {
      return {
        ok: false,
        error:
          bridgeErr.message ||
          'El producto fue creado, pero falló al guardar sus categorías en producto_categorias.',
      };
    }
  }
  const categoriasNombresCreacion =
    await resolverNombresCategorias(categoriasParaCrear);

  revalidatePath('/admin/catalogo');
  revalidatePath('/admin/nueva-venta');
  revalidatePath('/vendedor/nueva-venta');
  revalidatePath('/produccion/lotes');
  revalidatePath('/produccion/transformacion');

  return {
    ok: true,
    producto: {
      id_producto: nuevoIdProd,
      codigo_sku: data.codigo_sku,
      id_categoria: Number(data.id_categoria),
      categorias_ids: categoriasParaCrear,
      categorias_nombres: categoriasNombresCreacion,
      nombre_producto: data.nombre_producto,
      formato: data.formato === 'VACIO' ? 'VACIO' : 'GRANEL',
      precio_kilo_bs: Number(data.precio_kilo_bs ?? 0),
      unidad_medida: data.unidad_medida ?? 'KILO',
      peso_unidad_kilos: Number(data.peso_unidad_kilos ?? 1),
      costo_unitario_bs: Number(data.costo_unitario_bs ?? 0),
      stock_minimo_alerta: Number(data.stock_minimo_alerta ?? 10),
      stock_fisico_kilos: Number(data.stock_fisico_kilos ?? 0),
      stock_disponible_kilos: Number(data.stock_disponible_kilos ?? 0),
      activo: Boolean(data.activo),
    },
  };
  } catch (err) {
    console.error('[GUARDAR PRODUCTO ERROR]:', err);
    return {
      ok: false,
      error:
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Error inesperado al guardar el producto en el servidor.',
    };
  }
}

export async function toggleProductoActivoAction(
  id_producto: number,
  activo: boolean
): Promise<{ ok: true } | { ok: false; error: string }> {
  const usuario = await getUsuarioConPerfilActivo();
  if (!usuario || usuario.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede cambiar el estado del catálogo.',
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('productos')
    .update({ activo: Boolean(activo) })
    .eq('id_producto', id_producto);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath('/admin/catalogo');
  revalidatePath('/vendedor/nueva-venta');
  revalidatePath('/produccion/lotes');
  revalidatePath('/produccion/transformacion');
  return { ok: true };
}

export interface GuardarUsuarioInput {
  id_usuario?: number;
  nombre_completo: string;
  username: string;
  telefono?: string;
  codigo_empleado_sac?: string | null;
  es_cuenta_compartida?: boolean;
  placa_vehiculo?: string | null;
  zona_ruta_habitual?: string | null;
  rol: RolUsuarioEnum;
  activo: boolean;
  password?: string;
}

export interface UsuarioSistemaAdminRow {
  id_usuario: number;
  nombre_completo: string;
  username: string;
  telefono: string;
  codigo_empleado_sac?: string | null;
  es_cuenta_compartida: boolean;
  rol: RolUsuarioEnum;
  activo: boolean;
  requiere_cambio_clave: boolean;
  perfil_repartidor?: {
    placa_vehiculo: string | null;
    zona_ruta_habitual: string | null;
    puede_editar_monto_cobrado: boolean;
  } | null;
}

export type ListarUsuariosAdminResult =
  | { ok: true; usuarios: UsuarioSistemaAdminRow[]; migracionPendiente: boolean }
  | { ok: false; error: string };

/**
 * Lista todos los usuarios del sistema y sus metadatos de repartidor usando
 * el cliente administrativo (`SUPABASE_SERVICE_ROLE_KEY`) en servidor para evitar
 * bloqueos o recursión en políticas RLS de `public.usuarios`.
 */
export async function listarUsuariosAdminAction(): Promise<ListarUsuariosAdminResult> {
  const actor = await getUsuarioConPerfilActivo();
  if (!actor || actor.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede listar los usuarios del sistema.',
    };
  }

  const dbClient = hasSupabaseAdminEnv()
    ? createAdminClient()
    : await createClient();

  interface UsuarioAdminRaw {
    id_usuario: number;
    nombre_completo: string;
    username: string;
    telefono: string | null;
    codigo_empleado_sac?: string | null;
    es_cuenta_compartida?: boolean | null;
    rol: RolUsuarioEnum;
    activo: boolean;
    requiere_cambio_clave?: boolean | null;
  }

  let migracionPendiente = false;
  let usuariosRaw: UsuarioAdminRaw[] = [];

  const { data: usersData, error: usersErr } = await dbClient
    .from('usuarios')
    .select(
      'id_usuario, nombre_completo, username, telefono, codigo_empleado_sac, es_cuenta_compartida, rol, activo, requiere_cambio_clave'
    )
    .order('id_usuario', { ascending: true });

  if (
    usersErr &&
    (usersErr.message ?? '').toLowerCase().includes('requiere_cambio_clave')
  ) {
    migracionPendiente = true;
    const fallbackUsers = await dbClient
      .from('usuarios')
      .select('id_usuario, nombre_completo, username, telefono, rol, activo')
      .order('id_usuario', { ascending: true });

    if (fallbackUsers.error) {
      return { ok: false, error: fallbackUsers.error.message };
    }
    usuariosRaw = (fallbackUsers.data ?? []) as UsuarioAdminRaw[];
  } else if (usersErr) {
    return { ok: false, error: usersErr.message };
  } else {
    usuariosRaw = (usersData ?? []) as UsuarioAdminRaw[];
  }

  const repartidorMap = new Map<
    number,
    {
      placa_vehiculo: string | null;
      zona_ruta_habitual: string | null;
      puede_editar_monto_cobrado: boolean;
    }
  >();

  try {
    const { data: repRows } = await dbClient
      .from('perfil_repartidor')
      .select(
        'id_usuario, placa_vehiculo, zona_ruta_habitual, puede_editar_monto_cobrado'
      );

    for (const r of (repRows ?? []) as {
      id_usuario: number;
      placa_vehiculo: string | null;
      zona_ruta_habitual: string | null;
      puede_editar_monto_cobrado: boolean | null;
    }[]) {
      repartidorMap.set(Number(r.id_usuario), {
        placa_vehiculo: r.placa_vehiculo ?? null,
        zona_ruta_habitual: r.zona_ruta_habitual ?? null,
        puede_editar_monto_cobrado: Boolean(
          r.puede_editar_monto_cobrado ?? true
        ),
      });
    }
  } catch (err) {
    console.warn('[LISTAR PERFIL REPARTIDOR WARN]:', err);
  }

  const usuarios: UsuarioSistemaAdminRow[] = usuariosRaw.map((u) => ({
    id_usuario: Number(u.id_usuario),
    nombre_completo: u.nombre_completo,
    username: u.username,
    telefono: u.telefono ?? '',
    codigo_empleado_sac: u.codigo_empleado_sac ?? null,
    es_cuenta_compartida: Boolean(u.es_cuenta_compartida),
    rol: u.rol,
    activo: Boolean(u.activo),
    requiere_cambio_clave: Boolean(u.requiere_cambio_clave),
    perfil_repartidor: repartidorMap.get(Number(u.id_usuario)) ?? null,
  }));

  return { ok: true, usuarios, migracionPendiente };
}

async function asegurarPerfilCtiUsuario(
  supabaseClient: Awaited<ReturnType<typeof createClient>> | ReturnType<typeof createAdminClient>,
  idUsuario: number,
  rol: RolUsuarioEnum,
  repartidorMeta?: {
    placa_vehiculo: string | null;
    zona_ruta_habitual: string | null;
  }
) {
  if (rol === 'VENDEDOR') {
    await supabaseClient.from('perfil_vendedor').upsert(
      {
        id_usuario: idUsuario,
        codigo_vendedor: `VND-${String(idUsuario).padStart(3, '0')}`,
        porcentaje_comision: 2,
        meta_diaria_kilos: 150,
        permite_venta_sin_stock: true,
      },
      { onConflict: 'id_usuario', ignoreDuplicates: true }
    );
  } else if (rol === 'DESPACHADOR') {
    await supabaseClient.from('perfil_despachador').upsert(
      {
        id_usuario: idUsuario,
        identificador_balanza: 'BALANZA-GANCHO-01',
        impresora_termica_modelo: 'EPSON-TM-T20',
        ancho_papel_mm: 80,
        autorizado_cortesias: true,
      },
      { onConflict: 'id_usuario', ignoreDuplicates: true }
    );
  } else if (rol === 'PRODUCCION') {
    await supabaseClient.from('perfil_produccion').upsert(
      {
        id_usuario: idUsuario,
        turno_planta: 'MAÑANA',
        responsable_camara_frio: true,
        tolerancia_merma_max_pct: 5,
      },
      { onConflict: 'id_usuario', ignoreDuplicates: true }
    );
  } else if (rol === 'REPARTIDOR') {
    await supabaseClient.from('perfil_repartidor').upsert(
      {
        id_usuario: idUsuario,
        placa_vehiculo: repartidorMeta?.placa_vehiculo ?? null,
        zona_ruta_habitual: repartidorMeta?.zona_ruta_habitual ?? null,
        puede_editar_monto_cobrado: true,
      },
      { onConflict: 'id_usuario' }
    );
  } else if (rol === 'ADMINISTRADOR') {
    await supabaseClient.from('perfil_administrador').upsert(
      {
        id_usuario: idUsuario,
        cargo_gerencial: 'Administración General',
        puede_anular_despachos: true,
        puede_exportar_sac: true,
      },
      { onConflict: 'id_usuario', ignoreDuplicates: true }
    );
  }
}

export async function guardarUsuarioAction(
  input: GuardarUsuarioInput
): Promise<
  { ok: true; usuario: UsuarioSistemaAdminRow } | { ok: false; error: string }
> {
  const actor = await getUsuarioConPerfilActivo();
  if (!actor || actor.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede gestionar usuarios del sistema.',
    };
  }

  const nombreCompleto = (input.nombre_completo ?? '').trim();
  const usernameLimpio = (input.username ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
  const telefonoLimpio = (input.telefono ?? '').trim();
  const codigoEmpleadoSac =
    input.codigo_empleado_sac !== undefined
      ? input.codigo_empleado_sac?.trim().toUpperCase() || null
      : undefined;
  const esCuentaCompartida = Boolean(input.es_cuenta_compartida);
  const placaVehiculo = input.placa_vehiculo?.trim().toUpperCase() || null;
  const zonaRutaHabitual = input.zona_ruta_habitual?.trim() || null;
  const passwordLimpia = (input.password ?? '').trim();

  if (!nombreCompleto || usernameLimpio.length < 3) {
    return {
      ok: false,
      error:
        'Completa el nombre completo y un username válido (mínimo 3 caracteres).',
    };
  }

  if (!input.id_usuario && passwordLimpia.length < 6) {
    return {
      ok: false,
      error:
        'La contraseña inicial debe tener al menos 6 caracteres al crear un usuario.',
    };
  }

  if (input.id_usuario && passwordLimpia && passwordLimpia.length < 6) {
    return {
      ok: false,
      error: 'La contraseña debe tener al menos 6 caracteres.',
    };
  }

  if (input.id_usuario === actor.id_usuario && !input.activo) {
    return {
      ok: false,
      error: 'No puedes desactivar tu propia cuenta de administrador.',
    };
  }

  // Si está disponible Service Role Key, usar Auth Admin API + CTI 1:1
  if (hasSupabaseAdminEnv()) {
    const adminClient = createAdminClient();
    const email = `${usernameLimpio}@euroalimentos.com`;

    if (!input.id_usuario) {
      const { data: authCreated, error: authErr } =
        await adminClient.auth.admin.createUser({
          email,
          password: passwordLimpia,
          email_confirm: true,
          user_metadata: {
            nombre_completo: nombreCompleto,
            username: usernameLimpio,
            telefono: telefonoLimpio || null,
            rol: input.rol,
          },
        });

      if (authErr || !authCreated.user) {
        return {
          ok: false,
          error:
            authErr?.message ||
            'No se pudo crear la cuenta en Supabase Auth.',
        };
      }

      // Verificar si un trigger insertó la fila en public.usuarios; sino insertarla
      let { data: userRow } = await adminClient
        .from('usuarios')
        .select(
          'id_usuario, nombre_completo, username, telefono, codigo_empleado_sac, es_cuenta_compartida, rol, activo, requiere_cambio_clave'
        )
        .eq('auth_id', authCreated.user.id)
        .maybeSingle();

      if (!userRow) {
        const { data: inserted, error: insertErr } = await adminClient
          .from('usuarios')
          .insert({
            nombre_completo: nombreCompleto,
            username: usernameLimpio,
            password_hash: 'SUPABASE_AUTH_MANAGED',
            telefono: telefonoLimpio || null,
            codigo_empleado_sac: codigoEmpleadoSac ?? null,
            es_cuenta_compartida: esCuentaCompartida,
            rol: input.rol,
            activo: Boolean(input.activo),
            auth_id: authCreated.user.id,
            requiere_cambio_clave: false,
          })
          .select(
            'id_usuario, nombre_completo, username, telefono, codigo_empleado_sac, es_cuenta_compartida, rol, activo, requiere_cambio_clave'
          )
          .maybeSingle();

        if (insertErr || !inserted) {
          return {
            ok: false,
            error:
              insertErr?.message ||
              'No se pudo registrar el usuario en public.usuarios.',
          };
        }
        userRow = inserted;
      } else {
        const { data: updatedUserMeta } = await adminClient
          .from('usuarios')
          .update({
            ...(codigoEmpleadoSac !== undefined
              ? { codigo_empleado_sac: codigoEmpleadoSac }
              : {}),
            es_cuenta_compartida: esCuentaCompartida,
          })
          .eq('id_usuario', userRow.id_usuario)
          .select(
            'id_usuario, nombre_completo, username, telefono, codigo_empleado_sac, es_cuenta_compartida, rol, activo, requiere_cambio_clave'
          )
          .maybeSingle();
        if (updatedUserMeta) {
          userRow = updatedUserMeta;
        }
      }

      await asegurarPerfilCtiUsuario(
        adminClient,
        Number(userRow.id_usuario),
        input.rol,
        {
          placa_vehiculo: placaVehiculo,
          zona_ruta_habitual: zonaRutaHabitual,
        }
      );

      revalidatePath('/admin/catalogo');
      revalidatePath('/vendedor/nueva-venta');
      revalidatePath('/repartidor');
      return {
        ok: true,
        usuario: {
          id_usuario: Number(userRow.id_usuario),
          nombre_completo: userRow.nombre_completo,
          username: userRow.username,
          telefono: userRow.telefono ?? '',
          codigo_empleado_sac: userRow.codigo_empleado_sac ?? null,
          es_cuenta_compartida: Boolean(userRow.es_cuenta_compartida),
          rol: userRow.rol,
          activo: Boolean(userRow.activo),
          requiere_cambio_clave: Boolean(userRow.requiere_cambio_clave),
          perfil_repartidor:
            input.rol === 'REPARTIDOR'
              ? {
                  placa_vehiculo: placaVehiculo,
                  zona_ruta_habitual: zonaRutaHabitual,
                  puede_editar_monto_cobrado: true,
                }
              : null,
        },
      };
    } else {
      const { data: updatedRow, error: updErr } = await adminClient
        .from('usuarios')
        .update({
          nombre_completo: nombreCompleto,
          username: usernameLimpio,
          telefono: telefonoLimpio || null,
          ...(codigoEmpleadoSac !== undefined
            ? { codigo_empleado_sac: codigoEmpleadoSac }
            : {}),
          es_cuenta_compartida: esCuentaCompartida,
          rol: input.rol,
          activo: Boolean(input.activo),
        })
        .eq('id_usuario', input.id_usuario)
        .select(
          'id_usuario, auth_id, nombre_completo, username, telefono, codigo_empleado_sac, es_cuenta_compartida, rol, activo, requiere_cambio_clave'
        )
        .maybeSingle();

      if (updErr || !updatedRow) {
        return {
          ok: false,
          error: updErr?.message || 'No se pudo actualizar el usuario.',
        };
      }

      if (updatedRow.auth_id) {
        await adminClient.auth.admin.updateUserById(updatedRow.auth_id, {
          ...(passwordLimpia ? { password: passwordLimpia } : {}),
          user_metadata: {
            rol: input.rol,
            id_usuario: updatedRow.id_usuario,
            nombre_completo: nombreCompleto,
            username: usernameLimpio,
          },
        });
      }

      await asegurarPerfilCtiUsuario(
        adminClient,
        Number(updatedRow.id_usuario),
        input.rol,
        {
          placa_vehiculo: placaVehiculo,
          zona_ruta_habitual: zonaRutaHabitual,
        }
      );

      revalidatePath('/admin/catalogo');
      revalidatePath('/vendedor/nueva-venta');
      revalidatePath('/repartidor');
      return {
        ok: true,
        usuario: {
          id_usuario: Number(updatedRow.id_usuario),
          nombre_completo: updatedRow.nombre_completo,
          username: updatedRow.username,
          telefono: updatedRow.telefono ?? '',
          codigo_empleado_sac: updatedRow.codigo_empleado_sac ?? null,
          es_cuenta_compartida: Boolean(updatedRow.es_cuenta_compartida),
          rol: updatedRow.rol,
          activo: Boolean(updatedRow.activo),
          requiere_cambio_clave: Boolean(updatedRow.requiere_cambio_clave),
          perfil_repartidor:
            input.rol === 'REPARTIDOR'
              ? {
                  placa_vehiculo: placaVehiculo,
                  zona_ruta_habitual: zonaRutaHabitual,
                  puede_editar_monto_cobrado: true,
                }
              : null,
        },
      };
    }
  }

  // Sin Service Role Key: usar RPC SECURITY DEFINER
  const supabase = await createClient();
  const { data: rpcData, error: rpcErr } = await supabase.rpc(
    'rpc_admin_guardar_usuario',
    {
      p_admin_id: actor.id_usuario,
      p_id_usuario: input.id_usuario ?? null,
      p_nombre_completo: nombreCompleto,
      p_username: usernameLimpio,
      p_telefono: telefonoLimpio || null,
      p_rol: input.rol,
      p_activo: Boolean(input.activo),
      p_password: passwordLimpia || null,
    }
  );

  if (rpcErr) {
    const msgLower = (rpcErr.message ?? '').toLowerCase();
    if (
      rpcErr.code === 'PGRST202' ||
      msgLower.includes('could not find the function') ||
      msgLower.includes('does not exist')
    ) {
      return {
        ok: false,
        error:
          'Ejecuta supabase/migrations/add_requiere_cambio_clave.sql en el SQL Editor de Supabase para habilitar la creación/edición de usuarios.',
      };
    }
    return {
      ok: false,
      error: rpcErr.message || 'No se pudo guardar el usuario.',
    };
  }

  const parsed = (rpcData ?? {}) as Partial<UsuarioSistemaAdminRow>;
  const idUsuarioFinal = Number(parsed.id_usuario ?? input.id_usuario ?? 0);

  let codigoSacFinal: string | null = parsed.codigo_empleado_sac ?? null;
  if (idUsuarioFinal > 0) {
    const { data: extraUpd, error: extraErr } = await supabase
      .from('usuarios')
      .update({
        ...(codigoEmpleadoSac !== undefined
          ? { codigo_empleado_sac: codigoEmpleadoSac }
          : {}),
        es_cuenta_compartida: esCuentaCompartida,
      })
      .eq('id_usuario', idUsuarioFinal)
      .select('codigo_empleado_sac, es_cuenta_compartida')
      .maybeSingle();

    if (extraErr) {
      return {
        ok: false,
        error: `Usuario guardado, pero no se pudo actualizar configuración SAC/compartida: ${extraErr.message}`,
      };
    }
    codigoSacFinal = extraUpd?.codigo_empleado_sac ?? codigoEmpleadoSac ?? null;

    if (input.rol === 'REPARTIDOR') {
      await asegurarPerfilCtiUsuario(supabase, idUsuarioFinal, 'REPARTIDOR', {
        placa_vehiculo: placaVehiculo,
        zona_ruta_habitual: zonaRutaHabitual,
      });
    }
  }

  revalidatePath('/admin/catalogo');
  revalidatePath('/vendedor/nueva-venta');
  revalidatePath('/repartidor');

  return {
    ok: true,
    usuario: {
      id_usuario: idUsuarioFinal,
      nombre_completo: parsed.nombre_completo ?? nombreCompleto,
      username: parsed.username ?? usernameLimpio,
      telefono: parsed.telefono ?? telefonoLimpio,
      codigo_empleado_sac: codigoSacFinal,
      es_cuenta_compartida: esCuentaCompartida,
      rol: parsed.rol ?? input.rol,
      activo: parsed.activo ?? Boolean(input.activo),
      requiere_cambio_clave: Boolean(parsed.requiere_cambio_clave),
      perfil_repartidor:
        input.rol === 'REPARTIDOR'
          ? {
              placa_vehiculo: placaVehiculo,
              zona_ruta_habitual: zonaRutaHabitual,
              puede_editar_monto_cobrado: true,
            }
          : null,
    },
  };
}

export async function habilitarCambioClaveUsuarioAction(
  id_usuario: number,
  habilitar: boolean
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await getUsuarioConPerfilActivo();
  if (!actor || actor.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede autorizar cambios de contraseña.',
    };
  }

  const dbClient = hasSupabaseAdminEnv()
    ? createAdminClient()
    : await createClient();
  const { data: updatedRow, error } = await dbClient
    .from('usuarios')
    .update({ requiere_cambio_clave: Boolean(habilitar) })
    .eq('id_usuario', id_usuario)
    .select('id_usuario, requiere_cambio_clave')
    .maybeSingle<{ id_usuario: number; requiere_cambio_clave: boolean }>();

  if (error) {
    const msgLower = (error.message ?? '').toLowerCase();
    if (msgLower.includes('requiere_cambio_clave')) {
      return {
        ok: false,
        error:
          'Falta la columna requiere_cambio_clave. Ejecuta supabase/migrations/add_requiere_cambio_clave.sql en Supabase.',
      };
    }
    return { ok: false, error: error.message };
  }

  if (!updatedRow) {
    return {
      ok: false,
      error:
        'No se pudo actualizar el usuario (permiso RLS insuficiente o usuario inexistente). Verifica SUPABASE_SERVICE_ROLE_KEY.',
    };
  }

  revalidatePath('/admin/catalogo');
  revalidatePath('/cambiar-clave');
  return { ok: true };
}

export async function toggleUsuarioActivoAction(
  id_usuario: number,
  activo: boolean
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await getUsuarioConPerfilActivo();
  if (!actor || actor.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede activar o desactivar cuentas.',
    };
  }

  if (id_usuario === actor.id_usuario && !activo) {
    return {
      ok: false,
      error: 'No puedes desactivar tu propia cuenta de administrador.',
    };
  }

  const dbClient = hasSupabaseAdminEnv()
    ? createAdminClient()
    : await createClient();
  const { error } = await dbClient
    .from('usuarios')
    .update({ activo: Boolean(activo) })
    .eq('id_usuario', id_usuario);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath('/admin/catalogo');
  return { ok: true };
}

export interface GuardarClienteInput {
  id_cliente?: number;
  codigo_cliente_sac: string;
  nombre_comercial: string;
  razon_social?: string | null;
  nit_ci?: string;
  telefono?: string;
  direccion?: string | null;
  id_zona: number;
  localidad?: string | null;
  forma_pago_habitual?: TipoVenta;
  plazo_dias?: number;
  limite_credito_bs?: number;
  regla_cortesia_habitual?: string | null;
  observaciones?: string | null;
  activo: boolean;
}

export interface ClienteSacAdminRow {
  id_cliente: number;
  codigo_cliente_sac: string;
  nombre_comercial: string;
  razon_social?: string | null;
  nit_ci: string;
  telefono: string;
  direccion?: string | null;
  id_zona: number;
  localidad?: string | null;
  forma_pago_habitual?: TipoVenta;
  plazo_dias?: number;
  limite_credito_bs?: number;
  regla_cortesia_habitual?: string | null;
  observaciones?: string | null;
  activo: boolean;
}

export async function guardarClienteAction(
  input: GuardarClienteInput
): Promise<
  { ok: true; cliente: ClienteSacAdminRow } | { ok: false; error: string }
> {
  const actor = await getUsuarioConPerfilActivo();
  if (!actor || actor.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede gestionar clientes SAC.',
    };
  }

  const codigoSac = (input.codigo_cliente_sac ?? '').trim().toUpperCase();
  const nombreComercial = (input.nombre_comercial ?? '').trim();

  if (!codigoSac || !nombreComercial) {
    return {
      ok: false,
      error: 'El Código Cliente SAC y Nombre Comercial son obligatorios.',
    };
  }

  if (!Number.isInteger(input.id_zona) || input.id_zona <= 0) {
    return {
      ok: false,
      error: 'Selecciona una Zona / Mercado válida.',
    };
  }

  const formaPagoInput: TipoVenta | undefined =
    input.forma_pago_habitual !== undefined
      ? input.forma_pago_habitual === 'CREDITO'
        ? 'CREDITO'
        : 'CONTADO'
      : undefined;

  const plazoDiasInput =
    input.plazo_dias !== undefined
      ? Math.trunc(Number(input.plazo_dias))
      : undefined;

  if (
    plazoDiasInput !== undefined &&
    (!Number.isFinite(plazoDiasInput) || plazoDiasInput < 0)
  ) {
    return {
      ok: false,
      error: 'El plazo en días no puede ser negativo.',
    };
  }

  const limiteCreditoInput =
    input.limite_credito_bs !== undefined
      ? Number(Number(input.limite_credito_bs).toFixed(2))
      : undefined;

  if (
    limiteCreditoInput !== undefined &&
    (!Number.isFinite(limiteCreditoInput) || limiteCreditoInput < 0)
  ) {
    return {
      ok: false,
      error: 'El límite de crédito en Bs. no puede ser negativo.',
    };
  }

  const isEdit = Boolean(input.id_cliente && input.id_cliente > 0);
  const CLIENTE_SELECT =
    'id_cliente, codigo_cliente_sac, nombre_comercial, razon_social, nit_ci, telefono, direccion, id_zona, localidad, forma_pago_habitual, plazo_dias, limite_credito_bs, regla_cortesia_habitual, observaciones, activo';

  const supabase = await createClient();
  let query;

  if (isEdit && input.id_cliente) {
    const updatePayload: {
      codigo_cliente_sac: string;
      nombre_comercial: string;
      nit_ci: string | null;
      telefono: string | null;
      id_zona: number;
      activo: boolean;
      razon_social?: string | null;
      direccion?: string | null;
      localidad?: string | null;
      forma_pago_habitual?: TipoVenta;
      plazo_dias?: number;
      limite_credito_bs?: number;
      regla_cortesia_habitual?: string | null;
      observaciones?: string | null;
    } = {
      codigo_cliente_sac: codigoSac,
      nombre_comercial: nombreComercial,
      nit_ci: (input.nit_ci ?? '').trim() || null,
      telefono: (input.telefono ?? '').trim() || null,
      id_zona: input.id_zona,
      activo: Boolean(input.activo),
    };

    if (input.razon_social !== undefined) {
      updatePayload.razon_social = input.razon_social?.trim() || nombreComercial;
    }
    if (input.direccion !== undefined) {
      updatePayload.direccion = input.direccion?.trim() || null;
    }
    if (input.localidad !== undefined) {
      updatePayload.localidad = input.localidad?.trim() || null;
    }
    if (formaPagoInput !== undefined) {
      updatePayload.forma_pago_habitual = formaPagoInput;
      if (formaPagoInput === 'CONTADO') {
        updatePayload.plazo_dias = 0;
      }
    }
    if (plazoDiasInput !== undefined && formaPagoInput !== 'CONTADO') {
      updatePayload.plazo_dias = plazoDiasInput;
    }
    if (limiteCreditoInput !== undefined) {
      updatePayload.limite_credito_bs = limiteCreditoInput;
    }
    if (input.regla_cortesia_habitual !== undefined) {
      updatePayload.regla_cortesia_habitual =
        input.regla_cortesia_habitual?.trim() || null;
    }
    if (input.observaciones !== undefined) {
      updatePayload.observaciones = input.observaciones?.trim() || null;
    }

    query = supabase
      .from('clientes')
      .update(updatePayload)
      .eq('id_cliente', input.id_cliente);
  } else {
    const formaFinal: TipoVenta = formaPagoInput ?? 'CONTADO';
    query = supabase.from('clientes').insert({
      codigo_cliente_sac: codigoSac,
      nombre_comercial: nombreComercial,
      razon_social: input.razon_social?.trim() || nombreComercial,
      nit_ci: (input.nit_ci ?? '').trim() || null,
      telefono: (input.telefono ?? '').trim() || null,
      direccion: input.direccion?.trim() || null,
      id_zona: input.id_zona,
      localidad: input.localidad?.trim() || null,
      forma_pago_habitual: formaFinal,
      plazo_dias: formaFinal === 'CREDITO' ? (plazoDiasInput ?? 0) : 0,
      limite_credito_bs: limiteCreditoInput ?? 0,
      regla_cortesia_habitual:
        input.regla_cortesia_habitual?.trim() || null,
      observaciones: input.observaciones?.trim() || null,
      activo: Boolean(input.activo),
    });
  }

  const { data, error } = await query.select(CLIENTE_SELECT).maybeSingle();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message || 'No se pudo guardar el cliente SAC.',
    };
  }

  revalidatePath('/admin/catalogo');
  revalidatePath('/vendedor/nueva-venta');
  revalidatePath('/admin/historial');
  revalidatePath('/admin/reportes');
  revalidatePath('/admin/kardex');

  return {
    ok: true,
    cliente: {
      id_cliente: Number(data.id_cliente),
      codigo_cliente_sac: data.codigo_cliente_sac,
      nombre_comercial: data.nombre_comercial,
      razon_social: data.razon_social ?? null,
      nit_ci: data.nit_ci ?? '',
      telefono: data.telefono ?? '',
      direccion: data.direccion ?? null,
      id_zona: Number(data.id_zona),
      localidad: data.localidad ?? null,
      forma_pago_habitual:
        data.forma_pago_habitual === 'CREDITO' ? 'CREDITO' : 'CONTADO',
      plazo_dias: Number(data.plazo_dias ?? 0),
      limite_credito_bs: Number(data.limite_credito_bs ?? 0),
      regla_cortesia_habitual: data.regla_cortesia_habitual ?? null,
      observaciones: data.observaciones ?? null,
      activo: Boolean(data.activo),
    },
  };
}

export async function toggleClienteActivoAction(
  id_cliente: number,
  activo: boolean
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await getUsuarioConPerfilActivo();
  if (!actor || actor.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede modificar clientes SAC.',
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('clientes')
    .update({ activo: Boolean(activo) })
    .eq('id_cliente', id_cliente);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath('/admin/catalogo');
  revalidatePath('/vendedor/nueva-venta');
  return { ok: true };
}

export interface GuardarZonaInput {
  id_zona?: number;
  nombre_zona: string;
  ciudad: string;
  activo: boolean;
}

export interface ZonaMercadoAdminRow {
  id_zona: number;
  nombre_zona: string;
  ciudad: string;
  activo: boolean;
}

export async function guardarZonaAction(
  input: GuardarZonaInput
): Promise<
  { ok: true; zona: ZonaMercadoAdminRow } | { ok: false; error: string }
> {
  const actor = await getUsuarioConPerfilActivo();
  if (!actor || actor.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede gestionar zonas de mercado.',
    };
  }

  const nombreZona = (input.nombre_zona ?? '').trim();
  const ciudad = (input.ciudad ?? '').trim() || 'La Paz';

  if (!nombreZona) {
    return {
      ok: false,
      error: 'El nombre de la zona es obligatorio.',
    };
  }

  const supabase = await createClient();
  const query =
    input.id_zona && input.id_zona > 0
      ? supabase
          .from('zonas_mercado')
          .update({
            nombre_zona: nombreZona,
            ciudad,
            activo: Boolean(input.activo),
          })
          .eq('id_zona', input.id_zona)
      : supabase.from('zonas_mercado').insert({
          nombre_zona: nombreZona,
          ciudad,
          activo: Boolean(input.activo),
        });

  const { data, error } = await query
    .select('id_zona, nombre_zona, ciudad, activo')
    .maybeSingle();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message || 'No se pudo guardar la zona de mercado.',
    };
  }

  revalidatePath('/admin/catalogo');
  revalidatePath('/vendedor/nueva-venta');

  return {
    ok: true,
    zona: {
      id_zona: Number(data.id_zona),
      nombre_zona: data.nombre_zona,
      ciudad: data.ciudad,
      activo: Boolean(data.activo),
    },
  };
}

// ============================================================================
// REPORTES SAC DESGLOSADOS Y REPORTE SEMANAL DE INVENTARIO / PRODUCCIÓN
// ============================================================================

export interface VentasDesglosadasFiltros {
  fechaInicio?: string;
  fechaFin?: string;
  estado?: EstadoPedidoEnum;
  tipoVenta?: TipoVenta;
  idZona?: number;
  idVendedor?: number;
  limit?: number;
}

export async function obtenerVentasDesglosadasSacAction(
  filtros: VentasDesglosadasFiltros = {}
): Promise<
  { ok: true; rows: VwVentasDesglosadasSac[] } | { ok: false; error: string }
> {
  const actor = await getUsuarioConPerfilActivo();
  if (!actor || actor.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede consultar ventas desglosadas SAC.',
    };
  }

  const supabase = await createClient();
  let query = supabase
    .from('vw_ventas_desglosadas_sac')
    .select(
      'id_pedido, id_detalle, nro_nota, nro_documento_sac, fecha_venta, fecha_despacho, tipo_venta, plazo_dias, id_cliente, codigo_cliente, cliente, razon_social, nit_ci, id_zona, zona_mercado, localidad, id_vendedor, codigo_empleado_sac, vendedor, id_producto, codigo_sku, nombre_producto, categoria, formato, unidad_medida, peso_unidad_kilos, es_cortesia, kilos_estimados, cantidad_final_kilos, cantidad_facturada_unidad_o_kg, precio_unitario_congelado, subtotal_bs, estado'
    );

  if (filtros.fechaInicio) {
    query = query.gte('fecha_venta', filtros.fechaInicio);
  }
  if (filtros.fechaFin) {
    query = query.lte('fecha_venta', filtros.fechaFin);
  }
  if (filtros.estado) {
    query = query.eq('estado', filtros.estado);
  }
  if (filtros.tipoVenta) {
    query = query.eq('tipo_venta', filtros.tipoVenta);
  }
  if (filtros.idZona && Number.isInteger(filtros.idZona)) {
    query = query.eq('id_zona', filtros.idZona);
  }
  if (filtros.idVendedor && Number.isInteger(filtros.idVendedor)) {
    query = query.eq('id_vendedor', filtros.idVendedor);
  }

  const limit =
    filtros.limit && filtros.limit > 0 && filtros.limit <= 5000
      ? filtros.limit
      : 1000;

  const [{ data, error }, { data: productosData, error: productosError }] =
    await Promise.all([
      query
        .order('fecha_venta', { ascending: false })
        .order('id_pedido', { ascending: false })
        .order('id_detalle', { ascending: true })
        .limit(limit),
      supabase
        .from('productos')
        .select('id_producto, costo_unitario_bs, unidad_medida, peso_unidad_kilos'),
    ]);

  if (error) {
    return {
      ok: false,
      error:
        error.message || 'No se pudo consultar vw_ventas_desglosadas_sac.',
    };
  }

  const productoMap = new Map<
    number,
    {
      costo_unitario_bs: number;
      unidad_medida: string;
      peso_unidad_kilos: number;
    }
  >();

  if (!productosError && Array.isArray(productosData)) {
    for (const p of productosData) {
      const idProd = Number(p.id_producto);
      if (!Number.isFinite(idProd) || idProd <= 0) continue;
      productoMap.set(idProd, {
        costo_unitario_bs: Number(p.costo_unitario_bs ?? 0),
        unidad_medida: String(p.unidad_medida ?? 'KILO'),
        peso_unidad_kilos: Number(p.peso_unidad_kilos ?? 1) || 1,
      });
    }
  }

  const rows: VwVentasDesglosadasSac[] = ((data ?? []) as Record<string, unknown>[]).map(
    (r) => {
      const idProd = Number(r.id_producto ?? 0);
      const prodLookup = productoMap.get(idProd);
      const unidadMedida = String(
        r.unidad_medida ?? prodLookup?.unidad_medida ?? 'KILO'
      ).trim() || 'KILO';
      const pesoUnidad =
        Number(r.peso_unidad_kilos ?? prodLookup?.peso_unidad_kilos ?? 1) || 1;
      const costoUnitario = Number(
        r.costo_unitario_bs ?? prodLookup?.costo_unitario_bs ?? 0
      );

      return {
        id_pedido: Number(r.id_pedido),
        id_detalle: Number(r.id_detalle),
        nro_nota:
          r.nro_nota !== null && r.nro_nota !== undefined
            ? Number(r.nro_nota)
            : null,
        nro_documento_sac:
          r.nro_documento_sac !== null && r.nro_documento_sac !== undefined
            ? Number(r.nro_documento_sac)
            : null,
        fecha_venta: String(r.fecha_venta ?? ''),
        fecha_despacho: r.fecha_despacho ? String(r.fecha_despacho) : null,
        tipo_venta: r.tipo_venta === 'CREDITO' ? 'CREDITO' : 'CONTADO',
        plazo_dias: Number(r.plazo_dias ?? 0),
        id_cliente: Number(r.id_cliente),
        codigo_cliente: String(r.codigo_cliente ?? ''),
        cliente: String(r.cliente ?? ''),
        razon_social: r.razon_social ? String(r.razon_social) : null,
        nit_ci: r.nit_ci ? String(r.nit_ci) : null,
        id_zona: Number(r.id_zona ?? 0),
        zona_mercado: String(r.zona_mercado ?? ''),
        localidad: r.localidad ? String(r.localidad) : null,
        id_vendedor: Number(r.id_vendedor ?? 0),
        codigo_empleado_sac: r.codigo_empleado_sac
          ? String(r.codigo_empleado_sac)
          : null,
        vendedor: String(r.vendedor ?? ''),
        id_producto: idProd,
        codigo_sku: String(r.codigo_sku ?? ''),
        nombre_producto: String(r.nombre_producto ?? ''),
        categoria: String(r.categoria ?? ''),
        formato:
          r.formato === 'VACIO' || r.formato === 'UNIDAD' ? r.formato : 'GRANEL',
        unidad_medida: unidadMedida,
        peso_unidad_kilos: pesoUnidad,
        es_cortesia: Boolean(r.es_cortesia),
        kilos_estimados: Number(r.kilos_estimados ?? 0),
        cantidad_final_kilos: Number(r.cantidad_final_kilos ?? 0),
        cantidad_facturada_unidad_o_kg: Number(
          r.cantidad_facturada_unidad_o_kg ?? 0
        ),
        precio_unitario_congelado: Number(r.precio_unitario_congelado ?? 0),
        costo_unitario_bs: Number.isFinite(costoUnitario) ? costoUnitario : 0,
        subtotal_bs: Number(r.subtotal_bs ?? 0),
        estado:
          r.estado === 'DESPACHADO' || r.estado === 'ANULADO'
            ? r.estado
            : 'PENDIENTE',
      };
    }
  );

  return { ok: true, rows };
}

export interface ReporteSemanalInventarioFila {
  id_producto: number;
  codigo: string;
  descripcion: string;
  formato: string;
  unidad_medida: string;
  saldo_inicial: number;
  ingresos_produccion: number;
  transformacion_granel_a_vacio: number;
  merma_por_escurrido: number;
  total_ventas_despachadas: number;
  total_salidas_por_cortesia: number;
  reingresos_anulacion_rebotes: number;
  ajustes_auditoria: number;
  saldo_final: number;
}

export interface ReporteSemanalInventarioData {
  fecha_inicio: string;
  fecha_fin: string;
  filas: ReporteSemanalInventarioFila[];
  totales: Omit<
    ReporteSemanalInventarioFila,
    'id_producto' | 'codigo' | 'descripcion' | 'formato' | 'unidad_medida'
  >;
}

function obtenerSemanaCierreSabadoBolivia(): {
  fechaInicio: string;
  fechaFin: string;
} {
  const hoyIso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const [y, m, d] = hoyIso.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = utcDate.getUTCDay(); // 0 = Domingo .. 6 = Sábado
  const offsetLunes = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const lunes = new Date(utcDate);
  lunes.setUTCDate(utcDate.getUTCDate() + offsetLunes);

  const sabado = new Date(lunes);
  sabado.setUTCDate(lunes.getUTCDate() + 5);

  return {
    fechaInicio: lunes.toISOString().slice(0, 10),
    fechaFin: sabado.toISOString().slice(0, 10),
  };
}

function round3(n: number): number {
  return Number(n.toFixed(3));
}

/**
 * Genera el Reporte Semanal único de Inventario y Producción (cierre de sábados)
 * con las 10 columnas contables conciliadas contra Kardex y Transformaciones.
 */
export async function obtenerReporteSemanalInventarioAction(
  filtros: { fechaInicio?: string; fechaFin?: string } = {}
): Promise<
  | { ok: true; data: ReporteSemanalInventarioData }
  | { ok: false; error: string }
> {
  const actor = await getUsuarioConPerfilActivo();
  if (
    !actor ||
    (actor.rol !== 'ADMINISTRADOR' && actor.rol !== 'PRODUCCION')
  ) {
    return {
      ok: false,
      error:
        'Solo ADMINISTRADOR o PRODUCCION pueden generar el reporte semanal de inventario.',
    };
  }

  const semanaDefault = obtenerSemanaCierreSabadoBolivia();
  const fechaInicio =
    filtros.fechaInicio && /^\d{4}-\d{2}-\d{2}$/.test(filtros.fechaInicio)
      ? filtros.fechaInicio
      : semanaDefault.fechaInicio;
  const fechaFin =
    filtros.fechaFin && /^\d{4}-\d{2}-\d{2}$/.test(filtros.fechaFin)
      ? filtros.fechaFin
      : semanaDefault.fechaFin;

  const inicioTs = `${fechaInicio}T00:00:00-04:00`;
  const finTs = `${fechaFin}T23:59:59.999-04:00`;

  const supabase = await createClient();

  const [prodRes, kardexRes, transfRes] = await Promise.all([
    supabase
      .from('productos')
      .select(
        'id_producto, codigo_sku, nombre_producto, formato, unidad_medida, stock_fisico_kilos'
      )
      .eq('activo', true)
      .order('codigo_sku', { ascending: true }),
    supabase
      .from('movimientos_kardex')
      .select(
        'id_movimiento, id_producto, tipo_movimiento, cantidad_kilos, saldo_anterior_kilos, saldo_nuevo_kilos, fecha_movimiento'
      )
      .gte('fecha_movimiento', inicioTs)
      .order('fecha_movimiento', { ascending: true })
      .order('id_movimiento', { ascending: true }),
    supabase
      .from('transformaciones_inventario')
      .select(
        'id_producto_origen, id_producto_destino, kilos_origen_usados, kilos_destino_obtenidos, merma_kilos'
      )
      .gte('fecha_transformacion', inicioTs)
      .lte('fecha_transformacion', finTs),
  ]);

  const queryErr = prodRes.error ?? kardexRes.error ?? transfRes.error;
  if (queryErr) {
    return {
      ok: false,
      error:
        queryErr.message ||
        'No se pudo consolidar el reporte semanal de inventario.',
    };
  }

  const finEpoch = new Date(finTs).getTime();

  interface MovSemanalRaw {
    id_movimiento: number;
    id_producto: number;
    tipo_movimiento: TipoMovimientoEnum;
    cantidad_kilos: number;
    saldo_anterior_kilos: number;
    saldo_nuevo_kilos: number;
    fecha_movimiento: string;
  }

  const movsPorProducto = new Map<number, MovSemanalRaw[]>();
  for (const raw of (kardexRes.data ?? []) as MovSemanalRaw[]) {
    const lista = movsPorProducto.get(raw.id_producto) ?? [];
    lista.push(raw);
    movsPorProducto.set(raw.id_producto, lista);
  }

  const transfSalidaPorOrigen = new Map<
    number,
    { destinoObtenido: number; merma: number }
  >();
  const transfEntradaPorDestino = new Map<number, number>();

  for (const tr of (transfRes.data ?? []) as {
    id_producto_origen: number;
    id_producto_destino: number;
    kilos_origen_usados: number;
    kilos_destino_obtenidos: number;
    merma_kilos: number | null;
  }[]) {
    const usado = Number(tr.kilos_origen_usados ?? 0);
    const obtenido = Number(tr.kilos_destino_obtenidos ?? 0);
    const merma =
      tr.merma_kilos !== null && tr.merma_kilos !== undefined
        ? Number(tr.merma_kilos)
        : Math.max(0, usado - obtenido);

    const prevOrig = transfSalidaPorOrigen.get(tr.id_producto_origen) ?? {
      destinoObtenido: 0,
      merma: 0,
    };
    prevOrig.destinoObtenido += obtenido;
    prevOrig.merma += merma;
    transfSalidaPorOrigen.set(tr.id_producto_origen, prevOrig);

    transfEntradaPorDestino.set(
      tr.id_producto_destino,
      (transfEntradaPorDestino.get(tr.id_producto_destino) ?? 0) + obtenido
    );
  }

  const filas: ReporteSemanalInventarioFila[] = [];

  for (const prod of (prodRes.data ?? []) as {
    id_producto: number;
    codigo_sku: string;
    nombre_producto: string;
    formato: string;
    unidad_medida: string | null;
    stock_fisico_kilos: number;
  }[]) {
    const movsDesdeInicio = movsPorProducto.get(prod.id_producto) ?? [];
    const movsSemana = movsDesdeInicio.filter(
      (m) => new Date(m.fecha_movimiento).getTime() <= finEpoch
    );

    const saldoInicial =
      movsDesdeInicio.length > 0
        ? Number(movsDesdeInicio[0].saldo_anterior_kilos ?? 0)
        : Number(prod.stock_fisico_kilos ?? 0);

    let ingresosProduccion = 0;
    let totalVentasDespachadas = 0;
    let totalSalidasCortesia = 0;
    let reingresosAnulacion = 0;
    let ajustesAuditoria = 0;
    let salidaTransfKardex = 0;
    let entradaTransfKardex = 0;

    for (const m of movsSemana) {
      const cant = Number(m.cantidad_kilos ?? 0);
      switch (m.tipo_movimiento) {
        case 'INGRESO_PRODUCCION':
          ingresosProduccion += Math.abs(cant);
          break;
        case 'SALIDA_VENTA':
          totalVentasDespachadas += Math.abs(cant);
          break;
        case 'SALIDA_CORTESIA':
          totalSalidasCortesia += Math.abs(cant);
          break;
        case 'REINGRESO_ANULACION':
          reingresosAnulacion += Math.abs(cant);
          break;
        case 'SALIDA_TRANSFORMACION':
          salidaTransfKardex += Math.abs(cant);
          break;
        case 'ENTRADA_TRANSFORMACION':
          entradaTransfKardex += Math.abs(cant);
          break;
        case 'AJUSTE_AUDITORIA':
          ajustesAuditoria += cant;
          break;
      }
    }

    const transfOrig = transfSalidaPorOrigen.get(prod.id_producto);
    const transfDest = transfEntradaPorDestino.get(prod.id_producto) ?? 0;

    const salidaTransformadaNeta = transfOrig
      ? transfOrig.destinoObtenido
      : salidaTransfKardex;
    const mermaEscurrido = transfOrig ? transfOrig.merma : 0;
    const entradaTransformada = transfDest > 0 ? transfDest : entradaTransfKardex;

    const transformacionGranelAVacio = round3(
      entradaTransformada - salidaTransformadaNeta
    );

    const saldoFinal =
      movsSemana.length > 0
        ? Number(movsSemana[movsSemana.length - 1].saldo_nuevo_kilos ?? 0)
        : saldoInicial;

    filas.push({
      id_producto: prod.id_producto,
      codigo: prod.codigo_sku,
      descripcion: `${prod.nombre_producto} (${prod.formato})`,
      formato: prod.formato,
      unidad_medida: prod.unidad_medida ?? 'KILO',
      saldo_inicial: round3(saldoInicial),
      ingresos_produccion: round3(ingresosProduccion),
      transformacion_granel_a_vacio: transformacionGranelAVacio,
      merma_por_escurrido: round3(mermaEscurrido),
      total_ventas_despachadas: round3(totalVentasDespachadas),
      total_salidas_por_cortesia: round3(totalSalidasCortesia),
      reingresos_anulacion_rebotes: round3(reingresosAnulacion),
      ajustes_auditoria: round3(ajustesAuditoria),
      saldo_final: round3(saldoFinal),
    });
  }

  const totales = filas.reduce(
    (acc, row) => ({
      saldo_inicial: round3(acc.saldo_inicial + row.saldo_inicial),
      ingresos_produccion: round3(
        acc.ingresos_produccion + row.ingresos_produccion
      ),
      transformacion_granel_a_vacio: round3(
        acc.transformacion_granel_a_vacio + row.transformacion_granel_a_vacio
      ),
      merma_por_escurrido: round3(
        acc.merma_por_escurrido + row.merma_por_escurrido
      ),
      total_ventas_despachadas: round3(
        acc.total_ventas_despachadas + row.total_ventas_despachadas
      ),
      total_salidas_por_cortesia: round3(
        acc.total_salidas_por_cortesia + row.total_salidas_por_cortesia
      ),
      reingresos_anulacion_rebotes: round3(
        acc.reingresos_anulacion_rebotes + row.reingresos_anulacion_rebotes
      ),
      ajustes_auditoria: round3(acc.ajustes_auditoria + row.ajustes_auditoria),
      saldo_final: round3(acc.saldo_final + row.saldo_final),
    }),
    {
      saldo_inicial: 0,
      ingresos_produccion: 0,
      transformacion_granel_a_vacio: 0,
      merma_por_escurrido: 0,
      total_ventas_despachadas: 0,
      total_salidas_por_cortesia: 0,
      reingresos_anulacion_rebotes: 0,
      ajustes_auditoria: 0,
      saldo_final: 0,
    }
  );

  return {
    ok: true,
    data: {
      fecha_inicio: fechaInicio,
      fecha_fin: fechaFin,
      filas,
      totales,
    },
  };
}

export interface MovimientoKardexAuditoriaRow {
  id_movimiento: number;
  fecha_movimiento: string;
  id_producto: number;
  codigo_sku: string;
  nombre_producto: string;
  formato: string;
  unidad_medida: string;
  tipo_movimiento: TipoMovimientoEnum;
  variacion_kilos: number;
  saldo_anterior_kilos: number;
  saldo_nuevo_kilos: number;
  referencia_pedido_id: number | null;
  nro_nota_venta: number | null;
  nro_documento_sac: number | null;
  codigo_lote_interno: string | null;
  id_usuario: number;
  responsable: string;
  observacion: string | null;
}

export interface BitacoraKardexFiltros {
  fechaInicio?: string;
  fechaFin?: string;
  idProducto?: number;
  tipoMovimiento?: TipoMovimientoEnum | 'TODOS';
  limit?: number;
}

/**
 * Consulta la bitácora detallada de `public.movimientos_kardex` para auditoría
 * interna en pantalla (sin exportación Excel), enriquecida con producto,
 * responsable, nota de venta y lote interno.
 */
export async function obtenerBitacoraMovimientosKardexAction(
  filtros: BitacoraKardexFiltros = {}
): Promise<
  | { ok: true; rows: MovimientoKardexAuditoriaRow[] }
  | { ok: false; error: string }
> {
  const actor = await getUsuarioConPerfilActivo();
  if (!actor || actor.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede consultar la auditoría de Kardex.',
    };
  }

  const semanaDefault = obtenerSemanaCierreSabadoBolivia();
  const fechaInicio =
    filtros.fechaInicio && /^\d{4}-\d{2}-\d{2}$/.test(filtros.fechaInicio)
      ? filtros.fechaInicio
      : semanaDefault.fechaInicio;
  const fechaFin =
    filtros.fechaFin && /^\d{4}-\d{2}-\d{2}$/.test(filtros.fechaFin)
      ? filtros.fechaFin
      : semanaDefault.fechaFin;

  const limit =
    filtros.limit && filtros.limit > 0 && filtros.limit <= 3000
      ? filtros.limit
      : 1500;

  const hasServiceRole = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
  const adminDb = hasServiceRole ? createAdminClient() : await createClient();

  let movQuery = adminDb
    .from('movimientos_kardex')
    .select(
      'id_movimiento, id_producto, id_usuario, tipo_movimiento, cantidad_kilos, saldo_anterior_kilos, saldo_nuevo_kilos, referencia_pedido_id, observacion, fecha_movimiento'
    )
    .gte('fecha_movimiento', `${fechaInicio}T00:00:00-04:00`)
    .lte('fecha_movimiento', `${fechaFin}T23:59:59.999-04:00`);

  if (
    filtros.idProducto &&
    Number.isInteger(filtros.idProducto) &&
    filtros.idProducto > 0
  ) {
    movQuery = movQuery.eq('id_producto', filtros.idProducto);
  }

  if (filtros.tipoMovimiento && filtros.tipoMovimiento !== 'TODOS') {
    movQuery = movQuery.eq('tipo_movimiento', filtros.tipoMovimiento);
  }

  const [movRes, prodRes, usersRes] = await Promise.all([
    movQuery
      .order('fecha_movimiento', { ascending: false })
      .order('id_movimiento', { ascending: false })
      .limit(limit),
    adminDb
      .from('productos')
      .select('id_producto, codigo_sku, nombre_producto, formato, unidad_medida'),
    adminDb.from('usuarios').select('id_usuario, nombre_completo'),
  ]);

  if (movRes.error) {
    return {
      ok: false,
      error:
        movRes.error.message ||
        'No se pudo consultar la bitácora de movimientos_kardex.',
    };
  }

  interface MovRaw {
    id_movimiento: number;
    id_producto: number;
    id_usuario: number;
    tipo_movimiento: TipoMovimientoEnum;
    cantidad_kilos: number;
    saldo_anterior_kilos: number;
    saldo_nuevo_kilos: number;
    referencia_pedido_id: number | null;
    observacion: string | null;
    fecha_movimiento: string;
  }

  const movimientosRaw = (movRes.data ?? []) as MovRaw[];

  const pedidoIds = Array.from(
    new Set(
      movimientosRaw
        .map((m) => m.referencia_pedido_id)
        .filter((id): id is number => id !== null && Number.isInteger(id))
    )
  );
  const movIngresoIds = Array.from(
    new Set(
      movimientosRaw
        .filter((m) => m.tipo_movimiento === 'INGRESO_PRODUCCION')
        .map((m) => Number(m.id_movimiento))
    )
  );

  const [pedidosRes, lotesRes] = await Promise.all([
    pedidoIds.length > 0
      ? adminDb
          .from('pedidos')
          .select('id_pedido, nro_nota_venta, nro_documento_sac')
          .in('id_pedido', pedidoIds)
      : Promise.resolve({ data: [], error: null }),
    movIngresoIds.length > 0
      ? adminDb
          .from('lotes_produccion')
          .select('id_movimiento, codigo_lote_interno')
          .in('id_movimiento', movIngresoIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const prodMap = new Map<
    number,
    {
      codigo_sku: string;
      nombre_producto: string;
      formato: string;
      unidad_medida: string;
    }
  >();
  for (const p of (prodRes.data ?? []) as {
    id_producto: number;
    codigo_sku: string;
    nombre_producto: string;
    formato: string;
    unidad_medida: string | null;
  }[]) {
    prodMap.set(Number(p.id_producto), {
      codigo_sku: String(p.codigo_sku ?? ''),
      nombre_producto: String(p.nombre_producto ?? ''),
      formato: String(p.formato ?? 'GRANEL'),
      unidad_medida: String(p.unidad_medida ?? 'KILO'),
    });
  }

  const userMap = new Map<number, string>();
  for (const u of (usersRes.data ?? []) as {
    id_usuario: number;
    nombre_completo: string;
  }[]) {
    userMap.set(Number(u.id_usuario), String(u.nombre_completo ?? 'Usuario'));
  }

  const pedidoMap = new Map<
    number,
    { nro_nota_venta: number | null; nro_documento_sac: number | null }
  >();
  if (!pedidosRes.error) {
    for (const ped of (pedidosRes.data ?? []) as {
      id_pedido: number;
      nro_nota_venta: number | null;
      nro_documento_sac: number | null;
    }[]) {
      pedidoMap.set(Number(ped.id_pedido), {
        nro_nota_venta:
          ped.nro_nota_venta !== null && ped.nro_nota_venta !== undefined
            ? Number(ped.nro_nota_venta)
            : null,
        nro_documento_sac:
          ped.nro_documento_sac !== null && ped.nro_documento_sac !== undefined
            ? Number(ped.nro_documento_sac)
            : null,
      });
    }
  }

  const loteMap = new Map<number, string>();
  if (!lotesRes.error) {
    for (const l of (lotesRes.data ?? []) as {
      id_movimiento: number;
      codigo_lote_interno: string;
    }[]) {
      loteMap.set(Number(l.id_movimiento), String(l.codigo_lote_interno ?? ''));
    }
  }

  const rows: MovimientoKardexAuditoriaRow[] = movimientosRaw.map((m) => {
    const idProd = Number(m.id_producto);
    const idUser = Number(m.id_usuario);
    const idMov = Number(m.id_movimiento);
    const prod = prodMap.get(idProd);
    const ped =
      m.referencia_pedido_id !== null
        ? pedidoMap.get(Number(m.referencia_pedido_id))
        : undefined;

    const saldoAnt = Number(m.saldo_anterior_kilos ?? 0);
    const saldoNuevo = Number(m.saldo_nuevo_kilos ?? 0);
    const deltaReal = round3(saldoNuevo - saldoAnt);
    const cantAbs = Math.abs(Number(m.cantidad_kilos ?? 0));
    const esSalida =
      m.tipo_movimiento === 'SALIDA_VENTA' ||
      m.tipo_movimiento === 'SALIDA_CORTESIA' ||
      m.tipo_movimiento === 'SALIDA_TRANSFORMACION';
    const variacion =
      deltaReal !== 0 ? deltaReal : round3(esSalida ? -cantAbs : cantAbs);

    return {
      id_movimiento: idMov,
      fecha_movimiento: String(m.fecha_movimiento ?? ''),
      id_producto: idProd,
      codigo_sku: prod?.codigo_sku ?? `SKU-${idProd}`,
      nombre_producto: prod?.nombre_producto ?? 'Producto sin nombre',
      formato: prod?.formato ?? 'GRANEL',
      unidad_medida: prod?.unidad_medida ?? 'KILO',
      tipo_movimiento: m.tipo_movimiento,
      variacion_kilos: variacion,
      saldo_anterior_kilos: round3(saldoAnt),
      saldo_nuevo_kilos: round3(saldoNuevo),
      referencia_pedido_id:
        m.referencia_pedido_id !== null
          ? Number(m.referencia_pedido_id)
          : null,
      nro_nota_venta: ped?.nro_nota_venta ?? null,
      nro_documento_sac: ped?.nro_documento_sac ?? null,
      codigo_lote_interno: loteMap.get(idMov) ?? null,
      id_usuario: idUser,
      responsable: userMap.get(idUser) ?? `Usuario #${idUser}`,
      observacion: m.observacion ? String(m.observacion) : null,
    };
  });

  return { ok: true, rows };
}

// ============================================================================
// AUDITORÍA HISTÓRICA DE PRECIOS POR PRODUCTO (ADMINISTRACIÓN EXCLUSIVA)
// ============================================================================

export interface HistorialPrecioProductoAdminRow {
  id_historial: number;
  id_producto: number;
  tipo_registro: 'CAMBIO_CATALOGO' | 'VENTA_ADMIN_ESPECIAL';
  precio_anterior_bs: number;
  precio_nuevo_bs: number;
  id_pedido: number | null;
  nro_nota_venta: number | null;
  id_cliente: number | null;
  cliente_nombre: string | null;
  codigo_cliente_sac: string | null;
  id_usuario: number;
  usuario_nombre: string;
  motivo: string | null;
  fecha_registro: string;
}

export async function obtenerHistorialPreciosProductoAction(
  idProducto: number
): Promise<
  | { ok: true; historial: HistorialPrecioProductoAdminRow[] }
  | { ok: false; error: string }
> {
  const usuario = await getUsuarioConPerfilActivo();
  if (!usuario || usuario.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error:
        'Solo un usuario ADMINISTRADOR puede consultar el historial de precios.',
    };
  }

  if (!Number.isInteger(idProducto) || idProducto <= 0) {
    return { ok: false, error: 'Identificador de producto inválido.' };
  }

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv() ? createAdminClient() : supabase;

  const { data, error } = await dbClient
    .from('historial_precios_producto')
    .select(
      'id_historial, id_producto, tipo_registro, precio_anterior_bs, precio_nuevo_bs, id_pedido, id_cliente, id_usuario, motivo, fecha_registro'
    )
    .eq('id_producto', idProducto)
    .order('fecha_registro', { ascending: false })
    .order('id_historial', { ascending: false })
    .limit(200);

  if (error) {
    const code = (error as { code?: string }).code;
    if (
      code === '42P01' ||
      error.message.includes('historial_precios_producto')
    ) {
      return {
        ok: false,
        error:
          'La tabla historial_precios_producto aún no existe en Supabase. Ejecute la migración SQL primero.',
      };
    }
    return {
      ok: false,
      error:
        error.message || 'No se pudo consultar el historial de precios.',
    };
  }

  const rawRows = (data ?? []) as {
    id_historial: number;
    id_producto: number;
    tipo_registro: string;
    precio_anterior_bs: number;
    precio_nuevo_bs: number;
    id_pedido: number | null;
    id_cliente: number | null;
    id_usuario: number;
    motivo: string | null;
    fecha_registro: string;
  }[];

  if (rawRows.length === 0) {
    return { ok: true, historial: [] };
  }

  const usuarioIds = Array.from(
    new Set(rawRows.map((r) => Number(r.id_usuario)).filter((id) => id > 0))
  );
  const clienteIds = Array.from(
    new Set(
      rawRows
        .map((r) => (r.id_cliente ? Number(r.id_cliente) : 0))
        .filter((id) => id > 0)
    )
  );
  const pedidoIds = Array.from(
    new Set(
      rawRows
        .map((r) => (r.id_pedido ? Number(r.id_pedido) : 0))
        .filter((id) => id > 0)
    )
  );

  const [usuariosRes, clientesRes, pedidosRes] = await Promise.all([
    usuarioIds.length > 0
      ? dbClient
          .from('usuarios')
          .select('id_usuario, nombre_completo')
          .in('id_usuario', usuarioIds)
      : Promise.resolve({ data: [], error: null }),
    clienteIds.length > 0
      ? dbClient
          .from('clientes')
          .select('id_cliente, codigo_cliente_sac, nombre_comercial')
          .in('id_cliente', clienteIds)
      : Promise.resolve({ data: [], error: null }),
    pedidoIds.length > 0
      ? dbClient
          .from('pedidos')
          .select('id_pedido, nro_nota_venta')
          .in('id_pedido', pedidoIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const userMap = new Map<number, string>();
  for (const u of (usuariosRes.data ?? []) as {
    id_usuario: number;
    nombre_completo: string;
  }[]) {
    userMap.set(Number(u.id_usuario), String(u.nombre_completo ?? 'Usuario'));
  }

  const clientMap = new Map<
    number,
    { codigo_cliente_sac: string; nombre_comercial: string }
  >();
  for (const c of (clientesRes.data ?? []) as {
    id_cliente: number;
    codigo_cliente_sac: string;
    nombre_comercial: string;
  }[]) {
    clientMap.set(Number(c.id_cliente), {
      codigo_cliente_sac: String(c.codigo_cliente_sac ?? ''),
      nombre_comercial: String(c.nombre_comercial ?? ''),
    });
  }

  const pedidoMap = new Map<number, number | null>();
  for (const p of (pedidosRes.data ?? []) as {
    id_pedido: number;
    nro_nota_venta: number | null;
  }[]) {
    pedidoMap.set(
      Number(p.id_pedido),
      p.nro_nota_venta !== null && p.nro_nota_venta !== undefined
        ? Number(p.nro_nota_venta)
        : null
    );
  }

  const historial: HistorialPrecioProductoAdminRow[] = rawRows.map((r) => {
    const cli = r.id_cliente ? clientMap.get(Number(r.id_cliente)) : undefined;
    return {
      id_historial: Number(r.id_historial),
      id_producto: Number(r.id_producto),
      tipo_registro:
        r.tipo_registro === 'VENTA_ADMIN_ESPECIAL'
          ? 'VENTA_ADMIN_ESPECIAL'
          : 'CAMBIO_CATALOGO',
      precio_anterior_bs: Number(r.precio_anterior_bs),
      precio_nuevo_bs: Number(r.precio_nuevo_bs),
      id_pedido: r.id_pedido !== null ? Number(r.id_pedido) : null,
      nro_nota_venta:
        r.id_pedido !== null
          ? (pedidoMap.get(Number(r.id_pedido)) ?? null)
          : null,
      id_cliente: r.id_cliente !== null ? Number(r.id_cliente) : null,
      cliente_nombre: cli?.nombre_comercial ?? null,
      codigo_cliente_sac: cli?.codigo_cliente_sac ?? null,
      id_usuario: Number(r.id_usuario),
      usuario_nombre: userMap.get(Number(r.id_usuario)) ?? `Usuario #${r.id_usuario}`,
      motivo: r.motivo ? String(r.motivo) : null,
      fecha_registro: String(r.fecha_registro ?? ''),
    };
  });

  return { ok: true, historial };
}

// ============================================================================
// REGLAS DE COMISIÓN POR CLIENTE (`public.reglas_comision_cliente`)
// ============================================================================

export interface CrearReglaComisionClienteInput {
  id_cliente: number;
  alcance: AlcanceReglaComision;
  id_categoria?: number | null;
  id_producto?: number | null;
  porcentaje_comision: number;
  motivo?: string | null;
}

export async function crearReglaComisionClienteAction(
  input: CrearReglaComisionClienteInput
): Promise<
  | { ok: true; regla: ReglaComisionCliente; desactivadasIds: number[] }
  | { ok: false; error: string }
> {
  const actor = await getUsuarioConPerfilActivo();
  if (!actor || actor.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede gestionar reglas de comisión.',
    };
  }

  if (!Number.isInteger(input.id_cliente) || input.id_cliente <= 0) {
    return { ok: false, error: 'Identificador de cliente inválido.' };
  }

  const alcance: AlcanceReglaComision =
    input.alcance === 'CATEGORIA' || input.alcance === 'PRODUCTO'
      ? input.alcance
      : 'TODOS';

  const idCategoria =
    alcance === 'CATEGORIA' && input.id_categoria
      ? Number(input.id_categoria)
      : null;
  const idProducto =
    alcance === 'PRODUCTO' && input.id_producto
      ? Number(input.id_producto)
      : null;

  if (alcance === 'CATEGORIA' && (!idCategoria || idCategoria <= 0)) {
    return {
      ok: false,
      error: 'Selecciona una categoría para la regla de comisión.',
    };
  }

  if (alcance === 'PRODUCTO' && (!idProducto || idProducto <= 0)) {
    return {
      ok: false,
      error: 'Selecciona un producto para la regla de comisión.',
    };
  }

  const porcentaje = Number(Number(input.porcentaje_comision ?? 0).toFixed(2));
  if (!Number.isFinite(porcentaje) || porcentaje < 0 || porcentaje > 100) {
    return {
      ok: false,
      error: 'El porcentaje de comisión debe estar entre 0% y 100%.',
    };
  }

  const dbClient = hasSupabaseAdminEnv()
    ? createAdminClient()
    : await createClient();

  // Desactivar regla previa activa con el mismo alcance y objetivo para evitar duplicados
  let prevQuery = dbClient
    .from('reglas_comision_cliente')
    .select('id_regla')
    .eq('id_cliente', input.id_cliente)
    .eq('alcance', alcance)
    .eq('activo', true);

  if (alcance === 'CATEGORIA' && idCategoria) {
    prevQuery = prevQuery.eq('id_categoria', idCategoria);
  } else if (alcance === 'PRODUCTO' && idProducto) {
    prevQuery = prevQuery.eq('id_producto', idProducto);
  }

  const { data: prevRows, error: prevErr } = await prevQuery;
  if (prevErr) {
    const msgLower = (prevErr.message ?? '').toLowerCase();
    if (
      prevErr.code === '42P01' ||
      prevErr.code === 'PGRST205' ||
      msgLower.includes('reglas_comision_cliente')
    ) {
      return {
        ok: false,
        error:
          'Falta la tabla reglas_comision_cliente. Ejecuta supabase/migrations/reglas_comision_cliente.sql en Supabase.',
      };
    }
    return { ok: false, error: prevErr.message };
  }

  const desactivadasIds = ((prevRows ?? []) as { id_regla: number }[]).map((r) =>
    Number(r.id_regla)
  );
  if (desactivadasIds.length > 0) {
    await dbClient
      .from('reglas_comision_cliente')
      .update({ activo: false })
      .in('id_regla', desactivadasIds);
  }

  const { data, error } = await dbClient
    .from('reglas_comision_cliente')
    .insert({
      id_cliente: input.id_cliente,
      alcance,
      id_categoria: idCategoria,
      id_producto: idProducto,
      porcentaje_comision: porcentaje,
      motivo: input.motivo?.trim() || null,
      activo: true,
    })
    .select(
      'id_regla, id_cliente, alcance, id_categoria, id_producto, porcentaje_comision, motivo, activo, creado_en'
    )
    .maybeSingle();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message || 'No se pudo guardar la regla de comisión.',
    };
  }

  revalidatePath('/admin/catalogo');
  revalidatePath('/admin/clientes');
  revalidatePath('/vendedor');

  return {
    ok: true,
    desactivadasIds,
    regla: {
      id_regla: Number(data.id_regla),
      id_cliente: Number(data.id_cliente),
      alcance:
        data.alcance === 'CATEGORIA' || data.alcance === 'PRODUCTO'
          ? data.alcance
          : 'TODOS',
      id_categoria:
        data.id_categoria !== null ? Number(data.id_categoria) : null,
      id_producto: data.id_producto !== null ? Number(data.id_producto) : null,
      porcentaje_comision: Number(data.porcentaje_comision ?? 0),
      motivo: data.motivo ? String(data.motivo) : null,
      activo: Boolean(data.activo),
      creado_en: data.creado_en ? String(data.creado_en) : null,
    },
  };
}

export async function desactivarReglaComisionClienteAction(
  id_regla: number
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await getUsuarioConPerfilActivo();
  if (!actor || actor.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede eliminar reglas de comisión.',
    };
  }

  if (!Number.isInteger(id_regla) || id_regla <= 0) {
    return { ok: false, error: 'Identificador de regla inválido.' };
  }

  const dbClient = hasSupabaseAdminEnv()
    ? createAdminClient()
    : await createClient();

  const { error } = await dbClient
    .from('reglas_comision_cliente')
    .update({ activo: false })
    .eq('id_regla', id_regla);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath('/admin/catalogo');
  revalidatePath('/admin/clientes');
  revalidatePath('/vendedor');
  return { ok: true };
}

export interface RegistrarCobroPedidoAdminInput {
  id_pedido: number;
  fecha_pago: string;
  metodo_pago: 'EFECTIVO' | 'QR';
  monto_cobrado_bs: number;
  observacion?: string;
}

export type RegistrarCobroPedidoAdminResult =
  | {
      ok: true;
      data: {
        id_pedido: number;
        estado_cobro: 'EFECTIVO' | 'QR';
        monto_cobrado_bs: number;
        fecha_entrega: string;
        observacion_entrega: string | null;
      };
    }
  | { ok: false; error: string };

function obtenerFechaBoliviaActualIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/**
 * Liquida una cuenta por cobrar o nota pendiente directamente desde Administración,
 * actualizando `estado_cobro` ('EFECTIVO' | 'QR'), `monto_cobrado_bs`, `fecha_entrega`
 * y `observacion_entrega` en `public.pedidos`.
 */
export async function registrarCobroPedidoAdminAction(
  input: RegistrarCobroPedidoAdminInput
): Promise<RegistrarCobroPedidoAdminResult> {
  const actor = await getUsuarioConPerfilActivo();
  if (!actor || actor.rol !== 'ADMINISTRADOR') {
    return {
      ok: false,
      error: 'Solo un ADMINISTRADOR puede liquidar cobros desde este módulo.',
    };
  }

  if (!Number.isInteger(input.id_pedido) || input.id_pedido <= 0) {
    return { ok: false, error: 'Identificador de pedido inválido.' };
  }

  const fechaPago = String(input.fecha_pago ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaPago)) {
    return {
      ok: false,
      error: 'Ingresa una fecha de pago válida (AAAA-MM-DD).',
    };
  }

  if (input.metodo_pago !== 'EFECTIVO' && input.metodo_pago !== 'QR') {
    return {
      ok: false,
      error: 'Selecciona un método de pago válido: EFECTIVO o QR.',
    };
  }

  const montoRaw = Number(input.monto_cobrado_bs);
  if (!Number.isFinite(montoRaw) || montoRaw < 0) {
    return {
      ok: false,
      error: 'El monto cobrado en Bs. debe ser un número válido mayor o igual a 0.',
    };
  }
  const montoCobrado = Number(montoRaw.toFixed(2));

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv() ? createAdminClient() : supabase;

  const { data: pedidoRow, error: pedidoErr } = await dbClient
    .from('pedidos')
    .select(
      'id_pedido, estado, estado_cobro, observacion_entrega, modalidad_venta, tipo_venta'
    )
    .eq('id_pedido', input.id_pedido)
    .maybeSingle<{
      id_pedido: number;
      estado: string;
      estado_cobro: string | null;
      observacion_entrega: string | null;
      modalidad_venta: string | null;
      tipo_venta: string | null;
    }>();

  if (pedidoErr || !pedidoRow) {
    return {
      ok: false,
      error: pedidoErr?.message || 'No se encontró la nota de venta solicitada.',
    };
  }

  if (pedidoRow.estado === 'ANULADO') {
    return {
      ok: false,
      error: 'No se puede registrar cobro sobre un pedido ANULADO.',
    };
  }

  const hoyBolivia = obtenerFechaBoliviaActualIso();
  const fechaEntregaIso =
    fechaPago === hoyBolivia
      ? new Date().toISOString()
      : new Date(`${fechaPago}T12:00:00-04:00`).toISOString();

  const [y, m, d] = fechaPago.split('-');
  const fechaDisplay = `${d}/${m}/${y}`;
  const obsUsuario = (input.observacion ?? '').trim();
  const trazaAdmin = `Cobro Admin ${input.metodo_pago} (${fechaDisplay})${
    obsUsuario ? `: ${obsUsuario}` : ''
  }`;
  const prevObs = (pedidoRow.observacion_entrega ?? '').trim();
  const observacionFinal = prevObs ? `${prevObs} · ${trazaAdmin}` : trazaAdmin;

  const { error: updateErr } = await dbClient
    .from('pedidos')
    .update({
      estado_cobro: input.metodo_pago,
      monto_cobrado_bs: montoCobrado,
      fecha_entrega: fechaEntregaIso,
      observacion_entrega: observacionFinal,
    })
    .eq('id_pedido', input.id_pedido);

  if (updateErr) {
    return {
      ok: false,
      error:
        updateErr.message ||
        'No se pudo actualizar el registro de cobro en la base de datos.',
    };
  }

  revalidatePath('/admin/historial');
  revalidatePath('/admin/reportes');
  revalidatePath('/repartidor');
  revalidatePath('/despacho/historial');

  return {
    ok: true,
    data: {
      id_pedido: input.id_pedido,
      estado_cobro: input.metodo_pago,
      monto_cobrado_bs: montoCobrado,
      fecha_entrega: fechaEntregaIso,
      observacion_entrega: observacionFinal,
    },
  };
}

