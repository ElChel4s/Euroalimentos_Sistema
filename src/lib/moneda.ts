export interface RedondeoComercialBsResult {
  subtotalExacto: number;
  ajusteRedondeo: number;
  totalRedondeado: number;
}

/**
 * Aplica la regla de redondeo comercial en Bolivianos:
 * - Si los centavos son `>= 0.51` redondea hacia arriba al entero siguiente.
 * - Si los centavos son `<= 0.50` redondea hacia abajo al entero actual.
 */
export function redondearComercialBs(monto: number): RedondeoComercialBsResult {
  const montoSeguro =
    typeof monto === 'number' && Number.isFinite(monto) && monto > 0 ? monto : 0;

  const centavosTotales = Math.round(montoSeguro * 100);
  const subtotalExacto = centavosTotales / 100;
  const entero = Math.floor(centavosTotales / 100);
  const centavosDecimal = centavosTotales % 100;

  const totalRedondeado = centavosDecimal >= 51 ? entero + 1 : entero;
  const ajusteRedondeo = Number((totalRedondeado - subtotalExacto).toFixed(2));

  return {
    subtotalExacto,
    ajusteRedondeo,
    totalRedondeado,
  };
}

/**
 * Formatea el ajuste de redondeo con signo explícito (`+0.48` o `-0.30`).
 */
export function formatearAjusteRedondeoBs(ajuste: number): string {
  const limpio = Number((ajuste ?? 0).toFixed(2));
  if (Object.is(limpio, -0) || limpio === 0) return '0.00';
  return limpio > 0 ? `+${limpio.toFixed(2)}` : limpio.toFixed(2);
}
