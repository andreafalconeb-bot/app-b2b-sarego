// Equipos de la B2B a Smart Assistance con la plantilla de "Carga masiva"
// (Andrea, 14/dic/2026; migración 0173). La app llena la plantilla; la
// persona la sube allá y marca que la aceptaron. La B2B no escribe en
// Smart Assistance.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, ok } from '../lib/supabase'
import { usePermisos } from '../lib/sesion'
import { TIPOS_EQUIPO, etiqueta } from '../lib/catalogos'
import { Campo, ErrorMsg, Pill, mensajeError } from '../components/ui'
import { abrirLibro, escribirFilas, guardarLibro, type Libro } from '../lib/xlsx'
import { SA_TIPO_EQUIPO, claveSA } from '../lib/catalogoSA'
import { fabricanteModelo, filaEquipo, leerPlantillaEquipos, problemasEquipoSA, yaEstaEnSA, type EquipoParaSA, type PlantillaEquipos } from '../lib/plantillaEquiposSA'
import { AsociarOperacion, SEL_PROYECTO, nombre, type Proyecto } from './RegistroSA'

interface EquipoB2B {
  id: string
  codigo_cliente: string | null
  tipo: string
  marca: string | null
  modelo: string | null
  anio: number | null
  placa_serial: string | null
  sede: string | null
  activo: boolean
  sa_tipo_equipo: string | null
  sa_equipo: string | null
}

const mensajeEquipo = (m: string) => (/sa_equipo_uq/.test(m) ? 'Ese tag ya lo tiene otro equipo de este cliente.' : m)

