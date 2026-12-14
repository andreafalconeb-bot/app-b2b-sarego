/**
 * Lectura del informe PDF del laboratorio (Smart Assistance, Terpel).
 *
 * El PDF lo genera su sistema (no es un escaneo): el texto sale limpio y
 * con el mismo formato siempre. Se lee con reglas, sin IA, para que los
 * datos del cliente no salgan a ningún servicio externo.
 *
 * `lineasDelPdf` arma las líneas con pdf.js (en el navegador) y
 * `leerInformeLab` (pura, con pruebas) saca los datos de esas líneas.
 */
import type { Semaforo } from './tipos'

export interface ValorLab {
  /** Código de b2b_parametros; null si la app no lo reconoce. */
  codigo: string | null
  etiqueta: string
  unidad: string | null
  valor: number | null
  texto: string | null
  /** Límites que trae el informe (referencia, el semáforo usa los del cliente). */
  labMin: number | null
  labMax: number | null
  /** El estado que el laboratorio le da a este ensayo (Excel de Smart Assistance). */
  estadoLab?: Semaforo | null
}

export interface InformeLab {
  laboratorio: string
  botella: string | null
  numeroLab: string | null
  solicitud: string | null
  nivelServicio: string | null
  producto: string | null
  fechaToma: string | null
  fechaRecepcion: string | null
  fechaInforme: string | null
  usoAceite: number | null
  unidadUsoAceite: string | null
  usoComponente: number | null
  unidadUsoComponente: string | null
  cliente: string | null
  operacion: string | null
  equipo: string | null
  /** Lo que el laboratorio pone en la columna COMPONENTE (p. ej. "CATC13"). */
  idComponente: string | null
  componente: string | null
  contacto: string | null
  marca: string | null
  modelo: string | null
  estado: Semaforo | null
  estadoTexto: string | null
  comentario: string | null
  valores: ValorLab[]
  avisos: string[]
  /** Otros datos del informe que se guardan tal cual en datos_lab. */
  extra?: Record<string, string | null>
}

const SIMBOLOS: Record<string, string> = {
  Fe: 'fe', Cu: 'cu', Pb: 'pb', Al: 'al', Cr: 'cr', Sn: 'sn', Ni: 'ni', Ag: 'ag', Ti: 'ti', Mn: 'mn', Cd: 'cd',
  Si: 'si', Na: 'na', K: 'k', V: 'v',
  Zn: 'zn', P: 'p', Ca: 'ca', Mg: 'mg', B: 'b', Ba: 'ba', Mo: 'mo',
}

/** El código de la app para la etiqueta del laboratorio. */
export function codigoParametro(etiqueta: string): string | null {
  const e = etiqueta.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  if (/viscosidad.*\b100\b/.test(e)) return 'visc100'
  if (/viscosidad.*\b40\b/.test(e)) return 'visc40'
  if (/oxidacion/.test(e)) return 'oxidacion'
  if (/nitracion/.test(e)) return 'nitracion'
  if (/hollin|soot/.test(e)) return 'hollin'
  if (/dilucion|combustible|fuel/.test(e)) return 'dilucion'
  if (/\btbn\b|numero basico|basicidad/.test(e)) return 'tbn'
  if (/\btan\b|numero acido|acidez/.test(e)) return 'tan'
  if (/\bpqi?\b|indice pq/.test(e)) return 'pq'
  if (/iso\s*4406|codigo iso|conteo de particulas/.test(e)) return 'iso4406'
  if (/\bagua\b|water|karl/.test(e)) return 'agua'
  const sim = etiqueta.match(/\(([A-Z][a-z]?)\)/)
  return sim ? SIMBOLOS[sim[1]] ?? null : null
}

const FECHA = /\b(\d{4}-\d{2}-\d{2})\b/
const NUM = /^-?\d+(?:[.,]\d+)?$/
const LIMITE = /^(-?\d+(?:[.,]\d+)?)\s*\|\s*(-?\d+(?:[.,]\d+)?)$/
const ISO = /^\d{1,2}\/\d{1,2}(?:\/\d{1,2})?$/
const METODO = /\b(ASTM\s+D\d+[A-Z]?|ISO\s+\d{3,5}(?::\d{4})?|IP\s+\d+)\b/

