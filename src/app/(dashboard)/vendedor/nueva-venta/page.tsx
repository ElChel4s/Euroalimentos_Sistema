import { Suspense } from 'react';
import type {
  CategoriaPreventaItem,
  ClientePreventaItem,
  ProductoPreventaItem,
  ZonaPreventaItem,
} from '@/actions/preventa.actions';
import { PreventaMobileForm } from '@/components/forms/PreventaMobileForm';
import { ModuleLoadingSkeleton } from '@/components/ui/ModuleLoadingSkeleton';
import { requireRolesUsuario } from '@/lib/auth/session';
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

interface ZonaRelationRaw {
  id_zona: number;
  nombre_zona: string;
}

interface ClienteRowRaw {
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

interface CategoriaRelationRaw {
  nombre_categoria: string;
}

interface ProductoCategoriaRelationRaw {
  id_categoria: number;
}

interface ProductoRowRaw {
  id_producto: number;
  codigo_sku: string;
  id_categoria: number;
  nombre_producto: string;
  formato: FormatoProductoEnum;
  unidad_medida: UnidadMedidaEnum | (string & {});
  peso_unidad_kilos: number;
  stock_minimo_alerta: number;
  precio_kilo_bs: number;
  stock_disponible_kilos: number | null;
  categorias_producto: CategoriaRelationRaw | CategoriaRelationRaw[] | null;
  producto_categorias: ProductoCategoriaRelationRaw[] | null;
}

function normalizeRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

async function NuevaVentaContent() {
  const usuario = await requireRolesUsuario(['VENDEDOR', 'ADMINISTRADOR']);

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv()
    ? createSupabaseAdminClient()
    : supabase;

  const [clientesRes, zonasRes, productosRes, categoriasRes] =
    await Promise.all([
      dbClient
        .from('clientes')
        .select(
          'id_cliente, codigo_cliente_sac, nombre_comercial, razon_social, id_zona, nit_ci, telefono, direccion, localidad, forma_pago_habitual, plazo_dias, limite_credito_bs, regla_cortesia_habitual, observaciones, zonas_mercado(id_zona, nombre_zona)'
        )
        .eq('activo', true)
        .order('nombre_comercial', { ascending: true }),
      dbClient
        .from('zonas_mercado')
        .select('id_zona, nombre_zona')
        .eq('activo', true)
        .order('nombre_zona', { ascending: true }),
      dbClient
        .from('productos')
        .select(
          'id_producto, codigo_sku, id_categoria, nombre_producto, formato, unidad_medida, peso_unidad_kilos, stock_minimo_alerta, precio_kilo_bs, stock_disponible_kilos, categorias_producto!productos_id_categoria_fkey(id_categoria, nombre_categoria), producto_categorias(id_categoria)'
        )
        .eq('activo', true)
        .order('nombre_producto', { ascending: true }),
      dbClient
        .from('categorias_producto')
        .select('id_categoria, nombre_categoria')
        .order('nombre_categoria', { ascending: true }),
    ]);

  const queryError =
    clientesRes.error ??
    zonasRes.error ??
    productosRes.error ??
    categoriasRes.error;

  const zonas: ZonaPreventaItem[] = (
    (zonasRes.data ?? []) as unknown as ZonaPreventaItem[]
  ).map((z) => ({
    id_zona: z.id_zona,
    nombre_zona: z.nombre_zona,
  }));

  const zonasMap = new Map<number, ZonaRelationRaw>();
  for (const z of zonas) {
    zonasMap.set(Number(z.id_zona), z);
  }

  const clientesIniciales: ClientePreventaItem[] = (
    (clientesRes.data ?? []) as unknown as ClienteRowRaw[]
  ).map((c) => {
    const zonaRel =
      normalizeRelation(c.zonas_mercado) ??
      (c.id_zona ? (zonasMap.get(Number(c.id_zona)) ?? null) : null);
    return {
      id_cliente: c.id_cliente,
      codigo_cliente_sac: c.codigo_cliente_sac,
      nombre_comercial: c.nombre_comercial,
      razon_social: c.razon_social,
      id_zona: c.id_zona,
      zona:
        zonaRel?.nombre_zona?.trim() ||
        c.localidad?.trim() ||
        'Sin zona asignada',
      nit_ci: c.nit_ci,
      telefono: c.telefono,
      direccion: c.direccion,
      localidad: c.localidad,
      forma_pago_habitual: c.forma_pago_habitual ?? 'CONTADO',
      plazo_dias: Number(c.plazo_dias ?? 0),
      limite_credito_bs: Number(c.limite_credito_bs ?? 0),
      regla_cortesia_habitual: c.regla_cortesia_habitual,
      observaciones: c.observaciones,
      zonas_mercado: zonaRel,
    };
  });

  const categoriasMap = new Map<number, string>();
  const allCategorias: CategoriaPreventaItem[] = (
    (categoriasRes.data ?? []) as unknown as CategoriaPreventaItem[]
  ).map((cat) => {
    const idCat = Number(cat.id_categoria);
    categoriasMap.set(idCat, cat.nombre_categoria);
    return {
      id_categoria: idCat,
      nombre_categoria: cat.nombre_categoria,
    };
  });

  const categoriasEnPuenteSet = new Set<number>();

  const productos: ProductoPreventaItem[] = (
    (productosRes.data ?? []) as unknown as ProductoRowRaw[]
  )
    .filter(
      (p) =>
        Number.isInteger(Number(p.id_producto)) &&
        Number(p.id_producto) > 0 &&
        Boolean(p.nombre_producto?.trim())
    )
    .map((p) => {
    const catRel = normalizeRelation(p.categorias_producto);
    const stockDisponible = Number(p.stock_disponible_kilos ?? 0);
    const puenteIds = Array.from(
      new Set(
        (p.producto_categorias ?? [])
          .map((pc) => Number(pc.id_categoria))
          .filter((id) => Number.isInteger(id) && id > 0)
      )
    );
    for (const idCat of puenteIds) {
      categoriasEnPuenteSet.add(idCat);
    }
    const categoriasIds =
      puenteIds.length > 0
        ? puenteIds
        : p.id_categoria > 0
          ? [Number(p.id_categoria)]
          : [];
    const categoriasNombres = categoriasIds
      .map(
        (id) =>
          categoriasMap.get(id) ??
          (id === Number(p.id_categoria) ? catRel?.nombre_categoria : undefined)
      )
      .filter((n): n is string => Boolean(n && n.trim()));

    return {
      id_producto: p.id_producto,
      codigo_sku: p.codigo_sku,
      id_categoria: p.id_categoria,
      categorias_ids: categoriasIds,
      categorias_nombres: categoriasNombres,
      nombre_producto: p.nombre_producto,
      formato: p.formato,
      unidad_medida: p.unidad_medida ?? 'KILO',
      peso_unidad_kilos: Number(p.peso_unidad_kilos ?? 1),
      stock_minimo_alerta: Number(p.stock_minimo_alerta ?? 10),
      stock_disponible_kilos: stockDisponible,
      precio_kilo_bs: Number(p.precio_kilo_bs ?? 0),
      requiere_produccion: stockDisponible <= 0,
      categorias_producto: catRel
        ? { nombre_categoria: catRel.nombre_categoria }
        : undefined,
    };
  });

  const categorias: CategoriaPreventaItem[] =
    categoriasEnPuenteSet.size > 0
      ? allCategorias.filter((cat) =>
          categoriasEnPuenteSet.has(cat.id_categoria)
        )
      : allCategorias.filter((cat) =>
          productos.some((p) =>
            (p.categorias_ids ?? []).includes(cat.id_categoria)
          )
        );

  const codigoVendedor =
    usuario.perfil_vendedor?.codigo_vendedor ??
    (usuario.rol === 'ADMINISTRADOR'
      ? `ADM-${usuario.id_usuario}`
      : `VND-${usuario.id_usuario}`);
  const metaDiariaKilos = Number(
    usuario.perfil_vendedor?.meta_diaria_kilos ?? 0
  );

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-3">
      {queryError && (
        <div
          role="alert"
          className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3.5 text-sm font-semibold text-amber-950"
        >
          Error al cargar datos de preventa: {queryError.message}
        </div>
      )}

      <PreventaMobileForm
        idVendedor={usuario.id_usuario}
        clientesIniciales={clientesIniciales}
        zonas={zonas}
        productos={productos}
        categorias={categorias}
        codigoVendedor={codigoVendedor}
        metaDiariaKilos={metaDiariaKilos}
        esCuentaCompartida={Boolean(usuario.es_cuenta_compartida)}
      />
    </div>
  );
}

export default function NuevaVentaPage() {
  return (
    <Suspense
      fallback={
        <ModuleLoadingSkeleton modulo="Sincronizando catálogo y clientes..." />
      }
    >
      <NuevaVentaContent />
    </Suspense>
  );
}