export default function RegistroEquiposSA() {
  const permisos = usePermisos()
  const [archivo, setArchivo] = useState<{ nombre: string; libro: Libro; plantilla: PlantillaEquipos } | null>(null)
  const [operacion, setOperacion] = useState('')
  const [proyecto, setProyecto] = useState<Proyecto | null>(null)
  const [buscando, setBuscando] = useState(false)
  const [equipos, setEquipos] = useState<EquipoB2B[]>([])
  const [tags, setTags] = useState<Record<string, string>>({})
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [descargados, setDescargados] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const plantilla = archivo?.plantilla ?? null

  const abrir = async (f: File | undefined) => {
    setError(null)
    setHecho(null)
    setDescargados(null)
    setProyecto(null)
    setEquipos([])
    if (!f) return setArchivo(null)
    try {
      const libro = abrirLibro(await f.arrayBuffer())
      const p = leerPlantillaEquipos(libro)
      setArchivo({ nombre: f.name, libro, plantilla: p })
      setOperacion(p.listas.operacion?.length === 1 ? p.listas.operacion[0] : '')
    } catch (e) {
      setArchivo(null)
      setError(mensajeError(e))
    }
  }

  useEffect(() => {
    setProyecto(null)
    if (!operacion) return
    setBuscando(true)
    void supabase.from('b2b_proyectos').select(SEL_PROYECTO).eq('sa_operacion', operacion).maybeSingle().then(({ data }) => {
      setProyecto((data as Proyecto) ?? null)
      setBuscando(false)
    })
  }, [operacion])

  const cargar = async (p: Proyecto) => {
    const r = ok(
      await supabase
        .from('b2b_equipos')
        .select('id, codigo_cliente, tipo, marca, modelo, anio, placa_serial, sede, activo, sa_tipo_equipo, sa_equipo')
        .eq('proyecto_id', p.id)
        .eq('activo', true)
        .is('sa_registrado_at', null)
        .order('codigo_cliente'),
    ) as EquipoB2B[]
    setEquipos(r)
    setTags(Object.fromEntries(r.map((e) => [e.id, e.sa_equipo ?? e.placa_serial ?? ''])))
    return r
  }
  useEffect(() => {
    if (proyecto) void cargar(proyecto).then((r) => setMarcados(new Set(r.map((e) => e.id))))
  }, [proyecto?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const clases = plantilla?.listas.clase ?? []
  const claseDe = (e: EquipoB2B) => {
    const v = e.sa_tipo_equipo ?? SA_TIPO_EQUIPO[e.tipo] ?? null
    return v ? clases.find((c) => claveSA(c) === claveSA(v)) ?? v : null
  }
  const paraSA = (e: EquipoB2B): EquipoParaSA => ({
    operacion,
    clase: claseDe(e),
    tag: tags[e.id] ?? '',
    marca: e.marca,
    modelo: e.modelo,
    descripcion: [e.codigo_cliente, e.anio, e.sede].filter(Boolean).join(' · ') || null,
    activo: e.activo,
  })

  const filas = useMemo(() => {
    if (!plantilla) return []
    return equipos.map((e) => {
      const otros = equipos.filter((x) => x.id !== e.id && marcados.has(x.id)).map((x) => tags[x.id] ?? '')
      return { e, problemas: problemasEquipoSA(paraSA(e), plantilla, otros), ya: yaEstaEnSA(tags[e.id], plantilla) }
    })
  }, [equipos, plantilla, tags, marcados, operacion]) // eslint-disable-line react-hooks/exhaustive-deps
  const listos = filas.filter((f) => !f.problemas.length && marcados.has(f.e.id))

  const intentar = async (fn: () => Promise<void>) => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(mensajeEquipo(mensajeError(e)))
    }
  }

  const asociar = (p: Proyecto) =>
    intentar(async () => {
      ok(await supabase.from('b2b_proyectos').update({ sa_operacion: operacion }).eq('id', p.id))
      setProyecto({ ...p, sa_operacion: operacion })
    })

  const guardarClase = (e: EquipoB2B, v: string) =>
    intentar(async () => {
      ok(await supabase.from('b2b_equipos').update({ sa_tipo_equipo: v || null }).eq('id', e.id))
      setEquipos((xs) => xs.map((x) => (x.id === e.id ? { ...x, sa_tipo_equipo: v || null } : x)))
    })

  const guardarTag = (e: EquipoB2B) =>
    intentar(async () => {
      const v = (tags[e.id] ?? '').trim().toUpperCase() || null
      if (v === e.sa_equipo) return
      ok(await supabase.from('b2b_equipos').update({ sa_equipo: v }).eq('id', e.id))
      setEquipos((xs) => xs.map((x) => (x.id === e.id ? { ...x, sa_equipo: v } : x)))
    })

  /** Ya está en Smart Assistance (su tag vino en la plantilla o se cargó a mano): no se vuelve a enviar. */
  const yaEsta = (e: EquipoB2B) =>
    intentar(async () => {
      const tag = (tags[e.id] ?? '').trim().toUpperCase()
      if (!tag) throw new Error('Escribe el tag con el que está en Smart Assistance.')
      ok(await supabase.from('b2b_equipos').update({ sa_equipo: tag, sa_registrado_at: new Date().toISOString() }).eq('id', e.id))
      setHecho(`${e.codigo_cliente ?? tag} quedó como registrado en Smart Assistance.`)
      await cargar(proyecto!)
    })

  const descargar = () =>
    intentar(async () => {
      if (!archivo || !plantilla || !listos.length) return
      // Tag y tipo quedan guardados en el equipo para la próxima vez
      for (const { e } of listos) {
        const tag = (tags[e.id] ?? '').trim().toUpperCase()
        const clase = claseDe(e)
        if (tag !== e.sa_equipo || clase !== e.sa_tipo_equipo)
          ok(await supabase.from('b2b_equipos').update({ sa_equipo: tag, sa_tipo_equipo: clase }).eq('id', e.id))
      }
      const datos = listos.map((f) => filaEquipo(paraSA(f.e), plantilla))
      const bytes = guardarLibro(escribirFilas(archivo.libro, plantilla.hoja, 2, datos))
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `carga-equipos-${operacion}-${new Date().toISOString().slice(0, 10)}.xlsx`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
      setDescargados(listos.map((f) => f.e.id))
      setHecho(null)
    })

  const marcarRegistrados = () =>
    intentar(async () => {
      if (!descargados?.length) return
      ok(await supabase.from('b2b_equipos').update({ sa_registrado_at: new Date().toISOString() }).in('id', descargados))
      setHecho(`${descargados.length} equipo(s) quedaron como registrados en Smart Assistance.`)
      setDescargados(null)
      await cargar(proyecto!)
    })

  if (permisos.soloLectura) return <div className="aviso">Tu rol solo lee: no registra equipos en el laboratorio.</div>

  return (
    <>
      <div className="titulo-pagina">
        <div>
          <h1>Registrar equipos en Smart Assistance</h1>
          <div className="sec chico">
            Mientras no haya API: en Smart Assistance entra a <b>Equipos y Componentes → Equipos → Carga masiva</b>, elige <b>solo la operación
            del cliente</b> y baja la plantilla. Súbela aquí: la app la llena con los equipos de ese cliente que aún no están allá. Después subes
            el archivo en la misma Carga masiva y marcas aquí que los aceptaron.
          </div>
        </div>
        <div className="fila">
          <Link className="boton" to="/smart-assistance">Muestras</Link>
        </div>
      </div>

      <section className="tarjeta pila" style={{ marginBottom: 12 }}>
        <Campo etiqueta="1. Plantilla de carga masiva de equipos (.xlsx)">
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => void abrir(e.target.files?.[0])} />
        </Campo>
        {plantilla && (
          <span className="sec chico">
            {archivo?.nombre} · {plantilla.existentes.length} equipo(s) ya están en Smart Assistance (vienen en la plantilla; el archivo que
            descargas lleva solo los nuevos).
          </span>
        )}
        {plantilla && (plantilla.listas.operacion?.length ?? 0) > 1 && (
          <Campo etiqueta="Operación (la plantilla trae varias: elige la del cliente)">
            <select value={operacion} onChange={(e) => setOperacion(e.target.value)}>
              <option value="">Elige…</option>
              {plantilla.listas.operacion!.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </Campo>
        )}
      </section>

      <ErrorMsg error={error} />
      {hecho && <div className="aviso ok">{hecho}</div>}
      {plantilla && !(plantilla.listas.operacion?.length) && <div className="aviso">La plantilla no trae códigos de operación. Bájala de nuevo eligiendo la operación.</div>}
      {plantilla && operacion && !buscando && !proyecto && <AsociarOperacion operacion={operacion} asociar={(p) => void asociar(p)} />}

      {plantilla && proyecto && (
        <section className="tarjeta pila">
          <div>
            <b>2. {nombre(proyecto)}</b> <span className="sec chico">· operación {operacion}</span>{' '}
            <Link className="chico" to={`/proyecto/${proyecto.id}?p=equipos`}>Equipos y muestras</Link>
          </div>

          {!equipos.length ? (
            <div className="sec">Todos los equipos activos de este cliente ya están registrados en Smart Assistance.</div>
          ) : (
            <div className="tabla-wrap">
              <table>
                <thead>
                  <tr><th></th><th>Equipo</th><th>Tag en SA</th><th>Tipo en SA</th><th>Fabricante · modelo en SA</th><th></th></tr>
                </thead>
                <tbody>
                  {filas.map(({ e, problemas, ya }) => {
                    const fm = fabricanteModelo(paraSA(e), plantilla)
                    const clase = claseDe(e)
                    return (
                      <tr key={e.id}>
                        <td>
                          <input
                            type="checkbox"
                            disabled={problemas.length > 0}
                            checked={!problemas.length && marcados.has(e.id)}
                            onChange={(ev) => setMarcados((s) => { const n = new Set(s); if (ev.target.checked) n.add(e.id); else n.delete(e.id); return n })}
                          />
                        </td>
                        <td className="chico">
                          {[e.codigo_cliente, etiqueta(TIPOS_EQUIPO, e.tipo), e.marca, e.modelo, e.anio].filter(Boolean).join(' · ')}
                          {e.placa_serial ? <div className="sec">placa / serial {e.placa_serial}</div> : null}
                        </td>
                        <td>
                          <input
                            className="mono"
                            style={{ maxWidth: 130 }}
                            value={tags[e.id] ?? ''}
                            onChange={(ev) => setTags((t) => ({ ...t, [e.id]: ev.target.value }))}
                            onBlur={() => void guardarTag(e)}
                            placeholder="Placa"
                          />
                        </td>
                        <td>
                          <select value={clase ?? ''} onChange={(ev) => void guardarClase(e, ev.target.value)}>
                            <option value="">Elige…</option>
                            {clase && !clases.includes(clase) && <option value={clase}>{clase}</option>}
                            {clases.map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </td>
                        <td className="chico">
                          {fm.fabricante ? (fm.otroFabricante ? <>OTRO <span className="sec">({fm.otroFabricante})</span></> : fm.fabricante) : '—'}
                          {' · '}
                          {fm.modelo ? (fm.otroModelo ? <>OTRO <span className="sec">({fm.otroModelo})</span></> : fm.modelo) : '—'}
                        </td>
                        <td className="chico">
                          {ya ? (
                            <div className="pila" style={{ gap: 4 }}>
                              <Pill tono="ok">ya está en Smart Assistance</Pill>
                              <button className="chico" onClick={() => void yaEsta(e)}>Marcar como registrado</button>
                            </div>
                          ) : problemas.length ? (
                            <span style={{ color: 'var(--critico, #b42318)' }}>{problemas.join('; ')}</span>
                          ) : (
                            <Pill tono="ok">listo</Pill>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          <span className="sec chico">
            El tag es el código único del equipo en Smart Assistance: los que ya están allá usan la placa. Si la marca o el modelo no están en
            su lista, van como OTRO con el nombre aparte (así lo hace Smart Assistance). El tipo y el tag quedan guardados en el equipo. Los
            componentes se registran aparte; la columna CODIGO DE COMPONENTE se deja vacía.
          </span>

          <div className="fila">
            <button className="primario" disabled={!listos.length} onClick={() => void descargar()}>Descargar plantilla llena ({listos.length})</button>
          </div>

          {descargados && (
            <div className="aviso" style={{ margin: 0 }}>
              <div>
                3. Sube el archivo en Smart Assistance (Equipos → Carga masiva, misma operación). <b>Cuando Smart Assistance lo acepte</b>,
                márcalos aquí para no volver a enviarlos. Si rechaza alguno, corrige y vuelve a descargar.
              </div>
              <div className="fila" style={{ marginTop: 8 }}>
                <button className="primario chico" onClick={() => void marcarRegistrados()}>Smart Assistance los aceptó: marcar {descargados.length} como registrados</button>
                <button className="chico" onClick={() => setDescargados(null)}>Todavía no</button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  )
}
