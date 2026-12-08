import { useState, type ReactNode } from 'react'
import { supabase, ok } from '../lib/supabase'
import type { Parametro } from '../lib/tipos'
import { COMPONENTES, TIPOS_EQUIPO, etiqueta } from '../lib/catalogos'
import { leerIso4406, textoUmbral, type Limite } from '../lib/semaforo'
import { Campo, Cargando, ErrorMsg, Pill, Selector, Vacio, mensajeError, useCarga } from './ui'

type Fila = Limite & { id: string }
type Modo = 'fijo' | 'relativo' | 'iso'

const MODOS: Record<Modo, string> = { fijo: 'Valor fijo', relativo: '% contra el aceite nuevo', iso: 'Código ISO 4406' }

const vacio = (parametro = 'fe') => ({ parametro_codigo: parametro, componente: '', tipo_equipo: '', modo: 'fijo' as Modo, precaucion_min: '', precaucion_max: '', critico_min: '', critico_max: '', precaucion_texto: '', critico_texto: '', notas: '' })

const modoDe = (l: Limite): Modo => (l.precaucion_texto || l.critico_texto ? 'iso' : l.relativo ? 'relativo' : 'fijo')

/**
 * Límites del semáforo (migración 0161). Sin proyectoId: los genéricos (los
 * cambia el Administrador). Con proyectoId: los de ese cliente, que le ganan
 * a los genéricos; los cambia quien edita la cuenta y quedan en su bitácora.
 */
