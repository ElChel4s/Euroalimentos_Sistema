import type { ReglaComisionCliente } from '@/types/database.types';

export interface DetalleComisionInput {
  subtotal_bs: number;
  es_cortesia: boolean;
  id_producto: number;
  categorias_ids: number[];
}

export interface ResultadoComisionDetalle {
  tasaAplicada: number;
  montoComisionBs: number;
  tieneExcepcion: boolean;
  motivo: string | null;
}

export const TASA_COMISION_BASE_DEFAULT = 2.0;

/**
 * Combina la categoría principal (`productos.id_categoria`) con la tabla puente
 * `producto_categorias` evitando duplicados e IDs inválidos.
 */
export function combinarCategoriasProducto(
  idCategoriaPrincipal: number | null | undefined,
  productoCategorias?: ReadonlyArray<{ id_categoria: number }> | null
): number[] {
  const set = new Set<number>();
  if (
    idCategoriaPrincipal !== null &&
    idCategoriaPrincipal !== undefined &&
    Number.isInteger(Number(idCategoriaPrincipal)) &&
    Number(idCategoriaPrincipal) > 0
  ) {
    set.add(Number(idCategoriaPrincipal));
  }
  for (const rel of productoCategorias ?? []) {
    const id = Number(rel.id_categoria);
    if (Number.isInteger(id) && id > 0) {
      set.add(id);
    }
  }
  return Array.from(set);
}

/**
 * Calcula la comisión de una línea de `detalle_pedidos` aplicando jerarquía estricta:
 * 1. Cortesía (`es_cortesia === true`) -> 0%.
 * 2. Regla activa de cliente con `alcance === 'PRODUCTO'` coincidente.
 * 3. Regla activa de cliente con `alcance === 'CATEGORIA'` coincidente con cualquiera
 *    de las categorías del producto (si hay varias coincidentes, aplica la de menor porcentaje).
 * 4. Regla activa de cliente con `alcance === 'TODOS'`.
 * 5. Tasa base del vendedor (`perfil_vendedor.porcentaje_comision`, default `2.00%`).
 */
export function calcularComisionDetalle(
  detalle: DetalleComisionInput,
  idCliente: number,
  tasaBaseVendedor: number = TASA_COMISION_BASE_DEFAULT,
  reglasActivas: readonly ReglaComisionCliente[] = []
): ResultadoComisionDetalle {
  if (detalle.es_cortesia) {
    return {
      tasaAplicada: 0,
      montoComisionBs: 0,
      tieneExcepcion: false,
      motivo: 'Cortesía (sin comisión)',
    };
  }

  const subtotal = Math.max(0, Number(detalle.subtotal_bs ?? 0) || 0);
  const tasaBaseNormalizada =
    Number.isFinite(Number(tasaBaseVendedor)) && Number(tasaBaseVendedor) >= 0
      ? Number(tasaBaseVendedor)
      : TASA_COMISION_BASE_DEFAULT;

  const reglasCliente = reglasActivas.filter(
    (r) => r.activo !== false && Number(r.id_cliente) === Number(idCliente)
  );

  // 2. Prioridad: PRODUCTO específico
  const reglasProducto = reglasCliente
    .filter(
      (r) =>
        r.alcance === 'PRODUCTO' &&
        r.id_producto !== null &&
        Number(r.id_producto) === Number(detalle.id_producto)
    )
    .sort(
      (a, b) => Number(a.porcentaje_comision) - Number(b.porcentaje_comision)
    );

  if (reglasProducto.length > 0) {
    const regla = reglasProducto[0];
    const tasa = Math.max(0, Number(regla.porcentaje_comision ?? 0));
    return {
      tasaAplicada: tasa,
      montoComisionBs: Number(((subtotal * tasa) / 100).toFixed(2)),
      tieneExcepcion: true,
      motivo: regla.motivo?.trim() || 'Regla por producto',
    };
  }

  // 3. Prioridad: CATEGORIA (incluyendo múltiples categorías de producto_categorias)
  const categoriasProducto = new Set(
    (detalle.categorias_ids ?? [])
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0)
  );

  const reglasCategoria = reglasCliente
    .filter(
      (r) =>
        r.alcance === 'CATEGORIA' &&
        r.id_categoria !== null &&
        categoriasProducto.has(Number(r.id_categoria))
    )
    .sort(
      (a, b) => Number(a.porcentaje_comision) - Number(b.porcentaje_comision)
    );

  if (reglasCategoria.length > 0) {
    const regla = reglasCategoria[0];
    const tasa = Math.max(0, Number(regla.porcentaje_comision ?? 0));
    return {
      tasaAplicada: tasa,
      montoComisionBs: Number(((subtotal * tasa) / 100).toFixed(2)),
      tieneExcepcion: true,
      motivo: regla.motivo?.trim() || 'Regla por categoría',
    };
  }

  // 4. Prioridad: TODOS los productos del cliente
  const reglasTodos = reglasCliente
    .filter((r) => r.alcance === 'TODOS')
    .sort(
      (a, b) => Number(a.porcentaje_comision) - Number(b.porcentaje_comision)
    );

  if (reglasTodos.length > 0) {
    const regla = reglasTodos[0];
    const tasa = Math.max(0, Number(regla.porcentaje_comision ?? 0));
    return {
      tasaAplicada: tasa,
      montoComisionBs: Number(((subtotal * tasa) / 100).toFixed(2)),
      tieneExcepcion: true,
      motivo: regla.motivo?.trim() || 'Regla general del cliente',
    };
  }

  // 5. Sin regla especial -> tasa base del vendedor
  return {
    tasaAplicada: tasaBaseNormalizada,
    montoComisionBs: Number(((subtotal * tasaBaseNormalizada) / 100).toFixed(2)),
    tieneExcepcion: false,
    motivo: null,
  };
}
