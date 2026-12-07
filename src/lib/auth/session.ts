import 'server-only';
import { cache } from 'react';
import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import {
  createSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { getRoleHomeRoute } from '@/lib/utils/roles';
import type {
  PerfilAdministrador,
  PerfilDespachador,
  PerfilProduccion,
  PerfilRepartidor,
  PerfilVendedor,
  RolUsuarioEnum,
  UsuarioConPerfil,
} from '@/types/database.types';

interface UsuarioBaseRaw {
  id_usuario: number;
  auth_id: string | null;
  nombre_completo: string;
  username: string;
  telefono: string | null;
  codigo_empleado_sac: string | null;
  es_cuenta_compartida: boolean | null;
  rol: RolUsuarioEnum;
  activo: boolean;
  requiere_cambio_clave?: boolean | null;
  creado_en: string;
}

const USUARIO_BASE_SELECT = `
  id_usuario,
  auth_id,
  nombre_completo,
  username,
  telefono,
  codigo_empleado_sac,
  es_cuenta_compartida,
  rol,
  activo,
  requiere_cambio_clave,
  creado_en
`;

type DbClient =
  | ReturnType<typeof createSupabaseAdminClient>
  | Awaited<ReturnType<typeof createClient>>;

interface PerfilesCargados {
  perfil_vendedor: PerfilVendedor | null;
  perfil_despachador: PerfilDespachador | null;
  perfil_produccion: PerfilProduccion | null;
  perfil_repartidor: PerfilRepartidor | null;
  perfil_administrador: PerfilAdministrador | null;
}

/**
 * Carga tolerante a fallos de la subtabla CTI 1:1 correspondiente al rol.
 * Si la subtabla no tiene fila todavía, intenta crearla por defecto cuando existe
 * cliente admin; en caso contrario retorna `null` sin bloquear el inicio de sesión.
 */
async function cargarPerfilHeredadoTolerante(
  dbClient: DbClient,
  canAutoCreate: boolean,
  idUsuario: number,
  rol: RolUsuarioEnum
): Promise<PerfilesCargados> {
  const vacio: PerfilesCargados = {
    perfil_vendedor: null,
    perfil_despachador: null,
    perfil_produccion: null,
    perfil_repartidor: null,
    perfil_administrador: null,
  };

  try {
    if (rol === 'VENDEDOR') {
      const { data } = await dbClient
        .from('perfil_vendedor')
        .select('*')
        .eq('id_usuario', idUsuario)
        .maybeSingle<PerfilVendedor>();
      if (data) return { ...vacio, perfil_vendedor: data };

      if (canAutoCreate) {
        const { data: created } = await dbClient
          .from('perfil_vendedor')
          .upsert(
            {
              id_usuario: idUsuario,
              codigo_vendedor: `VND-${String(idUsuario).padStart(3, '0')}`,
              porcentaje_comision: 2,
              meta_diaria_kilos: 150,
              permite_venta_sin_stock: true,
            },
            { onConflict: 'id_usuario', ignoreDuplicates: true }
          )
          .select('*')
          .maybeSingle<PerfilVendedor>();
        return { ...vacio, perfil_vendedor: created ?? null };
      }
      return vacio;
    }

    if (rol === 'DESPACHADOR') {
      const { data } = await dbClient
        .from('perfil_despachador')
        .select('*')
        .eq('id_usuario', idUsuario)
        .maybeSingle<PerfilDespachador>();
      if (data) return { ...vacio, perfil_despachador: data };

      if (canAutoCreate) {
        const { data: created } = await dbClient
          .from('perfil_despachador')
          .upsert(
            {
              id_usuario: idUsuario,
              identificador_balanza: 'BALANZA-GANCHO-01',
              impresora_termica_modelo: 'EPSON-TM-T20',
              ancho_papel_mm: 80,
              autorizado_cortesias: true,
            },
            { onConflict: 'id_usuario', ignoreDuplicates: true }
          )
          .select('*')
          .maybeSingle<PerfilDespachador>();
        return { ...vacio, perfil_despachador: created ?? null };
      }
      return vacio;
    }

    if (rol === 'PRODUCCION') {
      const { data } = await dbClient
        .from('perfil_produccion')
        .select('*')
        .eq('id_usuario', idUsuario)
        .maybeSingle<PerfilProduccion>();
      if (data) return { ...vacio, perfil_produccion: data };

      if (canAutoCreate) {
        const { data: created } = await dbClient
          .from('perfil_produccion')
          .upsert(
            {
              id_usuario: idUsuario,
              turno_planta: 'MAÑANA',
              responsable_camara_frio: true,
              tolerancia_merma_max_pct: 5,
            },
            { onConflict: 'id_usuario', ignoreDuplicates: true }
          )
          .select('*')
          .maybeSingle<PerfilProduccion>();
        return { ...vacio, perfil_produccion: created ?? null };
      }
      return vacio;
    }

    if (rol === 'REPARTIDOR') {
      const { data } = await dbClient
        .from('perfil_repartidor')
        .select('*')
        .eq('id_usuario', idUsuario)
        .maybeSingle<PerfilRepartidor>();
      if (data) return { ...vacio, perfil_repartidor: data };

      if (canAutoCreate) {
        const { data: created } = await dbClient
          .from('perfil_repartidor')
          .upsert(
            {
              id_usuario: idUsuario,
              placa_vehiculo: null,
              zona_ruta_habitual: null,
              puede_editar_monto_cobrado: true,
            },
            { onConflict: 'id_usuario', ignoreDuplicates: true }
          )
          .select('*')
          .maybeSingle<PerfilRepartidor>();
        return { ...vacio, perfil_repartidor: created ?? null };
      }
      return vacio;
    }

    if (rol === 'ADMINISTRADOR') {
      const { data } = await dbClient
        .from('perfil_administrador')
        .select('*')
        .eq('id_usuario', idUsuario)
        .maybeSingle<PerfilAdministrador>();
      if (data) return { ...vacio, perfil_administrador: data };

      if (canAutoCreate) {
        const { data: created } = await dbClient
          .from('perfil_administrador')
          .upsert(
            {
              id_usuario: idUsuario,
              cargo_gerencial: 'Administración General',
              puede_anular_despachos: true,
              puede_exportar_sac: true,
            },
            { onConflict: 'id_usuario', ignoreDuplicates: true }
          )
          .select('*')
          .maybeSingle<PerfilAdministrador>();
        return { ...vacio, perfil_administrador: created ?? null };
      }
      return vacio;
    }
  } catch (err) {
    console.warn('[SESSION PROFILE SUBTABLE WARN]:', err);
  }

  return vacio;
}

/**
 * Obtiene en servidor el usuario activo autenticado junto con su perfil
 * especializado CTI (1:1) según su rol. Memorizado por request con `React.cache()`.
 * Usa cliente administrativo en servidor (`SUPABASE_SERVICE_ROLE_KEY`) para evitar
 * bloqueos por RLS en `public.usuarios` y tolera la ausencia de fila en subtablas `perfil_*`.
 */
export const getUsuarioConPerfilActivo = cache(
  async (): Promise<UsuarioConPerfil | null> => {
    await connection();

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return null;
    }

    const useAdmin = hasSupabaseAdminEnv();
    const dbClient: DbClient = useAdmin
      ? createSupabaseAdminClient()
      : supabase;

    let { data, error } = await dbClient
      .from('usuarios')
      .select(USUARIO_BASE_SELECT)
      .eq('auth_id', user.id)
      .eq('activo', true)
      .maybeSingle<UsuarioBaseRaw>();

    const usernameFromEmail = user.email?.split('@')[0]?.trim().toLowerCase();

    // Fallback por username si el `auth_id` aún no está vinculado o falló la consulta previa
    if ((!data || error) && usernameFromEmail) {
      const fallback = await dbClient
        .from('usuarios')
        .select(USUARIO_BASE_SELECT)
        .ilike('username', usernameFromEmail)
        .eq('activo', true)
        .maybeSingle<UsuarioBaseRaw>();

      if (!fallback.error && fallback.data) {
        await dbClient
          .from('usuarios')
          .update({ auth_id: user.id })
          .eq('id_usuario', fallback.data.id_usuario);
        data = { ...fallback.data, auth_id: user.id };
        error = null;
      }
    }

    // Último respaldo con RPC SECURITY DEFINER si RLS bloquea la lectura directa sin Service Role
    if ((error || !data) && usernameFromEmail) {
      const { data: rpcRes } = await supabase.rpc(
        'rpc_verificar_usuario_login',
        { p_username: usernameFromEmail }
      );
      const parsed = (rpcRes ?? {}) as {
        encontrado?: boolean;
        id_usuario?: number;
        username?: string;
        nombre_completo?: string;
        rol?: RolUsuarioEnum;
        activo?: boolean;
        requiere_cambio_clave?: boolean;
      };
      if (
        parsed.encontrado &&
        parsed.activo !== false &&
        parsed.id_usuario &&
        parsed.rol
      ) {
        data = {
          id_usuario: Number(parsed.id_usuario),
          auth_id: user.id,
          nombre_completo: parsed.nombre_completo ?? parsed.username ?? usernameFromEmail,
          username: parsed.username ?? usernameFromEmail,
          telefono: null,
          codigo_empleado_sac: null,
          es_cuenta_compartida: false,
          rol: parsed.rol,
          activo: true,
          requiere_cambio_clave: Boolean(parsed.requiere_cambio_clave),
          creado_en: new Date().toISOString(),
        };
        error = null;
      }
    }

    if (error || !data) {
      return null;
    }

    const perfiles = await cargarPerfilHeredadoTolerante(
      dbClient,
      useAdmin,
      data.id_usuario,
      data.rol
    );

    return {
      id_usuario: data.id_usuario,
      auth_id: data.auth_id,
      nombre_completo: data.nombre_completo,
      username: data.username,
      telefono: data.telefono,
      codigo_empleado_sac: data.codigo_empleado_sac ?? null,
      es_cuenta_compartida: Boolean(data.es_cuenta_compartida),
      rol: data.rol,
      activo: data.activo,
      requiere_cambio_clave: Boolean(data.requiere_cambio_clave),
      creado_en: data.creado_en,
      ...perfiles,
    };
  }
);

/**
 * Exige que exista un usuario activo cuyo rol esté incluido en `rolesPermitidos`.
 * Si no está autenticado redirige a `/login`; si su rol no coincide, redirige a su
 * ruta hogar (`getRoleHomeRoute(usuario.rol)`) evitando bucles con `/login`.
 */
export async function requireRolesUsuario(
  rolesPermitidos: readonly RolUsuarioEnum[]
): Promise<UsuarioConPerfil> {
  const usuario = await getUsuarioConPerfilActivo();
  if (!usuario) {
    redirect('/login');
  }
  if (!rolesPermitidos.includes(usuario.rol)) {
    redirect(getRoleHomeRoute(usuario.rol));
  }
  return usuario;
}

/**
 * Exige que exista un usuario activo cuyo rol coincida con `rolRequerido`;
 * de lo contrario redirige a su ruta hogar o a `/login` si no hay sesión.
 */
export async function requireRolUsuario(
  rolRequerido: RolUsuarioEnum
): Promise<UsuarioConPerfil> {
  return requireRolesUsuario([rolRequerido]);
}
