/**
 * Smart Assistance con plantillas Excel (mientras llega la API).
 *
 * - `leerResultadosExcel`: el Excel de "Descargar resultados" (mismos
 *   campos que su API) → un `InformeLab` por muestra, igual que un PDF.
 * - `leerPlantillaMuestras` / `filaPlantilla`: la plantilla que baja
 *   Smart Assistance en "Registro de muestras con Excel" para una
 *   operación; la app la llena con las muestras que faltan por registrar.
 *
 * Todo con reglas, sin IA: los datos del cliente no salen a ningún servicio.
 */
import { codigoParametro, type InformeLab, type ValorLab } from './pdfLab'
import type { Semaforo } from './tipos'
import { hojas, filas, registros, columna, type Libro } from './xlsx'

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const SIMBOLOS: Record<string, string> = {
  FE: 'fe', CU: 'cu', PB: 'pb', AL: 'al', CR: 'cr', SN: 'sn', NI: 'ni', AG: 'ag', TI: 'ti', MN: 'mn', CD: 'cd',
  SI: 'si', NA: 'na', K: 'k', V: 'v', ZN: 'zn', P: 'p', CA: 'ca', MG: 'mg', B: 'b', BA: 'ba', MO: 'mo',
}

/** Ensayos de combustibles, refrigerantes o grasas: no son parámetros del aceite usado. */
const NO_ES_DEL_ACEITE =
  /separabilidad|reaccion|apariencia|destilacion|cetano|punto|calor|azufre|aromatic|claridad|color|nitratos|sulfatos|metanol|etanol|cenizas|sulfatacion|conductividad|densidad|gravedad|goma|corrosion|congelacion|ebullicion|-20|@ ?50|indice viscosidad|indice de viscosidad|diluido/

/** El código de la app para la columna de un ensayo ("HIERRO (FE) - 26"). */
export function codigoEnsayo(columnaExcel: string): string | null {
  const base = columnaExcel.replace(/\s*-\s*\d+\s*$/, '').replace(/^\*+\s*/, '').trim()
  const e = sinTildes(base)
  if (/\bagua\b/.test(e)) return /karl/.test(e) ? 'agua' : null // solo Karl Fischer viene en ppm seguro
  if (NO_ES_DEL_ACEITE.test(e)) return null
  const sim = base.match(/\(([A-Z]{1,2})\)/)
  if (sim && SIMBOLOS[sim[1]]) return SIMBOLOS[sim[1]]
  return codigoParametro(base)
}

/** Un ensayo trae su valor en "NOMBRE - N" y su estado en "NOMBRE - N - Estado ". */
const esEnsayo = (c: string) => /\s-\s\d+\s*$/.test(c)
const esEstadoDeEnsayo = (c: string) => /\s-\s*estado\s*$/i.test(c)

export function estadoSA(t: string | null | undefined): Semaforo | null {
  if (!t) return null
  const e = sinTildes(t)
  // Smart Assistance usa normal / precaución / alerta: "alerta" es su nivel más
  // grave (tablero de RJK: 3 normal, 1 precaución, 5 alerta), equivale a crítico.
  if (/critico|anormal|severo|urgente|alerta/.test(e)) return 'critico'
  if (/precaucion|atencion|marginal/.test(e)) return 'precaucion'
  if (/normal/.test(e)) return 'normal'
  return null
}

/** "2026-08-31 00:00:00", "31-08-2026" o el número de fecha de Excel → "2026-08-31". */
export function fechaExcel(v: string | null | undefined): string | null {
  const s = (v ?? '').trim()
  if (!s) return null
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  if (/^\d+(\.\d+)?$/.test(s) && Number(s) > 20000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000)
    return d.toISOString().slice(0, 10)
  }
  return null
}

const numero = (v: string | null | undefined): number | null => {
  const s = (v ?? '').trim().replace(',', '.')
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null
}
const texto = (v: string | null | undefined) => (v ?? '').trim() || null

export interface ResultadosExcel {
  informes: InformeLab[]
  /** Botellas de muestras que Smart Assistance aún no reporta (sin resultados). */
  sinResultado: string[]
  avisos: string[]
}

