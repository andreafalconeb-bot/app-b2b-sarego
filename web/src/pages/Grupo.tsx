import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase, ok } from '../lib/supabase'
import { useSesion } from '../lib/sesion'
import type { GrupoDetalle, TranqueHistorial } from '../lib/tipos'
import { ESTADOS_COTIZACION } from '../lib/catalogos'
import { codigoProyecto, dinero, fecha } from '../lib/formato'
import { Campo, Cargando, ErrorMsg, Modal, Pill, Selector, Vacio, mensajeError, useCarga } from '../components/ui'
import { textoAcuerdo } from '../components/Grupo'

/** Un grupo económico: acuerdo, empresas con sus números, cartera y cotizaciones de todas. */
export default function GrupoPagina() {
  const { id = '' } = useParams()
  const { etapas } = useSesion()
  const [editar, setEditar] = useState(false)
  const [agregar, setAgregar] = useState(false)
  const [quitar, setQuitar] = useState<{ id: string; nombre: string } | null>(null)
  const { datos: d, error, cargando, recargar } = useCarga(async () => ok(await supabase.rpc('b2b_grupo_detalle', { p_grupo: id })) as GrupoDetalle, [id])
  const { datos: historial } = useCarga(
    async () => ok(await supabase.from('b2b_grupo_tranques').select('*').eq('grupo_id', id).order('desde', { ascending: false }).limit(20)) as TranqueHistorial[],
    [id],
  )

  if (cargando) return <Cargando />
  if (error) return <ErrorMsg error={error} />
  if (!d) return <Vacio>No se encontró el grupo.</Vacio>
  const g = d.grupo
  const t = d.tranque
  const nombreEtapa = (e: string | null) => etapas.find((x) => x.codigo === e)?.nombre ?? e ?? '—'

  return (
    <>
      <div className="titulo-pagina">
        <div>
          <div className="sec chico"><Link to="/grupos">← Grupos económicos</Link></div>
          <h1>{g.nombre}</h1>
          {g.nota && <div className="sec chico">{g.nota}</div>}
        </div>
        <div className="fila">
          {d.puede_administrar && <button onClick={() => setAgregar(true)}>+ Empresa</button>}
          {d.puede_administrar && <button className="primario" onClick={() => setEditar(true)}>Editar acuerdo</button>}
        </div>
      </div>

      {t.trancado ? (
        <div className="aviso alerta" style={{ marginBottom: 12 }}>
          <b>TRANCADO por cartera.</b> No se acepta ninguna cotización de las empresas del grupo hasta que se pongan al día, y Crédito y cobranza debe trancar el despacho en Profit. {t.motivos.join('; ')}.
        </div>
      ) : (
        <div className="aviso" style={{ marginBottom: 12 }}>
          Al día. Se tranca si cualquier empresa pasa {t.dias_gracia} días de mora en un documento
          {t.limite_credito ? ` o si la deuda del grupo pasa ${dinero(t.limite_credito)}` : ''}.
        </div>
      )}

      <div className="grid grid-4" style={{ marginBottom: 12 }}>
        <div className="tarjeta"><div className="sec chico">Compras 12 meses</div><b className="num">{dinero(d.totales.monto_12m)}</b></div>
        <div className="tarjeta"><div className="sec chico">Compras 90 días</div><b className="num">{dinero(d.totales.monto_90d)}</b></div>
        <div className="tarjeta"><div className="sec chico">Cartera del grupo</div><b className="num">{dinero(t.saldo)}</b></div>
        <div className="tarjeta"><div className="sec chico">Vencido</div><b className="num">{dinero(t.vencido)}</b></div>
      </div>

      <section className="tarjeta pila" style={{ marginBottom: 12 }}>
        <h2>Acuerdo del grupo</h2>
        <div>Toda cotización de cualquier empresa del grupo nace con este acuerdo: <b>{textoAcuerdo(g)}</b>.</div>
        {g.condiciones && <div className="sec">{g.condiciones}</div>}
        <div className="sec chico">
          Salirse del acuerdo (otro descuento, plazo o moneda) o dar descuentos por renglón lo aprueba el Administrador.
          {t.limite_credito ? ` Límite de crédito del grupo: ${dinero(t.limite_credito)}.` : ' Sin límite de crédito del grupo.'} Días de gracia: {t.dias_gracia}.
        </div>
      </section>

      <section className="tarjeta tabla-wrap" style={{ marginBottom: 12 }}>
        <h2>Empresas</h2>
        <table>
          <thead>
            <tr><th>Empresa</th><th>Cuenta</th><th className="num">Compras 12 m</th><th className="num">90 días</th><th className="num">Cartera</th><th className="num">Vencido</th><th className="num">Mora</th>{d.puede_administrar && <th></th>}</tr>
          </thead>
          <tbody>
            {d.empresas.map((e) => (
              <tr key={e.miembro_id}>
                <td>
                  {e.proyecto_id ? <Link to={`/proyecto/${e.proyecto_id}?p=cliente`}><b>{e.nombre}</b></Link>
                    : e.codigo ? <Link to={`/erp/${e.codigo}`}><b>{e.nombre}</b></Link> : <b>{e.nombre}</b>}
                  {e.puedo_editar && <> <Pill tono="acento">Tuya</Pill></>}
                  <div className="sec chico mono">{[e.codigo, e.rif].filter(Boolean).join(' · ') || 'Sin código del ERP'}</div>
                </td>
                <td className="chico">
                  {e.proyecto_numero ? <>{codigoProyecto(e.proyecto_numero)} · {e.cliente_activo ? 'Con seguimiento' : nombreEtapa(e.etapa)}<div className="sec">{e.responsable ?? 'Sin responsable'}</div></> : <span className="sec">Sin cuenta en la B2B</span>}
                </td>
                <td className="num">{dinero(e.compras?.monto_12m ?? 0)}</td>
                <td className="num">{dinero(e.compras?.monto_90d ?? 0)}</td>
                <td className="num">{dinero(e.cartera?.saldo ?? 0)}</td>
                <td className="num">{e.cartera?.vencido ? dinero(e.cartera.vencido) : '—'}</td>
                <td className="num">{e.cartera?.max_mora && e.cartera.max_mora > 0 ? <Pill tono={e.cartera.max_mora > t.dias_gracia ? 'critico' : 'alerta'}>{e.cartera.max_mora} d</Pill> : '—'}</td>
                {d.puede_administrar && <td><button className="chico" onClick={() => setQuitar({ id: e.miembro_id, nombre: e.nombre })}>Quitar</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
        {!d.empresas.length && <Vacio>Agrégale empresas con "+ Empresa".</Vacio>}
      </section>

      <section className="tarjeta tabla-wrap">
        <h2>Cotizaciones del grupo</h2>
        {!d.cotizaciones.length ? (
          <Vacio>Ninguna empresa del grupo tiene cotizaciones.</Vacio>
        ) : (
          <table>
            <thead><tr><th>Cotización</th><th>Empresa</th><th>Estado</th><th>Condiciones</th><th className="num">Total</th></tr></thead>
            <tbody>
              {d.cotizaciones.map((c) => (
                <tr key={c.id}>
                  <td><Link to={`/proyecto/${c.proyecto_id}?p=cotizaciones`} className="mono">COT-{String(c.numero).padStart(5, '0')}</Link><div className="sec chico">{fecha(c.created_at)}</div></td>
                  <td>{c.empresa}</td>
                  <td>{ESTADOS_COTIZACION[c.estado] ?? c.estado}</td>
                  <td className="chico">
                    {c.descuento_pct ? `${c.descuento_pct} %` : 'sin desc.'} · {c.plazo_dias ? `${c.plazo_dias} días` : 'contado'} · {c.moneda === 'USD' ? 'divisas' : 'Bs BCV'}
                    {c.fuera_de_acuerdo && <> <Pill tono={c.aprobada ? 'ambar' : 'alerta'}>{c.aprobada ? 'Fuera del acuerdo, aprobada' : 'Fuera del acuerdo'}</Pill></>}
                  </td>
                  <td className="num">{dinero(c.total, c.moneda)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {!!historial?.length && (
        <section className="tarjeta tabla-wrap" style={{ marginTop: 12 }}>
          <h2>Historial de tranques</h2>
          <p className="sec chico">Cada vez que el grupo se tranca o se destranca, el team de las empresas recibe un aviso y queda en su bitácora.</p>
          <table>
            <thead><tr><th>Desde</th><th>Hasta</th><th>Motivo</th><th className="num">Deuda</th></tr></thead>
            <tbody>
              {historial.map((h) => (
                <tr key={h.id}>
                  <td>{fecha(h.desde)}</td>
                  <td>{h.hasta ? fecha(h.hasta) : <Pill tono="alerta">Sigue trancado</Pill>}</td>
                  <td className="chico">{h.motivos.join('; ')}</td>
                  <td className="num">{h.saldo != null ? dinero(h.saldo) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <EditarGrupo abierto={editar} g={d} onCerrar={() => setEditar(false)} onHecho={() => { setEditar(false); void recargar() }} />
      <AgregarEmpresa abierto={agregar} grupoId={g.id} onCerrar={() => setAgregar(false)} onHecho={() => { setAgregar(false); void recargar() }} />
      <QuitarEmpresa e={quitar} onCerrar={() => setQuitar(null)} onHecho={() => { setQuitar(null); void recargar() }} />
    </>
  )
}

/** Crear el grupo o cambiar su acuerdo (solo el Administrador). */
export function EditarGrupo({ abierto, g, onCerrar, onHecho }: { abierto: boolean; g: GrupoDetalle | null; onCerrar: () => void; onHecho: (id: string) => void }) {
  const inicial = () => ({
    nombre: g?.grupo.nombre ?? '', nota: g?.grupo.nota ?? '', descuento: String(g?.grupo.descuento_pct ?? 0),
    plazo: String(g?.grupo.plazo_dias ?? 0), moneda: g?.grupo.moneda ?? 'USD', condiciones: g?.grupo.condiciones ?? '',
    limite: g?.grupo.limite_credito ? String(g.grupo.limite_credito) : '', gracia: String(g?.grupo.dias_gracia ?? 15),
  })
  const [f, setF] = useState(inicial)
  const [previo, setPrevio] = useState<{ abierto: boolean; g: GrupoDetalle | null }>({ abierto, g })
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  if (previo.abierto !== abierto || previo.g !== g) {
    setPrevio({ abierto, g })
    if (abierto) { setF(inicial()); setError(null) }
  }
  const guardar = async () => {
    setError(null)
    setGuardando(true)
    try {
      const id = ok(await supabase.rpc('b2b_guardar_grupo', {
        p_id: g?.grupo.id ?? null, p_nombre: f.nombre, p_nota: f.nota, p_descuento_pct: Number(f.descuento) || 0,
        p_plazo_dias: Number(f.plazo) || 0, p_moneda: f.moneda, p_condiciones: f.condiciones,
        p_limite_credito: f.limite.trim() ? Number(f.limite) : null, p_dias_gracia: f.gracia.trim() ? Number(f.gracia) : 15,
      })) as string
      onHecho(id)
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setGuardando(false)
    }
  }
  return (
    <Modal abierto={abierto} titulo={g ? `Acuerdo de ${g.grupo.nombre}` : 'Nuevo grupo económico'} onCerrar={onCerrar}
      pie={<><button onClick={onCerrar}>Cancelar</button><button className="primario" disabled={guardando} onClick={() => void guardar()}>Guardar</button></>}>
      <Campo etiqueta="Nombre del grupo"><input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Grupo Pérez" /></Campo>
      <Campo etiqueta="Nota (quiénes son, quién decide)"><textarea value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} /></Campo>
      <div className="grid grid-3">
        <Campo etiqueta="Descuento global (%)"><input type="number" min={0} max={100} inputMode="decimal" value={f.descuento} onChange={(e) => setF({ ...f, descuento: e.target.value })} /></Campo>
        <Campo etiqueta="Plazo (días, 0 = contado)"><input type="number" min={0} inputMode="numeric" value={f.plazo} onChange={(e) => setF({ ...f, plazo: e.target.value })} /></Campo>
        <Campo etiqueta="Moneda"><Selector valor={f.moneda} onCambio={(v) => setF({ ...f, moneda: v as 'USD' | 'VES_BCV' })} opciones={{ USD: 'Divisas (US$)', VES_BCV: 'Bs indexado a tasa BCV' }} /></Campo>
      </div>
      <Campo etiqueta="Condiciones (van en cada cotización)"><textarea value={f.condiciones} onChange={(e) => setF({ ...f, condiciones: e.target.value })} placeholder="Entrega en obra, precios de la lista de proyectos…" /></Campo>
      <div className="grid grid-2">
        <Campo etiqueta="Límite de crédito del grupo (US$, vacío = sin límite)"><input type="number" min={0} inputMode="decimal" value={f.limite} onChange={(e) => setF({ ...f, limite: e.target.value })} /></Campo>
        <Campo etiqueta="Días de mora que se toleran"><input type="number" min={0} inputMode="numeric" value={f.gracia} onChange={(e) => setF({ ...f, gracia: e.target.value })} /></Campo>
      </div>
      <p className="sec chico" style={{ margin: 0 }}>El grupo se tranca si cualquier empresa tiene un documento con más días de mora que los tolerados, o si la deuda de todas pasa el límite. Los cambios quedan en la bitácora de cada empresa.</p>
      <ErrorMsg error={error} />
    </Modal>
  )
}

interface Candidata { tipo: 'erp' | 'proyecto'; clave: string; nombre: string; detalle: string }

function AgregarEmpresa({ abierto, grupoId, onCerrar, onHecho }: { abierto: boolean; grupoId: string; onCerrar: () => void; onHecho: () => void }) {
  const [q, setQ] = useState('')
  const [lista, setLista] = useState<Candidata[]>([])
  const [error, setError] = useState<string | null>(null)
  const buscar = async (texto: string) => {
    setQ(texto)
    const t = texto.trim()
    if (t.length < 2) return setLista([])
    const patron = `%${t.replace(/[%_]/g, '')}%`
    const [erp, pr] = await Promise.all([
      supabase.rpc('b2b_clientes_erp').or(`nombre.ilike.${patron},codigo.ilike.${patron},rif.ilike.${patron}`).limit(12),
      supabase.from('b2b_proyectos_resumen').select('id, codigo, razon_social, nombre_comercial, codigo_erp').is('codigo_erp', null).ilike('razon_social', patron).limit(8),
    ])
    const a = ((erp.data ?? []) as { codigo: string; nombre: string; segmento_nombre: string; ciudad: string | null }[])
      .map((x) => ({ tipo: 'erp' as const, clave: x.codigo, nombre: x.nombre, detalle: `ERP ${x.codigo} · ${x.segmento_nombre}${x.ciudad ? ' · ' + x.ciudad : ''}` }))
    const b = ((pr.data ?? []) as { id: string; codigo: string; razon_social: string; nombre_comercial: string | null }[])
      .map((x) => ({ tipo: 'proyecto' as const, clave: x.id, nombre: x.nombre_comercial || x.razon_social, detalle: `${x.codigo} · todavía sin código del ERP` }))
    setLista([...a, ...b])
  }
  const agregar = async (c: Candidata) => {
    setError(null)
    try {
      ok(await supabase.rpc('b2b_grupo_agregar', { p_grupo: grupoId, p_codigo_erp: c.tipo === 'erp' ? c.clave : null, p_proyecto: c.tipo === 'proyecto' ? c.clave : null }))
      setQ('')
      setLista([])
      onHecho()
    } catch (e) {
      setError(mensajeError(e))
    }
  }
  return (
    <Modal abierto={abierto} titulo="Agregar empresa al grupo" onCerrar={onCerrar} pie={<button onClick={onCerrar}>Cerrar</button>}>
      <Campo etiqueta="Buscar por nombre, código del ERP o RIF"><input value={q} onChange={(e) => void buscar(e.target.value)} autoFocus /></Campo>
      <p className="sec chico" style={{ margin: 0 }}>Clientes B2B del ERP y prospectos que todavía no tienen código. Cada empresa sigue facturando a su nombre y con su team.</p>
      <ErrorMsg error={error} />
      {lista.map((c) => (
        <div key={c.tipo + c.clave} className="fila-entre">
          <span><b>{c.nombre}</b><div className="sec chico">{c.detalle}</div></span>
          <button className="chico" onClick={() => void agregar(c)}>Agregar</button>
        </div>
      ))}
    </Modal>
  )
}

function QuitarEmpresa({ e, onCerrar, onHecho }: { e: { id: string; nombre: string } | null; onCerrar: () => void; onHecho: () => void }) {
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const quitar = async () => {
    setError(null)
    try {
      ok(await supabase.rpc('b2b_grupo_quitar', { p_miembro: e!.id, p_motivo: motivo }))
      setMotivo('')
      onHecho()
    } catch (err) {
      setError(mensajeError(err))
    }
  }
  return (
    <Modal abierto={e !== null} titulo={`Sacar a ${e?.nombre ?? ''} del grupo`} onCerrar={onCerrar}
      pie={<><button onClick={onCerrar}>Cancelar</button><button className="peligro" onClick={() => void quitar()}>Sacar del grupo</button></>}>
      <Campo etiqueta="Motivo"><textarea value={motivo} onChange={(x) => setMotivo(x.target.value)} placeholder="Se vendió, no es del mismo dueño…" /></Campo>
      <p className="sec chico" style={{ margin: 0 }}>Queda en la bitácora de todas las empresas del grupo. Su team deja de ver las demás.</p>
      <ErrorMsg error={error} />
    </Modal>
  )
}
