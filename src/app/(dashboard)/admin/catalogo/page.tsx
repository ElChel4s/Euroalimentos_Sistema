import { Suspense } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  listarUsuariosAdminAction,
  type CategoriaProductoAdminRow,
  type ClienteSacAdminRow,
  type ProductoCatalogoAdminRow,
  type ZonaMercadoAdminRow,
} from '@/actions/admin.actions';
import { CatalogoAdminClient } from '@/components/admin/CatalogoAdminClient';
import { ModuleLoadingSkeleton } from '@/components/ui/ModuleLoadingSkeleton';
import { requireRolesUsuario } from '@/lib/auth/session';
import {
  createSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type {
  AlcanceReglaComision,
  FormatoProductoEnum,
  ReglaComisionCliente,
  TipoVenta,
  UnidadMedidaEnum,
} from '@/types/database.types';

interface ProductoCategoriaQueryRaw {
  id_categoria: number;
}

interface ProductoQueryRaw {
  id_producto: number;
  codigo_sku: string;
  id_categoria: number;
  nombre_producto: string;
  formato: FormatoProductoEnum;
  unidad_medida?: UnidadMedidaEnum | (string & {});
  peso_unidad_kilos?: number;
  precio_kilo_bs: number;
  costo_unitario_bs?: number;
  stock_minimo_alerta?: number;
  stock_fisico_kilos: number;
  stock_disponible_kilos: number | null;
  activo: boolean;
  producto_categorias?: ProductoCategoriaQueryRaw[] | null;
}

interface CategoriaQueryRaw {
  id_categoria: number;
  nombre_categoria: string;
}

interface ZonaQueryRaw {
  id_zona: number;
  nombre_zona: string;
  ciudad: string;
  activo: boolean;
}

interface ClienteQueryRaw {
  id_cliente: number;
  codigo_cliente_sac: string;
  nombre_comercial: string;
  razon_social?: string | null;
  nit_ci: string | null;
  telefono: string | null;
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

interface ReglaComisionQueryRaw {
  id_regla: number;
  id_cliente: number;
  alcance: string;
  id_categoria: number | null;
  id_producto: number | null;
  porcentaje_comision: number;
  motivo: string | null;
  activo: boolean;
  creado_en: string | null;
}

async function AdminCatalogoContent({
  tabInicial,
}: {
  tabInicial: 'CHORIZOS' | 'USUARIOS' | 'CLIENTES';
}) {
  const usuario = await requireRolesUsuario(['ADMINISTRADOR']);

  const supabase = await createClient();
  const dbClient = hasSupabaseAdminEnv()
    ? createSupabaseAdminClient()
    : supabase;

  const [
    productosRes,
    categoriasRes,
    usuariosRes,
    zonasRes,
    clientesRes,
    reglasComisionRes,
  ] = await Promise.all([
    dbClient
      .from('productos')
      .select(
        'id_producto, codigo_sku, id_categoria, nombre_producto, formato, unidad_medida, peso_unidad_kilos, precio_kilo_bs, costo_unitario_bs, stock_minimo_alerta, stock_fisico_kilos, stock_disponible_kilos, activo, producto_categorias(id_categoria)'
      )
      .order('id_producto', { ascending: true }),
    dbClient
      .from('categorias_producto')
      .select('id_categoria, nombre_categoria')
      .order('nombre_categoria', { ascending: true }),
    listarUsuariosAdminAction(),
    dbClient
      .from('zonas_mercado')
      .select('id_zona, nombre_zona, ciudad, activo')
      .order('nombre_zona', { ascending: true }),
    dbClient
      .from('clientes')
      .select(
        'id_cliente, codigo_cliente_sac, nombre_comercial, razon_social, nit_ci, telefono, direccion, id_zona, localidad, forma_pago_habitual, plazo_dias, limite_credito_bs, regla_cortesia_habitual, observaciones, activo'
      )
      .order('id_cliente', { ascending: false }),
    dbClient
      .from('reglas_comision_cliente')
      .select(
        'id_regla, id_cliente, alcance, id_categoria, id_producto, porcentaje_comision, motivo, activo, creado_en'
      )
      .eq('activo', true)
      .order('id_regla', { ascending: false }),
  ]);

  const primerError =
    productosRes.error?.message ??
    categoriasRes.error?.message ??
    (!usuariosRes.ok ? usuariosRes.error : undefined) ??
    zonasRes.error?.message ??
    clientesRes.error?.message;

  if (primerError || !usuariosRes.ok) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-2xl rounded-2xl border-2 border-red-200 bg-white p-6 text-center shadow-sm"
      >
        <AlertTriangle className="mx-auto h-10 w-10 text-[#C8102E]" />
        <h1 className="mt-2 text-lg font-black text-slate-900">
          Error al cargar Gestión Maestra
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {primerError || 'No se pudieron cargar los usuarios del sistema.'}
        </p>
      </div>
    );
  }

  const categorias: CategoriaProductoAdminRow[] = (
    (categoriasRes.data ?? []) as CategoriaQueryRaw[]
  ).map((c) => ({
    id_categoria: Number(c.id_categoria),
    nombre_categoria: String(c.nombre_categoria ?? ''),
  }));

  const categoriaNombreMap = new Map<number, string>();
  for (const cat of categorias) {
    categoriaNombreMap.set(cat.id_categoria, cat.nombre_categoria);
  }

  const productos: ProductoCatalogoAdminRow[] = (
    (productosRes.data ?? []) as ProductoQueryRaw[]
  ).map((p) => {
    const puenteIds = Array.from(
      new Set(
        (p.producto_categorias ?? [])
          .map((pc) => Number(pc.id_categoria))
          .filter((id) => Number.isInteger(id) && id > 0)
      )
    );
    const categoriasIds =
      puenteIds.length > 0
        ? puenteIds
        : p.id_categoria > 0
          ? [Number(p.id_categoria)]
          : [];
    const categoriasNombres = categoriasIds
      .map((id) => categoriaNombreMap.get(id))
      .filter((n): n is string => Boolean(n));

    return {
      id_producto: p.id_producto,
      codigo_sku: p.codigo_sku,
      id_categoria: Number(p.id_categoria ?? categoriasIds[0] ?? 0),
      categorias_ids: categoriasIds,
      categorias_nombres: categoriasNombres,
      nombre_producto: p.nombre_producto,
      formato: p.formato === 'VACIO' ? 'VACIO' : 'GRANEL',
      precio_kilo_bs: Number(p.precio_kilo_bs ?? 0),
      unidad_medida: p.unidad_medida ?? 'KILO',
      peso_unidad_kilos: Number(p.peso_unidad_kilos ?? 1),
      costo_unitario_bs: Number(p.costo_unitario_bs ?? 0),
      stock_minimo_alerta: Number(p.stock_minimo_alerta ?? 10),
      stock_fisico_kilos: Number(p.stock_fisico_kilos ?? 0),
      stock_disponible_kilos: Number(p.stock_disponible_kilos ?? 0),
      activo: Boolean(p.activo),
    };
  });

  const zonas: ZonaMercadoAdminRow[] = (
    (zonasRes.data ?? []) as ZonaQueryRaw[]
  ).map((z) => ({
    id_zona: z.id_zona,
    nombre_zona: z.nombre_zona,
    ciudad: z.ciudad,
    activo: Boolean(z.activo),
  }));

  const clientes: ClienteSacAdminRow[] = (
    (clientesRes.data ?? []) as ClienteQueryRaw[]
  ).map((c) => ({
    id_cliente: c.id_cliente,
    codigo_cliente_sac: c.codigo_cliente_sac,
    nombre_comercial: c.nombre_comercial,
    razon_social: c.razon_social ?? null,
    nit_ci: c.nit_ci ?? '',
    telefono: c.telefono ?? '',
    direccion: c.direccion ?? null,
    id_zona: c.id_zona,
    localidad: c.localidad ?? null,
    forma_pago_habitual:
      c.forma_pago_habitual === 'CREDITO' ? 'CREDITO' : 'CONTADO',
    plazo_dias: Number(c.plazo_dias ?? 0),
    limite_credito_bs: Number(c.limite_credito_bs ?? 0),
    regla_cortesia_habitual: c.regla_cortesia_habitual ?? null,
    observaciones: c.observaciones ?? null,
    activo: Boolean(c.activo),
  }));

  let reglasComisionTablaPendiente = false;
  let reglasComision: ReglaComisionCliente[] = [];

  if (reglasComisionRes.error) {
    const msgLower = (reglasComisionRes.error.message ?? '').toLowerCase();
    if (
      reglasComisionRes.error.code === '42P01' ||
      reglasComisionRes.error.code === 'PGRST205' ||
      msgLower.includes('reglas_comision_cliente')
    ) {
      reglasComisionTablaPendiente = true;
    }
  } else {
    reglasComision = (
      (reglasComisionRes.data ?? []) as ReglaComisionQueryRaw[]
    ).map((r) => ({
      id_regla: Number(r.id_regla),
      id_cliente: Number(r.id_cliente),
      alcance: (r.alcance === 'CATEGORIA' || r.alcance === 'PRODUCTO'
        ? r.alcance
        : 'TODOS') as AlcanceReglaComision,
      id_categoria: r.id_categoria !== null ? Number(r.id_categoria) : null,
      id_producto: r.id_producto !== null ? Number(r.id_producto) : null,
      porcentaje_comision: Number(r.porcentaje_comision ?? 0),
      motivo: r.motivo ?? null,
      activo: Boolean(r.activo),
      creado_en: r.creado_en ?? null,
    }));
  }

  return (
    <CatalogoAdminClient
      productosIniciales={productos}
      categoriasIniciales={categorias}
      usuariosIniciales={usuariosRes.usuarios}
      zonasIniciales={zonas}
      clientesIniciales={clientes}
      reglasComisionIniciales={reglasComision}
      reglasComisionTablaPendiente={reglasComisionTablaPendiente}
      tabInicial={tabInicial}
      usuarioActualId={usuario.id_usuario}
      migracionPendiente={usuariosRes.migracionPendiente}
    />
  );
}

export default async function AdminCatalogoPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const sp = await searchParams;
  const rawTab = (sp.tab ?? '').toUpperCase();
  const tabInicial: 'CHORIZOS' | 'USUARIOS' | 'CLIENTES' =
    rawTab === 'USUARIOS'
      ? 'USUARIOS'
      : rawTab === 'CLIENTES'
        ? 'CLIENTES'
        : 'CHORIZOS';

  return (
    <Suspense
      fallback={
        <ModuleLoadingSkeleton modulo="Cargando gestión maestra del sistema..." />
      }
    >
      <AdminCatalogoContent tabInicial={tabInicial} />
    </Suspense>
  );
}
