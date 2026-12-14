import { describe, expect, it } from 'vitest'
import { estadoRevision, nombreCatalogo, nombreDeProducto, pideMotivo, problemaValores, proximaRevision, type DatosLubricante } from './fichaLubricante'

const base: DatosLubricante = {
  nombre: 'DELVAC 1300 SUPER 15W40', visc40: 108, visc100: 14.8, tbn: 10, fuente: null, nota: null,
  origen: 'ficha', revisada_at: '2026-12-14T12:00:00Z', revisada_por: null, updated_at: '2026-12-14T12:00:00Z',
}

describe('fichas de lubricantes', () => {
  it('quita la marca que pone el selector', () => {
    expect(nombreCatalogo('MOBIL · DELVAC 1300 SUPER 15W40')).toBe('DELVAC 1300 SUPER 15W40')
    expect(nombreCatalogo('M4P - DIESEL 15W40 API CI4')).toBe('M4P - DIESEL 15W40 API CI4')
    expect(nombreCatalogo('  ')).toBeNull()
    expect(nombreDeProducto('MOBIL  DELVAC 15W40 (CUÑETE 19 L)')).toBe('MOBIL DELVAC 15W40')
  })

  it('revisión cada 12 meses', () => {
    expect(estadoRevision(null)).toBe('sin_datos')
    expect(estadoRevision({ ...base, visc40: null, visc100: null, tbn: null })).toBe('sin_datos')
    expect(estadoRevision(base, new Date('2027-06-01'))).toBe('al_dia')
    expect(estadoRevision(base, new Date('2027-12-15'))).toBe('por_revisar')
    expect(estadoRevision({ ...base, revisada_at: null })).toBe('por_revisar')
    expect(estadoRevision({ ...base, visc40: null }, new Date('2027-01-01'))).toBe('incompleta')
    expect(proximaRevision('2026-12-14T12:00:00Z')).toBe('2027-12-14')
  })

  it('motivo solo al cambiar un valor que ya estaba', () => {
    expect(pideMotivo(null, { visc40: 1, visc100: 1, tbn: 1 })).toBe(false)
    expect(pideMotivo({ visc40: 108, visc100: 14.8, tbn: null }, { visc40: 108, visc100: 14.8, tbn: 10 })).toBe(false)
    expect(pideMotivo({ visc40: 108, visc100: 14.8, tbn: null }, { visc40: 110, visc100: 14.8, tbn: null })).toBe(true)
    expect(pideMotivo({ visc40: 108, visc100: 14.8, tbn: 10 }, { visc40: 108, visc100: 14.8, tbn: null })).toBe(true)
  })

  it('rangos', () => {
    expect(problemaValores({ visc40: 108, visc100: 14.8, tbn: 10 })).toBeNull()
    expect(problemaValores({ visc40: 14, visc100: 108, tbn: null })).toMatch(/menor/)
    expect(problemaValores({ visc40: null, visc100: 900, tbn: null })).toMatch(/100 °C/)
  })
})
