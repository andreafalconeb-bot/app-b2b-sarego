// Carga los catálogos de Smart Assistance (migración 0172) una vez y los
// guarda en el teléfono para usarlos sin internet.
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { MarcaSA, TipoComponenteSA, TipoSA } from '../lib/catalogoSA'

export interface CatalogoSA {
  tiposEquipo: TipoSA[]
  tiposComponente: TipoComponenteSA[]
  marcas: MarcaSA[]
}

const CLAVE = 'b2b-catalogo-sa-v1'
const VACIO: CatalogoSA = { tiposEquipo: [], tiposComponente: [], marcas: [] }
let enMemoria: CatalogoSA | null = null

function leerGuardado(): CatalogoSA {
  if (enMemoria) return enMemoria
  try {
    const c = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as CatalogoSA | null
    return c?.tiposEquipo ? c : VACIO
  } catch {
    return VACIO
  }
}

async function todasLasMarcas(): Promise<MarcaSA[] | null> {
  const lista: MarcaSA[] = []
  for (let desde = 0; desde < 20000; desde += 1000) {
    const { data, error } = await supabase.from('b2b_sa_marcas').select('ambito, sa_id, nombre, modelos').order('ambito').order('sa_id').range(desde, desde + 999)
    if (error || !data) return null
    lista.push(...(data as MarcaSA[]))
    if (data.length < 1000) break
  }
  return lista
}

export function useCatalogoSA(): CatalogoSA {
  const [cat, setCat] = useState<CatalogoSA>(leerGuardado)
  useEffect(() => {
    if (enMemoria || !navigator.onLine) return
    let vivo = true
    void (async () => {
      const [te, tc, marcas] = await Promise.all([
        supabase.from('b2b_sa_tipos_equipo').select('sa_id, nombre').order('nombre'),
        supabase.from('b2b_sa_tipos_componente').select('sa_id, nombre, campos').order('nombre'),
        todasLasMarcas(),
      ])
      if (te.error || tc.error || !marcas) return
      const nuevo: CatalogoSA = {
        tiposEquipo: te.data as TipoSA[],
        tiposComponente: tc.data as TipoComponenteSA[],
        marcas: marcas.sort((a, b) => a.nombre.localeCompare(b.nombre)),
      }
      enMemoria = nuevo
      try {
        localStorage.setItem(CLAVE, JSON.stringify(nuevo))
      } catch {
        // sin espacio: se queda en memoria
      }
      if (vivo) setCat(nuevo)
    })()
    return () => {
      vivo = false
    }
  }, [])
  return cat
}
