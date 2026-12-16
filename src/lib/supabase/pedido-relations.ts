import type { FormatoProductoEnum, TipoVenta, UnidadMedidaEnum } from '@/types/database.types';

export interface ProductoBasicoResuelto {
  id_producto: number;
  codigo_sku: string;
  nombre_producto: string;
  formato: FormatoProductoEnum;
  unidad_medida?: UnidadMedidaEnum | (string & {});
  peso_unidad_kilos?: number;
  stock_fisico_kilos?: number;
  stock_comprometido_kilos?: number;
}

export interface ZonaBasicaResuelta {
  id_zona: number;
  nombre_zona: string;
  ciudad?: string;
}

export interface ClienteBasicoResuelto {
  id_cliente: number;
  codigo_cliente_sac?: string;
  nombre_comercial?: string;
  razon_social?: string | null;
  id_zona?: number | null;
  nit_ci?: string | null;
  telefono?: string | null;
  direccion?: string | null;
  localidad?: string | null;
  forma_pago_habitual?: TipoVenta;
  plazo_dias?: number;
  regla_cortesia_habitual?: string | null;
  observaciones?: string | null;
  zonas_mercado?: ZonaBasicaResuelta | ZonaBasicaResuelta[] | null;
}

export interface DetalleConProductoResolvible {
  id_producto?: number | null;
  productos?: ProductoBasicoResuelto | ProductoBasicoResuelto[] | null;
}

export interface PedidoConRelacionesResolvibles {
  id_cliente?: number | null;
  clientes?: ClienteBasicoResuelto | ClienteBasicoResuelto[] | null;
  detalle_pedidos?: DetalleConProductoResolvible[] | null;
}

interface QueryBuilderMinimal {
  from: (table: string) => {
    select: (cols: string) => {
      in: (
        col: string,
        vals: number[]
      ) => PromiseLike<{ data: unknown[] | null; error: unknown }>;
    };
  };
  rpc?: (
    fn: string,
    args: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: unknown }>;
}

function normalizeRel<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/**
 * Resuelve de forma resiliente `productos`, `clientes` y `zonas_mercado` cuando
 * un embed de PostgREST llega vacío o nulo (por ejemplo, por RLS en cuentas sin
 * `service_role`, caché de esquema o productos desactivados en pedidos históricos).
 */
export async function completarProductosClientesZonasPedidos<
  T extends PedidoConRelacionesResolvibles,
