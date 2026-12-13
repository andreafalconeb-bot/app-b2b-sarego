// Lubricante del punto de muestreo desde el catálogo de SAREGO (el mismo
// de Flota, `flota_catalogo_fluidos`) o "Otro proveedor" escrito a mano
// (Andrea, 13/dic/2026; migración 0168).
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'

export interface ProductoCatalogo {
  codigo: string
  marca: string
  nombre: string
  categoria: string | null
}

/** Lo elegido: nombre para mostrar y SKU de SAREGO (null = otro proveedor). */
export interface Lubricante {
  producto: string
  codigo: string | null
}

const CLAVE = 'b2b-catalogo-fluidos'

function leerGuardado(): ProductoCatalogo[] {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? '[]') as ProductoCatalogo[]
  } catch {
    return []
  }
}

export function useCatalogoLubricantes(): ProductoCatalogo[] {
  const [lista, setLista] = useState<ProductoCatalogo[]>(leerGuardado)
  useEffect(() => {
    if (!navigator.onLine) return
    let vivo = true
    void supabase.rpc('flota_catalogo_fluidos').then(({ data, error }) => {
      if (!vivo || error || !data) return
      setLista(data as ProductoCatalogo[])
      try {
        localStorage.setItem(CLAVE, JSON.stringify(data))
      } catch {
        /* sin espacio */
      }
    })
    return () => {
      vivo = false
    }
  }, [])
  return lista
}

const AFINES: Record<string, RegExp> = {
  motor: /motor/i,
  transmision: /transmis/i,
  caja_transferencia: /transmis/i,
  convertidor_par: /transmis/i,
  diferencial: /transmis|engran/i,
  mando_final: /transmis|engran/i,
  mando_final_delantero: /transmis|engran/i,
  mando_final_trasero: /transmis|engran/i,
  sistema_giro: /transmis|engran/i,
  motor_traslacion: /transmis|engran|hidr/i,
  hidraulico: /hidr/i,
  reductor: /engran|industr/i,
  compresor: /compres|industr/i,
  turbina: /turbin|industr/i,
}

export function textoProducto(f: ProductoCatalogo): string {
  return f.nombre.toUpperCase().startsWith(f.marca.toUpperCase()) ? f.nombre : `${f.marca} · ${f.nombre}`
}

export function SelectorLubricante({ valor, onCambio, componente }: {
  valor: Lubricante
  onCambio: (e: Lubricante) => void
  componente?: string | null
}) {
  const catalogo = useCatalogoLubricantes()
  const [otro, setOtro] = useState(() => !!valor.producto && !valor.codigo)
  const [q, setQ] = useState('')
  const [abierto, setAbierto] = useState(false)

  const lista = useMemo(() => {
    const t = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const afin = componente ? AFINES[componente] : undefined
    return catalogo
      .filter((f) => t.every((w) => `${f.marca} ${f.nombre} ${f.categoria ?? ''}`.toLowerCase().includes(w)))
      .sort((a, b) => Number(!!afin?.test(b.categoria ?? '')) - Number(!!afin?.test(a.categoria ?? '')) || a.marca.localeCompare(b.marca) || a.nombre.localeCompare(b.nombre))
      .slice(0, 40)
  }, [catalogo, q, componente])

  if (otro) {
    return (
      <div className="pila" style={{ gap: 4 }}>
        <input
          value={valor.producto}
          onChange={(e) => onCambio({ producto: e.target.value, codigo: null })}
          placeholder="Otro proveedor: marca, producto y viscosidad (ej.: Shell Rimula R4 15W-40)"
        />
        <button type="button" className="chico" style={{ alignSelf: 'flex-start' }} onClick={() => { setOtro(false); onCambio({ producto: '', codigo: null }) }}>
          Elegir del catálogo de SAREGO
        </button>
      </div>
    )
  }

  return (
    <div className="pila" style={{ gap: 4, position: 'relative' }}>
      {valor.codigo && !abierto ? (
        <button type="button" className="fluido-elegido" onClick={() => setAbierto(true)}>
          <span className="pill ok">SAREGO</span> <span>{valor.producto}</span> <span className="sec chico">cambiar</span>
        </button>
      ) : (
        <input
          autoFocus={abierto}
          value={q}
          onFocus={() => setAbierto(true)}
          onChange={(e) => { setQ(e.target.value); setAbierto(true) }}
          placeholder={catalogo.length ? 'Busca por marca o tipo (ej.: Delvac 15W40, hidráulico 68)' : 'Conéctate a internet para cargar el catálogo de SAREGO'}
        />
      )}
      {abierto && (
        <div className="tarjeta fluido-lista">
          {lista.map((f) => (
            <button
              key={f.codigo}
              type="button"
              onClick={() => {
                onCambio({ producto: textoProducto(f), codigo: f.codigo })
                setAbierto(false)
                setQ('')
              }}
            >
              <span>{textoProducto(f)}</span>
              <span className="sec chico">{f.categoria}</span>
            </button>
          ))}
          {lista.length === 0 && <span className="sec chico" style={{ padding: 6 }}>Nada coincide en el catálogo de SAREGO.</span>}
          <button type="button" className="fluido-otro" onClick={() => { setOtro(true); setAbierto(false); onCambio({ producto: q, codigo: null }) }}>
            Otro proveedor: escribirlo a mano
          </button>
          {valor.codigo && <button type="button" onClick={() => setAbierto(false)}>Dejar {valor.producto}</button>}
        </div>
      )}
    </div>
  )
}
