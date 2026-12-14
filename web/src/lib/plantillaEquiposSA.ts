// Plantilla de "Carga masiva" de equipos de Smart Assistance (Andrea,
// 14/dic/2026; migración 0173). La B2B la llena con los equipos del cliente
// que aún no están allá; la persona la sube en Smart Assistance. La B2B no
// escribe en Smart Assistance. Sin IA ni servicios externos.
import { filas, hojas, type Libro } from './xlsx'
import { listasDeValidacion } from './excelLab'
import { claveSA } from './catalogoSA'

export type CampoEquipo =
  | 'operacion' | 'clase' | 'tag' | 'fabricante' | 'otroFabricante' | 'modelo' | 'otroModelo'
  | 'tipoOperacion' | 'descripcion' | 'grupo' | 'componente' | 'estado'

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// El orden importa: "otro fabricante" antes que "fabricante", etc.
const TITULOS: [CampoEquipo, RegExp][] = [
  ['operacion', /^codigo de operacion/],
  ['clase', /^clase de equipo/],
  ['tag', /^codigo\/tag del equipo/],
  ['otroFabricante', /^otro fabricante/],
  ['fabricante', /^fabricante/],
  ['otroModelo', /^otro modelo/],
  ['modelo', /^modelo equipo/],
  ['tipoOperacion', /^tipo de operacion/],
  ['descripcion', /^descripcion equipo/],
  ['grupo', /^grupo de equipos/],
  ['componente', /^codigo de componente/],
  ['estado', /^estado/],
]

export interface PlantillaEquipos {
  hoja: string
  ancho: number
  columnas: Partial<Record<CampoEquipo, number>>
  listas: Partial<Record<CampoEquipo, string[]>>
  /** Modelos válidos por fabricante (hoja oculta de catálogos, columnas parent / value). */
  modelos: Record<string, string[]>
  /** Equipos que ya vienen en la plantilla: ya están en Smart Assistance. */
  existentes: { operacion: string; tag: string; clase: string; fabricante: string; modelo: string }[]
}

/** Modelos por fabricante: la hoja de catálogos trae una tabla "parent | value". */
function modelosPorFabricante(libro: Libro): Record<string, string[]> {
  for (const h of hojas(libro)) {
    const t = filas(libro, h.nombre)
    for (let c = 0; c < (t[0]?.length ?? 0) - 1; c++) {
      if (t[0][c]?.trim().toLowerCase() !== 'parent' || t[0][c + 1]?.trim().toLowerCase() !== 'value') continue
      const out: Record<string, string[]> = {}
      for (const f of t.slice(1)) {
        const p = f[c]?.trim()
        const v = f[c + 1]?.trim()
        if (p && v) (out[p] ??= []).push(v)
      }
      return out
    }
  }
  return {}
}

export function leerPlantillaEquipos(libro: Libro): PlantillaEquipos {
  for (const h of hojas(libro)) {
    if (h.oculta) continue
    const t = filas(libro, h.nombre)
    const cab = (t[0] ?? []).map((c) => sinTildes(c ?? '').trim())
    const columnas: Partial<Record<CampoEquipo, number>> = {}
    for (const [campo, re] of TITULOS) {
      const i = cab.findIndex((c, j) => re.test(c) && !Object.values(columnas).includes(j))
      if (i >= 0) columnas[campo] = i
    }
    if (columnas.operacion == null || columnas.clase == null || columnas.tag == null || columnas.fabricante == null) continue
    const val = listasDeValidacion(libro, h.nombre)
    const listas: Partial<Record<CampoEquipo, string[]>> = {}
    for (const [campo, i] of Object.entries(columnas) as [CampoEquipo, number][]) if (val[i]) listas[campo] = val[i]
    const celda = (f: string[], c: CampoEquipo) => (columnas[c] != null ? f[columnas[c]!]?.trim() ?? '' : '')
    const existentes = t
      .slice(1)
      .filter((f) => celda(f, 'tag'))
      .map((f) => ({ operacion: celda(f, 'operacion'), tag: celda(f, 'tag'), clase: celda(f, 'clase'), fabricante: celda(f, 'fabricante'), modelo: celda(f, 'modelo') }))
    return { hoja: h.nombre, ancho: t[0].length, columnas, listas, modelos: modelosPorFabricante(libro), existentes }
  }
  throw new Error('No es la plantilla de carga masiva de equipos de Smart Assistance: no encontré CODIGO DE OPERACION, CLASE DE EQUIPO, CODIGO/TAG DEL EQUIPO y FABRICANTE.')
}

