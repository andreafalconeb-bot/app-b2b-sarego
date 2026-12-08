import { useState, type ReactNode } from 'react'
import { supabase, ok } from '../lib/supabase'
import type { Equipo, Fluido, Parametro, PuntoMuestreo } from '../lib/tipos'
import { COMPONENTES, TIPOS_EQUIPO, etiqueta } from '../lib/catalogos'
import { claveCombinacion, leerIso4406, limiteAplicable, sugeridosPara, textoUmbral, type Limite } from '../lib/semaforo'
import { Campo, Cargando, ErrorMsg, Pill, Selector, Vacio, mensajeError, useCarga } from './ui'

type Fila = Limite & { id: string }
type Modo = 'fijo' | 'relativo' | 'iso'

const MODOS: Record<Modo, string> = { fijo: 'Valor fijo', relativo: '% contra el aceite nuevo', iso: 'Código ISO 4406' }

const vacio = (parametro = 'fe', clave?: { tipo_equipo: string; componente: string; fluido_codigo: string }) => ({
  parametro_codigo: parametro, tipo_equipo: clave?.tipo_equipo ?? '', componente: clave?.componente ?? '', fluido_codigo: clave?.fluido_codigo ?? '',
  modo: 'fijo' as Modo, precaucion_min: '', precaucion_max: '', critico_min: '', critico_max: '', precaucion_texto: '', critico_texto: '', notas: '',
})

const modoDe = (l: Limite): Modo => (l.precaucion_texto || l.critico_texto ? 'iso' : l.relativo ? 'relativo' : 'fijo')

interface Combinacion {
  clave: string
  tipo: string | null
  componente: string | null
  fluido: string | null
  puntos: number
}

/**
 * Límites del semáforo (migraciones 0161 y 0162).
 * Sin proyectoId: los SUGERIDOS por SAREGO (los cambia el Administrador); no
 * se aplican solos. Con proyectoId: los del cliente, los únicos que usa el
 * semáforo automático, por equipo · componente · fluido; la app muestra cada
 * combinación de sus puntos de muestreo con lo que sugiere para adoptar.
 */
