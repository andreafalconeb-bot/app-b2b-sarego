import { describe, expect, it } from 'vitest'
import { notaProxima, proximaAproximada, textoFrecuencia } from './muestreo'

describe('próxima muestra', () => {
  it('por días es exacta; por horas o km, aproximada', () => {
    expect(proximaAproximada({ frecuencia_dias: 90 })).toBe(false)
    expect(proximaAproximada({ frecuencia_horas: 8000 })).toBe(true)
    expect(proximaAproximada({ frecuencia_km: 10000 })).toBe(true)
    expect(proximaAproximada({ frecuencia_dias: 60, frecuencia_km: 10000 })).toBe(false)
  })
  it('describe la frecuencia', () => {
    expect(textoFrecuencia({ frecuencia_km: 10000 })).toBe('10.000 km')
    expect(textoFrecuencia({})).toBe('Puntual')
    expect(notaProxima({ frecuencia_horas: 8000 })).toContain('aproximada')
  })
})
