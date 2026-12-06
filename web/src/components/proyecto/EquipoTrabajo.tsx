import { useState } from 'react'
import { supabase, ok } from '../../lib/supabase'
import { nombreDe, usePermisos, useSesion } from '../../lib/sesion'
import { ROLES_DE_CUENTA, type Asignacion, type LineaEquipo } from '../../lib/tipos'
import { LINEAS_EQUIPO, ROLES, SEGMENTOS, etiqueta } from '../../lib/catalogos'
import { fechaHora } from '../../lib/formato'
import { Campo, Cargando, ErrorMsg, Pill, Vacio, mensajeError, useCarga } from '../ui'
import type { Miembro, PropsPestana } from '../../pages/Proyecto'

interface Sugerencia {
  user_id: string
  nombre: string
  coincide_zona: boolean
  coincide_especialidad: boolean
  relacion_previa: boolean
  proyectos_activos: number
  puntaje: number
}

export default function EquipoTrabajo({ proyecto, recargarProyecto, miembros }: PropsPestana & { miembros: Miembro[] }) {
  const { usuarios, yo } = useSesion()
  const p = usePermisos()
  const [destino, setDestino] = useState('')
  const [motivo, setMotivo] = useState('')
  const [nota, setNota] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [nuevoMiembro, setNuevoMiembro] = useState('')
  const [rolMiembro, setRolMiembro] = useState<'colaborador' | 'seguidor'>('colaborador')

  const esDueno = proyecto.responsable_id === yo?.id
  const esTraspaso = !!proyecto.responsable_id
  const puedeAsignar = p.gestion || (esDueno && esTraspaso)

  const historial = useCarga(
    async () => ok(await supabase.from('b2b_asignaciones').select('*').eq('proyecto_id', proyecto.id).order('created_at', { ascending: false })) as Asignacion[],
    [proyecto.id, proyecto.responsable_id],
  )
  const sugerencias = useCarga(
    async () => (p.gestion ? (ok(await supabase.rpc('b2b_sugerir_ingenieros', { p_proyecto: proyecto.id })) as Sugerencia[]) : []),
    [proyecto.id, p.gestion],
  )

  const asignar = async (aUser: string | null) => {
    setError(null)
    setMsg(null)
    if (esTraspaso && (!motivo.trim() || !nota.trim())) return setError('El traspaso necesita motivo y nota de traspaso: qué se habló, qué falta y con quién.')
    try {
      const r = ok(
        await supabase.rpc('b2b_asignar_proyecto', { p_proyecto: proyecto.id, p_a_user: aUser, p_motivo: motivo || null, p_nota: nota || null }),
      ) as Asignacion
      setMotivo('')
      setNota('')
      setDestino('')
      setMsg(r.estado === 'pendiente' ? 'Pedido de traspaso enviado. Lo aprueba el gerente o la oficina.' : 'Listo.')
      await historial.recargar()
      await recargarProyecto()
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  const resolver = async (a: Asignacion, aprobar: boolean) => {
    try {
      ok(await supabase.rpc('b2b_resolver_traspaso', { p_asignacion: a.id, p_aprobar: aprobar }))
      await historial.recargar()
      await recargarProyecto()
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  const agregarMiembro = async () => {
    if (!nuevoMiembro) return
    try {
      ok(await supabase.from('b2b_proyecto_miembros').upsert({ proyecto_id: proyecto.id, user_id: nuevoMiembro, rol_en_proyecto: rolMiembro }))
      setNuevoMiembro('')
      await recargarProyecto()
    } catch (e) {
      setError(mensajeError(e))
    }
  }
  const quitarMiembro = async (u: string) => {
    try {
      ok(await supabase.from('b2b_proyecto_miembros').delete().eq('proyecto_id', proyecto.id).eq('user_id', u))
      await recargarProyecto()
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  const ingenieros = usuarios.filter((u) => ROLES_DE_CUENTA.includes(u.rol) && u.activo && u.user_id !== proyecto.responsable_id)
  const pendientes = (historial.datos ?? []).filter((a) => a.estado === 'pendiente')
  const candidatos = usuarios.filter((u) => u.activo && u.user_id !== proyecto.responsable_id && !miembros.some((m) => m.user_id === u.user_id))

  return (
    <div className="grid grid-2" style={{ alignItems: 'start' }}>
      <div className="pila">
        <section className="tarjeta pila">
          <h2>Responsable de la cuenta</h2>
          <p className="sec chico" style={{ margin: 0 }}>
            Siempre hay uno: un ingeniero de proyecto, el jefe de ingeniería o un asesor técnico. Lo define la gerencia. Responde por la relación con el cliente, los decisores y la revisión de resultados.
          </p>
          <div className="fila-entre">
            <b>{proyecto.responsable_nombre ?? 'Oficina de prospectación (sin responsable)'}</b>
            {proyecto.responsable_id && p.gestion && (
              <button className="chico" onClick={() => void asignar(null)} disabled={!motivo || !nota} title="Necesita motivo y nota">
                Devolver a la oficina
              </button>
            )}
          </div>

          {pendientes.length > 0 && (
            <div className="aviso alerta pila">
              {pendientes.map((a) => (
                <div key={a.id}>
                  <b>Traspaso pendiente</b> de {nombreDe(usuarios, a.de_user_id)} a {nombreDe(usuarios, a.a_user_id)}: {a.motivo}
                  <div className="chico">Nota: {a.nota_traspaso}</div>
                  {p.gestion && (
                    <div className="fila" style={{ marginTop: 6 }}>
                      <button className="chico primario" onClick={() => void resolver(a, true)}>Aprobar</button>
                      <button className="chico" onClick={() => void resolver(a, false)}>Rechazar</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {puedeAsignar ? (
            <>
              <h3>{esTraspaso ? (p.gestion ? 'Traspasar la cuenta' : 'Pedir traspaso de la cuenta') : 'Asignar el responsable'}</h3>
              {p.gestion && !sugerencias.cargando && (sugerencias.datos ?? []).length > 0 && (
                <div className="pila chico">
                  <span className="sec">Sugeridos (zona, especialidad en {etiqueta(SEGMENTOS, proyecto.segmento)}, relación previa y carga). Tú decides:</span>
                  {(sugerencias.datos ?? []).slice(0, 4).map((s) => (
                    <label key={s.user_id} className="check">
                      <input type="radio" name="destino" checked={destino === s.user_id} onChange={() => setDestino(s.user_id)} />
                      <span>
                        <b>{s.nombre}</b> · {s.proyectos_activos} activos{' '}
                        {s.coincide_zona && <Pill tono="ok">Zona</Pill>} {s.coincide_especialidad && <Pill tono="ok">Especialidad</Pill>}{' '}
                        {s.relacion_previa && <Pill tono="acento">Ya lo conoce</Pill>}
                      </span>
                    </label>
                  ))}
                </div>
              )}
              <Campo etiqueta="Responsable">
                <select id="as-destino" value={destino} onChange={(e) => setDestino(e.target.value)}>
                  <option value="">Elegir…</option>
                  {ingenieros.map((u) => (
                    <option key={u.user_id} value={u.user_id}>{u.nombre} · {ROLES[u.rol]}</option>
                  ))}
                </select>
              </Campo>
              <Campo etiqueta={esTraspaso ? 'Motivo *' : 'Motivo (opcional)'}>
                <input id="as-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Cambio de zona, especialidad, carga…" />
              </Campo>
              <Campo etiqueta={esTraspaso ? 'Nota de traspaso *' : 'Nota para el responsable'}>
                <textarea id="as-nota" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Qué se habló, con quién, qué está pendiente y la próxima fecha acordada." />
              </Campo>
              <ErrorMsg error={error} />
              {msg && <div className="aviso ok">{msg}</div>}
              <div>
                <button className="primario" disabled={!destino} onClick={() => void asignar(destino)}>
                  {esTraspaso ? (p.gestion ? 'Traspasar' : 'Pedir traspaso') : 'Asignar'}
                </button>
              </div>
            </>
          ) : (
            <p className="sec chico">Solo el gerente, la oficina o el responsable de la cuenta pueden cambiar el responsable.</p>
          )}
        </section>

        <ResponsablesLinea proyecto={proyecto} recargarProyecto={recargarProyecto} />

        <section className="tarjeta pila">
          <h2>Compartido con</h2>
          <p className="sec chico" style={{ margin: 0 }}>
            Cada persona ve sus cuentas y las de sus líneas. Para que alguien más trabaje aquí, agrégalo como colaborador (edita) o seguidor (lee y comenta). El gerente, la oficina y el ingeniero en jefe ven todas las cuentas.
          </p>
          {miembros.length === 0 ? (
            <span className="sec chico">Nadie más.</span>
          ) : (
            miembros.map((m) => (
              <div key={m.user_id} className="fila-entre">
                <span>
                  {nombreDe(usuarios, m.user_id)} <Pill>{m.rol_en_proyecto}</Pill>
                </span>
                {p.gestion && <button className="chico" onClick={() => void quitarMiembro(m.user_id)}>Quitar</button>}
              </div>
            ))
          )}
          {p.gestion && (
            <div className="fila">
              <select id="m-nuevo" value={nuevoMiembro} onChange={(e) => setNuevoMiembro(e.target.value)} style={{ flex: 2, minWidth: 160 }}>
                <option value="">Agregar persona…</option>
                {candidatos.map((u) => (
                  <option key={u.user_id} value={u.user_id}>{u.nombre}</option>
                ))}
              </select>
              <select id="m-rol" value={rolMiembro} onChange={(e) => setRolMiembro(e.target.value as 'colaborador' | 'seguidor')} style={{ flex: 1, minWidth: 120 }}>
                <option value="colaborador">Colaborador</option>
                <option value="seguidor">Seguidor</option>
              </select>
              <button onClick={() => void agregarMiembro()} disabled={!nuevoMiembro}>Compartir</button>
            </div>
          )}
        </section>
      </div>

      <section className="tarjeta">
        <h2 style={{ marginBottom: 8 }}>Historial de asignaciones</h2>
        {historial.cargando ? (
          <Cargando />
        ) : (historial.datos ?? []).length === 0 ? (
          <Vacio>Todavía no se asignó.</Vacio>
        ) : (
          <ul className="linea">
            {(historial.datos ?? []).map((a) => (
              <li key={a.id}>
                <span className="ico">→</span>
                <div className="min0">
                  <div className="fila-entre">
                    <b>
                      {a.tipo === 'asignacion' ? 'Asignado' : a.tipo === 'traspaso' ? 'Traspaso' : 'Devuelto a la oficina'}
                      {a.a_user_id && ' a ' + nombreDe(usuarios, a.a_user_id)}
                    </b>
                    <Pill tono={a.estado === 'aplicada' ? 'ok' : a.estado === 'pendiente' ? 'alerta' : undefined}>{a.estado}</Pill>
                  </div>
                  <div className="sec chico">
                    {fechaHora(a.created_at)} · pedido por {nombreDe(usuarios, a.solicitado_por)}
                    {a.de_user_id && ' · antes: ' + nombreDe(usuarios, a.de_user_id)}
                  </div>
                  {a.motivo && <p className="chico">Motivo: {a.motivo}</p>}
                  {a.nota_traspaso && <p className="chico">Nota: {a.nota_traspaso}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

/**
 * Responsables por línea (Andrea, 30/nov/2026; migración 0146).
 * Lubricantes y grasas van juntos; neumáticos puede tener un experto. Sin
 * responsable propio, la línea la lleva el responsable de la cuenta. Lo
 * define la gestión; cambiar a quien ya la llevaba pide motivo y nota.
 */
function ResponsablesLinea({ proyecto, recargarProyecto }: Pick<PropsPestana, 'proyecto' | 'recargarProyecto'>) {
  const { usuarios } = useSesion()
  const p = usePermisos()
  const [editando, setEditando] = useState<LineaEquipo | null>(null)
  const [destino, setDestino] = useState('')
  const [motivo, setMotivo] = useState('')
  const [nota, setNota] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  const actual = (l: LineaEquipo) => proyecto.responsables_linea?.find((r) => r.linea === l) ?? null
  const personas = usuarios.filter((u) => ROLES_DE_CUENTA.includes(u.rol) && u.activo)
  const yaLaLleva = editando ? !!actual(editando) : false

  const abrir = (l: LineaEquipo) => {
    setEditando(l)
    setDestino(actual(l)?.user_id ?? '')
    setMotivo('')
    setNota('')
    setError(null)
  }

  const guardar = async () => {
    if (!editando) return
    const nuevo = destino || null
    if (yaLaLleva && (!motivo.trim() || !nota.trim())) return setError('Cambiar a quien ya lleva la línea necesita motivo y nota de traspaso.')
    setGuardando(true)
    setError(null)
    try {
      ok(await supabase.rpc('b2b_asignar_linea', { p_proyecto: proyecto.id, p_linea: editando, p_user: nuevo, p_motivo: motivo || null, p_nota: nota || null }))
      setEditando(null)
      await recargarProyecto()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section className="tarjeta pila">
      <h2>Responsables por línea</h2>
      <p className="sec chico" style={{ margin: 0 }}>
        Si una línea no tiene responsable propio, la lleva el responsable de la cuenta. Cada responsable de línea ve y edita la cuenta, tiene su propio contacto en la agenda y queda asignado a la empresa en Flota SAREGO.
      </p>
      {(Object.keys(LINEAS_EQUIPO) as LineaEquipo[]).map((l) => {
        const r = actual(l)
        return (
          <div key={l} className="pila" style={{ gap: 6 }}>
            <div className="fila-entre">
              <span>
                <b>{LINEAS_EQUIPO[l]}:</b>{' '}
                {r ? <>{r.nombre ?? nombreDe(usuarios, r.user_id)} <span className="sec chico">· desde {fechaHora(r.desde)}</span></> : (
                  <span className="sec">{proyecto.responsable_nombre ? `la lleva ${proyecto.responsable_nombre} (responsable de la cuenta)` : 'sin responsable de cuenta todavía'}</span>
                )}
              </span>
              {p.gestion && proyecto.responsable_id && editando !== l && (
                <button className="chico" onClick={() => abrir(l)}>{r ? 'Cambiar' : 'Asignar experto'}</button>
              )}
            </div>
            {editando === l && (
              <div className="pila" style={{ gap: 6 }}>
                <Campo etiqueta="Responsable de la línea">
                  <select id={'linea-' + l} value={destino} onChange={(e) => setDestino(e.target.value)}>
                    <option value="">La lleva el responsable de la cuenta</option>
                    {personas.filter((u) => u.user_id !== proyecto.responsable_id).map((u) => (
                      <option key={u.user_id} value={u.user_id}>{u.nombre} · {ROLES[u.rol]}</option>
                    ))}
                  </select>
                </Campo>
                {yaLaLleva && (
                  <>
                    <Campo etiqueta="Motivo *"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Cambio de zona, especialidad, carga…" /></Campo>
                    <Campo etiqueta="Nota de traspaso *"><textarea value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Qué se habló, con quién, qué está pendiente." /></Campo>
                  </>
                )}
                <ErrorMsg error={error} />
                <div className="fila">
                  <button onClick={() => setEditando(null)}>Cancelar</button>
                  <button className="primario" disabled={guardando || (destino || null) === (r?.user_id ?? null)} onClick={() => void guardar()}>
                    {guardando ? 'Guardando…' : 'Guardar'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      })}
      {!proyecto.responsable_id && <span className="sec chico">Primero asigna el responsable de la cuenta.</span>}
    </section>
  )
}
