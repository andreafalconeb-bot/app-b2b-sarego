import { mensajeErrorSA } from '../../lib/excelLab'
import { useState } from 'react'
import { SelectorLubricante } from '../SelectorLubricante'
import { sugerirFluido } from '../../lib/lubricante'
import { SA_TIPO_COMPONENTE, SA_TIPO_EQUIPO, marcaSA, modeloSA, obligatoriosSA, sugerirTipoSA } from '../../lib/catalogoSA'
import { useCatalogoSA } from '../useCatalogoSA'
import { estadoRevision, nombreCatalogo, type DatosLubricante } from '../../lib/fichaLubricante'
import { notaProxima, proximaAproximada, textoFrecuencia } from '../../lib/muestreo'
import { CampoBotella } from '../CampoBotella'
import type { EstadoBotella } from '../../lib/botella'
import { Link } from 'react-router-dom'
import { supabase, ok } from '../../lib/supabase'
import { ejecutar, leerConCache } from '../../lib/offline'
import type { Equipo, Fluido, Muestra, PuntoMuestreo } from '../../lib/tipos'
import { COMPONENTES, GRUPOS_EQUIPO, NOMBRE_ESTADO_MUESTRA, TIPOS_EQUIPO, etiqueta } from '../../lib/catalogos'
import { codigoMuestra, fecha, hoyISO, numero } from '../../lib/formato'
import { imprimirEtiquetas } from '../../lib/qr'
import { AvisoCache, Campo, Cargando, ErrorMsg, Info, Modal, Pill, PillSemaforo, Selector, Vacio, mensajeError, useCarga } from '../ui'
import type { PropsPestana } from '../../pages/Proyecto'
import ExportarFlota from './ExportarFlota'
import LimitesSemaforo from '../LimitesSemaforo'
import { useSesion } from '../../lib/sesion'