export function leerResultadosExcel(tabla: string[][]): ResultadosExcel {
  const cab = tabla[0] ?? []
  if (!cab.includes('N_MUESTRA')) throw new Error('No es el Excel de resultados de Smart Assistance: falta la columna N_MUESTRA.')
  const ensayos = cab
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c && esEnsayo(c) && !esEstadoDeEnsayo(c))
  const iEstado = (c: string) => cab.findIndex((x) => x && esEstadoDeEnsayo(x) && x.replace(/\s-\s*estado\s*$/i, '').trim() === c.trim())
  const informes: InformeLab[] = []
  const sinResultado: string[] = []
  for (const r of registros(tabla)) {
    const botella = texto(r.N_MUESTRA) ?? texto(r.id_muestra)
    const valores: ValorLab[] = []
    const avisos: string[] = []
    const vistos = new Map<string, ValorLab>()
    for (const { c } of ensayos) {
      const crudo = texto(r[c])
      if (crudo == null) continue
      const codigo = codigoEnsayo(c)
      const valor = numero(crudo)
      const v: ValorLab = {
        codigo,
        etiqueta: c.replace(/\s*-\s*\d+\s*$/, '').replace(/^\*+\s*/, '').trim(),
        unidad: null,
        valor,
        texto: valor == null ? crudo : null,
        labMin: null,
        labMax: null,
        estadoLab: estadoSA(r[cab[iEstado(c)]] ?? null),
      }
      if (codigo) {
        const antes = vistos.get(codigo)
        if (antes) {
          if (antes.valor !== v.valor || antes.texto !== v.texto)
            avisos.push(`${v.etiqueta} trae ${crudo} y ${antes.etiqueta} ${antes.valor ?? antes.texto}: se usa el primero.`)
          continue
        }
        vistos.set(codigo, v)
      }
      valores.push(v)
    }
    if (!valores.length) {
      if (botella) sinResultado.push(botella)
      continue
    }
    const sinCodigo = valores.filter((v) => !v.codigo)
    if (sinCodigo.length) avisos.push('No se guardan (la app no los maneja todavía): ' + sinCodigo.map((v) => v.etiqueta).join(', ') + '.')
    const estadoTexto = texto(r.ESTADO_REPORTE) ?? texto(r.ESTADO)
    const comentario = texto(r.COMENTARIO_REPORTE)
    informes.push({
      laboratorio: 'Smart Assistance',
      botella,
      numeroLab: texto(r.CORRELATIVO),
      solicitud: texto(r.N_SOLICITUD),
      nivelServicio: texto(r.NIVEL_DE_SERVICIO),
      producto: texto(r.PRODUCTO),
      fechaToma: fechaExcel(r.FECHA_MUESTREO),
      fechaRecepcion: fechaExcel(r.FECHA_RECEPCION),
      fechaInforme: fechaExcel(r.FECHA_INFORME),
      usoAceite: numero(r.EDAD_PRODUCTO),
      unidadUsoAceite: texto(r.UNIDAD_EDAD_PRODUCTO),
      usoComponente: numero(r.EDAD_COMPONENTE),
      unidadUsoComponente: texto(r.UNIDAD_EDAD_COMPONENTE),
      cliente: texto(r.NOMBRE_CLIENTE),
      operacion: texto(r.NOMBRE_OPERACION),
      equipo: texto(r.EQUIPO),
      idComponente: texto(r.COMPONENTE),
      componente: texto(r.DESCRIPTOR_COMPONENTE),
      contacto: null,
      marca: texto(r.MARCA_COMPONENTE),
      modelo: texto(r.MODELO_COMPONENTE),
      estado: estadoSA(estadoTexto),
      estadoTexto,
      comentario: comentario && !/^sin comentarios\.?$/i.test(comentario) ? comentario : null,
      valores,
      avisos,
      extra: {
        tipo_equipo: texto(r.TIPO_EQUIPO),
        estado_producto: texto(r.ESTADO_PRODUCTO),
        estado_desgaste: texto(r.ESTADO_DESGASTE),
        estado_contaminacion: texto(r.ESTADO_CONTAMINACION),
        cambio_producto: texto(r.CAMBIO_DE_PRODUCTO),
        cambio_filtro: texto(r.CAMBIO_DE_FILTRO),
        cantidad_adicionada: texto(r.CANTIDAD_ADICIONADA),
        fecha_ingreso: fechaExcel(r.FECHA_INGRESO),
        comentario_cliente: texto(r.COMENTARIO_CLIENTE),
      },
    })
  }
  const avisos: string[] = []
  if (sinResultado.length) avisos.push(`${sinResultado.length} muestra(s) sin resultados todavía: ${sinResultado.join(', ')}.`)
  return { informes, sinResultado, avisos }
}

/** Abre el Excel de resultados (la primera hoja con N_MUESTRA). */
export function resultadosDelLibro(libro: Libro): ResultadosExcel {
  for (const h of hojas(libro)) {
    const t = filas(libro, h.nombre)
    if (t[0]?.includes('N_MUESTRA')) return leerResultadosExcel(t)
  }
  throw new Error('No encontré la hoja de resultados de Smart Assistance (columna N_MUESTRA).')
}

