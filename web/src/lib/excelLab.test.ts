import { describe, expect, it } from 'vitest'
import { strFromU8, strToU8, zipSync } from 'fflate'
import { abrirLibro, escribirFilas, filas, guardarLibro, hojas } from './xlsx'
import { codigoEnsayo, fechaExcel, filaPlantilla, leerPlantillaMuestras, leerResultadosExcel, problemasMuestraSA, type MuestraParaSA } from './excelLab'

// Libros armados aquí con datos de ejemplo (no de un cliente), con la misma
// forma que los de Smart Assistance: textos en línea, hoja oculta de catálogos
// y validaciones de lista.
const celda = (ref: string, v: string) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`
const hoja = (filasXml: string, extra = '') =>
  `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:Q2" /><sheetData>${filasXml}</sheetData>${extra}</worksheet>`

function libro(hs: { nombre: string; xml: string; oculta?: boolean }[], compartidos?: string[]) {
  const archivos: Record<string, Uint8Array> = {
    'xl/workbook.xml': strToU8(
      `<workbook xmlns:r="r"><sheets>${hs.map((h, i) => `<sheet name="${h.nombre}" sheetId="${i + 1}" state="${h.oculta ? 'hidden' : 'visible'}" r:id="rId${i + 1}" />`).join('')}</sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<Relationships>${hs.map((_, i) => `<Relationship Type="x" Target="/xl/worksheets/sheet${i + 1}.xml" Id="rId${i + 1}" />`).join('')}</Relationships>`,
    ),
  }
  hs.forEach((h, i) => (archivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(h.xml)))
  if (compartidos) archivos['xl/sharedStrings.xml'] = strToU8(`<sst>${compartidos.map((s) => `<si><t>${s}</t></si>`).join('')}</sst>`)
  return abrirLibro(zipSync(archivos))
}

const CAB_PLANTILLA = [
  'CODIGO DE OPERACION (OPCIONAL)', 'CODIGO DE COMPONENTE (OBLIGATORIO)', 'NIVEL DE SERVICIO (OBLIGATORIO)', 'NUMERO DE ENVASE (OBLIGATORIO)',
  'FECHA TOMA DE MUESTRA (OBLIGATORIO)(DD-MM-YYYY)', 'EDAD DEL COMPONENTE (OPCIONAL)', 'UNIDAD EDAD DEL COMPONENTE(horas/km/meses) (OPCIONAL)',
  'EDAD DEL PRODUCTO UTILIZADO (OPCIONAL)', 'UNIDAD DEL PRODUCTO UTILIZADO(horas/km/meses) (OPCIONAL)', 'CANTIDAD ADICIONADA (OPCIONAL)',
  'UNIDAD DE CANTIDAD ADICIONADA(L/gal/qt/g/oz) (OPCIONAL)', 'TENDER(COMBUSTIBLE) (OPCIONAL)', 'CAMBIO LUBRICANTE REFRIGERANTE(SI/NO/N/A) (OPCIONAL)',
  'CAMBIO FILTRO(SI/NO/N/A) (OPCIONAL)', 'TEMPERATURA RESERVORIO (OPCIONAL)', 'UNIDAD TEMPERATURA RESERVORIO(C/F) (OPCIONAL)', 'COMENTARIO (OPCIONAL)',
]
const LETRAS = 'ABCDEFGHIJKLMNOPQ'
const validacion = (col: string, rango: string) =>
  `<dataValidation sqref="${col}2:${col}1000" type="list"><formula1>'_catalogos'!${rango}</formula1></dataValidation>`