export default function EquiposMuestras({ proyecto, puedeEditar }: PropsPestana) {
  const { yo } = useSesion()
  const [equipoEdit, setEquipoEdit] = useState<Partial<Equipo> | null>(null)
  const [puntoEdit, setPuntoEdit] = useState<Partial<PuntoMuestreo> | null>(null)
  const [puntoBotella, setPuntoBotella] = useState<PuntoMuestreo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const { datos, error: errCarga, cargando, recargar } = useCarga(
    () =>
      leerConCache('equipos:' + proyecto.id, async () => {
        const [e, p, m] = await Promise.all([
          supabase.from('b2b_equipos').select('*').eq('proyecto_id', proyecto.id).order('sede').order('codigo_cliente'),
          supabase.from('b2b_puntos_muestreo').select('*').eq('proyecto_id', proyecto.id).order('componente'),
          supabase.from('b2b_muestras').select('*').eq('proyecto_id', proyecto.id).order('created_at', { ascending: false }).limit(500),
        ])
        return { equipos: ok(e) as Equipo[], puntos: ok(p) as PuntoMuestreo[], muestras: ok(m) as Muestra[] }
      }),
    [proyecto.id],
  )
  const equipos = datos?.datos.equipos ?? []
  const puntos = datos?.datos.puntos ?? []
  const muestras = datos?.datos.muestras ?? []

  const programar = async (pt: PuntoMuestreo) => {
    setError(null)
    setMsg(null)
    try {
      const r = await ejecutar(
        { tipo: 'insert', tabla: 'b2b_muestras', fila: { id: crypto.randomUUID(), punto_id: pt.id, fecha_programada: hoyISO(), lubricante: pt.lubricante_actual } },
        'Muestra programada',
      )
      setMsg(r.encolada ? 'Sin señal: la muestra se programará al volver la conexión.' : 'Muestra programada.')
      if (!r.encolada) await recargar()
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  const etiquetas = async (pts: PuntoMuestreo[]) => {
    try {
      await imprimirEtiquetas(
        pts.map((pt) => {
          const eq = equipos.find((e) => e.id === pt.equipo_id)
          return {
            token: pt.qr_token,
            titulo: proyecto.nombre_comercial || proyecto.razon_social,
            linea1: [eq?.codigo_cliente, etiqueta(TIPOS_EQUIPO, eq?.tipo), eq?.marca, eq?.modelo].filter(Boolean).join(' · '),
            linea2: etiqueta(COMPONENTES, pt.componente) + (pt.lubricante_actual ? ' · ' + pt.lubricante_actual : ''),
          }
        }),
      )
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  const ultimaDe = (puntoId: string) => muestras.find((m) => m.punto_id === puntoId)

  const conResultado = muestras.filter(
    (m) => ['resultado_cargado', 'interpretada', 'comunicada', 'cerrada'].includes(m.estado) || m.semaforo_final || m.semaforo_lab,
  ).length

  return (
    <div className="pila">
      <ExportarFlota proyecto={proyecto} puedeEditar={puedeEditar} equipos={equipos.filter((e) => e.activo).length} analisis={conResultado} />
      <div className="fila-entre">
        <div className="sec chico">
          {equipos.length} equipos · {puntos.length} puntos de muestreo · {muestras.length} muestras
        </div>
        <div className="fila">
          {puntos.length > 0 && <button onClick={() => void etiquetas(puntos)}>Imprimir todas las etiquetas QR</button>}
          {puedeEditar && <button className="primario" onClick={() => setEquipoEdit({ tipo: 'camion', activo: true })}>+ Equipo</button>}
        </div>
      </div>
      <AvisoCache desdeCache={datos?.desdeCache ?? false} />
      <ErrorMsg error={errCarga ?? error} />
      {msg && <div className="aviso ok">{msg}</div>}
      {cargando ? (
        <Cargando />
      ) : equipos.length === 0 ? (
        <div className="tarjeta">
          <Vacio>Carga el inventario de equipos del cliente (marca, modelo, horas) y sus puntos de muestreo.</Vacio>
        </div>
      ) : (
        equipos.map((eq) => {
          const pts = puntos.filter((p) => p.equipo_id === eq.id)
          return (
            <section key={eq.id} className="tarjeta pila">
              <div className="fila-entre">
                <div>
                  <h3>
                    {eq.codigo_cliente ? eq.codigo_cliente + ' · ' : ''}
                    {etiqueta(TIPOS_EQUIPO, eq.tipo)} {eq.marca} {eq.modelo} {eq.anio ?? ''}
                  </h3>
                  <div className="sec chico">
                    {eq.sede ?? 'Sin sede'} · {eq.placa_serial ?? 'Sin placa/serial'} · {numero(eq.horometro)} h · {numero(eq.odometro)} km
                  </div>
                </div>
                {puedeEditar && (
                  <div className="fila">
                    <button className="chico" onClick={() => setEquipoEdit(eq)}>Editar</button>
                    <button className="chico" onClick={() => setPuntoEdit({ equipo_id: eq.id, componente: 'motor', activo: true })}>+ Punto de muestreo</button>
                  </div>
                )}
              </div>
              {pts.length === 0 ? (
                <span className="sec chico">Sin puntos de muestreo.</span>
              ) : (
                <div className="tabla-wrap">
                  <table>
                    <thead>
                      <tr><th>Componente</th><th>Lubricante</th><th>Frecuencia</th><th>Próxima</th><th>Última muestra</th><th></th></tr>
                    </thead>
                    <tbody>
                      {pts.map((pt) => {
                        const u = ultimaDe(pt.id)
                        const vencida = pt.proxima_muestra && pt.proxima_muestra <= hoyISO()
                        return (
                          <tr key={pt.id}>
                            <td><b>{etiqueta(COMPONENTES, pt.componente)}</b>{pt.descripcion && <div className="sec chico">{pt.descripcion}</div>}</td>
                            <td className="chico">{pt.lubricante_actual ?? '—'}{pt.capacidad_litros ? ` · ${pt.capacidad_litros} L` : ''}</td>
                            <td className="chico">{textoFrecuencia(pt)}</td>
                            <td className="num" title={proximaAproximada(pt) ? 'Fecha aproximada: recordatorio según el ritmo de uso del equipo' : undefined}>
                              {pt.proxima_muestra ? (proximaAproximada(pt) ? '≈ ' : '') + fecha(pt.proxima_muestra) : proximaAproximada(pt) ? <span className="sec chico">sin recordatorio</span> : '—'}{' '}
                              {vencida && (proximaAproximada(pt) ? <Pill tono="ambar">Revisar lectura</Pill> : <Pill tono="alerta">Toca</Pill>)}
                            </td>
                            <td>
                              {u ? (
                                <Link to={'/muestra/' + u.id} className="fila chico">
                                  <span className="mono">{codigoMuestra(u.numero)}</span>
                                  <span>{NOMBRE_ESTADO_MUESTRA[u.estado]}</span>
                                  {u.semaforo_final && <PillSemaforo s={u.semaforo_final} />}
                                </Link>
                              ) : (
                                <span className="sec chico">Nunca</span>
                              )}
                            </td>
                            <td>
                              <div className="fila">
                                {puedeEditar && <button className="chico" onClick={() => void programar(pt)}>Programar muestra</button>}
                                <Link className="boton chico" to={'/qr/' + pt.qr_token}>Tomar</Link>
                                {puedeEditar && <button className="chico" onClick={() => setPuntoBotella(pt)}>Registrar botella</button>}
                                <button className="chico" onClick={() => void etiquetas([pt])}>QR</button>
                                {puedeEditar && <button className="chico" onClick={() => setPuntoEdit(pt)}>Editar</button>}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )
        })
      )}

      {muestras.length > 0 && (
        <section className="tarjeta">
          <h2 style={{ marginBottom: 8 }}>Muestras de esta cuenta</h2>
          <div className="tabla-wrap">
            <table>
              <thead><tr><th>Muestra</th><th>Botella</th><th>Equipo / punto</th><th>Estado</th><th>Toma</th><th>Resultado</th></tr></thead>
              <tbody>
                {muestras.map((m) => {
                  const pt = puntos.find((p) => p.id === m.punto_id)
                  const eq = equipos.find((e) => e.id === m.equipo_id)
                  return (
                    <tr key={m.id}>
                      <td><Link to={'/muestra/' + m.id} className="mono">{codigoMuestra(m.numero)}</Link></td>
                      <td className="mono chico">{m.numero_botella ?? '—'}</td>
                      <td className="chico">{eq?.codigo_cliente ?? eq?.marca} · {etiqueta(COMPONENTES, pt?.componente)}</td>
                      <td className="chico">{NOMBRE_ESTADO_MUESTRA[m.estado]}</td>
                      <td className="num">{fecha(m.fecha_toma ?? m.fecha_programada)}</td>
                      <td><PillSemaforo s={m.semaforo_final ?? m.semaforo_lab} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <EditarEquipo equipo={equipoEdit} proyectoId={proyecto.id} onCerrar={() => setEquipoEdit(null)} onHecho={recargar} />
      <section className="tarjeta" style={{ marginTop: 12 }}>
        <details>
          <summary><b>Límites del semáforo de este cliente</b> <span className="sec chico">(sin ellos no hay semáforo automático)</span></summary>
          <div style={{ marginTop: 8 }}>
            <LimitesSemaforo proyectoId={proyecto.id} puedeEditar={puedeEditar || yo?.rol === 'ingeniero_jefe'} />
          </div>
        </details>
      </section>
      <EditarPunto punto={puntoEdit} onCerrar={() => setPuntoEdit(null)} onHecho={recargar} />
      {puntoBotella && (
        <RegistrarBotella
          punto={puntoBotella}
          equipo={equipos.find((e) => e.id === puntoBotella.equipo_id) ?? null}
          onCerrar={() => setPuntoBotella(null)}
          onHecho={async (t) => {
            setPuntoBotella(null)
            setMsg(t)
            await recargar()
          }}
        />
      )}
    </div>
  )
}

export function EditarEquipo({ equipo, proyectoId, onCerrar, onHecho, onCreado }: { equipo: Partial<Equipo> | null; proyectoId: string; onCerrar: () => void; onHecho: () => Promise<void>; onCreado?: (id: string) => void }) {
  const [f, setF] = useState<Partial<Equipo>>({})
  const [cargado, setCargado] = useState<Partial<Equipo> | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (equipo !== cargado) {
    setCargado(equipo)
    setF(equipo ?? {})
    setError(null)
  }
  const set = (k: keyof Equipo, v: string) => setF((x) => ({ ...x, [k]: v }))
  const n = (v: unknown) => (v === '' || v == null ? null : Number(v))
  // Catálogos de Smart Assistance (0172): tipo, marca y modelo con su escritura
  const sa = useCatalogoSA()
  const tipoSA = f.sa_tipo_equipo ?? sugerirTipoSA(f.tipo ?? 'otro', SA_TIPO_EQUIPO, sa.tiposEquipo)
  const marca = marcaSA(f.marca, sa.marcas)
  const modelo = modeloSA(f.modelo, marca)
  const hayCatalogo = sa.marcas.length > 0

  const guardar = async () => {
    const fila = {
      proyecto_id: proyectoId,
      sa_tipo_equipo: tipoSA || null,
      sa_equipo: f.sa_equipo?.trim().toUpperCase() || null,
      sede: f.sede || null,
      codigo_cliente: f.codigo_cliente || null,
      tipo: f.tipo ?? 'otro',
      marca: (marca?.nombre ?? f.marca?.trim()) || null,
      modelo: (modelo ?? f.modelo?.trim()) || null,
      anio: n(f.anio),
      placa_serial: f.placa_serial || null,
      horometro: n(f.horometro),
      odometro: n(f.odometro),
      notas: f.notas || null,
    }
    try {
      const nuevoId = f.id ? null : crypto.randomUUID()
      const r = f.id
        ? await ejecutar({ tipo: 'update', tabla: 'b2b_equipos', id: f.id, cambios: fila }, 'Equipo')
        : await ejecutar({ tipo: 'insert', tabla: 'b2b_equipos', fila: { id: nuevoId, ...fila } }, 'Equipo nuevo')
      onCerrar()
      if (!r.encolada) await onHecho()
      if (nuevoId && !r.encolada) onCreado?.(nuevoId)
    } catch (e) {
      setError(/sa_equipo_uq/.test(mensajeError(e)) ? 'Ese tag de Smart Assistance ya lo tiene otro equipo de este cliente.' : mensajeError(e))
    }
  }

  return (
    <Modal abierto={equipo !== null} titulo={f.id ? 'Editar equipo' : 'Nuevo equipo'} onCerrar={onCerrar} pie={<><button onClick={onCerrar}>Cancelar</button><button className="primario" onClick={() => void guardar()}>Guardar</button></>}>
      <div className="grid grid-2">
        <Campo etiqueta="Tipo">
          <select id="eq-tipo" value={f.tipo ?? 'otro'} onChange={(e) => set('tipo', e.target.value)}>
            {f.tipo && !GRUPOS_EQUIPO.some((g) => f.tipo! in g.tipos) && (
              <option value={f.tipo}>{TIPOS_EQUIPO[f.tipo] ?? f.tipo}</option>
            )}
            {GRUPOS_EQUIPO.map((g) => (
              <optgroup key={g.grupo} label={g.grupo}>
                {Object.entries(g.tipos).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="Código en el cliente"><input id="eq-cod" value={f.codigo_cliente ?? ''} onChange={(e) => set('codigo_cliente', e.target.value)} placeholder="Unidad 14" /></Campo>
        <Campo etiqueta={<>Tipo en Smart Assistance <Info texto="Como lo nombra el laboratorio. Se sugiere según el tipo de arriba; cámbialo si no calza (por ejemplo, un tractor de oruga es BULLDOZER). El tipo de arriba sigue definiendo los límites del semáforo." /></>}>
          <select id="eq-tipo-sa" value={tipoSA ?? ''} onChange={(e) => set('sa_tipo_equipo', e.target.value)}>
            <option value="">Sin definir</option>
            {tipoSA && !sa.tiposEquipo.some((t) => t.nombre === tipoSA) && <option value={tipoSA}>{tipoSA}</option>}
            {sa.tiposEquipo.map((t) => <option key={t.sa_id} value={t.nombre}>{t.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta={<>Tag en Smart Assistance <Info texto="Código único del equipo allá; los que ya están usan la placa. Se llena solo al registrarlo con la plantilla de carga masiva." /></>}>
          <input id="eq-tag-sa" className="mono" value={f.sa_equipo ?? ''} onChange={(e) => set('sa_equipo', e.target.value)} placeholder={f.placa_serial || 'Placa'} />
          {f.sa_registrado_at && <span className="sec chico">Registrado en Smart Assistance.</span>}
        </Campo>
        <Campo etiqueta="Marca">
          <input id="eq-marca" list="sa-marcas" value={f.marca ?? ''} onChange={(e) => set('marca', e.target.value)} onBlur={() => marca && marca.nombre !== f.marca && set('marca', marca.nombre)} autoComplete="off" />
          <datalist id="sa-marcas">{sa.marcas.filter((m) => m.ambito === 'equipo').map((m) => <option key={m.sa_id} value={m.nombre} />)}</datalist>
          {hayCatalogo && f.marca?.trim() && !marca && <span className="sec chico">No está en el catálogo de Smart Assistance: revisa cómo se escribe o habrá que pedir que la creen allá.</span>}
        </Campo>
        <Campo etiqueta="Modelo">
          <input id="eq-modelo" list="sa-modelos" value={f.modelo ?? ''} onChange={(e) => set('modelo', e.target.value)} onBlur={() => modelo && modelo !== f.modelo && set('modelo', modelo)} autoComplete="off" />
          <datalist id="sa-modelos">{(marca?.modelos ?? []).map((m) => <option key={m} value={m} />)}</datalist>
          {marca && f.modelo?.trim() && !modelo && <span className="sec chico">Smart Assistance no tiene ese modelo de {marca.nombre}: revisa la escritura o quedará como modelo nuevo.</span>}
        </Campo>
        <Campo etiqueta="Año"><input id="eq-anio" type="number" value={f.anio ?? ''} onChange={(e) => set('anio', e.target.value)} /></Campo>
        <Campo etiqueta="Placa / serial"><input id="eq-placa" value={f.placa_serial ?? ''} onChange={(e) => set('placa_serial', e.target.value)} /></Campo>
        <Campo etiqueta="Horómetro (h)"><input id="eq-horas" type="number" value={f.horometro ?? ''} onChange={(e) => set('horometro', e.target.value)} /></Campo>
        <Campo etiqueta="Odómetro (km)"><input id="eq-km" type="number" value={f.odometro ?? ''} onChange={(e) => set('odometro', e.target.value)} /></Campo>
      </div>
      <Campo etiqueta="Sede / planta / patio"><input id="eq-sede" value={f.sede ?? ''} onChange={(e) => set('sede', e.target.value)} /></Campo>
      <Campo etiqueta="Notas"><textarea id="eq-notas" value={f.notas ?? ''} onChange={(e) => set('notas', e.target.value)} /></Campo>
      <ErrorMsg error={error} />
    </Modal>
  )
}

export function EditarPunto({ punto, onCerrar, onHecho, onCreado }: { punto: Partial<PuntoMuestreo> | null; onCerrar: () => void; onHecho: () => Promise<void>; onCreado?: (id: string) => void }) {
  const { datos: fluidos } = useCarga(async () => ok(await supabase.from('b2b_fluidos').select('*').eq('activo', true).order('orden')) as Fluido[], [])
  const [f, setF] = useState<Partial<PuntoMuestreo>>({})
  const [cargado, setCargado] = useState<Partial<PuntoMuestreo> | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (punto !== cargado) {
    setCargado(punto)
    setF(punto ?? {})
    setError(null)
  }
  const set = (k: keyof PuntoMuestreo, v: string) => setF((x) => ({ ...x, [k]: v }))
  const ref = (fluidos ?? []).find((x) => x.codigo === f.fluido_codigo)
  const sa = useCatalogoSA()
  const tipoCompSA = f.sa_tipo_componente ?? sugerirTipoSA(f.componente ?? 'otro', SA_TIPO_COMPONENTE, sa.tiposComponente)
  const pideSA = obligatoriosSA(sa.tiposComponente.find((t) => t.nombre === tipoCompSA))
  const num0 = (v: unknown) => (v === '' || v == null ? null : Number(v))
  const fr = { frecuencia_dias: num0(f.frecuencia_dias), frecuencia_horas: num0(f.frecuencia_horas), frecuencia_km: num0(f.frecuencia_km) }
  const n = (v: unknown) => (v === '' || v == null ? null : Number(v))

  // Lubricante de SAREGO: viscosidad y TBN del aceite nuevo desde su ficha técnica (0170)
  const [ficha, setFicha] = useState<{ fuente: string | null; nota: string | null; sinDatos: boolean; porRevisar: boolean } | null>(null)
  const cargarFicha = async (texto: string | null) => {
    setFicha(null)
    const nombre = nombreCatalogo(texto)
    if (!nombre) return
    const { data } = await supabase.from('b2b_lubricante_datos').select('*').eq('nombre', nombre).maybeSingle()
    const d = (data ?? null) as DatosLubricante | null
    // Otro producto: los valores del anterior ya no sirven
    setF((x) => ({ ...x, visc40_nuevo: d?.visc40 ?? null, visc100_nuevo: d?.visc100 ?? null, tbn_nuevo: d?.tbn ?? null }))
    const estado = estadoRevision(d)
    setFicha({ fuente: d?.fuente ?? null, nota: d?.nota ?? null, sinDatos: estado === 'sin_datos', porRevisar: estado === 'por_revisar' })
  }

  const guardar = async () => {
    const fila = {
      equipo_id: f.equipo_id,
      componente: f.componente ?? 'otro',
      descripcion: f.descripcion || null,
      lubricante_actual: f.lubricante_actual || null,
      producto_codigo: f.lubricante_actual ? f.producto_codigo || null : null,
      fluido_codigo: f.fluido_codigo || null,
      capacidad_litros: n(f.capacidad_litros),
      visc40_nuevo: n(f.visc40_nuevo),
      visc100_nuevo: n(f.visc100_nuevo),
      tbn_nuevo: n(f.tbn_nuevo),
      frecuencia_dias: n(f.frecuencia_dias),
      frecuencia_horas: n(f.frecuencia_horas),
      frecuencia_km: n(f.frecuencia_km),
      proxima_muestra: f.proxima_muestra || null,
      sa_componente: f.sa_componente?.trim() || null,
      sa_tipo_componente: tipoCompSA || null,
      horas_equipo_componente: n(f.horas_equipo_componente),
      km_equipo_componente: n(f.km_equipo_componente),
    }
    try {
      const nuevoId = f.id ? null : crypto.randomUUID()
      if (f.id) ok(await supabase.from('b2b_puntos_muestreo').update(fila).eq('id', f.id))
      else ok(await supabase.from('b2b_puntos_muestreo').insert({ id: nuevoId, ...fila }))
      onCerrar()
      await onHecho()
      if (nuevoId) onCreado?.(nuevoId)
    } catch (e) {
      setError(mensajeErrorSA(mensajeError(e)))
    }
  }

  return (
    <Modal abierto={punto !== null} titulo={f.id ? 'Editar punto de muestreo' : 'Nuevo punto de muestreo'} onCerrar={onCerrar} pie={<><button onClick={onCerrar}>Cancelar</button><button className="primario" onClick={() => void guardar()}>Guardar</button></>}>
      <div className="grid grid-2">
        <Campo etiqueta="Componente"><Selector valor={f.componente} onCambio={(v) => set('componente', v)} opciones={COMPONENTES} /></Campo>
        <Campo etiqueta="Detalle"><input id="pt-desc" value={f.descripcion ?? ''} onChange={(e) => set('descripcion', e.target.value)} placeholder="Ej.: trasero, lado izquierdo" /></Campo>
        <Campo etiqueta="Lubricante en uso">
          <SelectorLubricante
            key={f.id ?? 'nuevo'}
            componente={f.componente}
            valor={{ producto: f.lubricante_actual ?? '', codigo: f.producto_codigo ?? null }}
            onCambio={(l) => {
              setF((x) => {
                const sug = l.codigo && !x.fluido_codigo ? sugerirFluido(l.producto, x.componente, fluidos ?? []) : null
                return { ...x, lubricante_actual: l.producto, producto_codigo: l.codigo, ...(sug ? { fluido_codigo: sug } : {}) }
              })
              void cargarFicha(l.codigo ? l.producto : null)
            }}
          />
          {ficha && (ficha.sinDatos ? (
            <span className="sec chico">
              Este producto no tiene ficha cargada: la viscosidad y el TBN que pongas aquí quedan guardados para los siguientes puntos con este producto (<Link to="/lubricantes">Lubricantes</Link>).
            </span>
          ) : (
            <span className="sec chico">
              Viscosidad y TBN de la{' '}
              {ficha.fuente ? <a href={ficha.fuente} target="_blank" rel="noreferrer">ficha técnica</a> : 'ficha del equipo'}
              {ficha.nota ? ` · ${ficha.nota}` : ''}
              {ficha.porRevisar ? <> · <Link to="/lubricantes">ficha por revisar</Link></> : ''}
            </span>
          ))}
        </Campo>
        <Campo etiqueta="Capacidad (L)"><input id="pt-cap" type="number" value={f.capacidad_litros ?? ''} onChange={(e) => set('capacidad_litros', e.target.value)} /></Campo>
        <Campo etiqueta="Tipo de fluido y grado"><Selector valor={f.fluido_codigo ?? ''} onCambio={(v) => set('fluido_codigo', v)} opciones={Object.fromEntries((fluidos ?? []).map((x) => [x.codigo, x.nombre]))} vacio="Elige el fluido" /></Campo>
        <Campo etiqueta="Aceite nuevo: viscosidad a 40 °C (cSt)"><input type="number" step="any" inputMode="decimal" value={f.visc40_nuevo ?? ''} placeholder={ref?.visc40_ref ? `típico ${ref.visc40_ref}` : ''} onChange={(e) => set('visc40_nuevo', e.target.value)} /></Campo>
        <Campo etiqueta="Aceite nuevo: viscosidad a 100 °C (cSt)"><input type="number" step="any" inputMode="decimal" value={f.visc100_nuevo ?? ''} placeholder={ref?.visc100_ref ? `típico ${ref.visc100_ref}` : ''} onChange={(e) => set('visc100_nuevo', e.target.value)} /></Campo>
        <Campo etiqueta="Aceite nuevo: TBN (mg KOH/g)"><input type="number" step="any" inputMode="decimal" value={f.tbn_nuevo ?? ''} placeholder={ref?.tbn_ref ? `típico ${ref.tbn_ref}` : ''} onChange={(e) => set('tbn_nuevo', e.target.value)} /></Campo>
        <Campo etiqueta="Muestrear cada (días)"><input id="pt-dias" type="number" value={f.frecuencia_dias ?? ''} onChange={(e) => set('frecuencia_dias', e.target.value)} /></Campo>
        <Campo etiqueta="o cada (horas de operación)"><input id="pt-horas" type="number" value={f.frecuencia_horas ?? ''} onChange={(e) => set('frecuencia_horas', e.target.value)} /></Campo>
        <Campo etiqueta="o cada (km)"><input id="pt-km" type="number" value={f.frecuencia_km ?? ''} onChange={(e) => set('frecuencia_km', e.target.value)} /></Campo>
        <Campo etiqueta={<>Chequeo próxima muestra <Info texto={proximaAproximada(fr) ? 'Fecha aproximada: se debe chequear que las horas o km del equipo sean los correspondientes.' : 'Fecha del próximo chequeo. Si el punto se muestrea por horas o km, la fecha es aproximada: se debe chequear que las horas o km sean los correspondientes.'} /></>}><input id="pt-prox" type="date" value={f.proxima_muestra ?? ''} onChange={(e) => set('proxima_muestra', e.target.value)} /></Campo>
        <Campo etiqueta={<>Horómetro del equipo al instalar o reparar el componente <Info texto="Con esto la app calcula las horas del componente: horas del equipo en la toma menos este número. Vacío = el componente tiene las mismas horas que el equipo (nunca se ha cambiado ni reparado)." /></>}>
          <input type="number" inputMode="decimal" value={f.horas_equipo_componente ?? ''} onChange={(e) => set('horas_equipo_componente', e.target.value)} placeholder="Vacío = original" />
        </Campo>
        <Campo etiqueta={<>u odómetro (km) al instalar o reparar el componente <Info texto="Km del componente = km del equipo en la toma menos este número. Vacío = original." /></>}>
          <input type="number" inputMode="decimal" value={f.km_equipo_componente ?? ''} onChange={(e) => set('km_equipo_componente', e.target.value)} placeholder="Vacío = original" />
        </Campo>
        <Campo etiqueta="Código del componente en Smart Assistance"><input id="pt-sa" value={f.sa_componente ?? ''} onChange={(e) => set('sa_componente', e.target.value)} placeholder="Ej.: CATC13" /></Campo>
        <Campo etiqueta={<>Tipo de componente en Smart Assistance <Info texto="Como lo nombra el laboratorio. Se sugiere según el componente; cámbialo si no calza." /></>}>
          <select id="pt-tipo-sa" value={tipoCompSA ?? ''} onChange={(e) => set('sa_tipo_componente', e.target.value)}>
            <option value="">Sin definir</option>
            {tipoCompSA && !sa.tiposComponente.some((t) => t.nombre === tipoCompSA) && <option value={tipoCompSA}>{tipoCompSA}</option>}
            {sa.tiposComponente.filter((t, i, l) => l.findIndex((x) => x.nombre === t.nombre) === i).map((t) => <option key={t.sa_id} value={t.nombre}>{t.nombre}</option>)}
          </select>
          {pideSA.length > 0 && <span className="sec chico">Para registrarlo allá piden: {pideSA.join(', ').toLowerCase()}.</span>}
        </Campo>
      </div>
      <p className="sec chico" style={{ margin: 0 }}>{notaProxima(fr)}</p>
      <p className="sec chico" style={{ margin: 0 }}>El tipo de fluido define qué límites del semáforo aplican a este punto. Los datos del aceite nuevo salen de la ficha técnica del producto; si los dejas vacíos, se compara contra el valor típico del grado (el que se ve en gris).</p>
      <ErrorMsg error={error} />
    </Modal>
  )
}

/** El encargado de la cuenta asocia la botella del laboratorio a este punto (0164). */
function RegistrarBotella({ punto, equipo, onCerrar, onHecho }: {
  punto: PuntoMuestreo
  equipo: Equipo | null
  onCerrar: () => void
  onHecho: (t: string) => Promise<void>
}) {
  const [bot, setBot] = useState<EstadoBotella | null>(null)
  const [f, setF] = useState({ fecha: hoyISO(), horas: '', km: '', horasAceite: '', kmAceite: '', notas: '' })
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const n = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v.replace(',', '.'))) ? null : Number(v.replace(',', '.')))
  const guardar = async () => {
    if (!bot?.valor || !bot.listo || !bot.via) return setError(bot?.problema ?? 'Escribe el número de la botella.')
    setError(null)
    setEnviando(true)
    try {
      const r = ok(
        await supabase.rpc('b2b_registrar_botella', {
          p_punto: punto.id,
          p_botella: bot.valor,
          p_verificacion: bot.via,
          p_fecha: f.fecha || null,
          p_horas_equipo: n(f.horas),
          p_km_equipo: n(f.km),
          p_horas_aceite: n(f.horasAceite),
          p_km_aceite: n(f.kmAceite),
          p_notas: f.notas.trim() || null,
        }),
      ) as { numero: number; nueva: boolean }
      await onHecho(`Botella ${bot.valor} registrada en ${codigoMuestra(r.numero)}${r.nueva ? '' : ' (la muestra ya existía)'}.`)
    } catch (e) {
      setError(navigator.onLine ? mensajeError(e) : 'Registrar la botella necesita señal.')
    } finally {
      setEnviando(false)
    }
  }
  return (
    <Modal
      abierto
      titulo="Registrar botella del laboratorio"
      onCerrar={onCerrar}
      pie={
        <>
          <button onClick={onCerrar}>Cancelar</button>
          <button className="primario" disabled={enviando} onClick={() => void guardar()}>{enviando ? 'Guardando…' : 'Registrar'}</button>
        </>
      }
    >
      <div className="pila">
        <span className="chico">
          {[equipo?.codigo_cliente, etiqueta(TIPOS_EQUIPO, equipo?.tipo), equipo?.marca, equipo?.modelo].filter(Boolean).join(' · ')} · <b>{etiqueta(COMPONENTES, punto.componente)}</b>
          {punto.descripcion ? ' (' + punto.descripcion + ')' : ''}
        </span>
        <CampoBotella onCambio={setBot} />
        <div className="grid grid-2">
          <Campo etiqueta="Fecha de la toma"><input type="date" max={hoyISO()} value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></Campo>
          <Campo etiqueta="Horas del equipo"><input inputMode="decimal" value={f.horas} onChange={(e) => setF({ ...f, horas: e.target.value })} /></Campo>
          <Campo etiqueta="Km del equipo"><input inputMode="decimal" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} /></Campo>
          <Campo etiqueta="Horas del aceite"><input inputMode="decimal" value={f.horasAceite} onChange={(e) => setF({ ...f, horasAceite: e.target.value })} /></Campo>
          <Campo etiqueta="Km del aceite"><input inputMode="decimal" value={f.kmAceite} onChange={(e) => setF({ ...f, kmAceite: e.target.value })} /></Campo>
        </div>
        <Campo etiqueta="Observaciones"><textarea value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} /></Campo>
        <span className="sec chico">Si el punto tiene una muestra programada sin botella, se usa esa. El cliente también puede registrarla desde Flota.</span>
        <ErrorMsg error={error} />
      </div>
    </Modal>
  )
}
