import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, ok } from '../lib/supabase'
import { usePermisos } from '../lib/sesion'
import { COMPONENTES, TIPOS_EQUIPO, etiqueta } from '../lib/catalogos'
import { codigoMuestra, fecha } from '../lib/formato'
import { Campo, ErrorMsg, Pill, mensajeError } from '../components/ui'
import { abrirLibro, escribirFilas, guardarLibro, type Libro } from '../lib/xlsx'
import { edadComponente, filaPlantilla, leerPlantillaMuestras, mensajeErrorSA, problemasMuestraSA, type MuestraParaSA, type PlantillaMuestras } from '../lib/excelLab'

export interface Proyecto {
  id: string
  razon_social: string
  nombre_comercial: string | null
  sa_operacion: string | null
  sa_nivel_servicio: string | null
}

interface MuestraSA {
  id: string
  numero: number
  estado: string
  fecha_toma: string | null
  numero_botella: string | null
  horas_equipo: number | null
  km_equipo: number | null
  horas_aceite: number | null
  km_aceite: number | null
  relleno_litros: number | null
  cambio_lubricante: boolean | null
  cambio_filtro: boolean | null
  punto_id: string
  b2b_puntos_muestreo: {
    id: string
    componente: string
    descripcion: string | null
    sa_componente: string | null
    horas_equipo_componente: number | null
    km_equipo_componente: number | null
    b2b_equipos: { codigo_cliente: string | null; tipo: string | null; marca: string | null; modelo: string | null } | null
  } | null
}

export const SEL_PROYECTO = 'id, razon_social, nombre_comercial, sa_operacion, sa_nivel_servicio'
const ABIERTAS = ['programada', 'kit_entregado', 'tomada', 'enviada', 'recibida_lab']

