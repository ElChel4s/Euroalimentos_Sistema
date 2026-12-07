/**
 * Definición estricta de tipos TypeScript para el esquema relacional en
 * Tercera Forma Normal (3FN) + Herencia CTI (Class Table Inheritance)
 * del sistema EUROALIMENTOS SRL.
 *
 * ÚNICA FUENTE DE VERDAD: `supabase/SCHEMA_REFERENCE.sql`
 */

// ============================================================================
// ENUMS DE BASE DE DATOS (PostgreSQL)
// ============================================================================

export type RolUsuarioEnum =
  | 'VENDEDOR'
  | 'DESPACHADOR'
  | 'PRODUCCION'
  | 'REPARTIDOR'
  | 'ADMINISTRADOR';

export type RolUsuario = RolUsuarioEnum;

export type ModalidadVenta = 'CONTADO' | 'CREDITO';

export type EstadoCobro = 'PENDIENTE' | 'EFECTIVO' | 'QR' | 'POR_COBRAR';

export type FormatoProductoEnum = 'GRANEL' | 'VACIO' | 'UNIDAD';

export type EstadoPedidoEnum = 'PENDIENTE' | 'DESPACHADO' | 'ANULADO';

export type TipoVenta = 'CONTADO' | 'CREDITO';

export type TipoVentaEnum = TipoVenta;

export type UnidadMedidaEnum = 'KILO' | 'UNIDAD';

export type TipoMovimientoEnum =
  | 'INGRESO_PRODUCCION'
  | 'SALIDA_TRANSFORMACION'
  | 'ENTRADA_TRANSFORMACION'
  | 'SALIDA_VENTA'
  | 'SALIDA_CORTESIA'
  | 'REINGRESO_ANULACION'
  | 'AJUSTE_AUDITORIA';

// ============================================================================
// SUPERTABLA DE USUARIOS Y SUBTABLAS CTI (1:1)
// ============================================================================

/** Supertabla de identidad y rol del sistema (`public.usuarios`) */
export interface Usuario {
  id_usuario: number;
  nombre_completo: string;
  username: string;
  password_hash: string;
  telefono: string | null;
  rol: RolUsuarioEnum;
  activo: boolean;
  creado_en: string;
  auth_id: string | null;
  requiere_cambio_clave?: boolean;
  codigo_empleado_sac: string | null;
  es_cuenta_compartida: boolean;
}

/** Proyección pública/sesión de Usuario sin `password_hash` */
export type UsuarioSeguro = Omit<Usuario, 'password_hash'>;

/** Subtabla CTI 1:1 para el rol VENDEDOR (`public.perfil_vendedor`) */
export interface PerfilVendedor {
  id_usuario: number;
  codigo_vendedor: string;
  porcentaje_comision: number;
  meta_diaria_kilos: number;
  permite_venta_sin_stock: boolean;
}

/** Subtabla CTI 1:1 para el rol DESPACHADOR (`public.perfil_despachador`) */
export interface PerfilDespachador {
  id_usuario: number;
  identificador_balanza: string | null;
  impresora_termica_modelo: string | null;
  ancho_papel_mm: number;
  autorizado_cortesias: boolean;
}

/** Subtabla CTI 1:1 para el rol PRODUCCION (`public.perfil_produccion`) */
export interface PerfilProduccion {
  id_usuario: number;
  turno_planta: string;
  responsable_camara_frio: boolean;
  tolerancia_merma_max_pct: number;
}

/** Subtabla CTI 1:1 para el rol REPARTIDOR (`public.perfil_repartidor`) */
export interface PerfilRepartidor {
  id_usuario: number;
  placa_vehiculo: string | null;
  zona_ruta_habitual: string | null;
  puede_editar_monto_cobrado: boolean;
}

/** Subtabla CTI 1:1 para el rol ADMINISTRADOR (`public.perfil_administrador`) */
export interface PerfilAdministrador {
  id_usuario: number;
  cargo_gerencial: string;
  puede_anular_despachos: boolean;
  puede_exportar_sac: boolean;
}

/** Supertabla Usuario (sin hash) combinada con sus perfiles CTI 1:1 */
export interface UsuarioConPerfil extends UsuarioSeguro {
  perfil_vendedor?: PerfilVendedor | null;
  perfil_despachador?: PerfilDespachador | null;
  perfil_produccion?: PerfilProduccion | null;
  perfil_repartidor?: PerfilRepartidor | null;
  perfil_administrador?: PerfilAdministrador | null;
}

// ============================================================================
// TABLAS MAESTRAS (3FN)
// ============================================================================

/** `public.zonas_mercado` */
export interface ZonaMercado {
  id_zona: number;
  nombre_zona: string;
  ciudad: string;
  activo: boolean;
}

