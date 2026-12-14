import { describe, expect, it } from 'vitest'
import { claveSA, marcaSA, modeloSA, obligatoriosSA, sugerirTipoSA, SA_TIPO_COMPONENTE, SA_TIPO_EQUIPO, type MarcaSA } from './catalogoSA'
import { COMPONENTES, TIPOS_EQUIPO } from './catalogos'

const marcas: MarcaSA[] = [
  { ambito: 'equipo', sa_id: '1', nombre: 'CATERPILLAR', modelos: ['320D', '730', '140M AWD'] },
  { ambito: 'componente', sa_id: '9', nombre: 'CATERPILLAR', modelos: ['C13'] },
  { ambito: 'equipo', sa_id: '2', nombre: 'MERCEDES-BENZ', modelos: ['ACTROS'] },
]

describe('catálogos de Smart Assistance', () => {
  it('compara sin mayúsculas, tildes ni separadores', () => {
    expect(claveSA('Camión')).toBe('CAMION')
    expect(claveSA('320-D')).toBe(claveSA('320 d'))
  })

  it('encuentra la marca y el modelo con la escritura de Smart Assistance', () => {
    const cat = marcaSA('Caterpillar', marcas)
    expect(cat?.sa_id).toBe('1')
    expect(marcaSA('caterpillar', marcas, 'componente')?.sa_id).toBe('9')
    expect(marcaSA('Mercedes Benz', marcas)?.nombre).toBe('MERCEDES-BENZ')
    expect(marcaSA('Iveco', marcas)).toBeNull()
    expect(modeloSA('320 d', cat)).toBe('320D')
    expect(modeloSA('140m awd', cat)).toBe('140M AWD')
    expect(modeloSA('330', cat)).toBeNull()
    expect(modeloSA('320D', null)).toBeNull()
  })

  it('sugiere el tipo solo si existe en el catálogo', () => {
    const cat = [{ sa_id: '1', nombre: 'CAMIÓN' }]
    expect(sugerirTipoSA('camion_articulado', SA_TIPO_EQUIPO, cat)).toBe('CAMIÓN')
    expect(sugerirTipoSA('excavadora', SA_TIPO_EQUIPO, cat)).toBeNull()
    expect(sugerirTipoSA(null, SA_TIPO_EQUIPO, cat)).toBeNull()
  })

  it('los mapas usan tipos que existen en la B2B', () => {
    for (const k of Object.keys(SA_TIPO_EQUIPO)) expect(TIPOS_EQUIPO[k], k).toBeTruthy()
    for (const k of Object.keys(SA_TIPO_COMPONENTE)) expect(COMPONENTES[k], k).toBeTruthy()
  })

  it('campos obligatorios', () => {
    expect(obligatoriosSA({ sa_id: '20', nombre: 'MOTOR COMBUSTIÓN', campos: { 'Tipo de Combustible': 'Obligatorio', Capacidad: 'Opcional' } })).toEqual(['Tipo de Combustible'])
    expect(obligatoriosSA({ sa_id: '81', nombre: 'HIDRÁULICO', campos: null })).toEqual([])
  })
})
