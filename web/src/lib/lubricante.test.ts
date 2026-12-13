import { describe, expect, it } from 'vitest'
import { gradoDe, sugerirFluido } from './lubricante'

const fluidos = [
  { codigo: 'motor_15w40', nombre: 'Motor diésel 15W-40' },
  { codigo: 'hid_vg46', nombre: 'Hidráulico ISO VG 46' },
  { codigo: 'comp_vg46', nombre: 'Compresor ISO VG 46' },
  { codigo: 'gear_85w140', nombre: 'Engranajes 85W-140' },
]

describe('lubricante del catálogo', () => {
  it('lee el grado del nombre', () => {
    expect(gradoDe('MOBIL DELVAC MX 15W40')).toBe('15W-40')
    expect(gradoDe('Mobilube HD 85W-140')).toBe('85W-140')
    expect(gradoDe('MOBIL DTE 25 ISO VG 46')).toBe('ISO VG 46')
    expect(gradoDe('Mobil DTE 10 Excel')).toBeNull()
  })
  it('sugiere el fluido solo si no hay dudas', () => {
    expect(sugerirFluido('FULL PROTECTION 15w40', 'motor', fluidos)).toBe('motor_15w40')
    expect(sugerirFluido('Aceite ISO VG 46', 'hidraulico', fluidos)).toBe('hid_vg46')
    expect(sugerirFluido('Aceite ISO VG 46', null, fluidos)).toBeNull()
    expect(sugerirFluido('Mobil DTE 10 Excel', 'hidraulico', fluidos)).toBeNull()
  })
})
