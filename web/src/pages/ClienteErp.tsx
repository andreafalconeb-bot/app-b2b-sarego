import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase, ok } from '../lib/supabase'
import { usePermisos, useSesion } from '../lib/sesion'
import type { Radiografia } from '../lib/tipos'
import { ROLES_DE_CUENTA } from '../lib/tipos'
import { ROLES, SUCURSALES } from '../lib/catalogos'
import { codigoProyecto } from '../lib/formato'
import { RadiografiaVista, useRadiografia } from '../components/Radiografia'
import { Cargando, Campo, ErrorMsg, Modal, Selector, Vacio, mensajeError } from '../components/ui'

/** Radiografía de un cliente B2B del ERP y apertura de su proyecto. */
export default function ClienteErp() {
  const { codigo = '' } = useParams()
  const p = usePermisos()
  const { etapas } = useSesion()
  const [abrir, setAbrir] = useState(false)
  const { datos: r, error, cargando } = useRadiografia(codigo)

  if (cargando) return <Cargando />
  if (error) return <ErrorMsg error={error} />
  if (!r) return <Vacio>No se encontró el cliente {codigo} en el ERP.</Vacio>

  const pr = r.proyecto
  const nombreEtapa = etapas.find((e) => e.codigo === pr?.etapa)?.nombre ?? pr?.etapa

  return (
    <>
      <div className="titulo-pagina">
        <div>
          <div className="sec chico"><Link to="/erp">← Clientes B2B del ERP</Link></div>
          <h1>{r.ficha.nombre}</h1>
          <div className="sec chico">
            <span className="mono">{r.ficha.codigo}</span> · Radiografía con lo que tiene el ERP
          </div>
        </div>
        <div>
          {pr ? (
            <Link className="boton primario" to={`/proyecto/${pr.id}?p=cliente`}>
              {pr.cliente_activo ? 'Ver su seguimiento' : 'Ver su cuenta'} {codigoProyecto(pr.numero)} · {nombreEtapa}
            </Link>
          ) : p.gestion && r.ficha.es_b2b ? (
            <button className="primario" onClick={() => setAbrir(true)}>Pasar a Cliente con seguimiento</button>
          ) : null}
        </div>
      </div>
      {pr && (
        <div className="aviso" style={{ marginBottom: 12 }}>
          Ya está en seguimiento como {codigoProyecto(pr.numero)}{pr.responsable ? `, responsable ${pr.responsable}` : ''}. Todo lo que se haga con este cliente va en su bitácora.
        </div>
      )}
      {!pr && !p.gestion && (
        <div className="aviso" style={{ marginBottom: 12 }}>Todavía no está en seguimiento. Lo pasa el Administrador o el Prospectador cuando se decide trabajarlo.</div>
      )}
      <RadiografiaVista r={r} />
      <AbrirProyecto r={r} abierto={abrir} onCerrar={() => setAbrir(false)} />
    </>
  )
}

function sucursalSugerida(r: Radiografia) {
  const ciudad = (r.ficha.ciudad ?? '').toUpperCase()
  if (/BOLIVAR|ORDAZ|GUAYANA|UPATA|EL CALLAO|TUMEREMO/.test(ciudad)) return '03'
  const s = r.ficha.vendedor_erp?.sucursal
  return s === '01' || s === '02' ? s : '01'
}

function AbrirProyecto({ r, abierto, onCerrar }: { r: Radiografia; abierto: boolean; onCerrar: () => void }) {
  const { usuarios } = useSesion()
  const nav = useNavigate()
  const [responsable, setResponsable] = useState('')
  const [sucursal, setSucursal] = useState(() => sucursalSugerida(r))
  const [nota, setNota] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ id: string; texto: string } | null>(null)
  const candidatos = usuarios.filter((u) => u.activo && ROLES_DE_CUENTA.includes(u.rol))

  const guardar = async () => {
    setError(null)
    if (!responsable) return setError('Elige quién es el responsable de la cuenta.')
    if (!nota.trim()) return setError('Escribe por qué pasa a seguimiento: lo que se habló y qué se busca.')
    setGuardando(true)
    try {
      const x = ok(
        await supabase.rpc('b2b_abrir_proyecto_erp', { p_codigo: r.ficha.codigo, p_responsable: responsable, p_sucursal: sucursal, p_nota: nota.trim() }),
      ) as { proyecto_id: string; numero: number; flota_error: string | null }
      if (x.flota_error) {
        setAviso({ id: x.proyecto_id, texto: `Quedó en seguimiento como ${codigoProyecto(x.numero)}, pero no se pudo crear su empresa en Flota: ${x.flota_error} Puedes repetirlo desde Equipos y muestras.` })
      } else {
        nav(`/proyecto/${x.proyecto_id}?p=cliente`)
      }
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal
      abierto={abierto}
      titulo={`Cliente con seguimiento: ${r.ficha.nombre}`}
      onCerrar={onCerrar}
      pie={
        aviso ? (
          <button className="primario" onClick={() => nav(`/proyecto/${aviso.id}?p=cliente`)}>Ver su seguimiento</button>
        ) : (
          <>
            <button onClick={onCerrar}>Cancelar</button>
            <button className="primario" disabled={guardando} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Pasar a Cliente con seguimiento'}</button>
          </>
        )
      }
    >
      {aviso ? (
        <div className="aviso alerta">{aviso.texto}</div>
      ) : (
        <>
          <p className="chico" style={{ margin: 0 }}>
            Queda en <b>Clientes con seguimiento</b> (etapa Cuenta ganada), ligado a su ficha del ERP, con agenda de contacto (cada 30 días) y revisión (cada 90), y su empresa en <b>Flota SAREGO</b>. Después puedes sumar al equipo: responsable de neumáticos y personas que siguen la cuenta.
          </p>
          <Campo etiqueta="Responsable de la cuenta *">
            <select id="abrir-resp" value={responsable} onChange={(e) => setResponsable(e.target.value)}>
              <option value="">Elige…</option>
              {candidatos.map((u) => <option key={u.user_id} value={u.user_id}>{u.nombre} · {ROLES[u.rol]}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Sucursal">
            <Selector valor={sucursal} onCambio={setSucursal} opciones={SUCURSALES} />
          </Campo>
          <Campo etiqueta="Por qué pasa a seguimiento (lo que se habló) *">
            <textarea id="abrir-nota" rows={4} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: proyecto conjunto de lubricantes y neumáticos para su flota de Guayana; queremos subir su consumo y ordenar la cartera." />
          </Campo>
          <p className="sec chico" style={{ margin: 0 }}>La nota queda como la primera entrada de la bitácora, a tu nombre.</p>
        </>
      )}
      <ErrorMsg error={error} />
    </Modal>
  )
}
