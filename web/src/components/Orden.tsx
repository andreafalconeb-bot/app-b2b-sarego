import { useState } from 'react'
import type { ReactNode } from 'react'

export type Direccion = 'asc' | 'desc'

/**
 * Orden de una tabla por columna: al tocar un encabezado ordena por esa
 * columna; tocarlo otra vez invierte el sentido. Los vacíos van al final.
 */
export function useOrden<T, K extends string>(valores: Record<K, (x: T) => string | number | null | undefined>, inicial: K, dirInicial: Direccion = 'desc') {
  const [campo, setCampo] = useState<K>(inicial)
  const [dir, setDir] = useState<Direccion>(dirInicial)

  const ordenar = (filas: T[]) => {
    const v = valores[campo]
    const signo = dir === 'asc' ? 1 : -1
    return [...filas].sort((a, b) => {
      const x = v(a)
      const y = v(b)
      const vacioX = x == null || x === ''
      const vacioY = y == null || y === ''
      if (vacioX || vacioY) return vacioX === vacioY ? 0 : vacioX ? 1 : -1
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * signo
      return String(x).localeCompare(String(y), 'es', { sensitivity: 'base', numeric: true }) * signo
    })
  }

  /** Números y fechas arrancan de mayor a menor; textos, de la A a la Z. */
  const cambiar = (k: K, dirNueva: Direccion) => {
    if (k === campo) setDir(dir === 'asc' ? 'desc' : 'asc')
    else {
      setCampo(k)
      setDir(dirNueva)
    }
  }

  return { campo, dir, ordenar, cambiar }
}

export function ThOrden<K extends string>({ k, orden, children, num, primero = 'asc' }: {
  k: K
  orden: { campo: K; dir: Direccion; cambiar: (k: K, d: Direccion) => void }
  children: ReactNode
  num?: boolean
  /** Sentido al tocarlo por primera vez. */
  primero?: Direccion
}) {
  const activo = orden.campo === k
  return (
    <th className={num ? 'num' : undefined} aria-sort={activo ? (orden.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={'th-orden' + (activo ? ' activo' : '')} onClick={() => orden.cambiar(k, primero)}>
        {children}
        <span aria-hidden="true" className="flecha">{activo ? (orden.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
      </button>
    </th>
  )
}