const n = (s: string) => Number(s.replace(',', '.'))
const segmentos = (l: string) => l.split(/\s{2,}/).map((s) => s.trim()).filter(Boolean)
const despues = (lineas: string[], etiqueta: RegExp): string | null => {
  for (const l of lineas) {
    const m = l.match(etiqueta)
    if (m) {
      const resto = segmentos(l.slice((m.index ?? 0) + m[0].length))
      return resto[0] ?? null
    }
  }
  return null
}

function estadoDe(t: string | null): Semaforo | null {
  if (!t) return null
  const e = t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  // Smart Assistance usa normal / precaución / alerta: "alerta" es su nivel más
  // grave (tablero de RJK: 3 normal, 1 precaución, 5 alerta), equivale a crítico.
  if (/critico|anormal|severo|urgente|alerta/.test(e)) return 'critico'
  if (/precaucion|atencion|marginal/.test(e)) return 'precaucion'
  if (/normal/.test(e)) return 'normal'
  return null
}

export function leerInformeLab(lineas: string[]): InformeLab {
  const avisos: string[] = []
  const corte = lineas.indexOf('<<PAGINA>>')
  const pag1 = corte >= 0 ? lineas.slice(0, corte) : lineas

  // Columnas del histórico: cuántas fechas trae "Información muestra"
  const info = lineas.find((l) => /^Informaci[oó]n muestra/i.test(l)) ?? ''
  const fechas = info.match(/\d{4}-\d{2}-\d{2}/g) ?? []
  const columnas = Math.max(1, fechas.length)

  // Encabezado: CLIENTE · OPERACIÓN · EQUIPO · COMPONENTE (página 1)
  const iCab = pag1.findIndex((l) => /^CLIENTE\s{2,}OPERACI[OÓ]N/i.test(l))
  const fila = (i: number) => (iCab >= 0 ? segmentos(pag1[iCab + i] ?? '') : [])
  const f1 = fila(1)
  const f2 = fila(2)
  const f3 = fila(3)
  const f4 = fila(4)
  let estadoTexto: string | null = null
  for (const l of pag1.slice(Math.max(0, iCab), iCab + 6)) {
    const m = l.match(/\b(Normal|Precauci[oó]n|Alerta|Atenci[oó]n|Cr[ií]tico|Anormal|Severo|Marginal)\b/i)
    if (m) {
      estadoTexto = m[1]
      break
    }
  }
  if (iCab < 0) avisos.push('No encontré el encabezado CLIENTE · OPERACIÓN · EQUIPO · COMPONENTE.')

  // Resultados: cada segmento con método (ASTM…) abre un parámetro, y los
  // segmentos numéricos que siguen son sus valores (histórico + última) y su límite
  const valores: ValorLab[] = []
  for (const l of lineas) {
    if (!METODO.test(l)) continue
    const segs = segmentos(l)
    for (let i = 0; i < segs.length; i++) {
      // El último método del segmento: el nombre puede traer "ISO 4406"
      const met = [...segs[i].matchAll(new RegExp(METODO.source, 'g'))].pop()
      if (!met) continue
      const etiquetaCompleta = segs[i].slice(0, met.index).trim()
      if (!etiquetaCompleta) continue
      const nums: string[] = []
      let lim: RegExpMatchArray | null = null
      let j = i + 1
      for (; j < segs.length; j++) {
        const s = segs[j]
        const lm = s.match(LIMITE)
        if (lm) {
          lim = lm
          j++
          break
        }
        if (NUM.test(s) || ISO.test(s)) nums.push(s)
        else break
      }
      i = j - 1
      // Sin "a | b", un número de más es el límite suelto (p. ej. Plata "0  0")
      const vals = !lim && nums.length > columnas ? nums.slice(0, columnas) : nums
      const actual = vals.length ? vals[Math.min(columnas, vals.length) - 1] : null
      const unidad = etiquetaCompleta.match(/\(([^()]*\/[^()]*|%|ppm|cSt|Adimensional)\)\s*$/)?.[1] ?? null
      const etiquetaLimpia = etiquetaCompleta.replace(/\s*\([^()]*\)\s*$/, '').trim() || etiquetaCompleta
      const codigo = codigoParametro(etiquetaCompleta)
      let valor = actual != null && NUM.test(actual) ? n(actual) : null
      const texto = actual != null && ISO.test(actual) ? actual : null
      if (codigo === 'agua' && valor != null && unidad === '%') valor = Math.round(valor * 10000)
      valores.push({
        codigo,
        etiqueta: etiquetaLimpia,
        unidad: unidad === 'Adimensional' ? null : unidad,
        valor,
        texto,
        labMin: lim ? n(lim[1]) : null,
        labMax: lim ? n(lim[2]) : null,
      })
    }
  }
  if (!valores.length) avisos.push('No encontré resultados con método (ASTM…) en el PDF.')
  const sinCodigo = valores.filter((v) => !v.codigo)
  if (sinCodigo.length) avisos.push('No reconozco: ' + sinCodigo.map((v) => v.etiqueta).join(', ') + '.')

  const usoAceite = despues(lineas, /Periodo uso aceite/i)
  const usoComp = despues(lineas, /Periodo uso componente/i)
  const iCom = lineas.findIndex((l) => /^Comentarios \/ Recomendaciones/i.test(l))
  const comentario = iCom >= 0 ? (lineas[iCom + 1] ?? '').trim() || null : null

  const botella = despues(lineas, /N[uú]mero de botella/i)
  return {
    laboratorio: 'Smart Assistance',
    botella,
    numeroLab: despues(lineas, /N[uú]mero de laboratorio/i),
    solicitud: despues(lineas, /N[uú]mero de solicitud/i),
    nivelServicio: despues(lineas, /Nivel de servicio/i),
    producto: despues(lineas, /Producto analizado/i),
    fechaToma: fechas.length ? fechas[fechas.length - 1] : null,
    fechaRecepcion: despues(lineas, /Fecha recepci[oó]n/i)?.match(FECHA)?.[1] ?? null,
    fechaInforme: despues(lineas, /Fecha informe/i)?.match(FECHA)?.[1] ?? null,
    usoAceite: usoAceite && NUM.test(usoAceite) ? n(usoAceite) : null,
    unidadUsoAceite: despues(lineas, /Unidad uso aceite/i),
    usoComponente: usoComp && NUM.test(usoComp) ? n(usoComp) : null,
    unidadUsoComponente: despues(lineas, /Unidad uso componente/i),
    cliente: f1[0] ?? null,
    operacion: f1[1] ?? null,
    equipo: f1[2] ?? null,
    idComponente: f1[3] && !/^\(/.test(f1[3]) ? f1[3] : null,
    componente: f2[2] ?? null,
    contacto: f3[0] ?? null,
    marca: f3[1] ?? null,
    modelo: f4[0] && !estadoDe(f4[0]) ? f4[0] : null,
    estado: estadoDe(estadoTexto),
    estadoTexto,
    comentario: comentario && !/^sin comentarios/i.test(comentario) ? comentario : null,
    valores,
    avisos,
  }
}

/** Clave con que se recuerda a qué punto va un equipo del laboratorio. */
export function claveEquipoLab(inf: Pick<InformeLab, 'operacion' | 'equipo' | 'idComponente' | 'componente' | 'marca' | 'modelo'>): string {
  return [inf.operacion, inf.equipo, inf.idComponente, inf.componente, inf.marca, inf.modelo]
    .map((x) => (x ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ''))
    .join('|')
}

/** Arma las líneas del PDF con pdf.js, uniendo los textos por altura. */
export async function lineasDelPdf(archivo: File): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) }).promise
  const out: string[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const tc = await page.getTextContent()
    const items = tc.items
      .filter((i): i is typeof i & { str: string; transform: number[]; width: number } => 'str' in i && i.str.trim() !== '')
      .map((i) => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) }))
    items.sort((a, b) => b.y - a.y || a.x - b.x)
    const filas: { y: number; items: typeof items }[] = []
    for (const it of items) {
      const f = filas.find((f) => Math.abs(f.y - it.y) <= Math.max(2, it.h * 0.4))
      if (f) f.items.push(it)
      else filas.push({ y: it.y, items: [it] })
    }
    filas.sort((a, b) => b.y - a.y)
    for (const f of filas) {
      f.items.sort((a, b) => a.x - b.x)
      let s = ''
      let fin: number | null = null
      for (const it of f.items) {
        if (fin !== null) {
          const gap = it.x - fin
          s += gap > Math.max(4, it.h * 0.6) ? '  ' : gap > 0.8 ? ' ' : ''
        }
        s += it.s
        fin = it.x + it.w
      }
      out.push(s)
    }
    out.push('<<PAGINA>>')
  }
  return out
}
