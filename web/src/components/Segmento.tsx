import { useState } from 'react'
import { supabase, ok } from '../lib/supabase'
import { useSesion } from '../lib/sesion'
import { fecha } from '../lib/formato'
import { Campo, ErrorMsg, Modal, Pill, mensajeError, useCarga } from './ui'

interface Solicitud {
  id: string
  estado: 'pendiente' | 'aprobada' | 'rechazada'
  anterior: string | null
  nuevo: string
  nuevo_nombre: string | null
  motivo: string
  solicitado_por: string | null
  created_at: string
  resuelto_por: string | null
  resuelto_at: string | null
  nota: string | null
}

interface DatosSegmento {
  cliente_erp_id: string
  erp: string | null
  erp_nombre: string | null
  corregido: string | null
  efectivo: string | null
  nombre: string | null
  es_b2b: boolean
  puede_resolver: boolean
  catalogo: { codigo: string; nombre: string; tipo: string }[]
  solicitudes: Solicitud[]
}

const nombreSeg = (codigo: string | null, nombre: string | null) =>
  !codigo ? 'Sin segmento' : nombre ? `${codigo} · ${nombre}` : `${codigo} · formato viejo, sin nombre en el catálogo`

/**
 * Segmento del cliente a la vista y el pedido de cambio (Andrea, 7/dic/2026;
 * migración 0156). Lo aprueba el Administrador; al aprobarse queda como la
 * corrección del CRM y falta cambiarlo en Profit.
 */