>(rows: T[], dbClient: unknown, rpcClient?: unknown): Promise<T[]> {
  if (!rows || rows.length === 0) return rows;

  const missingProdIds = new Set<number>();
  const missingClienteIds = new Set<number>();
  const missingZonaIds = new Set<number>();

  for (const row of rows) {
    const cli = normalizeRel(row.clientes);
    if (!cli || !cli.nombre_comercial?.trim()) {
      if (typeof row.id_cliente === 'number' && row.id_cliente > 0) {
        missingClienteIds.add(Number(row.id_cliente));
      }
    } else {
      const zona = normalizeRel(cli.zonas_mercado);
      if (!zona || !zona.nombre_zona?.trim()) {
        if (typeof cli.id_zona === 'number' && cli.id_zona > 0) {
          missingZonaIds.add(Number(cli.id_zona));
        } else if (cli.id_cliente > 0) {
          missingClienteIds.add(Number(cli.id_cliente));
        }
      }
    }

    for (const det of row.detalle_pedidos ?? []) {
      const prod = normalizeRel(det.productos);
      if (
        (!prod || !prod.nombre_producto?.trim()) &&
        typeof det.id_producto === 'number' &&
        det.id_producto > 0
      ) {
        missingProdIds.add(Number(det.id_producto));
      }
    }
  }

  if (
    missingProdIds.size === 0 &&
    missingClienteIds.size === 0 &&
    missingZonaIds.size === 0
  ) {
    return rows;
  }

  const primary = dbClient as QueryBuilderMinimal;
  const productosMap = new Map<number, ProductoBasicoResuelto>();
  const clientesMap = new Map<number, ClienteBasicoResuelto>();
  const zonasMap = new Map<number, ZonaBasicaResuelta>();

  if (missingProdIds.size > 0) {
    const { data } = await primary
      .from('productos')
      .select(
        'id_producto, codigo_sku, nombre_producto, formato, unidad_medida, peso_unidad_kilos, stock_fisico_kilos, stock_comprometido_kilos'
      )
      .in('id_producto', Array.from(missingProdIds));

    for (const p of (data ?? []) as ProductoBasicoResuelto[]) {
      if (p.nombre_producto?.trim()) {
        productosMap.set(Number(p.id_producto), p);
      }
    }
  }

  if (missingClienteIds.size > 0) {
    const { data } = await primary
      .from('clientes')
      .select(
        'id_cliente, codigo_cliente_sac, nombre_comercial, razon_social, id_zona, nit_ci, telefono, direccion, localidad, forma_pago_habitual, plazo_dias, regla_cortesia_habitual, observaciones, zonas_mercado(id_zona, nombre_zona, ciudad)'
      )
      .in('id_cliente', Array.from(missingClienteIds));

    for (const c of (data ?? []) as ClienteBasicoResuelto[]) {
      if (c.nombre_comercial?.trim()) {
        clientesMap.set(Number(c.id_cliente), c);
        const z = normalizeRel(c.zonas_mercado);
        if (z?.nombre_zona?.trim()) {
          zonasMap.set(Number(z.id_zona), z);
        } else if (typeof c.id_zona === 'number' && c.id_zona > 0) {
          missingZonaIds.add(Number(c.id_zona));
        }
      }
    }
  }

  if (missingZonaIds.size > 0) {
    const { data } = await primary
      .from('zonas_mercado')
      .select('id_zona, nombre_zona, ciudad')
      .in('id_zona', Array.from(missingZonaIds));

    for (const z of (data ?? []) as ZonaBasicaResuelta[]) {
      if (z.nombre_zona?.trim()) {
        zonasMap.set(Number(z.id_zona), z);
      }
    }
  }

  const unresolvedProdIds = Array.from(missingProdIds).filter(
    (id) => !productosMap.has(id)
  );
  const unresolvedCliIds = Array.from(missingClienteIds).filter(
    (id) => !clientesMap.has(id)
  );
  const unresolvedZonaIds = Array.from(missingZonaIds).filter(
    (id) => !zonasMap.has(id)
  );

  const rpcRunner = (rpcClient ?? dbClient) as QueryBuilderMinimal;
  if (
    (unresolvedProdIds.length > 0 ||
      unresolvedCliIds.length > 0 ||
      unresolvedZonaIds.length > 0) &&
    typeof rpcRunner.rpc === 'function'
  ) {
    try {
      const { data: rpcData } = await rpcRunner.rpc(
        'rpc_resolver_catalogo_y_zonas_pedido',
        {
          p_producto_ids: unresolvedProdIds,
          p_cliente_ids: unresolvedCliIds,
          p_zona_ids: unresolvedZonaIds,
        }
      );

      if (rpcData && typeof rpcData === 'object') {
        const payload = rpcData as {
          productos?: ProductoBasicoResuelto[];
          clientes?: ClienteBasicoResuelto[];
          zonas?: ZonaBasicaResuelta[];
        };

        for (const p of payload.productos ?? []) {
          if (p.nombre_producto?.trim()) {
            productosMap.set(Number(p.id_producto), p);
          }
        }
        for (const z of payload.zonas ?? []) {
          if (z.nombre_zona?.trim()) {
            zonasMap.set(Number(z.id_zona), z);
          }
        }
        for (const c of payload.clientes ?? []) {
          if (c.nombre_comercial?.trim()) {
            const zonaRes =
              typeof c.id_zona === 'number'
                ? (zonasMap.get(Number(c.id_zona)) ?? null)
                : null;
            clientesMap.set(Number(c.id_cliente), {
              ...c,
              zonas_mercado: zonaRes,
            });
          }
        }
      }
    } catch {
      // Fallback silencioso si la migración RPC aún no fue ejecutada
    }
  }

  for (const row of rows) {
    let cli = normalizeRel(row.clientes);
    if ((!cli || !cli.nombre_comercial?.trim()) && row.id_cliente) {
      const fetchedCli = clientesMap.get(Number(row.id_cliente));
      if (fetchedCli) {
        row.clientes = fetchedCli;
        cli = fetchedCli;
      }
    }

    if (cli) {
      const zona = normalizeRel(cli.zonas_mercado);
      if (!zona || !zona.nombre_zona?.trim()) {
        const idZona =
          cli.id_zona ??
          (row.id_cliente
            ? clientesMap.get(Number(row.id_cliente))?.id_zona
            : null);
        if (typeof idZona === 'number' && zonasMap.has(Number(idZona))) {
          cli.zonas_mercado = zonasMap.get(Number(idZona)) ?? null;
        }
      }
    }

    for (const det of row.detalle_pedidos ?? []) {
      const prod = normalizeRel(det.productos);
      if (
        (!prod || !prod.nombre_producto?.trim()) &&
        typeof det.id_producto === 'number' &&
        productosMap.has(Number(det.id_producto))
      ) {
        det.productos = productosMap.get(Number(det.id_producto)) ?? null;
      }
    }
  }

  return rows;
}
