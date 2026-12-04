export const VENDEDOR_SIN_ASIGNAR_LABEL = 'VENDEDOR SIN ASIGNAR';

export interface PedidoConVendedorResolvible {
  registrado_por_nombre?: string | null;
  vendedor?: {
    nombre_completo?: string | null;
  } | null;
}

/**
 * Regla única centralizada para resolver el nombre del Vendedor en Tickets Térmicos
 * (58mm, 80mm, vista previa, reimpresión y bandejas de despacho):
 * 1. `registrado_por_nombre` no vacío (cuenta compartida `vvarios`) -> MAYÚSCULAS.
 * 2. `vendedor.nombre_completo` real (ej. `DORIS MARLENE SILVA`) -> MAYÚSCULAS.
 * 3. Solo si ambos son nulos o vacíos -> `"VENDEDOR SIN ASIGNAR"`.
 */
export function resolverNombreVendedorTicket(
  pedido: PedidoConVendedorResolvible | null | undefined
): string {
  const externo = pedido?.registrado_por_nombre?.trim();
  if (externo) {
    return externo.toUpperCase();
  }

  const vendedorNombre = pedido?.vendedor?.nombre_completo?.trim();
  const vendedorUpper = vendedorNombre?.toUpperCase() ?? '';
  if (
    vendedorNombre &&
    vendedorUpper !== VENDEDOR_SIN_ASIGNAR_LABEL &&
    vendedorUpper !== 'VENDEDOR'
  ) {
    return vendedorUpper;
  }

  return VENDEDOR_SIN_ASIGNAR_LABEL;
}