// ---------------------------------------------------------------------------
// Plantilla de registro de muestras

export type CampoPlantilla =
  | 'operacion' | 'componente' | 'nivel' | 'envase' | 'fecha'
  | 'edadComponente' | 'unidadComponente' | 'edadProducto' | 'unidadProducto'
  | 'cantidad' | 'unidadCantidad' | 'cambioLubricante' | 'cambioFiltro' | 'comentario'

const TITULOS: [CampoPlantilla, RegExp][] = [
  ['operacion', /codigo de operacion/],
  ['componente', /codigo de componente/],
  ['nivel', /nivel de servicio/],
  ['envase', /numero de envase/],
  ['fecha', /fecha toma/],
  ['unidadComponente', /unidad edad del componente/],
  ['edadComponente', /edad del componente/],
  ['unidadProducto', /unidad del producto/],
  ['edadProducto', /edad del producto/],
  ['unidadCantidad', /unidad de cantidad/],
  ['cantidad', /cantidad adicionada/],
  ['cambioLubricante', /cambio lubricante/],
  ['cambioFiltro', /cambio filtro/],
  ['comentario', /^comentario/],
]

export interface PlantillaMuestras {
  hoja: string
  ancho: number
  columnas: Partial<Record<CampoPlantilla, number>>
  /** Listas válidas de la plantilla (las validaciones de la hoja). */
  listas: Partial<Record<CampoPlantilla, string[]>>
  /** Filas ya escritas en la plantilla (debería venir vacía). */
  conDatos: number
}

/** Las listas de valores válidos de cada columna, según las validaciones de la hoja. */
export function listasDeValidacion(libro: Libro, hoja: string): Record<number, string[]> {
  const h = hojas(libro).find((x) => x.nombre === hoja)
  if (!h || !libro[h.ruta]) return {}
  const xml = new TextDecoder().decode(libro[h.ruta])
  const out: Record<number, string[]> = {}
  for (const m of xml.matchAll(/<dataValidation\b([^>]*)>([\s\S]*?)<\/dataValidation>/g)) {
    const sqref = m[1].match(/sqref="([A-Z]+)\d+/)?.[1]
    const f = m[2].match(/<formula1>([\s\S]*?)<\/formula1>/)?.[1]
    if (!sqref || !f) continue
    const ref = f.replace(/&apos;/g, "'").match(/^'?([^'!]+)'?!\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/)
    if (ref) {
      const t = filas(libro, ref[1])
      const col = columna(ref[2])
      const vals: string[] = []
      for (let r = Number(ref[3]); r <= Number(ref[5]); r++) {
        const v = t[r - 1]?.[col]?.trim()
        if (v) vals.push(v)
      }
      out[columna(sqref)] = vals
    } else {
      const lit = f.match(/^"(.*)"$/)
      if (lit) out[columna(sqref)] = lit[1].split(',').map((s) => s.trim()).filter(Boolean)
    }
  }
  return out
}

export function leerPlantillaMuestras(libro: Libro): PlantillaMuestras {
  for (const h of hojas(libro)) {
    if (h.oculta) continue
    const t = filas(libro, h.nombre)
    const cab = (t[0] ?? []).map((c) => sinTildes(c ?? ''))
    const columnas: Partial<Record<CampoPlantilla, number>> = {}
    for (const [campo, re] of TITULOS) {
      const i = cab.findIndex((c, j) => re.test(c) && !Object.values(columnas).includes(j))
      if (i >= 0) columnas[campo] = i
    }
    if (columnas.componente == null || columnas.envase == null || columnas.fecha == null) continue
    const val = listasDeValidacion(libro, h.nombre)
    const listas: Partial<Record<CampoPlantilla, string[]>> = {}
    for (const [campo, i] of Object.entries(columnas) as [CampoPlantilla, number][]) if (val[i]) listas[campo] = val[i]
    return { hoja: h.nombre, ancho: t[0].length, columnas, listas, conDatos: t.slice(1).filter((f) => f.some((x) => x)).length }
  }
  throw new Error('No es la plantilla de registro de muestras de Smart Assistance: no encontré CODIGO DE COMPONENTE, NUMERO DE ENVASE y FECHA TOMA.')
}

export interface MuestraParaSA {
  operacion: string | null
  componente: string | null
  nivel: string | null
  botella: string | null
  /** Fecha de la toma (ISO, con o sin hora). */
  fechaToma: string | null
  horasEquipo: number | null
  kmEquipo: number | null
  /** Lectura del equipo al instalar o reparar el componente (null = original). */
  horasBaseComponente?: number | null
  kmBaseComponente?: number | null
  horasAceite: number | null
  kmAceite: number | null
  rellenoLitros: number | null
  cambioLubricante: boolean | null
  cambioFiltro: boolean | null
  comentario: string | null
}