/** `public.clientes` */
export interface Cliente {
  id_cliente: number;
  codigo_cliente_sac: string;
  nombre_comercial: string;
  razon_social: string | null;
  nit_ci: string | null;
  telefono: string | null;
  direccion: string | null;
  id_zona: number;
  localidad: string | null;
  forma_pago_habitual: TipoVenta;
  plazo_dias: number;
  limite_credito_bs: number;
  regla_cortesia_habitual: string | null;
  observaciones: string | null;
  activo: boolean;
  creado_en: string;
}

/** `public.categorias_producto` */
export interface CategoriaProducto {
  id_categoria: number;
  nombre_categoria: string;
  descripcion: string | null;
}

/**
 * Catálogo maestro de productos (`public.productos`).
 * NOTA: `stock_disponible_kilos` es columna generada en PostgreSQL;
 * PROHIBIDO enviarla en INSERT o UPDATE.
 */
export interface Producto {
  id_producto: number;
  codigo_sku: string;
  id_categoria: number;
  nombre_producto: string;
  formato: FormatoProductoEnum;
  unidad_medida: UnidadMedidaEnum | (string & {});
  peso_unidad_kilos: number;
  precio_kilo_bs: number;
  costo_unitario_bs: number;
  stock_fisico_kilos: number;
  stock_comprometido_kilos: number;
  readonly stock_disponible_kilos: number | null;
  stock_minimo_alerta: number;
  activo: boolean;
}

export type ProductoInsert = Omit<
  Producto,
  'id_producto' | 'stock_disponible_kilos'
>;

export type ProductoUpdate = Partial<
  Omit<Producto, 'id_producto' | 'stock_disponible_kilos'>
>;

// ============================================================================
// OPERACIONES DE PREVENTA Y DESPACHO
// ============================================================================

/** `public.pedidos` */
export interface Pedido {
  id_pedido: number;
  nro_nota_venta: number | null;
  nro_documento_sac: number | null;
  id_cliente: number;
  id_vendedor: number;
  id_despachador: number | null;
  id_repartidor: number | null;
  estado: EstadoPedidoEnum;
  tipo_venta: TipoVenta;
  plazo_dias: number;
  modalidad_venta: ModalidadVenta | null;
  plazo_credito_dias: number;
  estado_cobro: EstadoCobro;
  monto_cobrado_bs: number | null;
  registrado_por_nombre: string | null;
  observacion_preventa: string | null;
  observacion_entrega: string | null;
  es_pedido_cortesia_pura: boolean;
  observaciones: string | null;
  fecha_preventa: string;
  fecha_despacho: string | null;
  fecha_entrega: string | null;
}

/**
 * Ítems de pedido (`public.detalle_pedidos`).
 * NOTA: `subtotal_bs` es columna generada en PostgreSQL;
 * PROHIBIDO enviarla en INSERT o UPDATE.
 */
export interface DetallePedido {
  id_detalle: number;
  id_pedido: number;
  id_producto: number;
  kilos_estimados: number;
  kilos_reales: number | null;
  es_cortesia: boolean;
  precio_unitario_congelado: number;
  precio_lista_bs?: number | null;
  readonly subtotal_bs: number | null;
}

export type DetallePedidoInsert = Omit<
  DetallePedido,
  'id_detalle' | 'subtotal_bs'
>;

export type DetallePedidoUpdate = Partial<
  Omit<DetallePedido, 'id_detalle' | 'id_pedido' | 'subtotal_bs'>
>;

/** Pedido con cliente y detalle (sin exponer stock físico de productos) */
export interface PedidoConDetalleCliente extends Pedido {
  clientes: Pick<
    Cliente,
    'id_cliente' | 'codigo_cliente_sac' | 'nombre_comercial' | 'nit_ci' | 'telefono'
  > | null;
  vendedor?: Pick<Usuario, 'id_usuario' | 'nombre_completo'> | null;
  despachador?: Pick<Usuario, 'id_usuario' | 'nombre_completo'> | null;
  detalle_pedidos: DetallePedido[];
}

/** Detalle de pedido con nombre/formato de producto para impresión en Despacho */
export interface DetallePedidoConProducto extends DetallePedido {
  productos: Pick<
    Producto,
    'id_producto' | 'codigo_sku' | 'nombre_producto' | 'formato'
  > | null;
}

export interface PedidoParaImpresion extends Pedido {
  clientes:
    | (Pick<
        Cliente,
        'id_cliente' | 'codigo_cliente_sac' | 'nombre_comercial' | 'nit_ci' | 'telefono'
      > & {
        zonas_mercado?: Pick<ZonaMercado, 'nombre_zona'> | null;
      })
    | null;
  vendedor?: Pick<Usuario, 'id_usuario' | 'nombre_completo'> | null;
  despachador?: Pick<Usuario, 'id_usuario' | 'nombre_completo'> | null;
  detalle_pedidos: DetallePedidoConProducto[];
}