function plantilla() {
  const datos = hoja(
    `<row r="1">${CAB_PLANTILLA.map((t, i) => celda(LETRAS[i] + '1', t)).join('')}</row><row r="2"></row>`,
    `<dataValidations count="5">${validacion('A', '$B$1:$B$1')}${validacion('B', '$C$1:$C$2')}${validacion('C', '$D$1:$D$1')}${validacion('G', '$E$1:$E$3')}${validacion('K', '$G$1:$G$5')}</dataValidations>`,
  )
  const cat = hoja(
    `<row r="1">${celda('B1', '17800000000000001')}${celda('C1', 'MOTOR-01')}${celda('D1', 'SERVICIO DEMO')}${celda('E1', 'horas')}${celda('G1', 'L')}</row>` +
      `<row r="2">${celda('C2', 'MOTOR-02')}${celda('E2', 'km')}${celda('G2', 'gal')}</row><row r="3">${celda('E3', 'meses')}</row>`,
  )
  return libro([
    { nombre: 'Datos', xml: datos },
    { nombre: 'Hoja de apoyo', xml: hoja(`<row r="1">${celda('A1', 'Campo')}</row>`) },
    { nombre: '_catalogos', xml: cat, oculta: true },
  ])
}

const muestra = (c: Partial<MuestraParaSA> = {}): MuestraParaSA => ({
  operacion: '17800000000000001', componente: 'motor-01', nivel: 'SERVICIO DEMO', botella: 'p000012345', fechaToma: '2026-12-10T09:30:00-04:00',
  horasEquipo: 12500, kmEquipo: null, horasAceite: 200, kmAceite: null, rellenoLitros: 2, cambioLubricante: false, cambioFiltro: null, comentario: null,
  ...c,
})

describe('xlsx', () => {
  it('lee textos en línea y compartidos, con celdas salteadas', () => {
    const l = libro(
      [{ nombre: 'Hoja', xml: hoja(`<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="B3"><v>15.37</v></c>${celda('C3', 'a &amp; b')}</row>`) }],
      ['N_MUESTRA', 'ESTADO'],
    )
    expect(filas(l, 'Hoja')).toEqual([['N_MUESTRA', '', 'ESTADO'], [], ['', '15.37', 'a & b']])
  })
})

describe('plantilla de muestras', () => {
  it('reconoce columnas y listas de la plantilla', () => {
    const p = leerPlantillaMuestras(plantilla())
    expect(p.hoja).toBe('Datos')
    expect(p.columnas.componente).toBe(1)
    expect(p.columnas.edadComponente).toBe(5)
    expect(p.columnas.unidadComponente).toBe(6)
    expect(p.columnas.cambioFiltro).toBe(13)
    expect(p.listas.componente).toEqual(['MOTOR-01', 'MOTOR-02'])
    expect(p.listas.operacion).toEqual(['17800000000000001'])
    expect(p.listas.nivel).toEqual(['SERVICIO DEMO'])
    expect(p.conDatos).toBe(0)
  })

  it('arma la fila como la pide Smart Assistance', () => {
    const p = leerPlantillaMuestras(plantilla())
    const f = filaPlantilla(muestra(), p)
    expect(f.slice(0, 11)).toEqual(['17800000000000001', 'MOTOR-01', 'SERVICIO DEMO', 'p000012345', '10-12-2026', '12500', 'horas', '200', 'horas', '2', 'L'])
    expect(f[12]).toBe('NO')
    expect(f[13]).toBe('')
    expect(f).toHaveLength(17)
  })

  it('las horas del componente descuentan las de cuando se instaló', () => {
    const p = leerPlantillaMuestras(plantilla())
    expect(filaPlantilla(muestra({ horasBaseComponente: 10000 }), p).slice(5, 7)).toEqual(['2500', 'horas'])
    expect(filaPlantilla(muestra({ horasEquipo: null, kmEquipo: 250000, kmBaseComponente: 200000 }), p).slice(5, 7)).toEqual(['50000', 'km'])
    expect(problemasMuestraSA(muestra({ horasBaseComponente: 13000 }), p, new Date('2026-12-13T12:00:00'))[0]).toMatch(/menor/)
  })

  it('avisa lo que impide registrarla', () => {
    const p = leerPlantillaMuestras(plantilla())
    const hoy = new Date('2026-12-13T12:00:00')
    expect(problemasMuestraSA(muestra(), p, hoy)).toEqual([])
    expect(problemasMuestraSA(muestra({ componente: 'OTRO' }), p, hoy)[0]).toMatch(/no está en la plantilla/)
    expect(problemasMuestraSA(muestra({ componente: null, botella: null }), p, hoy)).toHaveLength(2)
    expect(problemasMuestraSA(muestra({ fechaToma: '2026-05-01' }), p, hoy)[0]).toMatch(/6 meses/)
    expect(problemasMuestraSA(muestra({ fechaToma: '2026-12-20' }), p, hoy)[0]).toMatch(/futura/)
  })

  it('escribe las filas sin tocar el resto del archivo', () => {
    const l = plantilla()
    const p = leerPlantillaMuestras(l)
    const lleno = abrirLibro(guardarLibro(escribirFilas(l, 'Datos', 2, [filaPlantilla(muestra(), p), filaPlantilla(muestra({ botella: 'p<1>' }), p)])))
    const t = filas(lleno, 'Datos')
    expect(t[0]).toEqual(CAB_PLANTILLA)
    expect(t[1][3]).toBe('p000012345')
    expect(t[2][3]).toBe('p<1>')
    expect(hojas(lleno).map((h) => h.nombre)).toEqual(['Datos', 'Hoja de apoyo', '_catalogos'])
    const xml = strFromU8(lleno['xl/worksheets/sheet1.xml'])
    expect(xml).toContain('<dataValidations count="5">')
    expect(xml).toContain('<dimension ref="A1:Q3" />')
    expect(leerPlantillaMuestras(lleno).conDatos).toBe(2)
  })
})

