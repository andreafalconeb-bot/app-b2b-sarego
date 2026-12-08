import { describe, expect, it } from 'vitest'
import { leerIso4406, peor, semaforoIso, semaforoPorLimites, sugeridosPara, type Limite } from './semaforo'

const base = { componente: null, tipo_equipo: null, precaucion_min: null, precaucion_max: null, critico_min: null, critico_max: null }

describe('peor', () => {
  it('devuelve el más grave', () => {
    expect(peor('normal', 'critico', 'precaucion')).toBe('critico')
    expect(peor('normal', null, undefined)).toBe('normal')
    expect(peor(null, undefined)).toBeNull()
  })
})

describe('semaforoPorLimites', () => {
  const limites: Limite[] = [
    { ...base, parametro_codigo: 'fe', precaucion_max: 50, critico_max: 100 },
    { ...base, parametro_codigo: 'fe', componente: 'motor', precaucion_max: 80, critico_max: 150 },
    { ...base, parametro_codigo: 'tbn', precaucion_min: 5, critico_min: 3 },
  ]

  it('usa el límite general sin componente específico', () => {
    expect(semaforoPorLimites(limites, 'fe', 40, { componente: 'hidraulico', tipoEquipo: null })).toBe('normal')
    expect(semaforoPorLimites(limites, 'fe', 60, { componente: 'hidraulico', tipoEquipo: null })).toBe('precaucion')
    expect(semaforoPorLimites(limites, 'fe', 100, { componente: 'hidraulico', tipoEquipo: null })).toBe('critico')
  })

  it('prefiere el límite del componente', () => {
    expect(semaforoPorLimites(limites, 'fe', 60, { componente: 'motor', tipoEquipo: 'camion' })).toBe('normal')
    expect(semaforoPorLimites(limites, 'fe', 120, { componente: 'motor', tipoEquipo: 'camion' })).toBe('precaucion')
  })

  it('maneja límites mínimos (TBN que baja)', () => {
    expect(semaforoPorLimites(limites, 'tbn', 8, { componente: 'motor', tipoEquipo: null })).toBe('normal')
    expect(semaforoPorLimites(limites, 'tbn', 4, { componente: 'motor', tipoEquipo: null })).toBe('precaucion')
    expect(semaforoPorLimites(limites, 'tbn', 2.5, { componente: 'motor', tipoEquipo: null })).toBe('critico')
  })

  it('sin límite configurado no inventa semáforo', () => {
    expect(semaforoPorLimites(limites, 'cu', 999, { componente: 'motor', tipoEquipo: null })).toBeNull()
  })
})

describe('límites por cliente y contra el aceite nuevo', () => {
  const limites: Limite[] = [
    { ...base, parametro_codigo: 'fe', componente: 'motor', precaucion_max: 100, critico_max: 150 },
    { ...base, parametro_codigo: 'fe', componente: 'motor', proyecto_id: 'P1', precaucion_max: 60, critico_max: 90 },
    { ...base, parametro_codigo: 'visc100', componente: 'motor', precaucion_min: 12.5, precaucion_max: 16.3, critico_min: 11.5, critico_max: 17.5 },
    { ...base, parametro_codigo: 'visc100', relativo: true, precaucion_min: -10, precaucion_max: 10, critico_min: -20, critico_max: 20 },
    { ...base, parametro_codigo: 'tbn', componente: 'motor', precaucion_min: 4, critico_min: 2.5 },
    { ...base, parametro_codigo: 'tbn', componente: 'motor', relativo: true, precaucion_min: -50, critico_min: -70 },
  ]
  const motor = { componente: 'motor', tipoEquipo: 'camion' }

  it('el límite del cliente le gana al genérico, y solo en su cliente', () => {
    expect(semaforoPorLimites(limites, 'fe', 70, { ...motor, proyectoId: 'P1' })).toBe('precaucion')
    expect(semaforoPorLimites(limites, 'fe', 70, { ...motor, proyectoId: 'P2' })).toBe('normal')
  })

  it('sin el aceite nuevo usa el límite fijo (15W-40)', () => {
    expect(semaforoPorLimites(limites, 'visc100', 11, motor)).toBe('critico')
  })

  it('con el aceite nuevo compara el % y le gana al fijo', () => {
    // 10W-30 nuevo de 11 cSt: 11 es normal, no crítico
    expect(semaforoPorLimites(limites, 'visc100', 11, { ...motor, referencia: 11 })).toBe('normal')
    expect(semaforoPorLimites(limites, 'visc100', 9.7, { ...motor, referencia: 11 })).toBe('precaucion')
    expect(semaforoPorLimites(limites, 'visc100', 13.5, { ...motor, referencia: 11 })).toBe('critico')
  })

  it('TBN contra el nuevo', () => {
    expect(semaforoPorLimites(limites, 'tbn', 6, { ...motor, referencia: 10 })).toBe('normal')
    expect(semaforoPorLimites(limites, 'tbn', 5, { ...motor, referencia: 10 })).toBe('precaucion')
    expect(semaforoPorLimites(limites, 'tbn', 2.8, { ...motor, referencia: 10 })).toBe('critico')
  })
})

