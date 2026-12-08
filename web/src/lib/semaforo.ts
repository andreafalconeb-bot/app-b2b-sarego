import type { Semaforo } from './tipos'

export interface Limite {
  id?: string
  parametro_codigo: string
  componente: string | null
  tipo_equipo: string | null
  /** Límite de un cliente (null = sugerido por SAREGO). Migraciones 0161 y 0162. */
  proyecto_id?: string | null
  /** Tipo de fluido + grado (b2b_fluidos); null = cualquiera. */
  fluido_codigo?: string | null
  /** Los valores son % de cambio contra el aceite nuevo del punto. */
  relativo?: boolean
  precaucion_min: number | null
  precaucion_max: number | null
  critico_min: number | null
  critico_max: number | null
  /** Código ISO 4406 ("19/17/14"): basta que un número llegue al del límite. */
  precaucion_texto?: string | null
  critico_texto?: string | null
  notas?: string | null
}

/** Dónde se evalúa: componente y tipo del equipo, cliente y aceite nuevo. */
export interface Contexto {
  componente: string | null
  tipoEquipo: string | null
  fluido?: string | null
  proyectoId?: string | null
  /** Valor del aceite nuevo para este parámetro (viscosidad, TBN), si se conoce. */
  referencia?: number | null
}

const ORDEN: Record<Semaforo, number> = { normal: 0, precaucion: 1, critico: 2 }

/** El más grave de varios semáforos (null si no hay ninguno). */
export function peor(...s: (Semaforo | null | undefined)[]): Semaforo | null {
  let r: Semaforo | null = null
  for (const x of s) if (x && (r === null || ORDEN[x] > ORDEN[r])) r = x
  return r
}

/** Parámetros que se comparan con el aceite nuevo y su campo en el punto de muestreo. */
export const REFERENCIA_NUEVO: Record<string, 'visc40_nuevo' | 'visc100_nuevo' | 'tbn_nuevo'> = {
  visc40: 'visc40_nuevo',
  visc100: 'visc100_nuevo',
  tbn: 'tbn_nuevo',
}

/** % de cambio contra el aceite nuevo (positivo = subió). */
export function cambioPct(valor: number, referencia: number) {
  return ((valor - referencia) / referencia) * 100
}

/**
 * Elige el límite que aplica: primero los del cliente; dentro del mismo nivel,
 * si se conoce el aceite nuevo, el % contra el nuevo le gana al fijo (el fijo
 * de viscosidad vale para un solo grado); después, el más específico
 * (componente, luego fluido, luego tipo de equipo). Sin el aceite nuevo, el %
 * no se usa. Desde 0162 el semáforo automático recibe solo los límites del
 * proyecto; los sugeridos se usan para proponer (sugeridosPara).
 */
export function limiteAplicable(limites: Limite[], parametro: string, ctx: Contexto): Limite | null {
  const conRef = ctx.referencia != null && Number.isFinite(ctx.referencia) && ctx.referencia > 0
  const candidatos = limites
    .filter((l) => l.parametro_codigo === parametro)
    .filter((l) => !l.proyecto_id || l.proyecto_id === ctx.proyectoId)
    .filter((l) => (l.componente === null || l.componente === ctx.componente) && (l.tipo_equipo === null || l.tipo_equipo === ctx.tipoEquipo))
    .filter((l) => !l.fluido_codigo || l.fluido_codigo === ctx.fluido)
    .filter((l) => !l.relativo || conRef)
    .sort((a, b) => Number(!!b.proyecto_id) - Number(!!a.proyecto_id) || Number(!!b.relativo) - Number(!!a.relativo) || especificidad(b) - especificidad(a))
  return candidatos[0] ?? null
}

/**
 * Semáforo de un valor según los límites configurados (tabla b2b_limites).
 * Sin límite que aplique: null (no inventa).
 */