describe('resultados en Excel', () => {
  const cab = ['NOMBRE_CLIENTE', 'NOMBRE_OPERACION', 'ESTADO_MUESTRA', 'N_SOLICITUD', 'N_MUESTRA', 'FECHA_MUESTREO', 'FECHA_RECEPCION', 'FECHA_INFORME',
    'CORRELATIVO', 'EDAD_COMPONENTE', 'UNIDAD_EDAD_COMPONENTE', 'EDAD_PRODUCTO', 'UNIDAD_EDAD_PRODUCTO', 'PRODUCTO', 'COMPONENTE', 'MARCA_COMPONENTE',
    'ESTADO_REPORTE', 'COMENTARIO_REPORTE',
    'HIERRO (FE) - 26', 'HIERRO (FE) - 26 - Estado ', 'ALUMINIO (ICP) - 121', 'ALUMINIO (AL) - 20', 'ALUMINIO (AL) - 20 - Estado ',
    'VISCOSIDAD A 100 °C - 13', 'CÓDIGO ISO (4/6/14) - 47', 'AGUA (IR) - 74', 'CONTENIDO AGUA (KARL FISCHER) - 41', 'SEPARABILIDAD AGUA A 54 °C (ACEITE) - 6',
    'NÚMERO DE CETANO - 159']
  const fila = (c: Record<string, string>) => cab.map((k) => c[k] ?? '')
  const base = {
    NOMBRE_CLIENTE: 'Distribuidor Demo', NOMBRE_OPERACION: 'OPERADORA DEMO', ESTADO_MUESTRA: 'reported', N_MUESTRA: 'p000012345',
    FECHA_MUESTREO: '2026-08-31 00:00:00', FECHA_RECEPCION: '2026-10-15 14:02:14', FECHA_INFORME: '46314', CORRELATIVO: '6288718337',
    UNIDAD_EDAD_COMPONENTE: 'horas', EDAD_PRODUCTO: '200', UNIDAD_EDAD_PRODUCTO: 'horas', PRODUCTO: 'ACEITE DEMO 15W40', COMPONENTE: 'MOTOR-01',
    ESTADO_REPORTE: 'alerta', COMENTARIO_REPORTE: 'Sin comentarios.',
    'HIERRO (FE) - 26': '8.0', 'HIERRO (FE) - 26 - Estado ': 'normal', 'ALUMINIO (AL) - 20': '1.0', 'ALUMINIO (AL) - 20 - Estado ': 'precaucion',
    'VISCOSIDAD A 100 °C - 13': '15.37', 'CÓDIGO ISO (4/6/14) - 47': '18/16/13', 'AGUA (IR) - 74': '0.1', 'CONTENIDO AGUA (KARL FISCHER) - 41': '350',
    'SEPARABILIDAD AGUA A 54 °C (ACEITE) - 6': '40', 'NÚMERO DE CETANO - 159': '50',
  }

  it('lee cada muestra con sus valores y estados', () => {
    const r = leerResultadosExcel([cab, fila(base), fila({ N_MUESTRA: 'p000099999', ESTADO_MUESTRA: 'received' })])
    expect(r.sinResultado).toEqual(['p000099999'])
    expect(r.informes).toHaveLength(1)
    const inf = r.informes[0]
    expect(inf.botella).toBe('p000012345')
    expect(inf.numeroLab).toBe('6288718337')
    expect(inf.fechaToma).toBe('2026-08-31')
    expect(inf.fechaRecepcion).toBe('2026-10-15')
    expect(inf.fechaInforme).toBe('2026-10-19') // número de fecha de Excel
    expect(inf.usoAceite).toBe(200)
    expect(inf.usoComponente).toBeNull()
    expect(inf.idComponente).toBe('MOTOR-01')
    expect(inf.estado).toBe('critico') // "alerta" de Smart Assistance
    expect(inf.comentario).toBeNull()
    const v = Object.fromEntries(inf.valores.filter((x) => x.codigo).map((x) => [x.codigo, x]))
    expect(v.fe.valor).toBe(8)
    expect(v.fe.estadoLab).toBe('normal')
    expect(v.al.valor).toBe(1)
    expect(v.al.estadoLab).toBe('precaucion')
    expect(v.visc100.valor).toBe(15.37)
    expect(v.iso4406.texto).toBe('18/16/13')
    expect(v.agua.valor).toBe(350) // solo Karl Fischer
    expect(inf.valores.find((x) => x.etiqueta.startsWith('AGUA (IR)'))?.codigo).toBeNull()
  })

  it('reconoce los ensayos del aceite y deja fuera los de combustible', () => {
    expect(codigoEnsayo('SILICIO (SI) - 36')).toBe('si')
    expect(codigoEnsayo('BORO (B) - 18')).toBe('b')
    expect(codigoEnsayo('ÍNDICE PQ (PQI) - 3')).toBe('pq')
    expect(codigoEnsayo('HOLLÍN - 73')).toBe('hollin')
    expect(codigoEnsayo('DILUCIÓN POR COMBUSTIBLE - 46')).toBe('dilucion')
    expect(codigoEnsayo('VISCOSIDAD A 40 °C - 14')).toBe('visc40')
    expect(codigoEnsayo('OXIDACIÓN - 80')).toBe('oxidacion')
    expect(codigoEnsayo('** CENIZAS SULFATADAS - 477')).toBeNull()
    expect(codigoEnsayo('PUNTO DE INFLAMACIÓN (PMA) - 61')).toBeNull()
    expect(codigoEnsayo('CÓDIGO ISO DILUIDO (4/6/14) - 47')).toBeNull()
    expect(codigoEnsayo('CONTEO PARTÍCULAS >= 14 ΜM - 48')).toBeNull()
    expect(codigoEnsayo('NÚMERO DE CETANO - 159')).toBeNull()
  })

  it('entiende las fechas que trae Smart Assistance', () => {
    expect(fechaExcel('2026-08-31 00:00:00')).toBe('2026-08-31')
    expect(fechaExcel('31-08-2026')).toBe('2026-08-31')
    expect(fechaExcel('')).toBeNull()
  })

  it('rechaza un Excel que no es de resultados', () => {
    expect(() => leerResultadosExcel([['A', 'B']])).toThrow(/N_MUESTRA/)
  })
})