export default function SegmentoCliente({ codigo }: { codigo: string }) {
  const { yo } = useSesion()
  const { datos: d, error, recargar } = useCarga(
    async () => ok(await supabase.rpc('b2b_segmento_cliente', { p_codigo: codigo })) as DatosSegmento | null,
    [codigo],
  )
  const [pedir, setPedir] = useState(false)
  const [resolver, setResolver] = useState<{ s: Solicitud; aprobar: boolean } | null>(null)
  const [historial, setHistorial] = useState(false)

  if (error) return <ErrorMsg error={error} />
  if (!d) return null

  const pendiente = d.solicitudes.find((s) => s.estado === 'pendiente') ?? null
  const resueltas = d.solicitudes.filter((s) => s.estado !== 'pendiente')
  const enProfitDistinto = d.corregido && d.corregido !== d.erp
  const puedePedir = yo?.rol !== 'marketing'

  return (
    <div className="tarjeta" style={{ borderLeft: '4px solid var(--acento)' }}>
      <div className="fila-entre" style={{ alignItems: 'flex-start' }}>
        <div className="pila" style={{ gap: 4 }}>
          <div className="sec chico">Segmento del cliente</div>
          <div style={{ fontSize: '1.15rem', fontWeight: 700 }}>{nombreSeg(d.efectivo, d.nombre)}</div>
          <div className="fila">
            {d.es_b2b ? <Pill tono="ok">Cliente B2B</Pill> : <Pill tono="alerta">{d.efectivo === '0601' ? 'Particular' : 'Redistribución'}: lo lleva la retail</Pill>}
            {d.efectivo && d.efectivo.length === 2 && <Pill tono="ambar">Formato viejo: conviene pasarlo a 4 dígitos</Pill>}
          </div>
          {enProfitDistinto && (
            <div className="chico">
              <Pill tono="ambar">Pendiente en Profit</Pill> en el ERP sigue como <b>{nombreSeg(d.erp, d.erp_nombre)}</b>; hay que cambiarlo allá a mano.
            </div>
          )}
        </div>
        {!pendiente && puedePedir && <button onClick={() => setPedir(true)}>Pedir cambio de segmento</button>}
      </div>

      {pendiente && (
        <div className="aviso" style={{ marginTop: 12 }}>
          <b>Cambio por aprobar:</b> {pendiente.anterior ?? '—'} → <b>{nombreSeg(pendiente.nuevo, pendiente.nuevo_nombre)}</b>
          <div className="chico">Lo pidió {pendiente.solicitado_por ?? '—'} el {fecha(pendiente.created_at)}. Motivo: {pendiente.motivo}</div>
          {d.puede_resolver ? (
            <div className="fila" style={{ marginTop: 8 }}>
              <button className="primario" onClick={() => setResolver({ s: pendiente, aprobar: true })}>Aprobar</button>
              <button onClick={() => setResolver({ s: pendiente, aprobar: false })}>Rechazar</button>
            </div>
          ) : (
            <div className="sec chico">Lo aprueba el Administrador de la B2B.</div>
          )}
        </div>
      )}

      {resueltas.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <button className="chico" onClick={() => setHistorial(!historial)}>
            {historial ? 'Ocultar historial' : `Historial de cambios (${resueltas.length})`}
          </button>
          {historial && (
            <ul className="chico" style={{ margin: '8px 0 0 18px', padding: 0 }}>
              {resueltas.map((s) => (
                <li key={s.id}>
                  {fecha(s.resuelto_at)}: {s.estado === 'aprobada' ? 'aprobado' : 'rechazado'} {s.anterior ?? '—'} → {s.nuevo}
                  {' '}(pidió {s.solicitado_por ?? '—'}, resolvió {s.resuelto_por ?? '—'}). {s.motivo}{s.nota ? ` · ${s.nota}` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <PedirCambio codigo={codigo} d={d} abierto={pedir} onCerrar={() => setPedir(false)} onListo={() => { setPedir(false); void recargar() }} />
      {resolver && (
        <Resolver
          s={resolver.s}
          aprobar={resolver.aprobar}
          onCerrar={() => setResolver(null)}
          onListo={() => { setResolver(null); void recargar() }}
        />
      )}
    </div>
  )
}

function PedirCambio({ codigo, d, abierto, onCerrar, onListo }: {
  codigo: string
  d: DatosSegmento
  abierto: boolean
  onCerrar: () => void
  onListo: () => void
}) {
  const [nuevo, setNuevo] = useState('')
  const [motivo, setMotivo] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const opciones = d.catalogo.filter((s) => s.codigo !== d.efectivo)

  const guardar = async () => {
    setError(null)
    if (!nuevo) return setError('Elige el segmento correcto.')
    if (!motivo.trim()) return setError('Escribe por qué cambia.')
    setGuardando(true)
    try {
      ok(await supabase.rpc('b2b_pedir_cambio_segmento', { p_codigo: codigo, p_segmento: nuevo, p_motivo: motivo.trim() }))
      setNuevo('')
      setMotivo('')
      onListo()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal
      abierto={abierto}
      titulo="Pedir cambio de segmento"
      onCerrar={onCerrar}
      pie={<><button onClick={onCerrar}>Cancelar</button><button className="primario" disabled={guardando} onClick={() => void guardar()}>{guardando ? 'Enviando…' : 'Pedir el cambio'}</button></>}
    >
      <p className="chico" style={{ margin: 0 }}>
        Hoy: <b>{nombreSeg(d.efectivo, d.nombre)}</b>. Lo aprueba el Administrador de la B2B; aprobado, queda en el CRM y hay que cambiarlo también en Profit.
      </p>
      <Campo etiqueta="Segmento correcto *">
        <select id="seg-nuevo" value={nuevo} onChange={(e) => setNuevo(e.target.value)}>
          <option value="">Elige…</option>
          {opciones.map((s) => <option key={s.codigo} value={s.codigo}>{s.codigo} · {s.nombre}</option>)}
        </select>
      </Campo>
      {nuevo.startsWith('01') && (
        <div className="aviso alerta chico">Los 01xx (redistribución) y el 0601 (particulares) no son B2B: el cliente sale de la B2B y lo lleva la retail.</div>
      )}
      <Campo etiqueta="Por qué *">
        <textarea id="seg-motivo" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: no revende; compra para su flota de 25 camiones." />
      </Campo>
      <ErrorMsg error={error} />
    </Modal>
  )
}

function Resolver({ s, aprobar, onCerrar, onListo }: { s: Solicitud; aprobar: boolean; onCerrar: () => void; onListo: () => void }) {
  const [nota, setNota] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const guardar = async () => {
    setError(null)
    if (!aprobar && !nota.trim()) return setError('Escribe por qué se rechaza.')
    setGuardando(true)
    try {
      ok(await supabase.rpc('b2b_resolver_cambio_segmento', { p_solicitud: s.id, p_aprobar: aprobar, p_nota: nota.trim() || null }))
      onListo()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal
      abierto
      titulo={aprobar ? 'Aprobar el cambio de segmento' : 'Rechazar el cambio de segmento'}
      onCerrar={onCerrar}
      pie={<><button onClick={onCerrar}>Cancelar</button><button className="primario" disabled={guardando} onClick={() => void guardar()}>{guardando ? 'Guardando…' : aprobar ? 'Aprobar' : 'Rechazar'}</button></>}
    >
      <p className="chico" style={{ margin: 0 }}>
        {s.anterior ?? '—'} → <b>{nombreSeg(s.nuevo, s.nuevo_nombre)}</b>. Motivo: {s.motivo}
      </p>
      {aprobar && <p className="chico sec" style={{ margin: 0 }}>Queda en el CRM y aparece como "Pendiente en Profit" hasta que lo cambien allá.</p>}
      <Campo etiqueta={aprobar ? 'Nota (opcional)' : 'Por qué se rechaza *'}>
        <textarea id="seg-nota" rows={3} value={nota} onChange={(e) => setNota(e.target.value)} />
      </Campo>
      <ErrorMsg error={error} />
    </Modal>
  )
}
