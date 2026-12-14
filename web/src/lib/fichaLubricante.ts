// Fichas técnicas de los lubricantes de SAREGO (Andrea, 14/dic/2026;
// migraciones 0170 y 0171). Viscosidad a 40 y 100 °C y TBN del aceite nuevo
// por producto del catálogo. Se revisan contra la ficha vigente cada 12
// meses: casi siempre cambia solo el nivel de servicio, no los valores.

/** Meses entre revisiones de la ficha. */
export const MESES_REVISION = 12

export interface DatosLubricante {
  nombre: string
  visc40: number | null
  visc100: number | null
  tbn: number | null
  fuente: string | null
  nota: string | null
  origen: 'ficha' | 'ingeniero'
  revisada_at: string | null
  revisada_por: string | null
  updated_at: string
}

/**
 * Llave del catálogo: el selector guarda "MARCA · nombre" cuando el nombre no
 * empieza por la marca (espejo de `b2b_nombre_lubricante` en la base).
 */
export function nombreCatalogo(texto: string | null | undefined): string | null {
  const t = (texto ?? '').replace(/^[^·]*·\s*/, '').trim()
  return t || null
}

/** Nombre del producto como lo agrupa `flota_catalogo_fluidos` (sin presentación entre paréntesis). */
export function nombreDeProducto(nombre: string): string {
  return nombre.replace(/\s*\([^)]*\)\s*$/, '').trim().replace(/\s+/g, ' ')
}

export type EstadoRevision = 'sin_datos' | 'incompleta' | 'por_revisar' | 'al_dia'

export function estadoRevision(d: DatosLubricante | null | undefined, hoy = new Date()): EstadoRevision {
  if (!d || (d.visc40 == null && d.visc100 == null && d.tbn == null)) return 'sin_datos'
  if (!d.revisada_at) return 'por_revisar'
  const limite = new Date(d.revisada_at)
  limite.setMonth(limite.getMonth() + MESES_REVISION)
  if (limite <= hoy) return 'por_revisar'
  if (d.visc40 == null || d.visc100 == null) return 'incompleta'
  return 'al_dia'
}

export const TEXTO_REVISION: Record<EstadoRevision, string> = {
  sin_datos: 'Sin datos',
  incompleta: 'Incompleta',
  por_revisar: 'Por revisar',
  al_dia: 'Al día',
}

/** Fecha de la próxima revisión (ISO, día). */
export function proximaRevision(revisada_at: string | null): string | null {
  if (!revisada_at) return null
  const d = new Date(revisada_at)
  d.setMonth(d.getMonth() + MESES_REVISION)
  return d.toISOString().slice(0, 10)
}

/** Cambiar un valor que ya estaba pide motivo; llenar uno vacío, no (igual que la base). */
export function pideMotivo(
  antes: Pick<DatosLubricante, 'visc40' | 'visc100' | 'tbn'> | null | undefined,
  nuevo: { visc40: number | null; visc100: number | null; tbn: number | null },
): boolean {
  if (!antes) return false
  return (['visc40', 'visc100', 'tbn'] as const).some((k) => antes[k] != null && nuevo[k] !== antes[k])
}

/** Validación de rangos (la misma de la base). */
export function problemaValores(v: { visc40: number | null; visc100: number | null; tbn: number | null }): string | null {
  if (v.visc40 != null && (v.visc40 <= 0 || v.visc40 > 5000)) return 'La viscosidad a 40 °C va entre 0 y 5000 cSt.'
  if (v.visc100 != null && (v.visc100 <= 0 || v.visc100 > 500)) return 'La viscosidad a 100 °C va entre 0 y 500 cSt.'
  if (v.tbn != null && (v.tbn < 0 || v.tbn > 100)) return 'El TBN va entre 0 y 100 mg KOH/g.'
  if (v.visc40 != null && v.visc100 != null && v.visc100 >= v.visc40) return 'La viscosidad a 100 °C tiene que ser menor que la de 40 °C.'
  return null
}
