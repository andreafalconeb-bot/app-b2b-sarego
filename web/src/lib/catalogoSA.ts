// Catálogos de Smart Assistance para crear equipos y puntos (Andrea,
// 14/dic/2026; migración 0172). El tipo propio de la B2B sigue mandando en
// el semáforo; el de Smart Assistance va al lado para que lo registrado allá
// calce 1 a 1 (tipo, marca y modelo con la misma escritura).

export interface TipoSA { sa_id: string; nombre: string }
export interface TipoComponenteSA extends TipoSA { campos: Record<string, 'Obligatorio' | 'Opcional'> | null }
export interface MarcaSA { ambito: 'equipo' | 'componente'; sa_id: string; nombre: string; modelos: string[] }

/** Tipo de equipo de la B2B → tipo de Smart Assistance que se sugiere (la persona lo puede cambiar). */
export const SA_TIPO_EQUIPO: Record<string, string> = {
  carro: 'AUTOMÓVIL',
  pickup: 'CAMIONETA',
  vehiculo_liviano: 'CAMIONETA',
  camion: 'CAMIÓN',
  cisterna: 'CAMIÓN',
  autobus_mediano: 'BUS',
  autobus_grande: 'BUS',
  autobus: 'BUS',
  // El CAT 730 de RJK está registrado allá como CAMIÓN
  camion_articulado: 'CAMIÓN',
  camion_roquero: 'CAMIÓN',
  cargador_frontal: 'CARGADOR',
  excavadora: 'EXCAVADORA',
  retroexcavadora: 'RETROEXCAVADORA',
  motoniveladora: 'MOTONIVELADORA',
  compactadora_asfalto: 'RODILLO COMPACTADOR',
  compactadora_tierra: 'COMPACTADOR',
  tractor: 'TRACTOR',
  montacargas: 'MONTACARGAS',
  generador: 'GENERADOR',
  compresor: 'COMPRESOR',
  sistema_hidraulico: 'CENTRAL HIDRÁULICA',
  bomba: 'BOMBA',
  otro: 'OTRO',
}

/** Componente de la B2B → tipo de componente de Smart Assistance que se sugiere. */
export const SA_TIPO_COMPONENTE: Record<string, string> = {
  motor: 'MOTOR COMBUSTIÓN',
  transmision: 'TRANSMISIÓN',
  caja_transferencia: 'TRANSMISIÓN',
  convertidor_par: 'CONVERTIDOR',
  diferencial: 'DIFERENCIAL',
  mando_final: 'MANDO FINAL',
  mando_final_delantero: 'MANDO FINAL',
  mando_final_trasero: 'MANDO FINAL',
  sistema_giro: 'TRANSMISIÓN DE GIRO',
  motor_traslacion: 'PROPEL',
  hidraulico: 'SISTEMA HIDRÁULICO',
  reductor: 'REDUCTOR',
  compresor: 'COMPRESOR',
  cojinete: 'COJINETE/RODAMIENTO',
}

/** Comparación sin mayúsculas, tildes, espacios ni guiones ("Caterpillar" = "CATERPILLAR", "320-D" = "320D"). */
export function claveSA(t: string | null | undefined): string {
  return (t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[\s\-_./]+/g, '')
}

/** La marca tal como la escribe Smart Assistance, o null si no está. */
export function marcaSA(texto: string | null | undefined, marcas: MarcaSA[], ambito: MarcaSA['ambito'] = 'equipo'): MarcaSA | null {
  const k = claveSA(texto)
  if (!k) return null
  return marcas.find((m) => m.ambito === ambito && claveSA(m.nombre) === k) ?? null
}

/** El modelo tal como lo escribe Smart Assistance para esa marca, o null. */
export function modeloSA(texto: string | null | undefined, marca: MarcaSA | null): string | null {
  const k = claveSA(texto)
  if (!k || !marca) return null
  return marca.modelos.find((m) => claveSA(m) === k) ?? null
}

/** Sugerencia para un tipo propio, solo si existe en el catálogo cargado. */
export function sugerirTipoSA(tipo: string | null | undefined, mapa: Record<string, string>, catalogo: TipoSA[]): string | null {
  const n = tipo ? mapa[tipo] : undefined
  if (!n) return null
  return catalogo.find((t) => t.nombre === n)?.nombre ?? null
}

/** Lo que Smart Assistance pide obligatorio para ese tipo de componente. */
export function obligatoriosSA(tipo: TipoComponenteSA | null | undefined): string[] {
  if (!tipo?.campos) return []
  return Object.entries(tipo.campos).filter(([, a]) => a === 'Obligatorio').map(([c]) => c)
}
