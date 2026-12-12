// Andrea (12/dic/2026): con frecuencia en horas o km, la fecha de la
// próxima muestra es aproximada: solo un recordatorio. La base la estima
// con el ritmo de uso del equipo entre dos tomas (migración 0167).

interface Frecuencia {
  frecuencia_dias?: number | null
  frecuencia_horas?: number | null
  frecuencia_km?: number | null
}

const miles = (n: number) => n.toLocaleString('es-VE', { maximumFractionDigits: 0 })

/** La fecha es aproximada si el punto se muestrea por uso y no por días. */
export function proximaAproximada(p: Frecuencia): boolean {
  return !p.frecuencia_dias && (!!p.frecuencia_horas || !!p.frecuencia_km)
}

export function textoFrecuencia(p: Frecuencia): string {
  const partes = [
    p.frecuencia_dias ? `cada ${miles(p.frecuencia_dias)} días` : '',
    p.frecuencia_horas ? `${miles(p.frecuencia_horas)} h` : '',
    p.frecuencia_km ? `${miles(p.frecuencia_km)} km` : '',
  ].filter(Boolean)
  return partes.length ? partes.join(' · ') : 'Puntual'
}

/** Nota bajo el campo de la próxima muestra según la frecuencia. */
export function notaProxima(p: Frecuencia): string {
  const uso = [p.frecuencia_horas ? 'horas' : '', p.frecuencia_km ? 'km' : ''].filter(Boolean).join(' o ')
  if (p.frecuencia_dias && uso) return `Se recalcula sola con cada toma: a los ${p.frecuencia_dias} días o antes si el ritmo de uso indica que llega primero a las ${uso}.`
  if (p.frecuencia_dias) return 'Se recalcula sola cada vez que se toma una muestra.'
  if (uso)
    return `Es una fecha aproximada, solo un recordatorio: la muestra toca al llegar a las ${uso}. Desde la segunda toma la app la estima con el ritmo de uso del equipo; mientras, ponla a mano.`
  return 'Sin frecuencia, la muestra es puntual.'
}