const dma = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}-${m}-${a}`
}
const siNo = (b: boolean | null) => (b == null ? '' : b ? 'SI' : 'NO')
const num = (n: number | null) => (n == null ? '' : String(Math.round(n * 100) / 100))

/** Horas o km del componente: lectura del equipo menos la de cuando se instaló o reparó. */
export function edadComponente(m: MuestraParaSA): { valor: number; unidad: 'horas' | 'km' } | null {
  if (m.horasEquipo != null) return { valor: m.horasEquipo - (m.horasBaseComponente ?? 0), unidad: 'horas' }
  if (m.kmEquipo != null) return { valor: m.kmEquipo - (m.kmBaseComponente ?? 0), unidad: 'km' }
  return null
}

/** Lo que impide registrar la muestra con la plantilla (vacío = lista). */
export function problemasMuestraSA(m: MuestraParaSA, p: PlantillaMuestras, hoy = new Date()): string[] {
  const out: string[] = []
  if (!m.botella) out.push('sin número de botella')
  if (!m.componente) out.push('el punto no tiene su código de componente de Smart Assistance')
  else if (p.listas.componente?.length && !p.listas.componente.some((c) => c.toUpperCase() === m.componente!.toUpperCase()))
    out.push(`el componente ${m.componente} no está en la plantilla de esta operación (créalo en Smart Assistance)`)
  if (!m.nivel) out.push('falta el nivel de servicio')
  const edad = edadComponente(m)
  if (edad && edad.valor < 0) out.push(`la lectura del equipo es menor que la de cuando se instaló el componente (revisa el punto)`)
  if (!m.fechaToma) out.push('sin fecha de toma')
  else {
    const f = new Date(m.fechaToma.slice(0, 10) + 'T12:00:00')
    const limite = new Date(hoy)
    limite.setMonth(limite.getMonth() - 6)
    if (f.getTime() > hoy.getTime() + 86400000) out.push('la fecha de toma es futura')
    else if (f < limite) out.push('tomada hace más de 6 meses: Smart Assistance no la acepta')
  }
  return out
}

/** La fila de la plantilla para una muestra, en el orden de sus columnas. */
export function filaPlantilla(m: MuestraParaSA, p: PlantillaMuestras): string[] {
  const fila = Array<string>(p.ancho).fill('')
  const poner = (c: CampoPlantilla, v: string) => {
    const i = p.columnas[c]
    if (i != null && v) fila[i] = v
  }
  // El valor como lo escribe la lista de la plantilla (mayúsculas incluidas)
  const deLista = (c: CampoPlantilla, v: string | null) => (v ? p.listas[c]?.find((x) => x.toUpperCase() === v.toUpperCase()) ?? v : '')
  poner('operacion', deLista('operacion', m.operacion))
  poner('componente', deLista('componente', m.componente))
  poner('nivel', deLista('nivel', m.nivel))
  poner('envase', (m.botella ?? '').trim())
  if (m.fechaToma) poner('fecha', dma(m.fechaToma))
  // Edad del componente: lectura del equipo menos la de cuando se instaló o reparó
  const edad = edadComponente(m)
  if (edad && edad.valor >= 0) {
    poner('edadComponente', num(edad.valor))
    poner('unidadComponente', deLista('unidadComponente', edad.unidad))
  }
  if (m.horasAceite != null) {
    poner('edadProducto', num(m.horasAceite))
    poner('unidadProducto', deLista('unidadProducto', 'horas'))
  } else if (m.kmAceite != null) {
    poner('edadProducto', num(m.kmAceite))
    poner('unidadProducto', deLista('unidadProducto', 'km'))
  }
  if (m.rellenoLitros != null && m.rellenoLitros > 0) {
    poner('cantidad', num(m.rellenoLitros))
    poner('unidadCantidad', deLista('unidadCantidad', 'L'))
  }
  poner('cambioLubricante', siNo(m.cambioLubricante))
  poner('cambioFiltro', siNo(m.cambioFiltro))
  poner('comentario', (m.comentario ?? '').replace(/\s+/g, ' ').trim().slice(0, 250))
  return fila
}

/** Los choques de códigos de Smart Assistance, dichos en claro. */
export function mensajeErrorSA(mensaje: string): string {
  if (/sa_componente_uq/.test(mensaje)) return 'Ese código de componente de Smart Assistance ya lo tiene otro punto de este cliente.'
  if (/sa_operacion_uq/.test(mensaje)) return 'Esa operación de Smart Assistance ya está asociada a otro proyecto.'
  return mensaje
}