export interface EquipoParaSA {
  operacion: string | null
  clase: string | null
  tag: string | null
  marca: string | null
  modelo: string | null
  descripcion: string | null
  activo: boolean
}

const deLista = (lista: string[] | undefined, v: string | null | undefined) => {
  const k = claveSA(v)
  return k ? lista?.find((x) => claveSA(x) === k) ?? null : null
}

/** Fabricante y modelo como los acepta la plantilla: el de la lista u OTRO con el texto aparte. */
export function fabricanteModelo(e: EquipoParaSA, p: PlantillaEquipos) {
  const marca = e.marca?.trim() || ''
  const fab = deLista(p.listas.fabricante, marca)
  const otro = p.listas.fabricante?.find((x) => claveSA(x) === 'OTRO') ?? 'OTRO'
  const modelo = e.modelo?.trim() || ''
  const mod = fab ? deLista(p.modelos[fab], modelo) : null
  return {
    fabricante: fab ?? (marca ? otro : ''),
    otroFabricante: fab ? '' : marca,
    modelo: mod ?? (modelo ? 'OTRO' : ''),
    otroModelo: mod ? '' : modelo,
  }
}

/** Ya está en Smart Assistance si su tag viene en la plantilla. */
export function yaEstaEnSA(tag: string | null | undefined, p: PlantillaEquipos): boolean {
  const k = claveSA(tag)
  return !!k && p.existentes.some((x) => claveSA(x.tag) === k)
}

/** Lo que impide cargar el equipo con la plantilla (vacío = listo). */
export function problemasEquipoSA(e: EquipoParaSA, p: PlantillaEquipos, otrosTags: string[] = []): string[] {
  const out: string[] = []
  if (!e.tag?.trim()) out.push('falta el código/tag (por lo general la placa)')
  else if (otrosTags.some((t) => claveSA(t) === claveSA(e.tag))) out.push('otro equipo de esta carga tiene el mismo tag')
  else if (yaEstaEnSA(e.tag, p)) out.push('ese tag ya está en Smart Assistance')
  if (!e.clase) out.push('falta el tipo en Smart Assistance')
  else if (p.listas.clase?.length && !deLista(p.listas.clase, e.clase)) out.push(`el tipo ${e.clase} no está en la plantilla`)
  if (!e.marca?.trim()) out.push('falta la marca (Smart Assistance la pide)')
  return out
}

/** La fila de la plantilla para un equipo, en el orden de sus columnas. */
export function filaEquipo(e: EquipoParaSA, p: PlantillaEquipos): string[] {
  const fila = Array<string>(p.ancho).fill('')
  const poner = (c: CampoEquipo, v: string | null | undefined) => {
    const i = p.columnas[c]
    if (i != null && v) fila[i] = v
  }
  poner('operacion', deLista(p.listas.operacion, e.operacion) ?? e.operacion)
  poner('clase', deLista(p.listas.clase, e.clase) ?? e.clase)
  poner('tag', e.tag?.trim().toUpperCase())
  const fm = fabricanteModelo(e, p)
  poner('fabricante', fm.fabricante)
  poner('otroFabricante', fm.otroFabricante)
  poner('modelo', fm.modelo)
  poner('otroModelo', fm.otroModelo)
  poner('descripcion', e.descripcion?.replace(/\s+/g, ' ').trim().slice(0, 200))
  poner('estado', e.activo ? 'activo' : 'inactivo')
  return fila
}
