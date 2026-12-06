import { useState } from 'react'
import { supabase, ok } from '../../lib/supabase'
import { useSesion } from '../../lib/sesion'
import type { Proyecto } from '../../lib/tipos'
import { ErrorMsg, mensajeError } from '../ui'

/** En la etapa de oficina siempre hay alguien a cargo: el prospectador (0152). Lo cambia la gestión. */
export default function ProspectadorACargo({ proyecto, puedeCambiar, onHecho }: { proyecto: Proyecto; puedeCambiar: boolean; onHecho: () => Promise<void> }) {
  const { usuarios } = useSesion()
  const [error, setError] = useState<string | null>(null)
  const opciones = usuarios.filter((u) => u.activo && ['oficina', 'gerente', 'marketing'].includes(u.rol))
  const cambiar = async (v: string) => {
    setError(null)
    try {
      ok(await supabase.from('b2b_proyectos').update({ prospectador_id: v || null }).eq('id', proyecto.id))
      await onHecho()
    } catch (e) {
      setError(mensajeError(e))
    }
  }
  if (!puedeCambiar) {
    return (
      <span className="chico">
        Prospectador a cargo: <b>{proyecto.prospectador_nombre ?? 'sin asignar'}</b>
      </span>
    )
  }
  return (
    <span className="chico fila">
      Prospectador a cargo:
      <select value={proyecto.prospectador_id ?? ''} onChange={(e) => void cambiar(e.target.value)} aria-label="Prospectador a cargo">
        <option value="">Sin asignar</option>
        {opciones.map((u) => (
          <option key={u.user_id} value={u.user_id}>{u.nombre}</option>
        ))}
      </select>
      <ErrorMsg error={error} />
    </span>
  )
}