describe('ISO 4406', () => {
  const limites: Limite[] = [
    { ...base, parametro_codigo: 'iso4406', componente: 'hidraulico', precaucion_texto: '19/17/14', critico_texto: '21/19/16' },
  ]
  const hid = { componente: 'hidraulico', tipoEquipo: 'excavadora' }

  it('lee el código', () => {
    expect(leerIso4406('18/16/13')).toEqual([18, 16, 13])
    expect(leerIso4406('-/16/13')).toEqual([null, 16, 13])
    expect(leerIso4406('16/13')).toEqual([null, 16, 13])
    expect(leerIso4406('abc')).toBeNull()
  })

  it('basta que un número llegue al límite', () => {
    expect(semaforoIso(limites, '18/16/13', hid)).toBe('normal')
    expect(semaforoIso(limites, '18/16/14', hid)).toBe('precaucion')
    expect(semaforoIso(limites, '22/16/13', hid)).toBe('critico')
    expect(semaforoIso(limites, '18/16/13', { ...hid, componente: 'motor' })).toBeNull()
  })

  it('el ISO no pasa por el semáforo numérico', () => {
    expect(semaforoPorLimites(limites, 'iso4406', 25, hid)).toBeNull()
  })
})

describe('por fluido y sugerencias', () => {
  const sugeridos: Limite[] = [
    { ...base, parametro_codigo: 'fe', componente: 'motor', precaucion_max: 100, critico_max: 150 },
    { ...base, parametro_codigo: 'visc100', componente: 'motor', fluido_codigo: 'motor_15w40', precaucion_min: 12.5, precaucion_max: 16.3, critico_min: 11.5, critico_max: 17.5 },
    { ...base, parametro_codigo: 'visc100', relativo: true, precaucion_min: -10, precaucion_max: 10, critico_min: -20, critico_max: 20 },
    { ...base, parametro_codigo: 'iso4406', componente: 'hidraulico', precaucion_texto: '19/17/14', critico_texto: '21/19/16' },
    { ...base, parametro_codigo: 'fe', componente: 'hidraulico', precaucion_max: 30, critico_max: 60 },
  ]

  it('el límite de un fluido no aplica a otro fluido', () => {
    const l15 = { ...base, parametro_codigo: 'fe', componente: 'motor', fluido_codigo: 'motor_15w40', precaucion_max: 80, critico_max: 120 }
    expect(semaforoPorLimites([l15], 'fe', 90, { componente: 'motor', tipoEquipo: 'camion', fluido: 'motor_15w40' })).toBe('precaucion')
    expect(semaforoPorLimites([l15], 'fe', 90, { componente: 'motor', tipoEquipo: 'camion', fluido: 'motor_10w30' })).toBeNull()
  })

  it('sugiere para la combinación: fijo, % y el de viscosidad solo si es su grado', () => {
    const motor15 = sugeridosPara(sugeridos, { componente: 'motor', tipoEquipo: 'camion', fluido: 'motor_15w40' })
    expect(motor15.map((l) => l.parametro_codigo + (l.relativo ? '%' : '')).sort()).toEqual(['fe', 'visc100', 'visc100%'])
    const motor10 = sugeridosPara(sugeridos, { componente: 'motor', tipoEquipo: 'camion', fluido: 'motor_10w30' })
    expect(motor10.map((l) => l.parametro_codigo + (l.relativo ? '%' : '')).sort()).toEqual(['fe', 'visc100%'])
    const hid = sugeridosPara(sugeridos, { componente: 'hidraulico', tipoEquipo: 'excavadora', fluido: 'hid_vg46' })
    expect(hid.map((l) => l.parametro_codigo + (l.relativo ? '%' : '')).sort()).toEqual(['fe', 'iso4406', 'visc100%'])
  })
})
