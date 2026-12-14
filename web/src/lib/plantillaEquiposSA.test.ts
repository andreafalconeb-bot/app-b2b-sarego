import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { abrirLibro, escribirFilas, filas, guardarLibro } from './xlsx'
import { fabricanteModelo, filaEquipo, leerPlantillaEquipos, problemasEquipoSA, yaEstaEnSA, type EquipoParaSA } from './plantillaEquiposSA'

// Plantilla de ejemplo (sin datos de clientes) con la misma forma que la de
// Smart Assistance: hoja Datos, hoja oculta _catalogos con parent / value.
const celda = (ref: string, v: string) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`
const hoja = (f: string, extra = '') =>
  `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:L2" /><sheetData>${f}</sheetData>${extra}</worksheet>`
const CAB = [
  'CODIGO DE OPERACION (OBLIGATORIO)', 'CLASE DE EQUIPO (OBLIGATORIO)', 'CODIGO/TAG DEL EQUIPO (OBLIGATORIO)', 'FABRICANTE (OBLIGATORIO)',
  'OTRO FABRICANTE (OPCIONAL)', 'MODELO EQUIPO (OPCIONAL)', 'OTRO MODELO (OPCIONAL)', 'TIPO DE OPERACION (OPCIONAL)', 'DESCRIPCION EQUIPO (OPCIONAL)',
  'GRUPO DE EQUIPOS (OPCIONAL)', 'CODIGO DE COMPONENTE (OPCIONAL)', 'ESTADO (ACTIVO/INACTIVO) (OPCIONAL)',
]
const L = 'ABCDEFGHIJKL'
const val = (col: string, r: string) => `<dataValidation sqref="${col}2:${col}1000" type="list"><formula1>'_catalogos'!${r}</formula1></dataValidation>`

function plantilla() {
  const datos = hoja(
    `<row r="1">${CAB.map((t, i) => celda(L[i] + '1', t)).join('')}</row>` +
      `<row r="2">${celda('A2', '17800000000000001')}${celda('B2', 'CAMIÓN')}${celda('C2', 'X11AA1A')}${celda('D2', 'MARCA UNO')}${celda('F2', 'M1')}${celda('L2', 'activo')}</row>`,
    `<dataValidations count="3">${val('A', '$B$1:$B$1')}${val('B', '$C$1:$C$2')}${val('D', '$D$1:$D$3')}</dataValidations>`,
  )
  const cat = hoja(
    `<row r="1">${celda('B1', '17800000000000001')}${celda('C1', 'CAMIÓN')}${celda('D1', 'MARCA UNO')}${celda('E1', 'parent')}${celda('F1', 'value')}</row>` +
      `<row r="2">${celda('C2', 'EXCAVADORA')}${celda('D2', 'MERCEDES-BENZ')}${celda('E2', 'MARCA UNO')}${celda('F2', 'M1')}</row>` +
      `<row r="3">${celda('D3', 'OTRO')}${celda('E3', 'MARCA UNO')}${celda('F3', '320D')}</row>`,
  )
  const hs = [{ n: 'Datos', x: datos }, { n: 'Hoja de apoyo', x: hoja('') }, { n: '_catalogos', x: cat, o: true }]
  const a: Record<string, Uint8Array> = {
    'xl/workbook.xml': strToU8(`<workbook xmlns:r="r"><sheets>${hs.map((h, i) => `<sheet name="${h.n}" sheetId="${i + 1}" state="${h.o ? 'hidden' : 'visible'}" r:id="rId${i + 1}" />`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<Relationships>${hs.map((_, i) => `<Relationship Type="x" Target="/xl/worksheets/sheet${i + 1}.xml" Id="rId${i + 1}" />`).join('')}</Relationships>`),
  }
  hs.forEach((h, i) => (a[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(h.x)))
  return abrirLibro(zipSync(a))
}

const eq = (c: Partial<EquipoParaSA> = {}): EquipoParaSA => ({
  operacion: '17800000000000001', clase: 'camión', tag: 'a99bb2c', marca: 'Marca uno', modelo: '320 d', descripcion: 'Unidad 14', activo: true, ...c,
})

describe('plantilla de equipos de Smart Assistance', () => {
  it('lee columnas, listas, modelos por fabricante y los equipos que ya están allá', () => {
    const p = leerPlantillaEquipos(plantilla())
    expect(p.hoja).toBe('Datos')
    expect(p.columnas.otroFabricante).toBe(4)
    expect(p.columnas.fabricante).toBe(3)
    expect(p.columnas.estado).toBe(11)
    expect(p.listas.clase).toEqual(['CAMIÓN', 'EXCAVADORA'])
    expect(p.modelos['MARCA UNO']).toEqual(['M1', '320D'])
    expect(p.existentes).toHaveLength(1)
    expect(yaEstaEnSA('x11-aa1a', p)).toBe(true)
  })

  it('fabricante y modelo de la lista, u OTRO con el texto aparte', () => {
    const p = leerPlantillaEquipos(plantilla())
    expect(fabricanteModelo(eq(), p)).toEqual({ fabricante: 'MARCA UNO', otroFabricante: '', modelo: '320D', otroModelo: '' })
    expect(fabricanteModelo(eq({ modelo: 'Z9' }), p)).toEqual({ fabricante: 'MARCA UNO', otroFabricante: '', modelo: 'OTRO', otroModelo: 'Z9' })
    expect(fabricanteModelo(eq({ marca: 'Iveco', modelo: 'Cursor 13' }), p)).toEqual({ fabricante: 'OTRO', otroFabricante: 'Iveco', modelo: 'OTRO', otroModelo: 'Cursor 13' })
    expect(fabricanteModelo(eq({ marca: 'Mercedes Benz', modelo: null }), p)).toEqual({ fabricante: 'MERCEDES-BENZ', otroFabricante: '', modelo: '', otroModelo: '' })
  })

  it('problemas', () => {
    const p = leerPlantillaEquipos(plantilla())
    expect(problemasEquipoSA(eq(), p)).toEqual([])
    expect(problemasEquipoSA(eq({ tag: ' ' }), p)[0]).toMatch(/tag/)
    expect(problemasEquipoSA(eq({ tag: 'X11AA1A' }), p)[0]).toMatch(/ya está/)
    expect(problemasEquipoSA(eq(), p, ['A99BB2C'])[0]).toMatch(/mismo tag/)
    expect(problemasEquipoSA(eq({ clase: 'BUS' }), p)[0]).toMatch(/no está en la plantilla/)
    expect(problemasEquipoSA(eq({ marca: '' }), p)[0]).toMatch(/marca/)
  })

  it('llena la fila y la escribe en la plantilla en lugar de los existentes', () => {
    const libro = plantilla()
    const p = leerPlantillaEquipos(libro)
    const f = filaEquipo(eq(), p)
    expect(f.slice(0, 7)).toEqual(['17800000000000001', 'CAMIÓN', 'A99BB2C', 'MARCA UNO', '', '320D', ''])
    expect(f[8]).toBe('Unidad 14')
    expect(f[11]).toBe('activo')
    const nuevo = abrirLibro(guardarLibro(escribirFilas(libro, p.hoja, 2, [f])))
    const t = filas(nuevo, 'Datos')
    expect(t).toHaveLength(2)
    expect(t[1][2]).toBe('A99BB2C')
  })
})