export default function LimitesSemaforo({ proyectoId, puedeEditar }: { proyectoId?: string; puedeEditar: boolean }) {
  const { datos, error, cargando, recargar } = useCarga(async () => {
    const [l, s, p, fl, eq, pt] = await Promise.all([
      proyectoId ? supabase.from('b2b_limites').select('*').eq('proyecto_id', proyectoId) : supabase.from('b2b_limites').select('*').is('proyecto_id', null),
      proyectoId ? supabase.from('b2b_limites').select('*').is('proyecto_id', null) : Promise.resolve({ data: [], error: null }),
      supabase.from('b2b_parametros').select('*').order('orden'),
      supabase.from('b2b_fluidos').select('*').order('orden'),
      proyectoId ? supabase.from('b2b_equipos').select('id, tipo').eq('proyecto_id', proyectoId) : Promise.resolve({ data: [], error: null }),
      proyectoId ? supabase.from('b2b_puntos_muestreo').select('equipo_id, componente, fluido_codigo, activo').eq('proyecto_id', proyectoId) : Promise.resolve({ data: [], error: null }),
    ])
    return {
      limites: ok(l) as Fila[],
      sugeridos: ok(s) as Fila[],
      parametros: ok(p) as Parametro[],
      fluidos: ok(fl) as Fluido[],
      equipos: ok(eq) as Pick<Equipo, 'id' | 'tipo'>[],
      puntos: ok(pt) as Pick<PuntoMuestreo, 'equipo_id' | 'componente' | 'fluido_codigo' | 'activo'>[],
    }
  }, [proyectoId])
  const [f, setF] = useState(vacio())
  const [err, setErr] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [abierta, setAbierta] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')

  if (cargando) return <Cargando />
  if (!datos) return <ErrorMsg error={error} />
  const orden = (c: string) => datos.parametros.find((p) => p.codigo === c)?.orden ?? 999
  const nombre = (c: string) => datos.parametros.find((p) => p.codigo === c)?.nombre ?? c
  const nombreFluido = (c: string | null | undefined) => (c ? datos.fluidos.find((x) => x.codigo === c)?.nombre ?? c : 'Todos')
  const ordenar = <T extends Limite>(xs: T[]) =>
    [...xs].sort((a, b) => orden(a.parametro_codigo) - orden(b.parametro_codigo) || (a.componente ?? '').localeCompare(b.componente ?? '') || Number(!!a.relativo) - Number(!!b.relativo))
  const n = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))
  const textoClave = (tipo: string | null, comp: string | null, fl: string | null) =>
    `${tipo ? TIPOS_EQUIPO[tipo] ?? tipo : 'Todo equipo'} · ${comp ? etiqueta(COMPONENTES, comp) : 'Todo componente'} · ${fl ? nombreFluido(fl) : 'Todo fluido'}`

  // Combinaciones de los puntos de muestreo activos del cliente
  const combinaciones: Combinacion[] = []
  for (const pt of datos.puntos.filter((x) => x.activo)) {
    const tipo = datos.equipos.find((e) => e.id === pt.equipo_id)?.tipo ?? null
    const clave = claveCombinacion(tipo, pt.componente, pt.fluido_codigo ?? null)
    const c = combinaciones.find((x) => x.clave === clave)
    if (c) c.puntos++
    else combinaciones.push({ clave, tipo, componente: pt.componente, fluido: pt.fluido_codigo ?? null, puntos: 1 })
  }
  const ctxDe = (c: Combinacion) => ({ componente: c.componente, tipoEquipo: c.tipo, fluido: c.fluido })
  // Lo sugerido que todavía no está cubierto por un límite del cliente
  const pendientes = (c: Combinacion) =>
    sugeridosPara(datos.sugeridos, ctxDe(c)).filter((s) => {
      const delGrupo = datos.limites.filter((l) => !!l.relativo === !!s.relativo && (l.precaucion_texto != null || l.critico_texto != null) === (s.precaucion_texto != null || s.critico_texto != null))
      return !limiteAplicable(delGrupo, s.parametro_codigo, { ...ctxDe(c), referencia: s.relativo ? 1 : null })
    })

  const ajustar = (l: Limite, clave?: Combinacion) =>
    setF({
      parametro_codigo: l.parametro_codigo,
      tipo_equipo: clave ? clave.tipo ?? '' : l.tipo_equipo ?? '',
      componente: clave ? clave.componente ?? '' : l.componente ?? '',
      fluido_codigo: clave ? clave.fluido ?? '' : l.fluido_codigo ?? '',
      modo: modoDe(l),
      precaucion_min: l.precaucion_min?.toString() ?? '', precaucion_max: l.precaucion_max?.toString() ?? '',
      critico_min: l.critico_min?.toString() ?? '', critico_max: l.critico_max?.toString() ?? '',
      precaucion_texto: l.precaucion_texto ?? '', critico_texto: l.critico_texto ?? '', notas: '',
    })

  const adoptar = async (c: Combinacion, filas: Limite[]) => {
    setErr(null)
    if (!motivo.trim()) return setErr('Escribe por qué adoptas estos límites (fuente o motivo): queda en la bitácora del cliente.')
    setGuardando(true)
    try {
      const n = ok(await supabase.rpc('b2b_adoptar_limites', {
        p_proyecto: proyectoId, p_tipo_equipo: c.tipo ?? '', p_componente: c.componente ?? '', p_fluido: c.fluido ?? '',
        p_limites: filas.map((l) => ({
          parametro_codigo: l.parametro_codigo, relativo: !!l.relativo,
          precaucion_min: l.precaucion_min, precaucion_max: l.precaucion_max, critico_min: l.critico_min, critico_max: l.critico_max,
          precaucion_texto: l.precaucion_texto ?? null, critico_texto: l.critico_texto ?? null,
        })),
        p_motivo: motivo.trim(),
      })) as number
      setMotivo('')
      setAbierta(null)
      if (!n) setErr('No había nada nuevo que adoptar: el cliente ya tiene esos límites.')
      await recargar()
    } catch (e) {
      setErr(mensajeError(e))
    } finally {
      setGuardando(false)
    }
  }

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
      tipo_equipo: f.tipo_equipo || null,
      componente: f.componente || null,
      fluido_codigo: f.fluido_codigo || null,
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
      // Uno por parámetro, clave y forma de comparar: el nuevo reemplaza al anterior
      const previo = datos.limites.find(
        (l) => l.parametro_codigo === fila.parametro_codigo && l.componente === fila.componente && l.tipo_equipo === fila.tipo_equipo
          && (l.fluido_codigo ?? null) === fila.fluido_codigo && !!l.relativo === fila.relativo,
      )
      if (previo) ok(await supabase.from('b2b_limites').update(fila).eq('id', previo.id))
      else ok(await supabase.from('b2b_limites').insert(fila))
      setF(vacio(f.parametro_codigo, f))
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

  const tabla = <T extends Limite>(filas: T[], acciones: (l: T) => ReactNode, conClave = true) => (
    <div className="tabla-wrap">
      <table>
        <thead><tr><th>Parámetro</th>{conClave && <><th>Equipo</th><th>Componente</th><th>Fluido</th></>}<th>Precaución</th><th>Crítico</th><th>Nota</th><th></th></tr></thead>
        <tbody>
          {ordenar(filas).map((l, i) => (
            <tr key={l.id ?? i}>
              <td>{nombre(l.parametro_codigo)}{l.relativo && <> <Pill tono="acento">% vs. nuevo</Pill></>}</td>
              {conClave && (
                <>
                  <td>{l.tipo_equipo ? TIPOS_EQUIPO[l.tipo_equipo] ?? l.tipo_equipo : 'Todos'}</td>
                  <td>{l.componente ? etiqueta(COMPONENTES, l.componente) : 'Todos'}</td>
                  <td>{nombreFluido(l.fluido_codigo)}</td>
                </>
              )}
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
          ? 'El semáforo automático usa solo los límites de este cliente, por equipo · componente · fluido. Sin límites no hay semáforo automático (el del laboratorio y el del ingeniero siguen). La app sugiere; el team decide qué adopta o ajusta. Cada cambio queda en la bitácora.'
          : 'Límites sugeridos por SAREGO: no se aplican solos. En cada proyecto el team los ve como sugerencia para cada combinación de equipo, componente y fluido, y decide cuáles adopta o ajusta. Son alarmas de referencia; la tendencia de cada equipo pesa más.'}
      </p>
      <ErrorMsg error={error ?? err} />

      {proyectoId && (
        <section className="pila">
          <h3 style={{ margin: 0 }}>Combinaciones de este cliente</h3>
          {!combinaciones.length ? (
            <Vacio>Sin puntos de muestreo. Al crearlos (con su tipo de fluido) aparecen aquí con sus límites sugeridos.</Vacio>
          ) : (
            combinaciones.map((c) => {
              const pend = c.fluido ? pendientes(c) : []
              const tiene = datos.limites.some((l) => limiteAplicable([l], l.parametro_codigo, { ...ctxDe(c), referencia: l.relativo ? 1 : null }))
              return (
                <div key={c.clave} className="tarjeta pila" style={{ padding: 10 }}>
                  <div className="fila-entre">
                    <span><b>{textoClave(c.tipo, c.componente, c.fluido)}</b> <span className="sec chico">({c.puntos} {c.puntos === 1 ? 'punto' : 'puntos'})</span></span>
                    {!c.fluido ? (
                      <Pill tono="ambar">Define el fluido del punto</Pill>
                    ) : !tiene ? (
                      <Pill tono="alerta">Sin límites: no hay semáforo automático</Pill>
                    ) : pend.length ? (
                      <Pill tono="ambar">{pend.length} sugeridos sin adoptar</Pill>
                    ) : (
                      <Pill tono="ok">Con límites</Pill>
                    )}
                  </div>
                  {!c.fluido && <p className="sec chico" style={{ margin: 0 }}>Edita el punto de muestreo y elige su tipo de fluido y grado: los límites dependen de él.</p>}
                  {c.fluido && pend.length > 0 && (
                    <>
                      <button className="chico" onClick={() => setAbierta(abierta === c.clave ? null : c.clave)}>
                        {abierta === c.clave ? 'Ocultar sugeridos' : `Ver los ${pend.length} sugeridos`}
                      </button>
                      {abierta === c.clave && (
                        <div className="pila">
                          {tabla(pend, (l) => puedeEditar && <button className="chico" onClick={() => ajustar(l, c)} title="Ajustar antes de crearlo">Ajustar</button>, false)}
                          {puedeEditar && (
                            <div className="fila">
                              <input style={{ flex: 1, minWidth: 200 }} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Por qué (ej.: revisados con Smart Assistance)" />
                              <button className="primario" disabled={guardando} onClick={() => void adoptar(c, pend)}>Adoptar los {pend.length}</button>
                            </div>
                          )}
                          <p className="sec chico" style={{ margin: 0 }}>"Ajustar" los pasa al formulario de abajo para cambiar los valores antes de crearlos.</p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )
            })
          )}
        </section>
      )}

      <h3 style={{ margin: 0 }}>{proyectoId ? 'Límites de este cliente' : 'Límites sugeridos'}</h3>
      {datos.limites.length ? (
        tabla(datos.limites, (l) => puedeEditar && (
          <span className="fila">
            <button className="chico" onClick={() => ajustar(l)} title="Cambiar">✎</button>
            <button className="chico" onClick={() => void borrar(l.id)} title="Quitar">✕</button>
          </span>
        ))
      ) : (
        <Vacio>{proyectoId ? 'Este cliente todavía no tiene límites: no hay semáforo automático.' : 'Sin límites sugeridos.'}</Vacio>
      )}

      {puedeEditar && (
        <div className="tarjeta pila" style={{ background: 'var(--superficie-2)' }}>
          <b>{proyectoId ? 'Crear o cambiar un límite de este cliente' : 'Límite sugerido'}</b>
          <div className="grid grid-4">
            <Campo etiqueta="Tipo de equipo"><Selector valor={f.tipo_equipo} onCambio={(v) => setF({ ...f, tipo_equipo: v })} opciones={TIPOS_EQUIPO} vacio="Todos" /></Campo>
            <Campo etiqueta="Componente"><Selector valor={f.componente} onCambio={(v) => setF({ ...f, componente: v })} opciones={COMPONENTES} vacio="Todos" /></Campo>
            <Campo etiqueta="Fluido"><Selector valor={f.fluido_codigo} onCambio={(v) => setF({ ...f, fluido_codigo: v })} opciones={Object.fromEntries(datos.fluidos.filter((x) => x.activo).map((x) => [x.codigo, x.nombre]))} vacio="Todos" /></Campo>
            <Campo etiqueta="Parámetro"><Selector valor={f.parametro_codigo} onCambio={(v) => setF({ ...f, parametro_codigo: v, modo: v === 'iso4406' ? 'iso' : f.modo === 'iso' ? 'fijo' : f.modo })} opciones={Object.fromEntries(datos.parametros.map((p) => [p.codigo, p.nombre]))} /></Campo>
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
          {f.modo === 'relativo' && <p className="sec chico" style={{ margin: 0 }}>En % de cambio contra el aceite nuevo: −10 = bajó 10 %. Se compara con la ficha del punto o, si no la tiene, con el valor típico del grado.</p>}
          {iso && <p className="sec chico" style={{ margin: 0 }}>Basta que uno de los tres números llegue al del límite. Usa - si un número no aplica.</p>}
          <Campo etiqueta={proyectoId ? 'Por qué (fuente o motivo)' : 'Nota (fuente)'}>
            <input value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} placeholder={proyectoId ? 'Ej.: lo recomienda Smart Assistance para esta flota' : 'Ej.: Smart Assistance, manual del fabricante'} />
          </Campo>
          <div className="fila">
            <button className="primario" disabled={guardando} onClick={() => void agregar()}>{guardando ? 'Guardando…' : 'Guardar límite'}</button>
            <span className="sec chico">Si ya hay uno con el mismo parámetro, equipo, componente, fluido y forma de comparar, lo reemplaza.</span>
          </div>
        </div>
      )}
    </div>
  )
}
