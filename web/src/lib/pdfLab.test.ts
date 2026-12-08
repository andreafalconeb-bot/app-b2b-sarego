import { describe, expect, it } from 'vitest'
import { claveEquipoLab, codigoParametro, leerInformeLab } from './pdfLab'

// Líneas como las arma lineasDelPdf con un informe de Smart Assistance
// (datos de ejemplo, no de un cliente)
const informe = (info: string, filas: string[]) => [
  'Centro de Innovación y Tecnología',
  'p000012345  Celta Trade Park - pasillo F - Unidad privada 152-2',
  'CLIENTE  OPERACIÓN  EQUIPO  COMPONENTE  ESTADO GENERAL',
  'Distribuidor Demo  OPERADORA DEMO C.A.  CAMIÓN  CATC13  (Última muestra)',
  'Caracas Venezuela  Caracas Venezuela  MOTOR COMBUSTIÓN',
  'Pedro Pérez  CATERPILLAR',
  '730  Precaución',
  'Información muestra  ' + info,
  'Número de botella  p000012345',
  'Número de solicitud  34397',
  'Nivel de servicio  SMART OIL ANALYSIS - SERVICIO AVANZADO',
  'Número de laboratorio  6288718337',
  'Producto analizado  ACEITE DEMO 15W40',
  'Periodo uso componente  12500',
  'Unidad uso componente  horas',
  'Periodo uso aceite  200  DESGASTE HIERRO / PQI  DESGASTE OTROS METALES',
  'Unidad uso aceite  horas',
  'Fecha recepción  2026-10-15',
  'Fecha informe  2026-10-19',
  'Comentarios / Recomendaciones',
  'Silicio en aumento: revisar el filtro de aire.',
  '<<PAGINA>>',
  ...filas,
  '<<PAGINA>>',
]

describe('leerInformeLab', () => {
  const una = informe('Sin Datos  Sin Datos  Sin Datos  Sin Datos  2026-08-31', [
    'Plata (Ag) (mg/kg) ASTM D5185  0  0  Boro (B) (mg/kg) ASTM D5185  29',
    'Hierro (Fe) (mg/kg) ASTM D5185  8  0 | 120  Molibdeno (Mo) (mg/kg) ASTM D5185  26  0 | 1000',
    'Índice PQ (PQI) (Adimensional) ASTM D8184  5  Fósforo (P) (mg/kg) ASTM D5185  1212',
    'PROPIEDADES LUBRICANTE  Sin Datos  Sin Datos  Sin Datos  Sin Datos  2026-08-31  Limites  Cadmio (Cd) (mg/kg) ASTM D5185  0',
    'Viscosidad a 100 °C (mm²/s) ASTM D445  15.37  11 | 19  Sodio (Na) (mg/kg) ASTM D5185  9  0 | 80',
    'Oxidación (Abs/cm) ASTM D7414  2.700  0 | 31  Silicio (Si) (mg/kg) ASTM D5185  6  0 | 21',
    'Código ISO 4406 ISO 4406:1999  19/17/14',
    'Agua (%) ASTM D6304  0.05',
    'Raro (Xx) (mg/kg) ASTM D9999  4',
  ])

  it('lee la identificación de la muestra y del equipo', () => {
    const r = leerInformeLab(una)
    expect(r.botella).toBe('p000012345')
    expect(r.numeroLab).toBe('6288718337')
    expect(r.fechaToma).toBe('2026-08-31')
    expect(r.fechaRecepcion).toBe('2026-10-15')
    expect(r.fechaInforme).toBe('2026-10-19')
    expect([r.usoAceite, r.unidadUsoAceite, r.usoComponente]).toEqual([200, 'horas', 12500])
    expect([r.cliente, r.operacion, r.equipo, r.idComponente, r.componente, r.contacto, r.marca, r.modelo]).toEqual([
      'Distribuidor Demo', 'OPERADORA DEMO C.A.', 'CAMIÓN', 'CATC13', 'MOTOR COMBUSTIÓN', 'Pedro Pérez', 'CATERPILLAR', '730',
    ])
    expect(r.estado).toBe('precaucion')
    expect(r.producto).toBe('ACEITE DEMO 15W40')
    expect(r.comentario).toBe('Silicio en aumento: revisar el filtro de aire.')
  })

  it('lee los valores de las dos columnas con sus límites', () => {
    const v = Object.fromEntries(leerInformeLab(una).valores.map((x) => [x.codigo ?? x.etiqueta, x]))
    expect(v.ag.valor).toBe(0)
    expect(v.ag.labMax).toBeNull()
    expect(v.b.valor).toBe(29)
    expect([v.fe.valor, v.fe.labMin, v.fe.labMax]).toEqual([8, 0, 120])
    expect(v.mo.valor).toBe(26)
    expect(v.pq.valor).toBe(5)
    expect(v.pq.unidad).toBeNull()
    expect(v.cd.valor).toBe(0)
    expect([v.visc100.valor, v.visc100.unidad]).toEqual([15.37, 'mm²/s'])
    expect(v.oxidacion.valor).toBe(2.7)
    expect(v.si.labMax).toBe(21)
    expect(v.iso4406.texto).toBe('19/17/14')
    expect(v.agua.valor).toBe(500) // % → ppm
    expect(v['Raro (Xx)'].codigo).toBeNull()
  })

  it('avisa lo que no reconoce', () => {
    expect(leerInformeLab(una).avisos.join(' ')).toContain('Raro')
  })

  it('con histórico toma la última muestra', () => {
    const r = leerInformeLab(
      informe('Sin Datos  Sin Datos  2026-02-10  2026-05-12  2026-08-31', [
        'Hierro (Fe) (mg/kg) ASTM D5185  20  25  31  0 | 120',
        'Plata (Ag) (mg/kg) ASTM D5185  1  1  2  0',
      ]),
    )
    const v = Object.fromEntries(r.valores.map((x) => [x.codigo, x]))
    expect(r.fechaToma).toBe('2026-08-31')
    expect(v.fe.valor).toBe(31)
    expect(v.ag.valor).toBe(2)
  })

  it('reconoce parámetros por nombre', () => {
    expect(codigoParametro('TBN (mg KOH/g)')).toBe('tbn')
    expect(codigoParametro('Hollín (%)')).toBe('hollin')
    expect(codigoParametro('Dilución por combustible (%)')).toBe('dilucion')
    expect(codigoParametro('Viscosidad a 40 °C (mm²/s)')).toBe('visc40')
    expect(codigoParametro('Potasio (K) (mg/kg)')).toBe('k')
  })

  it('la clave del equipo no depende de tildes ni espacios', () => {
    const a = claveEquipoLab({ operacion: 'RJK Corp C.A.', equipo: 'CAMIÓN', idComponente: 'CAT C13', componente: 'Motor combustión', marca: 'Caterpillar', modelo: '730' })
    const b = claveEquipoLab({ operacion: 'RJK CORP CA', equipo: 'CAMION', idComponente: 'CATC13', componente: 'MOTOR COMBUSTION', marca: 'CATERPILLAR', modelo: '730' })
    expect(a).toBe(b)
  })
})
