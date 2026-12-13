/**
 * Lectura y llenado mínimo de archivos .xlsx, en el navegador y sin
 * servicios externos.
 *
 * Solo lo que pide Smart Assistance: leer las hojas como tablas de texto
 * (su Excel de resultados y su plantilla de muestras) y escribir filas en
 * una hoja de su misma plantilla sin tocar lo demás (validaciones, listas,
 * comentarios). Acepta textos en línea (como los genera Smart Assistance)
 * y textos compartidos (como queda si alguien lo abre y guarda en Excel).
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

export type Libro = Record<string, Uint8Array>

export interface Hoja {
  nombre: string
  ruta: string
  oculta: boolean
}

const desescapar = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&')

const escapar = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const atributo = (etiqueta: string, nombre: string) => etiqueta.match(new RegExp(`\\b${nombre}="([^"]*)"`))?.[1] ?? null

/** El texto de un <si> o un <is>: une todas sus corridas <t>. */
const textoRico = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => desescapar(m[1])).join('')

export function abrirLibro(datos: ArrayBuffer | Uint8Array): Libro {
  return unzipSync(datos instanceof Uint8Array ? datos : new Uint8Array(datos))
}

const leer = (libro: Libro, ruta: string) => {
  const d = libro[ruta]
  if (!d) throw new Error(`El archivo no trae ${ruta}: ¿es un Excel (.xlsx)?`)
  return strFromU8(d)
}

export function hojas(libro: Libro): Hoja[] {
  const wb = leer(libro, 'xl/workbook.xml')
  const rels = leer(libro, 'xl/_rels/workbook.xml.rels')
  const destino: Record<string, string> = {}
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = atributo(m[0], 'Id')
    const t = atributo(m[0], 'Target')
    if (id && t) destino[id] = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '')
  }
  return [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
    nombre: desescapar(atributo(m[0], 'name') ?? ''),
    ruta: destino[atributo(m[0], 'r:id') ?? ''] ?? '',
    oculta: /hidden/.test(atributo(m[0], 'state') ?? ''),
  }))
}

/** Número de columna (0 = A) de una referencia como "AB12". */
export function columna(ref: string): number {
  const letras = ref.match(/^[A-Z]+/)?.[0] ?? 'A'
  let n = 0
  for (const c of letras) n = n * 26 + (c.charCodeAt(0) - 64)
  return n - 1
}

export function letra(col: number): string {
  let s = ''
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/** La hoja como tabla de textos (filas vacías incluidas, sin las del final). */
export function filas(libro: Libro, hoja: string): string[][] {
  const h = hojas(libro).find((x) => x.nombre === hoja)
  if (!h) throw new Error(`El archivo no tiene la hoja "${hoja}".`)
  const compartidos = libro['xl/sharedStrings.xml'] ? [...strFromU8(libro['xl/sharedStrings.xml']).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textoRico(m[1])) : []
  const xml = leer(libro, h.ruta)
  const out: string[][] = []
  for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const num = Number(atributo(r[1], 'r') ?? out.length + 1)
    const fila: string[] = []
    let siguiente = 0
    for (const c of (r[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = atributo(c[1], 'r')
      const col = ref ? columna(ref) : siguiente
      siguiente = col + 1
      const tipo = atributo(c[1], 't')
      const cuerpo = c[2] ?? ''
      const v = cuerpo.match(/<v>([\s\S]*?)<\/v>/)?.[1]
      let texto = ''
      if (tipo === 'inlineStr') texto = textoRico(cuerpo.match(/<is>([\s\S]*?)<\/is>/)?.[1] ?? '')
      else if (tipo === 's') texto = compartidos[Number(v)] ?? ''
      else if (tipo === 'b') texto = v === '1' ? 'TRUE' : 'FALSE'
      else texto = v != null ? desescapar(v) : ''
      fila[col] = texto
    }
    while (out.length < num - 1) out.push([])
    out[num - 1] = Array.from(fila, (x) => x ?? '')
  }
  while (out.length && out[out.length - 1].every((x) => !x)) out.pop()
  return out
}

/** Las filas como objetos con los títulos de la primera fila. */
export function registros(tabla: string[][]): Record<string, string>[] {
  const [cab, ...resto] = tabla
  if (!cab) return []
  return resto
    .filter((f) => f.some((x) => x))
    .map((f) => Object.fromEntries(cab.map((t, i) => [t, f[i] ?? ''] as const).filter(([t]) => t)))
}

/**
 * Escribe filas de texto en la hoja desde la fila `desde` (1 = la primera),
 * reemplazando lo que hubiera desde ahí. Lo demás del archivo queda igual.
 */
export function escribirFilas(libro: Libro, hoja: string, desde: number, datos: string[][]): Libro {
  const h = hojas(libro).find((x) => x.nombre === hoja)
  if (!h) throw new Error(`La plantilla no tiene la hoja "${hoja}".`)
  let xml = leer(libro, h.ruta)
  const ini = xml.indexOf('<sheetData')
  const finAbre = xml.indexOf('>', ini)
  if (ini < 0) throw new Error('La hoja no tiene datos.')
  const vacia = xml[finAbre - 1] === '/'
  const fin = vacia ? finAbre + 1 : xml.indexOf('</sheetData>', finAbre) + '</sheetData>'.length
  const interior = vacia ? '' : xml.slice(finAbre + 1, xml.indexOf('</sheetData>', finAbre))
  const previas = [...interior.matchAll(/<row\b([^>]*?)(?:\/>|>[\s\S]*?<\/row>)/g)]
    .filter((m) => Number(atributo(m[1], 'r') ?? 0) < desde)
    .map((m) => m[0])
  const nuevas = datos.map((fila, i) => {
    const r = desde + i
    const celdas = fila
      .map((v, c) => (v === '' || v == null ? '' : `<c r="${letra(c)}${r}" t="inlineStr"><is><t xml:space="preserve">${escapar(v)}</t></is></c>`))
      .join('')
    return `<row r="${r}">${celdas}</row>`
  })
  xml = xml.slice(0, ini) + '<sheetData>' + previas.join('') + nuevas.join('') + '</sheetData>' + xml.slice(fin)
  // El rango declarado de la hoja
  const ultima = desde + datos.length - 1
  const ancho = Math.max(1, ...datos.map((f) => f.length))
  xml = xml.replace(/<dimension ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\s*\/>/, (_, a: string, r1: string, b: string, r2: string) => {
    const col = letra(Math.max(columna(b), ancho - 1))
    return `<dimension ref="${a}${r1}:${col}${Math.max(Number(r2), ultima)}" />`
  })
  return { ...libro, [h.ruta]: strToU8(xml) }
}

export function guardarLibro(libro: Libro): Uint8Array {
  return zipSync(libro, { level: 6 })
}
