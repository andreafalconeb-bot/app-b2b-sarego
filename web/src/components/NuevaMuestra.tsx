// "Nueva muestra" desde el menú Muestras (Andrea, 13/dic/2026): en orden
// cliente → equipo → componente (con su lubricante) → botella → muestra.
// Si falta el equipo o el componente se crea ahí mismo.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, ok } from '../lib/supabase'
import { ejecutar } from '../lib/offline'
import type { Equipo, Fluido, PuntoMuestreo } from '../lib/tipos'
import { COMPONENTES, TIPOS_EQUIPO, etiqueta } from '../lib/catalogos'
import { hoyISO } from '../lib/formato'
import type { EstadoBotella } from '../lib/botella'
import { CampoBotella } from './CampoBotella'
import { EditarEquipo, EditarPunto } from './proyecto/EquiposMuestras'
import { Campo, ErrorMsg, Modal, Pill, mensajeError } from './ui'

interface Proy {
  id: string
  razon_social: string
  nombre_comercial: string | null
  cliente_activo_at: string | null
}

const nombreEquipo = (e: Equipo) => [e.codigo_cliente, etiqueta(TIPOS_EQUIPO, e.tipo), e.marca, e.modelo, e.placa_serial].filter(Boolean).join(' · ')

export function NuevaMuestra({ onCerrar }: { onCerrar: () => void }) {
  const navegar = useNavigate()
  const [q, setQ] = useState('')
  const [proyectos, setProyectos] = useState<Proy[]>([])
  const [proy, setProy] = useState<Proy | null>(null)
  const [equipos, setEquipos] = useState<Equipo[]>([])
  const [equipoId, setEquipoId] = useState('')
  const [puntos, setPuntos] = useState<PuntoMuestreo[]>([])
  const [puntoId, setPuntoId] = useState('')
  const [fluidos, setFluidos] = useState<Fluido[]>([])
  const [equipoEd, setEquipoEd] = useState<Partial<Equipo> | null>(null)
  const [puntoEd, setPuntoEd] = useState<Partial<PuntoMuestreo> | null>(null)
  const [bot, setBot] = useState<EstadoBotella | null>(null)
  const [f, setF] = useState({ fecha: hoyISO(), horas: '', km: '', horasAceite: '', kmAceite: '', notas: '' })
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    void supabase.from('b2b_fluidos').select('*').eq('activo', true).order('orden').then(({ data }) => setFluidos((data as Fluido[]) ?? []))
  }, [])

  // Clientes: prospectos y con seguimiento que la persona ve
  useEffect(() => {
    if (proy) return
    const t = q.trim().replace(/[,()%*\\]/g, ' ').trim()
    const reloj = window.setTimeout(() => {
      let c = supabase.from('b2b_proyectos').select('id, razon_social, nombre_comercial, cliente_activo_at').order('razon_social').limit(20)
      if (t) c = c.or(`razon_social.ilike.%${t}%,nombre_comercial.ilike.%${t}%`)
      void c.then(({ data }) => setProyectos((data as Proy[]) ?? []))
    }, 250)
    return () => window.clearTimeout(reloj)
  }, [q, proy])

  const cargarEquipos = async (p: Proy) => {
    const r = ok(await supabase.from('b2b_equipos').select('*').eq('proyecto_id', p.id).eq('activo', true).order('codigo_cliente')) as Equipo[]
    setEquipos(r)
    return r
  }
  const cargarPuntos = async (id: string) => {
    const r = ok(await supabase.from('b2b_puntos_muestreo').select('*').eq('equipo_id', id).eq('activo', true).order('componente')) as PuntoMuestreo[]
    setPuntos(r)
    return r
  }
  useEffect(() => {
    setEquipos([]); setEquipoId(''); setPuntos([]); setPuntoId('')
    if (proy) void cargarEquipos(proy).then((r) => r.length === 1 && setEquipoId(r[0].id))
  }, [proy])
  useEffect(() => {
    setPuntos([]); setPuntoId('')
    if (equipoId) void cargarPuntos(equipoId).then((r) => r.length === 1 && setPuntoId(r[0].id))
  }, [equipoId])

  const equipo = equipos.find((e) => e.id === equipoId) ?? null
  const punto = puntos.find((p) => p.id === puntoId) ?? null
  const fluido = fluidos.find((x) => x.codigo === punto?.fluido_codigo)
  const n = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v.replace(',', '.'))) ? null : Number(v.replace(',', '.')))

  const registrar = async () => {
    if (!punto) return setError('Elige el equipo y el componente.')
    if (!bot?.valor || !bot.listo || !bot.via) return setError(bot?.problema ?? 'Escribe el número de la botella.')
    setError(null)
    setEnviando(true)
    try {
      const r = ok(
        await supabase.rpc('b2b_registrar_botella', {
          p_punto: punto.id,
          p_botella: bot.valor,
          p_fecha: f.fecha || null,
          p_horas_equipo: n(f.horas),
          p_km_equipo: n(f.km),
          p_horas_aceite: n(f.horasAceite),
          p_km_aceite: n(f.kmAceite),
          p_notas: f.notas.trim() || null,
          p_verificacion: bot.via,
        }),
      ) as { muestra_id: string; numero: number }
      onCerrar()
      navegar('/muestra/' + r.muestra_id)
    } catch (e) {
      setError(navigator.onLine ? mensajeError(e) : 'Registrar la muestra necesita señal.')
    } finally {
      setEnviando(false)
    }
  }

  const programar = async () => {
    if (!punto) return setError('Elige el equipo y el componente.')
    setError(null)
    setEnviando(true)
    try {
      const id = crypto.randomUUID()
      const r = await ejecutar({ tipo: 'insert', tabla: 'b2b_muestras', fila: { id, punto_id: punto.id, fecha_programada: hoyISO(), lubricante: punto.lubricante_actual } }, 'Muestra programada')
      onCerrar()
      if (!r.encolada) navegar('/muestra/' + id)
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal
      abierto
      titulo="Nueva muestra"
      onCerrar={onCerrar}
      pie={
        <>
          <button onClick={onCerrar}>Cancelar</button>
          <button disabled={!punto || enviando} onClick={() => void programar()} title="Queda en Por tomar; la botella se registra al tomarla">Solo programar</button>
          <button className="primario" disabled={!punto || enviando} onClick={() => void registrar()}>{enviando ? 'Guardando…' : 'Registrar muestra'}</button>
        </>
      }
    >
      <div className="pila">
        {/* 1. Cliente */}
        <Campo etiqueta="1. Cliente">
          {proy ? (
            <div className="fila">
              <b>{proy.nombre_comercial || proy.razon_social}</b>
              <Pill tono={proy.cliente_activo_at ? 'ok' : undefined}>{proy.cliente_activo_at ? 'Con seguimiento' : 'Prospecto'}</Pill>
              <button className="chico" onClick={() => setProy(null)}>Cambiar</button>
            </div>
          ) : (
            <div className="pila" style={{ gap: 4 }}>
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca el prospecto o cliente por nombre" />
              <div className="pila" style={{ gap: 2, maxHeight: 220, overflowY: 'auto' }}>
                {proyectos.map((p) => (
                  <button key={p.id} className="chico" style={{ justifyContent: 'space-between', display: 'flex' }} onClick={() => setProy(p)}>
                    <span>{p.nombre_comercial || p.razon_social}</span>
                    <span className="sec">{p.cliente_activo_at ? 'Con seguimiento' : 'Prospecto'}</span>
                  </button>
                ))}
                {proyectos.length === 0 && <span className="sec chico">Nada coincide. Un cliente del ERP primero se pasa a Cliente con seguimiento.</span>}
              </div>
            </div>
          )}
        </Campo>

        {/* 2. Equipo */}
        {proy && (
          <Campo etiqueta="2. Equipo (activo)">
            <div className="fila">
              <select value={equipoId} onChange={(e) => setEquipoId(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
                <option value="">{equipos.length ? 'Elige el equipo…' : 'Este cliente no tiene equipos todavía'}</option>
                {equipos.map((e) => <option key={e.id} value={e.id}>{nombreEquipo(e)}</option>)}
              </select>
              <button className="chico" onClick={() => setEquipoEd({ tipo: 'camion', activo: true })}>+ Equipo nuevo</button>
            </div>
          </Campo>
        )}

        {/* 3. Componente y lubricante */}
        {equipo && (
          <Campo etiqueta="3. Componente y lubricante">
            <div className="fila">
              <select value={puntoId} onChange={(e) => setPuntoId(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
                <option value="">{puntos.length ? 'Elige el componente…' : 'Este equipo no tiene componentes todavía'}</option>
                {puntos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {etiqueta(COMPONENTES, p.componente)}{p.descripcion ? ` (${p.descripcion})` : ''}{p.lubricante_actual ? ' · ' + p.lubricante_actual : ''}
                  </option>
                ))}
              </select>
              <button className="chico" onClick={() => setPuntoEd({ equipo_id: equipo.id, componente: 'motor', activo: true })}>+ Componente nuevo</button>
            </div>
            {punto && (
              <div className="chico" style={{ marginTop: 4 }}>
                Lubricante: <b>{punto.lubricante_actual || 'sin anotar'}</b>
                {punto.producto_codigo ? <> <Pill tono="ok">SAREGO</Pill></> : punto.lubricante_actual ? <span className="sec"> (otro proveedor)</span> : null}
                {' · '}Fluido: <b>{fluido?.nombre ?? 'sin elegir'}</b>{' '}
                <button className="chico" onClick={() => setPuntoEd(punto)}>Corregir</button>
                {(!punto.lubricante_actual || !punto.fluido_codigo) && (
                  <div className="sec">Sin lubricante o tipo de fluido, el laboratorio y el semáforo quedan cojos: corrígelo antes de enviar la muestra.</div>
                )}
              </div>
            )}
          </Campo>
        )}

        {/* 4. Botella y toma */}
        {punto && (
          <>
            <CampoBotella etiqueta="4. Nº de botella del laboratorio" onCambio={setBot} />
            <div className="grid grid-2">
              <Campo etiqueta="Fecha de la toma"><input type="date" max={hoyISO()} value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></Campo>
              <Campo etiqueta="Horas del equipo"><input inputMode="decimal" value={f.horas} placeholder={equipo?.horometro ? `último ${equipo.horometro}` : ''} onChange={(e) => setF({ ...f, horas: e.target.value })} /></Campo>
              <Campo etiqueta="Km del equipo"><input inputMode="decimal" value={f.km} placeholder={equipo?.odometro ? `último ${equipo.odometro}` : ''} onChange={(e) => setF({ ...f, km: e.target.value })} /></Campo>
              <Campo etiqueta="Horas del aceite"><input inputMode="decimal" value={f.horasAceite} onChange={(e) => setF({ ...f, horasAceite: e.target.value })} /></Campo>
              <Campo etiqueta="Km del aceite"><input inputMode="decimal" value={f.kmAceite} onChange={(e) => setF({ ...f, kmAceite: e.target.value })} /></Campo>
            </div>
            <Campo etiqueta="Observaciones"><textarea value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} /></Campo>
            <span className="sec chico">
              "Registrar muestra" la deja tomada, con su botella. "Solo programar" la deja en Por tomar, sin botella todavía. Las horas o km del aceite son clave para leer la tendencia.
            </span>
          </>
        )}
        <ErrorMsg error={error} />
      </div>

      {proy && (
        <EditarEquipo
          equipo={equipoEd}
          proyectoId={proy.id}
          onCerrar={() => setEquipoEd(null)}
          onHecho={async () => { await cargarEquipos(proy) }}
          onCreado={(id) => setEquipoId(id)}
        />
      )}
      <EditarPunto
        punto={puntoEd}
        onCerrar={() => setPuntoEd(null)}
        onHecho={async () => { if (equipoId) await cargarPuntos(equipoId) }}
        onCreado={(id) => setPuntoId(id)}
      />
    </Modal>
  )
}
