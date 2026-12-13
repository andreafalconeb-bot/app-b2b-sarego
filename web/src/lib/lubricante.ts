// Andrea (13/dic/2026): el lubricante del punto sale del catálogo de
// SAREGO. Del nombre del producto se lee el grado para sugerir el tipo de
// fluido del semáforo (solo si hay uno que calce sin dudas).

interface FluidoRef {
  codigo: string
  nombre: string
}

const norm = (s: string) => s.toUpperCase().replace(/\s+/g, ' ')

/** Grado leído del nombre: "15W-40", "ISO VG 68", "SAE 40". */
export function gradoDe(nombre: string): string | null {
  const n = norm(nombre)
  const multi = n.match(/\b(\d{1,2})\s?W\s?-?\s?(\d{2,3})\b/)
  if (multi) return `${multi[1]}W-${multi[2]}`
  const vg = n.match(/\bISO\s?VG\s?(\d{2,4})\b/) ?? n.match(/\bVG\s?(\d{2,4})\b/)
  if (vg) return `ISO VG ${vg[1]}`
  const sae = n.match(/\bSAE\s?(\d{1,2}W|\d{2,3})\b/)
  if (sae) return `SAE ${sae[1]}`
  return null
}

/** Familias de fluido (prefijo del código) que van con cada componente. */
const FAMILIAS: Record<string, string[]> = {
  motor: ['motor_'],
  transmision: ['to4_', 'atf'],
  caja_transferencia: ['to4_', 'atf', 'gear_'],
  convertidor_par: ['to4_', 'atf'],
  diferencial: ['gear_', 'to4_'],
  mando_final: ['to4_', 'gear_'],
  mando_final_delantero: ['to4_', 'gear_'],
  mando_final_trasero: ['to4_', 'gear_'],
  sistema_giro: ['gear_', 'to4_'],
  motor_traslacion: ['gear_', 'hid_'],
  hidraulico: ['hid_', 'to4_'],
  reductor: ['gear_'],
  compresor: ['comp_'],
  turbina: ['turb_'],
  transformador: ['dielectrico'],
}

/** El fluido del catálogo que calza con el grado del producto, si es uno solo. */
export function sugerirFluido(producto: string, componente: string | null | undefined, fluidos: FluidoRef[]): string | null {
  const g = gradoDe(producto)
  if (!g) return null
  const clave = norm(g).replace('-', '')
  let calzan = fluidos.filter((f) => norm(f.nombre).replace(/-/g, '').includes(clave))
  const fam = componente ? FAMILIAS[componente] : undefined
  if (fam && calzan.length > 1) calzan = calzan.filter((f) => fam.some((p) => f.codigo.startsWith(p)))
  return calzan.length === 1 ? calzan[0].codigo : null
}