/** La fecha local (Venezuela) de un timestamptz. */
const fechaLocal = (iso: string | null) => {
  if (!iso) return null
  if (iso.length === 10) return iso
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
export const nombre = (p: Proyecto) => p.nombre_comercial || p.razon_social

export default function RegistroSA() {
  const permisos = usePermisos()
  const [archivo, setArchivo] = useState<{ nombre: string; libro: Libro; plantilla: PlantillaMuestras } | null>(null)
  const [operacion, setOperacion] = useState('')
  const [proyecto, setProyecto] = useState<Proyecto | null>(null)
  const [buscando, setBuscando] = useState(false)
  const [muestras, setMuestras] = useState<MuestraSA[]>([])
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [descargadas, setDescargadas] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)

  const plantilla = archivo?.plantilla ?? null

  const abrir = async (f: File | undefined) => {
    setError(null)
    setHecho(null)
    setDescargadas(null)
    setProyecto(null)
    setMuestras([])
    if (!f) return setArchivo(null)
    try {
      const libro = abrirLibro(await f.arrayBuffer())
      const p = leerPlantillaMuestras(libro)
      setArchivo({ nombre: f.name, libro, plantilla: p })
      setOperacion(p.listas.operacion?.[0] ?? '')
    } catch (e) {
      setArchivo(null)
      setError(mensajeError(e))
    }
  }

  // El proyecto de esa operación
  useEffect(() => {
    if (!operacion) return
    setBuscando(true)
    void supabase
      .from('b2b_proyectos')
      .select(SEL_PROYECTO)
      .eq('sa_operacion', operacion)
      .maybeSingle()
      .then(({ data }) => {
        setProyecto((data as Proyecto) ?? null)
        setBuscando(false)
      })
  }, [operacion])

  const cargarMuestras = async (p: Proyecto) => {
    const r = ok(
      await supabase
        .from('b2b_muestras')
        .select(
          'id, numero, estado, fecha_toma, numero_botella, horas_equipo, km_equipo, horas_aceite, km_aceite, relleno_litros, cambio_lubricante, cambio_filtro, punto_id, b2b_puntos_muestreo(id, componente, descripcion, sa_componente, horas_equipo_componente, km_equipo_componente, b2b_equipos(codigo_cliente, tipo, marca, modelo))',
        )
        .eq('proyecto_id', p.id)
        .is('sa_registrada_at', null)
        .not('numero_botella', 'is', null)
        .in('estado', ABIERTAS)
        .order('fecha_toma', { ascending: true }),
    ) as unknown as MuestraSA[]
    setMuestras(r)
    return r
  }

  useEffect(() => {
    if (!proyecto) return
    void cargarMuestras(proyecto).then((r) => setMarcadas(new Set(r.map((m) => m.id))))
  }, [proyecto?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Nivel de servicio: el del proyecto, o el único de la plantilla
  const niveles = plantilla?.listas.nivel ?? []
  const nivel = proyecto?.sa_nivel_servicio || (niveles.length === 1 ? niveles[0] : '')

  const paraSA = (m: MuestraSA): MuestraParaSA => ({
    operacion,
    componente: m.b2b_puntos_muestreo?.sa_componente ?? null,
    nivel: nivel || null,
    botella: m.numero_botella,
    fechaToma: fechaLocal(m.fecha_toma),
    horasEquipo: m.horas_equipo,
    kmEquipo: m.km_equipo,
    horasBaseComponente: m.b2b_puntos_muestreo?.horas_equipo_componente ?? null,
    kmBaseComponente: m.b2b_puntos_muestreo?.km_equipo_componente ?? null,
    horasAceite: m.horas_aceite,
    kmAceite: m.km_aceite,
    rellenoLitros: m.relleno_litros,
    cambioLubricante: m.cambio_lubricante,
    cambioFiltro: m.cambio_filtro,
    comentario: null,
  })

  const filas = useMemo(
    () => (plantilla ? muestras.map((m) => ({ m, problemas: problemasMuestraSA(paraSA(m), plantilla) })) : []),
    [muestras, plantilla, nivel, operacion], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const listas = filas.filter((f) => !f.problemas.length && marcadas.has(f.m.id))

  const intentar = async (fn: () => Promise<void>) => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(mensajeErrorSA(mensajeError(e)))
    }
  }

  const asociar = (p: Proyecto) =>
    intentar(async () => {
      ok(await supabase.from('b2b_proyectos').update({ sa_operacion: operacion }).eq('id', p.id))
      setProyecto({ ...p, sa_operacion: operacion })
    })

  const guardarNivel = (v: string) =>
    intentar(async () => {
      if (!proyecto) return
      ok(await supabase.from('b2b_proyectos').update({ sa_nivel_servicio: v || null }).eq('id', proyecto.id))
      setProyecto({ ...proyecto, sa_nivel_servicio: v || null })
    })

  const guardarComponente = (m: MuestraSA, v: string) =>
    intentar(async () => {
      ok(await supabase.from('b2b_puntos_muestreo').update({ sa_componente: v || null }).eq('id', m.punto_id))
      await cargarMuestras(proyecto!)
    })

  const guardarCambio = (m: MuestraSA, campo: 'cambio_lubricante' | 'cambio_filtro', v: string) =>
    intentar(async () => {
      const b = v === '' ? null : v === 'SI'
      ok(await supabase.from('b2b_muestras').update({ [campo]: b }).eq('id', m.id))
      setMuestras((xs) => xs.map((x) => (x.id === m.id ? { ...x, [campo]: b } : x)))
    })

  const descargar = () => {
    if (!archivo || !plantilla || !listas.length) return
    try {
      const datos = listas.map((f) => filaPlantilla(paraSA(f.m), plantilla))
      const bytes = guardarLibro(escribirFilas(archivo.libro, plantilla.hoja, 2, datos))
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `registro-muestras-${operacion}-${new Date().toISOString().slice(0, 10)}.xlsx`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
      setDescargadas(listas.map((f) => f.m.id))
      setHecho(null)
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  const marcarRegistradas = () =>
    intentar(async () => {
      if (!descargadas?.length) return
      ok(await supabase.from('b2b_muestras').update({ sa_registrada_at: new Date().toISOString() }).in('id', descargadas))
      setHecho(`${descargadas.length} muestra(s) quedaron como registradas en Smart Assistance.`)
      setDescargadas(null)
      await cargarMuestras(proyecto!)
    })

  if (permisos.soloLectura) return <div className="aviso">Tu rol solo lee: no registra muestras en el laboratorio.</div>

  return (
    <>
      <div className="titulo-pagina">
        <div>
          <h1>Registrar muestras en Smart Assistance</h1>
          <div className="sec chico">
            Mientras no haya API: en Smart Assistance entra a <b>Registro de muestras con Excel</b>, elige la operación (el cliente) y baja la
            plantilla vacía. Súbela aquí: la app la llena con las muestras de ese cliente que tienen botella y aún no están registradas allá.
            Después subes la plantilla llena en Smart Assistance y marcas aquí que quedaron registradas.
          </div>
        </div>
        <div className="fila">
          <Link className="boton" to="/smart-assistance/equipos">Equipos</Link>
          <Link className="boton" to="/muestras">Ver muestras</Link>
        </div>
      </div>

      <section className="tarjeta pila" style={{ marginBottom: 12 }}>
        <Campo etiqueta="1. Plantilla vacía de Smart Assistance (.xlsx)">
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => void abrir(e.target.files?.[0])} />
        </Campo>
        {plantilla && (
          <span className="sec chico">
            {archivo?.nombre} · componentes de esta operación en Smart Assistance: {(plantilla.listas.componente ?? []).join(', ') || 'ninguno'}
            {plantilla.conDatos > 0 && <> · <b>ojo: ya trae {plantilla.conDatos} fila(s) escritas; se reemplazan</b></>}
          </span>
        )}
        {plantilla && (plantilla.listas.operacion?.length ?? 0) > 1 && (
          <Campo etiqueta="Operación">
            <select value={operacion} onChange={(e) => setOperacion(e.target.value)}>
              {plantilla.listas.operacion!.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </Campo>
        )}
      </section>

      <ErrorMsg error={error} />
      {hecho && <div className="aviso ok">{hecho}</div>}

      {plantilla && !operacion && <div className="aviso">La plantilla no trae el código de la operación. Bájala de nuevo eligiendo la operación.</div>}

      {plantilla && operacion && !buscando && !proyecto && <AsociarOperacion operacion={operacion} asociar={(p) => void asociar(p)} />}

      {plantilla && proyecto && (
        <section className="tarjeta pila">
          <div className="fila-entre">
            <div>
              <b>2. {nombre(proyecto)}</b> <span className="sec chico">· operación {operacion}</span>{' '}
              <Link className="chico" to={`/proyecto/${proyecto.id}?p=equipos`}>Equipos y muestras</Link>
            </div>
            <Campo etiqueta="Nivel de servicio">
              <select value={nivel} onChange={(e) => void guardarNivel(e.target.value)}>
                <option value="">Elige…</option>
                {[...new Set([...niveles, ...(proyecto.sa_nivel_servicio ? [proyecto.sa_nivel_servicio] : [])])].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </Campo>
          </div>

          {!muestras.length ? (
            <div className="sec">No hay muestras de este cliente con botella pendientes de registrar en Smart Assistance.</div>
          ) : (
            <div className="tabla-wrap">
              <table>
                <thead>
                  <tr>
                    <th></th><th>Muestra</th><th>Botella</th><th>Tomada</th><th>Equipo y componente</th><th>Componente en SA</th>
                    <th>Cambio de lubricante</th><th>Cambio de filtro</th><th>Lecturas</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map(({ m, problemas }) => {
                    const pt = m.b2b_puntos_muestreo
                    const eq = pt?.b2b_equipos
                    const opciones = [...new Set([...(plantilla.listas.componente ?? []), ...(pt?.sa_componente ? [pt.sa_componente] : [])])]
                    return (
                      <tr key={m.id} style={problemas.length ? { opacity: 0.85 } : undefined}>
                        <td>
                          <input
                            type="checkbox"
                            disabled={problemas.length > 0}
                            checked={!problemas.length && marcadas.has(m.id)}
                            onChange={(e) => setMarcadas((s) => { const n = new Set(s); if (e.target.checked) n.add(m.id); else n.delete(m.id); return n })}
                          />
                        </td>
                        <td><Link to={`/muestra/${m.id}`}>{codigoMuestra(m.numero)}</Link></td>
                        <td className="mono">{m.numero_botella}</td>
                        <td>{fecha(fechaLocal(m.fecha_toma))}</td>
                        <td className="chico">
                          {[eq?.codigo_cliente, etiqueta(TIPOS_EQUIPO, eq?.tipo ?? null), eq?.marca, eq?.modelo].filter(Boolean).join(' · ')} ·{' '}
                          {etiqueta(COMPONENTES, pt?.componente ?? null)}{pt?.descripcion ? ` (${pt.descripcion})` : ''}
                        </td>
                        <td>
                          <select value={pt?.sa_componente ?? ''} onChange={(e) => void guardarComponente(m, e.target.value)}>
                            <option value="">Elige…</option>
                            {opciones.map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </td>
                        <td><SiNo valor={m.cambio_lubricante} onCambio={(v) => void guardarCambio(m, 'cambio_lubricante', v)} /></td>
                        <td><SiNo valor={m.cambio_filtro} onCambio={(v) => void guardarCambio(m, 'cambio_filtro', v)} /></td>
                        <td className="chico">
                          {(() => {
                            const e = edadComponente(paraSA(m))
                            if (!e) return <Pill tono="ambar">sin lectura del equipo</Pill>
                            const base = e.unidad === 'horas' ? pt?.horas_equipo_componente : pt?.km_equipo_componente
                            return `${e.valor} ${e.unidad === 'horas' ? 'h' : 'km'} componente${base != null ? '' : ' (= equipo)'}`
                          })()}
                          {' · '}
                          {m.horas_aceite != null ? `${m.horas_aceite} h aceite` : m.km_aceite != null ? `${m.km_aceite} km aceite` : 'aceite sin dato'}
                        </td>
                        <td className="chico">{problemas.length ? <span style={{ color: 'var(--critico, #b42318)' }}>{problemas.join('; ')}</span> : <Pill tono="ok">lista</Pill>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          <span className="sec chico">
            Las horas del componente son la lectura del equipo en la toma menos la de cuando se instaló o reparó (se anota en el punto de
            muestreo; si no está, se toma la del equipo). Las del producto son las horas o km del aceite. El
            componente de Smart Assistance queda guardado en el punto: la próxima vez sale solo. Si un componente no está en la lista, créalo
            primero en Smart Assistance y baja la plantilla otra vez.
          </span>

          <div className="fila">
            <button className="primario" disabled={!listas.length || !nivel} onClick={descargar}>
              Descargar plantilla llena ({listas.length})
            </button>
            {!nivel && <span className="sec chico">Elige el nivel de servicio.</span>}
          </div>

          {descargadas && (
            <div className="aviso" style={{ margin: 0 }}>
              <div>
                3. Sube el archivo en Smart Assistance (Registro de muestras con Excel → misma operación). <b>Cuando Smart Assistance lo acepte</b>,
                márcalas aquí para no volver a enviarlas. Si rechaza alguna, corrige y vuelve a descargar.
              </div>
              <div className="fila" style={{ marginTop: 8 }}>
                <button className="primario chico" onClick={() => void marcarRegistradas()}>
                  Smart Assistance las aceptó: marcar {descargadas.length} como registradas
                </button>
                <button className="chico" onClick={() => setDescargadas(null)}>Todavía no</button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  )
}

function SiNo({ valor, onCambio }: { valor: boolean | null; onCambio: (v: string) => void }) {
  return (
    <select value={valor == null ? '' : valor ? 'SI' : 'NO'} onChange={(e) => onCambio(e.target.value)}>
      <option value="">—</option>
      <option value="SI">Sí</option>
      <option value="NO">No</option>
    </select>
  )
}

/** La primera vez: a qué proyecto corresponde esta operación de Smart Assistance. */
export function AsociarOperacion({ operacion, asociar }: { operacion: string; asociar: (p: Proyecto) => void }) {
  const [buscar, setBuscar] = useState('')
  const [lista, setLista] = useState<Proyecto[]>([])
  const [elegido, setElegido] = useState('')

  useEffect(() => {
    const t = buscar.trim()
    if (t.length < 2) return setLista([])
    const q = t.replace(/[\\%_,()]/g, ' ')
    void supabase
      .from('b2b_proyectos')
      .select(SEL_PROYECTO)
      .or(`razon_social.ilike.%${q}%,nombre_comercial.ilike.%${q}%`)
      .limit(20)
      .then(({ data }) => setLista((data as Proyecto[]) ?? []))
  }, [buscar])

  const p = lista.find((x) => x.id === elegido)
  return (
    <section className="tarjeta pila">
      <div className="aviso" style={{ margin: 0 }}>
        La operación <b className="mono">{operacion}</b> todavía no está asociada a ningún proyecto. Elige el cliente: queda guardado y la
        próxima vez se reconoce solo.
      </div>
      <div className="grid grid-2">
        <Campo etiqueta="Buscar cliente o proyecto">
          <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Nombre del cliente" />
        </Campo>
        <Campo etiqueta="Proyecto">
          <select value={elegido} onChange={(e) => setElegido(e.target.value)}>
            <option value="">{lista.length ? 'Elige…' : 'Escribe para buscar'}</option>
            {lista.map((x) => (
              <option key={x.id} value={x.id} disabled={!!x.sa_operacion}>
                {nombre(x)}{x.sa_operacion ? ` (ya es la operación ${x.sa_operacion})` : ''}
              </option>
            ))}
          </select>
        </Campo>
      </div>
      <div><button className="primario chico" disabled={!p} onClick={() => p && asociar(p)}>Asociar la operación a este proyecto</button></div>
    </section>
  )
}