export default function LimitesSemaforo({ proyectoId, puedeEditar }: { proyectoId?: string; puedeEditar: boolean }) {
  const { datos, error, cargando, recargar } = useCarga(async () => {
    const consulta = supabase.from('b2b_limites').select('*')
    const [l, g, p] = await Promise.all([
      proyectoId ? consulta.eq('proyecto_id', proyectoId) : consulta.is('proyecto_id', null),
      proyectoId ? supabase.from('b2b_limites').select('*').is('proyecto_id', null) : Promise.resolve({ data: [], error: null }),
      supabase.from('b2b_parametros').select('*').order('orden'),
    ])
    return { limites: ok(l) as Fila[], genericos: ok(g) as Fila[], parametros: ok(p) as Parametro[] }
  }, [proyectoId])
  const [f, setF] = useState(vacio())
  const [err, setErr] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  if (cargando) return <Cargando />
  if (!datos) return <ErrorMsg error={error} />
  const orden = (c: string) => datos.parametros.find((p) => p.codigo === c)?.orden ?? 999
  const nombre = (c: string) => datos.parametros.find((p) => p.codigo === c)?.nombre ?? c
  const ordenar = (xs: Fila[]) =>
    [...xs].sort((a, b) => orden(a.parametro_codigo) - orden(b.parametro_codigo) || (a.componente ?? '').localeCompare(b.componente ?? '') || Number(!!a.relativo) - Number(!!b.relativo))
  const n = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))

  const ajustar = (l: Limite) =>
    setF({
      parametro_codigo: l.parametro_codigo, componente: l.componente ?? '', tipo_equipo: l.tipo_equipo ?? '', modo: modoDe(l),
      precaucion_min: l.precaucion_min?.toString() ?? '', precaucion_max: l.precaucion_max?.toString() ?? '',
      critico_min: l.critico_min?.toString() ?? '', critico_max: l.critico_max?.toString() ?? '',
      precaucion_texto: l.precaucion_texto ?? '', critico_texto: l.critico_texto ?? '', notas: '',
    })

  const agregar = async () => {
    setErr(null)
    const iso = f.modo === 'iso'
    if (iso && f.parametro_codigo !== 'iso4406') return setErr('El modo código ISO es solo para el parámetro "Código ISO 4406".')
    if (!iso && f.parametro_codigo === 'iso4406') return setErr('El código ISO 4406 se pone en modo "Código ISO 4406" (ej. 19/17/14).')
    if (iso && [f.precaucion_texto, f.critico_texto].some((t) => t.trim() && !leerIso4406(t)))
      return setErr('Escribe el código así: 19/17/14 (usa - si no aplica un número).')
    if (proyectoId && !f.notas.trim()) return setErr('Escribe por qué (fuente o motivo): queda en la bitácora del cliente.')
    const fila = {
      proyecto_id: proyectoId ?? null,
      parametro_codigo: f.parametro_codigo,
      componente: f.componente || null,
      tipo_equipo: f.tipo_equipo || null,
      relativo: f.modo === 'relativo',
      precaucion_min: iso ? null : n(f.precaucion_min),
      precaucion_max: iso ? null : n(f.precaucion_max),
      critico_min: iso ? null : n(f.critico_min),
      critico_max: iso ? null : n(f.critico_max),
      precaucion_texto: iso ? f.precaucion_texto.trim() || null : null,
      critico_texto: iso ? f.critico_texto.trim() || null : null,
      notas: f.notas.trim() || null,
    }
    if (!iso && [fila.precaucion_min, fila.precaucion_max, fila.critico_min, fila.critico_max].every((x) => x === null))
      return setErr('Pon al menos un límite.')
    if (iso && !fila.precaucion_texto && !fila.critico_texto) return setErr('Pon al menos un código.')
    setGuardando(true)
    try {
      // Un límite por parámetro, componente, equipo y modo: el nuevo reemplaza al anterior
      const previo = datos.limites.find(
        (l) => l.parametro_codigo === fila.parametro_codigo && l.componente === fila.componente && l.tipo_equipo === fila.tipo_equipo && !!l.relativo === fila.relativo,
      )
      if (previo) ok(await supabase.from('b2b_limites').update(fila).eq('id', previo.id))
      else ok(await supabase.from('b2b_limites').insert(fila))
      setF(vacio(f.parametro_codigo))
      await recargar()
    } catch (e) {
      setErr(mensajeError(e))
    } finally {
      setGuardando(false)
    }
  }
  const borrar = async (id: string) => {
    try {
      ok(await supabase.from('b2b_limites').delete().eq('id', id))
      await recargar()
    } catch (e) {
      setErr(mensajeError(e))
    }
  }

  const tabla = (filas: Fila[], acciones: (l: Fila) => ReactNode) => (
    <div className="tabla-wrap">
      <table>
        <thead><tr><th>Parámetro</th><th>Componente</th><th>Equipo</th><th>Precaución</th><th>Crítico</th><th>Nota</th><th></th></tr></thead>
        <tbody>
          {ordenar(filas).map((l) => (
            <tr key={l.id}>
              <td>{nombre(l.parametro_codigo)}{l.relativo && <> <Pill tono="acento">% vs. nuevo</Pill></>}</td>
              <td>{l.componente ? etiqueta(COMPONENTES, l.componente) : 'Todos'}</td>
              <td>{l.tipo_equipo ? TIPOS_EQUIPO[l.tipo_equipo] ?? l.tipo_equipo : 'Todos'}</td>
              <td className="num">{textoUmbral(l.precaucion_min, l.precaucion_max, l.precaucion_texto, l.relativo)}</td>
              <td className="num">{textoUmbral(l.critico_min, l.critico_max, l.critico_texto, l.relativo)}</td>
              <td className="sec chico">{l.notas}</td>
              <td>{acciones(l)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  const iso = f.modo === 'iso'
  const pct = f.modo === 'relativo' ? ' (%)' : ''
  return (
    <div className="pila">
      <p className="sec chico" style={{ margin: 0 }}>
        {proyectoId
          ? 'Límites propios de este cliente: le ganan a los genéricos. Si no hay uno para un parámetro, se usa el genérico. Cada cambio queda en la bitácora.'
          : 'Límites genéricos del semáforo. Son alarmas de referencia; cada cliente puede tener los suyos (pestaña Equipos y muestras del proyecto). Primero ganan los del cliente; con el dato del aceite nuevo en el punto de muestreo, la viscosidad y el TBN se comparan en %; después gana el más específico (componente, luego tipo de equipo). El ingeniero siempre confirma el semáforo final.'}
      </p>
      <ErrorMsg error={error ?? err} />
      {datos.limites.length ? (
        tabla(datos.limites, (l) => puedeEditar && (
          <span className="fila">
            <button className="chico" onClick={() => ajustar(l)} title="Cambiar">✎</button>
            <button className="chico" onClick={() => void borrar(l.id)} title="Quitar">✕</button>
          </span>
        ))
      ) : (
        <Vacio>{proyectoId ? 'Este cliente usa los límites genéricos.' : 'Sin límites genéricos.'}</Vacio>
      )}

      {proyectoId && datos.genericos.length > 0 && (
        <details>
          <summary className="chico">Ver los límites genéricos ({datos.genericos.length})</summary>
          {tabla(datos.genericos, (l) => puedeEditar && <button className="chico" onClick={() => ajustar(l)}>Ajustar para este cliente</button>)}
        </details>
      )}

      {puedeEditar && (
        <div className="tarjeta pila" style={{ background: 'var(--superficie-2)' }}>
          <b>{proyectoId ? 'Límite de este cliente' : 'Límite genérico'}</b>
          <div className="grid grid-4">
            <Campo etiqueta="Parámetro"><Selector valor={f.parametro_codigo} onCambio={(v) => setF({ ...f, parametro_codigo: v, modo: v === 'iso4406' ? 'iso' : f.modo === 'iso' ? 'fijo' : f.modo })} opciones={Object.fromEntries(datos.parametros.map((p) => [p.codigo, p.nombre]))} /></Campo>
            <Campo etiqueta="Componente"><Selector valor={f.componente} onCambio={(v) => setF({ ...f, componente: v })} opciones={COMPONENTES} vacio="Todos" /></Campo>
            <Campo etiqueta="Tipo de equipo"><Selector valor={f.tipo_equipo} onCambio={(v) => setF({ ...f, tipo_equipo: v })} opciones={TIPOS_EQUIPO} vacio="Todos" /></Campo>
            <Campo etiqueta="Cómo se compara"><Selector valor={f.modo} onCambio={(v) => setF({ ...f, modo: v as Modo })} opciones={f.parametro_codigo === 'iso4406' ? { iso: MODOS.iso } : { fijo: MODOS.fijo, relativo: MODOS.relativo }} /></Campo>
            {iso ? (
              <>
                <Campo etiqueta="Precaución si llega a"><input value={f.precaucion_texto} placeholder="19/17/14" onChange={(e) => setF({ ...f, precaucion_texto: e.target.value })} /></Campo>
                <Campo etiqueta="Crítico si llega a"><input value={f.critico_texto} placeholder="21/19/16" onChange={(e) => setF({ ...f, critico_texto: e.target.value })} /></Campo>
              </>
            ) : (
              <>
                <Campo etiqueta={'Precaución si ≥' + pct}><input type="number" step="any" value={f.precaucion_max} onChange={(e) => setF({ ...f, precaucion_max: e.target.value })} /></Campo>
                <Campo etiqueta={'Crítico si ≥' + pct}><input type="number" step="any" value={f.critico_max} onChange={(e) => setF({ ...f, critico_max: e.target.value })} /></Campo>
                <Campo etiqueta={'Precaución si ≤' + pct}><input type="number" step="any" value={f.precaucion_min} placeholder={f.modo === 'relativo' ? '-10' : ''} onChange={(e) => setF({ ...f, precaucion_min: e.target.value })} /></Campo>
                <Campo etiqueta={'Crítico si ≤' + pct}><input type="number" step="any" value={f.critico_min} placeholder={f.modo === 'relativo' ? '-20' : ''} onChange={(e) => setF({ ...f, critico_min: e.target.value })} /></Campo>
              </>
            )}
          </div>
          {f.modo === 'relativo' && <p className="sec chico" style={{ margin: 0 }}>En % de cambio contra el aceite nuevo del punto de muestreo: −10 = bajó 10 %. Solo se usa si el punto tiene el dato del aceite nuevo.</p>}
          {iso && <p className="sec chico" style={{ margin: 0 }}>Basta que uno de los tres números llegue al del límite. Usa - si un número no aplica.</p>}
          <Campo etiqueta={proyectoId ? 'Por qué (fuente o motivo)' : 'Nota (fuente)'}>
            <input value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} placeholder={proyectoId ? 'Ej.: lo recomienda Smart Assistance para esta flota' : 'Ej.: Smart Assistance, manual del fabricante'} />
          </Campo>
          <div className="fila">
            <button className="primario" disabled={guardando} onClick={() => void agregar()}>{guardando ? 'Guardando…' : 'Guardar límite'}</button>
            <span className="sec chico">Si ya hay uno igual (parámetro, componente, equipo y forma de comparar), lo reemplaza.</span>
          </div>
        </div>
      )}
    </div>
  )
}