export function semaforoPorLimites(limites: Limite[], parametro: string, valor: number, ctx: Contexto): Semaforo | null {
  if (!Number.isFinite(valor)) return null
  const l = limiteAplicable(
    limites.filter((x) => x.precaucion_texto == null && x.critico_texto == null),
    parametro,
    ctx,
  )
  if (!l) return null
  const v = l.relativo ? cambioPct(valor, ctx.referencia as number) : valor
  if ((l.critico_max != null && v >= l.critico_max) || (l.critico_min != null && v <= l.critico_min)) return 'critico'
  if ((l.precaucion_max != null && v >= l.precaucion_max) || (l.precaucion_min != null && v <= l.precaucion_min)) return 'precaucion'
  return 'normal'
}

/** "18/16/13" → [18, 16, 13]; un "-" o un número que falte queda como null. */
export function leerIso4406(texto: string | null | undefined): (number | null)[] | null {
  const partes = (texto ?? '').trim().split('/').map((x) => x.trim())
  if (partes.length < 2 || partes.length > 3) return null
  const n = partes.map((x) => (/^\d{1,2}$/.test(x) ? Number(x) : null))
  if (partes.some((x, i) => x !== '-' && n[i] === null)) return null
  // Con dos números (formato viejo, sin el de 4 µm) se alinean a la derecha
  return partes.length === 2 ? [null, ...n] : n
}

/** ¿Algún número del código llega al del límite? */
function llega(codigo: (number | null)[], limite: string | null | undefined) {
  const lim = leerIso4406(limite)
  if (!lim) return false
  return codigo.some((x, i) => x != null && lim[i] != null && x >= (lim[i] as number))
}

/** Semáforo de un código ISO 4406 según los límites de texto. */
export function semaforoIso(limites: Limite[], texto: string, ctx: Contexto): Semaforo | null {
  const codigo = leerIso4406(texto)
  if (!codigo) return null
  const l = limiteAplicable(
    limites.filter((x) => x.precaucion_texto != null || x.critico_texto != null),
    'iso4406',
    { ...ctx, referencia: null },
  )
  if (!l) return null
  if (llega(codigo, l.critico_texto)) return 'critico'
  if (llega(codigo, l.precaucion_texto)) return 'precaucion'
  return 'normal'
}

function especificidad(l: Limite) {
  return (l.componente ? 4 : 0) + (l.fluido_codigo ? 2 : 0) + (l.tipo_equipo ? 1 : 0)
}

/** Texto corto de un límite: "≥ 100", "≤ -50 %", "≥ 19/17/14". */
export function textoUmbral(min: number | null | undefined, max: number | null | undefined, texto: string | null | undefined, relativo?: boolean) {
  const u = relativo ? ' %' : ''
  return [min != null ? `≤ ${min}${u}` : '', max != null ? `≥ ${max}${u}` : '', texto ? `≥ ${texto}` : ''].filter(Boolean).join(' · ')
}

/**
 * Lo que la app sugiere para una combinación (equipo · componente · fluido):
 * por cada parámetro, el sugerido fijo más específico y, aparte, el de % contra
 * el aceite nuevo y el del código ISO.
 */
export function sugeridosPara(sugeridos: Limite[], ctx: Contexto): Limite[] {
  const base = sugeridos.filter((l) => !l.proyecto_id)
  const parametros = [...new Set(base.map((l) => l.parametro_codigo))]
  const r: Limite[] = []
  for (const p of parametros) {
    const fijos = base.filter((l) => !l.relativo && l.precaucion_texto == null && l.critico_texto == null)
    const relativos = base.filter((l) => l.relativo)
    const iso = base.filter((l) => l.precaucion_texto != null || l.critico_texto != null)
    for (const grupo of [fijos, relativos, iso]) {
      const l = limiteAplicable(grupo, p, { ...ctx, referencia: grupo === relativos ? 1 : null })
      if (l) r.push(l)
    }
  }
  return r
}

/** Clave de una combinación, para agrupar puntos de muestreo. */
export const claveCombinacion = (tipo: string | null, componente: string | null, fluido: string | null) =>
  [tipo ?? '', componente ?? '', fluido ?? ''].join('|')