// ============================================================================
// KARDEX E INVENTARIO CTI
// ============================================================================

/** `public.movimientos_kardex` */
export interface MovimientoKardex {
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

/** `public.lotes_produccion` */
export interface LoteProduccion {
  id_lote: number;
  id_movimiento: number;
  id_usuario_produccion: number;
  codigo_lote_interno: string;
  kilos_producidos: number;
  fecha_elaboracion: string;
}

/**
 * Transformación de inventario GRANEL -> VACIO (`public.transformaciones_inventario`).
 * NOTA: `merma_kilos` es columna generada en PostgreSQL;
 * PROHIBIDO enviarla en INSERT o UPDATE.
 */
export interface TransformacionInventario {
  id_transformacion: number;
  id_usuario_produccion: number;
  id_producto_origen: number;
  id_producto_destino: number;
  kilos_origen_usados: number;
  kilos_destino_obtenidos: number;
  readonly merma_kilos: number | null;
  id_movimiento_salida: number | null;
  id_movimiento_entrada: number | null;
  fecha_transformacion: string;
}

export type TransformacionInventarioInsert = Omit<
  TransformacionInventario,
  'id_transformacion' | 'merma_kilos'
>;

/** `public.anulaciones_pedido` */
export interface AnulacionPedido {
  id_anulacion: number;
  id_pedido: number;
  id_administrador: number;
  motivo_rebote: string;
  kilos_reingresados_total: number;
  id_movimiento_reingreso: number | null;
  fecha_anulacion: string;
}

// ============================================================================
// VISTA CONTABLE SAC
// ============================================================================

/** `public.vw_reporte_ventas_diario_sac` */
export interface VwReporteVentasDiarioSac {
  nro_nota: number | null;
  fecha_venta: string;
  codigo_cliente: string;
  cliente: string;
  zona_mercado: string;
  vendedor: string;
  total_kilos_vendidos: number;
  total_kilos_cortesia: number;
  monto_total_bs: number;
  estado: EstadoPedidoEnum;
}

/** `public.vw_ventas_desglosadas_sac` */
export interface VwVentasDesglosadasSac {
  id_pedido: number;
  id_detalle: number;
  nro_nota: number | null;
  nro_documento_sac: number | null;
  fecha_venta: string;
  fecha_despacho: string | null;
  tipo_venta: TipoVenta;
  plazo_dias: number;
  id_cliente: number;
  codigo_cliente: string;
  cliente: string;
  razon_social: string | null;
  nit_ci: string | null;
  id_zona: number;
  zona_mercado: string;
  localidad: string | null;
  id_vendedor: number;
  codigo_empleado_sac: string | null;
  vendedor: string;
  id_producto: number;
  codigo_sku: string;
  nombre_producto: string;
  categoria: string;
  formato: FormatoProductoEnum;
  unidad_medida: UnidadMedidaEnum | (string & {});
  peso_unidad_kilos: number;
  es_cortesia: boolean;
  kilos_estimados: number;
  cantidad_final_kilos: number;
  cantidad_facturada_unidad_o_kg: number;
  precio_unitario_congelado: number;
  costo_unitario_bs: number;
  subtotal_bs: number;
  estado: EstadoPedidoEnum;
}

// ============================================================================
// AUDITORÍA HISTÓRICA DE PRECIOS POR PRODUCTO
// ============================================================================

export type TipoRegistroPrecio = 'CAMBIO_CATALOGO' | 'VENTA_ADMIN_ESPECIAL';

/** `public.historial_precios_producto` */
export interface HistorialPrecioProducto {
  id_historial: number;
  id_producto: number;
  tipo_registro: TipoRegistroPrecio;
  precio_anterior_bs: number;
  precio_nuevo_bs: number;
  id_pedido: number | null;
  id_cliente: number | null;
  id_usuario: number;
  motivo: string | null;
  fecha_registro: string;
}

/** `public.producto_categorias` */
export interface ProductoCategoria {
  id_producto: number;
  id_categoria: number;
}

// ============================================================================
// REGLAS DE COMISIÓN POR CLIENTE
// ============================================================================

export type AlcanceReglaComision = 'TODOS' | 'CATEGORIA' | 'PRODUCTO';

/** `public.reglas_comision_cliente` */
export interface ReglaComisionCliente {
  id_regla: number;
  id_cliente: number;
  alcance: AlcanceReglaComision;
  id_categoria: number | null;
  id_producto: number | null;
  porcentaje_comision: number;
  motivo: string | null;
  activo: boolean;
  creado_en: string | null;
}
