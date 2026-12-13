import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase, ok } from '../lib/supabase'
import { usePermisos } from '../lib/sesion'
import type { Fluido, Parametro, Semaforo } from '../lib/tipos'
import { COMPONENTES, SEMAFORO, TIPOS_EQUIPO, etiqueta } from '../lib/catalogos'
import { codigoMuestra, fecha, numero } from '../lib/formato'
import { Campo, ErrorMsg, Pill, PillSemaforo, PuntoSemaforo, mensajeError } from '../components/ui'
import { subirDocumento } from '../components/proyecto/Documentos'
import { claveEquipoLab, leerInformeLab, lineasDelPdf, type InformeLab } from '../lib/pdfLab'
import { resultadosDelLibro } from '../lib/excelLab'
import { abrirLibro } from '../lib/xlsx'
import { REFERENCIA_NUEVO, peor, semaforoIso, semaforoPorLimites, type Contexto, type Limite } from '../lib/semaforo'

/** El punto de muestreo con lo necesario para el semáforo y para mostrarlo. */
interface PuntoLab {
  id: string
  proyecto_id: string
  equipo_id: string
  componente: string
  descripcion: string | null
  sa_componente: string | null
  fluido_codigo: string | null
  visc40_nuevo: number | null
  visc100_nuevo: number | null
  tbn_nuevo: number | null
  b2b_equipos: { tipo: string | null; marca: string | null; modelo: string | null; codigo_cliente: string | null } | null
  b2b_proyectos: { razon_social: string; nombre_comercial: string | null } | null
}

interface MuestraLab {
  id: string
  numero: number
  estado: string
  fecha_toma: string | null
  numero_botella: string | null
  numero_lab: string | null
  sa_registrada_at: string | null
  horas_aceite: number | null
  km_aceite: number | null
  lubricante: string | null
  punto_id: string
}

type Como = 'muestra_fija' | 'botella' | 'numero_lab' | 'componente_sa' | 'equipo_recordado' | 'elegido'

interface Destino {
  punto: PuntoLab
  muestra: MuestraLab | null // null = se crea una muestra nueva en el punto
  como: Como
  conResultados: number
}

interface Item {
  id: string
  archivo: File
  /** 'excel': una fila del Excel de resultados de Smart Assistance (el archivo no se guarda: trae a varios clientes). */
  fuente: 'pdf' | 'excel'
  leyendo: boolean
  informe?: InformeLab
  error?: string
  destino?: Destino | null
  recordar: boolean
  reemplazar: boolean
  guardando?: boolean
  guardada?: { muestraId: string; numero: number }
}

const SEL_PUNTO =
  'id, proyecto_id, equipo_id, componente, descripcion, sa_componente, fluido_codigo, visc40_nuevo, visc100_nuevo, tbn_nuevo, b2b_equipos(tipo, marca, modelo, codigo_cliente), b2b_proyectos(razon_social, nombre_comercial)'
const SEL_MUESTRA = 'id, numero, estado, fecha_toma, numero_botella, numero_lab, sa_registrada_at, horas_aceite, km_aceite, lubricante, punto_id'
const ANTES_DEL_RESULTADO = ['programada', 'kit_entregado', 'tomada', 'enviada', 'recibida_lab']

const COMO: Record<Como, string> = {
  muestra_fija: 'la muestra desde la que abriste esta pantalla',
  botella: 'el número de botella',
  numero_lab: 'el número del laboratorio',
  componente_sa: 'el código del componente en Smart Assistance',
  equipo_recordado: 'el equipo del laboratorio, asociado antes a este punto',
  elegido: 'lo elegiste tú',
}

async function cargarPunto(id: string): Promise<PuntoLab> {
  return ok(await supabase.from('b2b_puntos_muestreo').select(SEL_PUNTO).eq('id', id).single()) as unknown as PuntoLab
}

async function contarResultados(muestraId: string) {
  const { count } = await supabase.from('b2b_resultados').select('id', { count: 'exact', head: true }).eq('muestra_id', muestraId)
  return count ?? 0
}

async function destinoDeMuestra(m: MuestraLab, como: Como): Promise<Destino> {
  return { punto: await cargarPunto(m.punto_id), muestra: m, como, conResultados: await contarResultados(m.id) }
}

/** Busca a qué muestra o punto va el informe: botella, número de laboratorio o equipo recordado. */
async function buscarDestino(inf: InformeLab, muestraFija: string | null): Promise<Destino | null> {
  if (muestraFija) {
    const m = ok(await supabase.from('b2b_muestras').select(SEL_MUESTRA).eq('id', muestraFija).single()) as MuestraLab
    return destinoDeMuestra(m, 'muestra_fija')
  }
  if (inf.botella) {
    const esc = inf.botella.replace(/[\\%_]/g, (c) => '\\' + c)
    const { data } = await supabase.from('b2b_muestras').select(SEL_MUESTRA).ilike('numero_botella', esc).neq('estado', 'anulada').limit(1)
    if (data?.length) return destinoDeMuestra(data[0] as MuestraLab, 'botella')
  }
  if (inf.numeroLab) {
    const { data } = await supabase.from('b2b_muestras').select(SEL_MUESTRA).eq('numero_lab', inf.numeroLab).neq('estado', 'anulada').limit(1)
    if (data?.length) return destinoDeMuestra(data[0] as MuestraLab, 'numero_lab')
  }
  if (inf.idComponente) {
    const p = await puntoPorComponenteSA(inf.idComponente, inf.operacion)
    if (p) return { punto: p, muestra: null, como: 'componente_sa', conResultados: 0 }
  }
  const { data: alias } = await supabase.from('b2b_lab_equipos').select('punto_id').eq('clave', claveEquipoLab(inf)).maybeSingle()
  if (alias) return { punto: await cargarPunto(alias.punto_id as string), muestra: null, como: 'equipo_recordado', conResultados: 0 }
  return null
}

const simple = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\b(C\.?A|S\.?A|S\.?R\.?L)\.?\s*$/, '').replace(/[^A-Z0-9]+/g, '')

/** El punto con ese código de componente de Smart Assistance; si varios clientes lo usan, el de la operación. */
async function puntoPorComponenteSA(codigo: string, operacion: string | null): Promise<PuntoLab | null> {
  const esc = codigo.trim().replace(/[\\%_]/g, (c) => '\\' + c)
  const { data } = await supabase.from('b2b_puntos_muestreo').select(SEL_PUNTO).ilike('sa_componente', esc).eq('activo', true)
  const ps = (data as unknown as PuntoLab[]) ?? []
  if (ps.length <= 1) return ps[0] ?? null
  const op = simple(operacion)
  const delCliente = ps.filter((p) => op && [p.b2b_proyectos?.razon_social, p.b2b_proyectos?.nombre_comercial].some((n) => simple(n) && (simple(n).includes(op) || op.includes(simple(n)))))
  return delCliente.length === 1 ? delCliente[0] : null
}

const nombreProyecto = (p: PuntoLab) => p.b2b_proyectos?.nombre_comercial || p.b2b_proyectos?.razon_social || 'Proyecto'
const textoPunto = (p: PuntoLab) =>
  [p.b2b_equipos?.codigo_cliente, etiqueta(TIPOS_EQUIPO, p.b2b_equipos?.tipo ?? null), p.b2b_equipos?.marca, p.b2b_equipos?.modelo].filter(Boolean).join(' · ') +
  ' · ' +
  etiqueta(COMPONENTES, p.componente) +
  (p.descripcion ? ' (' + p.descripcion + ')' : '')

const diasEntre = (a: string | null, b: string | null) =>
  a && b ? Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a.slice(0, 10) + 'T12:00:00').getTime()) / 86400000) : null

export default function ImportarLab() {
  const [params] = useSearchParams()
  const muestraFija = params.get('muestra')
  const permisos = usePermisos()
  const [items, setItems] = useState<Item[]>([])
  const [avisosExcel, setAvisosExcel] = useState<string[]>([])
  const [parametros, setParametros] = useState<Parametro[]>([])
  const [fluidos, setFluidos] = useState<Fluido[]>([])
  const [limites, setLimites] = useState<Record<string, Limite[]>>({})

  useEffect(() => {
    void Promise.all([supabase.from('b2b_parametros').select('*').order('orden'), supabase.from('b2b_fluidos').select('*')]).then(([pa, fl]) => {
      setParametros((pa.data as Parametro[]) ?? [])
      setFluidos((fl.data as Fluido[]) ?? [])
    })
  }, [])

  // Límites del cliente de cada proyecto que aparece
  useEffect(() => {
    const faltan = [...new Set(items.map((i) => i.destino?.punto.proyecto_id).filter((x): x is string => !!x && !(x in limites)))]
    for (const p of faltan) {
      setLimites((l) => ({ ...l, [p]: [] }))
      void supabase.from('b2b_limites').select('*').eq('proyecto_id', p).then(({ data }) => setLimites((l) => ({ ...l, [p]: (data as Limite[]) ?? [] })))
    }
  }, [items, limites])

  const cambiar = (id: string, c: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...c } : x)))

  const agregar = async (archivos: FileList | null) => {
    const todos = [...(archivos ?? [])]
    for (const x of todos.filter((f) => /\.xlsx$/i.test(f.name))) await agregarExcel(x)
    const nuevos = todos.filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf')
    const its: Item[] = nuevos.map((archivo) => ({ id: crypto.randomUUID(), archivo, fuente: 'pdf', leyendo: true, recordar: true, reemplazar: false }))
    setItems((xs) => [...xs, ...its])
    for (const it of its) {
      try {
        const informe = leerInformeLab(await lineasDelPdf(it.archivo))
        const destino = await buscarDestino(informe, its.length === 1 ? muestraFija : null)
        cambiar(it.id, { leyendo: false, informe, destino })
      } catch (e) {
        cambiar(it.id, { leyendo: false, error: 'No pude leer este PDF: ' + mensajeError(e) })
      }
    }
  }

  // El Excel de "Descargar resultados": una tarjeta por muestra con resultados
  const agregarExcel = async (archivo: File) => {
    try {
      const r = resultadosDelLibro(abrirLibro(await archivo.arrayBuffer()))
      setAvisosExcel((a) => [...a, ...r.avisos.map((x) => `${archivo.name}: ${x}`)])
      const its: Item[] = r.informes.map((informe) => ({ id: crypto.randomUUID(), archivo, fuente: 'excel', leyendo: true, informe, recordar: true, reemplazar: false }))
      setItems((xs) => [...xs, ...its])
      for (const it of its) {
        try {
          cambiar(it.id, { leyendo: false, destino: await buscarDestino(it.informe!, null) })
        } catch (e) {
          cambiar(it.id, { leyendo: false, error: mensajeError(e) })
        }
      }
    } catch (e) {
      setAvisosExcel((a) => [...a, `${archivo.name}: no pude leerlo. ${mensajeError(e)}`])
    }
  }

  if (permisos.soloLectura) return <div className="aviso">Tu rol solo lee: no puede cargar resultados.</div>

  return (
    <>
      <div className="titulo-pagina">
        <div>
          <h1>Leer resultados del laboratorio</h1>
          <div className="sec chico">
            Sube el <b>Excel</b> de Smart Assistance (Descargar resultados → formato excel) o los <b>PDF</b> de sus informes, también los viejos
            para tener la tendencia. La app lee los valores sin IA y los ubica por el <b>número de botella</b>; si no lo encuentra, por el
            número del laboratorio, el código del componente en Smart Assistance o el equipo que ya asociaste antes. Revisas y guardas.
          </div>
        </div>
        <Link className="boton" to="/muestras">Ver muestras</Link>
      </div>

      <section className="tarjeta pila" style={{ marginBottom: 12 }}>
        <input
          type="file"
          accept="application/pdf,.pdf,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          multiple
          onChange={(e) => void agregar(e.target.files)}
        />
        {muestraFija && <span className="sec chico">Un solo PDF va a la muestra desde la que entraste.</span>}
        <span className="sec chico">El Excel trae a varios clientes: se guardan sus valores en cada muestra, pero el archivo no se adjunta a ningún proyecto.</span>
        {avisosExcel.length > 0 && (
          <div className="aviso chico" style={{ margin: 0 }}>
            {avisosExcel.map((a, i) => <div key={i}>{a}</div>)}
          </div>
        )}
      </section>

      <div className="pila">
        {items.map((it) => (
          <TarjetaInforme
            key={it.id}
            it={it}
            parametros={parametros}
            fluidos={fluidos}
            limites={it.destino ? limites[it.destino.punto.proyecto_id] ?? [] : []}
            cambiar={(c) => cambiar(it.id, c)}
            quitar={() => setItems((xs) => xs.filter((x) => x.id !== it.id))}
          />
        ))}
      </div>
    </>
  )
}

function TarjetaInforme({ it, parametros, fluidos, limites, cambiar, quitar }: {
  it: Item
  parametros: Parametro[]
  fluidos: Fluido[]
  limites: Limite[]
  cambiar: (c: Partial<Item>) => void
  quitar: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const inf = it.informe
  const dest = it.destino
  const nombreFuente = it.fuente === 'excel' ? `${it.archivo.name} · ${it.informe?.botella ?? ''}` : it.archivo.name
  if (it.leyendo) return <section className="tarjeta">Leyendo {nombreFuente}…</section>
  if (it.error || !inf)
    return (
      <section className="tarjeta pila">
        <b>{nombreFuente}</b>
        <ErrorMsg error={it.error ?? 'Sin datos.'} />
        <div><button className="chico" onClick={quitar}>Quitar</button></div>
      </section>
    )

  // Semáforo con los límites del cliente (los del laboratorio son referencia)
  const fluido = dest ? fluidos.find((f) => f.codigo === dest.punto.fluido_codigo) ?? null : null
  const ctx = (codigo: string): Contexto | null => {
    if (!dest) return null
    const campo = REFERENCIA_NUEVO[codigo]
    const refFluido = campo ? { visc40_nuevo: fluido?.visc40_ref, visc100_nuevo: fluido?.visc100_ref, tbn_nuevo: fluido?.tbn_ref }[campo] ?? null : null
    return {
      componente: dest.punto.componente,
      tipoEquipo: dest.punto.b2b_equipos?.tipo ?? null,
      fluido: dest.punto.fluido_codigo,
      proyectoId: dest.punto.proyecto_id,
      referencia: campo ? dest.punto[campo] ?? refFluido : null,
    }
  }
  const semaforo = (codigo: string, valor: number | null, texto: string | null): Semaforo | null => {
    const c = ctx(codigo)
    if (!c) return null
    if (codigo === 'iso4406') return texto ? semaforoIso(limites, texto, c) : null
    return valor == null ? null : semaforoPorLimites(limites, codigo, valor, c)
  }
  const conocidos = inf.valores.filter((v) => v.codigo && parametros.some((p) => p.codigo === v.codigo))
  const semLimites = peor(...conocidos.map((v) => semaforo(v.codigo!, v.valor, v.texto)))

  const avisos = [...inf.avisos]
  const transito = diasEntre(inf.fechaToma, inf.fechaRecepcion)
  if (transito != null && transito > 10) avisos.push(`La muestra tardó ${transito} días en llegar al laboratorio: un problema serio se habría visto tarde.`)
  if (inf.usoComponente == null) avisos.push('El informe no trae las horas o km del componente: sin ellas la tendencia pierde precisión.')
  if (inf.usoAceite == null) avisos.push('El informe no trae las horas o km del aceite.')
  if (!limites.length && dest) avisos.push('Este cliente no tiene límites del semáforo: se guarda sin semáforo automático.')
  const botellaDistinta =
    dest?.muestra?.numero_botella && inf.botella && dest.muestra.numero_botella.trim().toUpperCase() !== inf.botella.trim().toUpperCase()
  const yaCargada = !!dest?.muestra && dest.conResultados > 0

  const guardar = async () => {
    if (!dest) return
    if (botellaDistinta) return setError('La muestra tiene otra botella. Revisa que sea la correcta.')
    if (yaCargada && !it.reemplazar) return setError('Esa muestra ya tiene resultados. Marca "Reemplazar" si este informe es el correcto.')
    setError(null)
    cambiar({ guardando: true })
    try {
      const datosLab = {
        laboratorio: inf.laboratorio, cliente: inf.cliente, operacion: inf.operacion, equipo: inf.equipo, id_componente: inf.idComponente,
        componente: inf.componente, marca: inf.marca, modelo: inf.modelo, contacto: inf.contacto, producto: inf.producto,
        nivel_servicio: inf.nivelServicio, solicitud: inf.solicitud, estado: inf.estadoTexto, comentario: inf.comentario,
        uso_componente: inf.usoComponente, unidad_uso_componente: inf.unidadUsoComponente, fecha_informe: inf.fechaInforme, archivo: it.archivo.name,
        fuente: it.fuente,
        ...(inf.extra ?? {}),
        ...(it.fuente === 'excel'
          ? { estados_lab: Object.fromEntries(conocidos.filter((v) => v.estadoLab).map((v) => [v.codigo!, v.estadoLab!])) }
          : {}),
      }
      const ahora = new Date().toISOString()
      const enKm = /km|kil/i.test(inf.unidadUsoAceite ?? '')
      const comun = {
        fecha_recepcion_lab: inf.fechaRecepcion,
        fecha_resultado: inf.fechaInforme,
        semaforo_lab: inf.estado,
        semaforo_limites: semLimites,
        datos_lab: datosLab,
      }
      let muestraId: string
      let numeroM: number
      if (dest.muestra) {
        const m = dest.muestra
        const cambios: Record<string, unknown> = { ...comun }
        if (!m.numero_botella && inf.botella) Object.assign(cambios, { numero_botella: inf.botella, botella_verificacion: 'pdf', botella_verificada_at: new Date().toISOString() })
        if (!m.numero_lab && inf.numeroLab) cambios.numero_lab = inf.numeroLab
        if (!m.fecha_toma && inf.fechaToma) cambios.fecha_toma = inf.fechaToma + 'T12:00:00'
        if (m.horas_aceite == null && m.km_aceite == null && inf.usoAceite != null) cambios[enKm ? 'km_aceite' : 'horas_aceite'] = inf.usoAceite
        if (!m.lubricante && inf.producto) cambios.lubricante = inf.producto
        if (ANTES_DEL_RESULTADO.includes(m.estado)) cambios.estado = 'resultado_cargado'
        if (!m.sa_registrada_at) cambios.sa_registrada_at = ahora // si el laboratorio la reporta, está registrada
        ok(await supabase.from('b2b_muestras').update(cambios).eq('id', m.id))
        muestraId = m.id
        numeroM = m.numero
      } else {
        const fila = {
          id: crypto.randomUUID(),
          punto_id: dest.punto.id,
          estado: 'resultado_cargado',
          fecha_toma: inf.fechaToma ? inf.fechaToma + 'T12:00:00' : null,
          numero_botella: inf.botella,
          ...(inf.botella ? { botella_verificacion: 'pdf', botella_verificada_at: new Date().toISOString() } : {}),
          numero_lab: inf.numeroLab,
          sa_registrada_at: ahora,
          lubricante: inf.producto,
          [enKm ? 'km_aceite' : 'horas_aceite']: inf.usoAceite,
          ...comun,
        }
        const r = ok(await supabase.from('b2b_muestras').insert(fila).select('id, numero').single()) as { id: string; numero: number }
        muestraId = r.id
        numeroM = r.numero
      }
      const filas = conocidos.map((v) => ({
        muestra_id: muestraId,
        parametro_codigo: v.codigo!,
        valor: v.valor,
        valor_texto: v.texto,
        unidad: parametros.find((p) => p.codigo === v.codigo)?.unidad ?? v.unidad,
        semaforo: semaforo(v.codigo!, v.valor, v.texto),
        origen: it.fuente,
        lab_min: v.labMin,
        lab_max: v.labMax,
      }))
      if (filas.length) ok(await supabase.from('b2b_resultados').upsert(filas, { onConflict: 'muestra_id,parametro_codigo' }))
      // El punto aprende su código de componente de Smart Assistance
      if (inf.idComponente && !dest.punto.sa_componente)
        await supabase.from('b2b_puntos_muestreo').update({ sa_componente: inf.idComponente }).eq('id', dest.punto.id)
      if (it.recordar && dest.como !== 'equipo_recordado' && dest.como !== 'componente_sa')
        await supabase
          .from('b2b_lab_equipos')
          .upsert({ clave: claveEquipoLab(inf), texto: [inf.operacion, inf.equipo, inf.idComponente, inf.componente, inf.marca, inf.modelo].filter(Boolean).join(' · '), punto_id: dest.punto.id }, { onConflict: 'clave' })
      if (it.fuente === 'pdf')
        await subirDocumento({
        proyectoId: dest.punto.proyecto_id,
        archivo: it.archivo,
        categoria: 'analisis_aceite',
        muestraId,
        equipoId: dest.punto.equipo_id,
        descripcion: `${codigoMuestra(numeroM)} · informe ${inf.botella ?? inf.numeroLab ?? ''}`.trim(),
      })
      cambiar({ guardando: false, guardada: { muestraId, numero: numeroM } })
    } catch (e) {
      cambiar({ guardando: false })
      setError(mensajeError(e))
    }
  }

  // Del Excel vuelven también las ya cargadas: se muestran en una línea
  if (it.fuente === 'excel' && yaCargada && !it.reemplazar && !it.guardada)
    return (
      <section className="tarjeta fila-entre">
        <span className="chico">
          <b className="mono">{inf.botella}</b> · ya cargada en <Link to={`/muestra/${dest!.muestra!.id}`}>{codigoMuestra(dest!.muestra!.numero)}</Link> ({dest!.conResultados} resultados)
        </span>
        <span className="fila">
          <label className="check chico"><input type="checkbox" checked={it.reemplazar} onChange={(e) => cambiar({ reemplazar: e.target.checked })} /> Reemplazar</label>
          <button className="chico" onClick={quitar}>Quitar</button>
        </span>
      </section>
    )

  return (
    <section className="tarjeta pila">
      <div className="fila-entre">
        <div className="min0">
          <div className="fila">
            <b className="mono">{inf.botella ?? 'sin botella'}</b>
            <span className="sec chico">lab {inf.numeroLab ?? '—'}</span>
            <PillSemaforo s={inf.estado} />
            <span className="sec chico">según el laboratorio</span>
          </div>
          <div className="chico">
            <b>{inf.operacion ?? '—'}</b> · {[inf.equipo, inf.idComponente, inf.componente, inf.marca, inf.modelo].filter(Boolean).join(' · ')}
          </div>
          <div className="sec chico">
            Tomada {fecha(inf.fechaToma)} · recibida {fecha(inf.fechaRecepcion)} · informe {fecha(inf.fechaInforme)} · aceite {numero(inf.usoAceite)} {inf.unidadUsoAceite ?? ''} ·{' '}
            {inf.producto ?? 'producto sin indicar'} · {nombreFuente}
          </div>
        </div>
        {!it.guardada && <button className="chico" onClick={quitar}>Quitar</button>}
      </div>

      {avisos.length > 0 && (
        <div className="aviso chico" style={{ margin: 0 }}>
          {avisos.map((a, i) => <div key={i}>{a}</div>)}
        </div>
      )}

      {/* A dónde va */}
      {it.guardada ? (
        <div className="aviso ok" style={{ margin: 0 }}>
          Guardado en <Link to={`/muestra/${it.guardada.muestraId}`}>{codigoMuestra(it.guardada.numero)}</Link>. Falta que el ingeniero lo interprete y confirme el semáforo final.
        </div>
      ) : dest ? (
        <div className="pila" style={{ gap: 4 }}>
          <div>
            Va a <b>{nombreProyecto(dest.punto)}</b> · {textoPunto(dest.punto)} ·{' '}
            {dest.muestra ? <Link to={`/muestra/${dest.muestra.id}`}>{codigoMuestra(dest.muestra.numero)}</Link> : <Pill tono="acento">muestra nueva</Pill>}
          </div>
          <span className="sec chico">Lo encontré por {COMO[dest.como]}. Revisa que el equipo del laboratorio sea este.</span>
          {botellaDistinta && <div className="aviso error" style={{ margin: 0 }}>Esa muestra tiene la botella {dest.muestra!.numero_botella}: no coincide.</div>}
          {yaCargada && (
            <label className="check">
              <input type="checkbox" checked={it.reemplazar} onChange={(e) => cambiar({ reemplazar: e.target.checked })} /> Esa muestra ya tiene {dest.conResultados} resultados: reemplazarlos con este informe
            </label>
          )}
          <div className="fila">
            <button className="chico" onClick={() => cambiar({ destino: null })}>No es este: elegir otro</button>
          </div>
        </div>
      ) : (
        <ElegirPunto inf={inf} elegir={(d) => cambiar({ destino: d })} />
      )}

      <div className="tabla-wrap">
        <table>
          <thead><tr><th>Parámetro</th><th>Valor</th><th>{it.fuente === 'excel' ? 'Estado del lab' : 'Límite del lab'}</th><th>Semáforo del cliente</th></tr></thead>
          <tbody>
            {inf.valores.map((v, i) => {
              const p = parametros.find((x) => x.codigo === v.codigo)
              const s = p ? semaforo(p.codigo, v.valor, v.texto) : null
              return (
                <tr key={i} style={p ? undefined : { opacity: 0.55 }}>
                  <td>{p?.nombre ?? v.etiqueta}{!p && <span className="sec chico"> · no se guarda</span>}</td>
                  <td className="num">{v.texto ?? v.valor ?? '—'} <span className="sec chico">{p?.unidad ?? v.unidad ?? ''}</span></td>
                  <td className="sec chico">
                    {it.fuente === 'excel'
                      ? v.estadoLab ? SEMAFORO[v.estadoLab] : '—'
                      : v.labMin != null || v.labMax != null ? `${v.labMin ?? '—'} – ${v.labMax ?? '—'}` : '—'}
                  </td>
                  <td>{s ? <span className="fila"><PuntoSemaforo s={s} /> {SEMAFORO[s]}</span> : <span className="sec chico">—</span>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <ErrorMsg error={error} />
      {!it.guardada && dest && (
        <div className="fila">
          <button className="primario" disabled={it.guardando} onClick={() => void guardar()}>
            {it.guardando ? 'Guardando…' : `Guardar ${conocidos.length} resultados`}
          </button>
          {dest.como !== 'equipo_recordado' && dest.como !== 'componente_sa' && (
            <label className="check chico">
              <input type="checkbox" checked={it.recordar} onChange={(e) => cambiar({ recordar: e.target.checked })} /> Recordar que este equipo del laboratorio es este punto
            </label>
          )}
          {semLimites && <span className="chico">Semáforo con los límites del cliente: <PillSemaforo s={semLimites} /></span>}
        </div>
      )}
    </section>
  )
}

/** Cuando el informe no se ubica solo: elegir el proyecto, el punto y, si hay, la muestra abierta. */
function ElegirPunto({ inf, elegir }: { inf: InformeLab; elegir: (d: Destino) => void }) {
  const [buscar, setBuscar] = useState(inf.operacion?.replace(/\b(C\.?A\.?|S\.?A\.?)\s*$/i, '').trim() ?? '')
  const [proyectos, setProyectos] = useState<{ id: string; razon_social: string; nombre_comercial: string | null }[]>([])
  const [proyecto, setProyecto] = useState<string>('')
  const [puntos, setPuntos] = useState<PuntoLab[]>([])
  const [punto, setPunto] = useState<string>('')
  const [abiertas, setAbiertas] = useState<MuestraLab[]>([])
  const [muestra, setMuestra] = useState<string>('')

  useEffect(() => {
    const t = buscar.trim()
    if (t.length < 2) return setProyectos([])
    const q = t.replace(/[\\%_,()]/g, ' ')
    void supabase
      .from('b2b_proyectos')
      .select('id, razon_social, nombre_comercial')
      .or(`razon_social.ilike.%${q}%,nombre_comercial.ilike.%${q}%`)
      .limit(20)
      .then(({ data }) => setProyectos((data as typeof proyectos) ?? []))
  }, [buscar])

  useEffect(() => {
    setPunto('')
    setPuntos([])
    if (!proyecto) return
    void supabase
      .from('b2b_puntos_muestreo')
      .select(SEL_PUNTO)
      .eq('proyecto_id', proyecto)
      .eq('activo', true)
      .then(({ data }) => setPuntos((data as unknown as PuntoLab[]) ?? []))
  }, [proyecto])

  useEffect(() => {
    setMuestra('')
    setAbiertas([])
    if (!punto) return
    void supabase
      .from('b2b_muestras')
      .select(SEL_MUESTRA)
      .eq('punto_id', punto)
      .in('estado', ANTES_DEL_RESULTADO)
      .order('created_at', { ascending: false })
      .then(({ data }) => setAbiertas((data as MuestraLab[]) ?? []))
  }, [punto])

  const listo = async () => {
    const pt = puntos.find((p) => p.id === punto)
    if (!pt) return
    const m = abiertas.find((x) => x.id === muestra) ?? null
    elegir({ punto: pt, muestra: m, como: 'elegido', conResultados: m ? await contarResultados(m.id) : 0 })
  }

  return (
    <div className="pila" style={{ gap: 8 }}>
      <div className="aviso" style={{ margin: 0 }}>
        No encontré la botella {inf.botella ?? ''} en ninguna muestra. Elige el equipo y componente de este informe; si marcas "Recordar", la próxima vez
        lo ubico solo.
      </div>
      <div className="grid grid-3">
        <Campo etiqueta="Cliente o proyecto">
          <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Nombre del cliente" />
        </Campo>
        <Campo etiqueta="Proyecto">
          <select value={proyecto} onChange={(e) => setProyecto(e.target.value)}>
            <option value="">{proyectos.length ? 'Elige…' : 'Escribe para buscar'}</option>
            {proyectos.map((p) => <option key={p.id} value={p.id}>{p.nombre_comercial || p.razon_social}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Equipo y componente">
          <select value={punto} onChange={(e) => setPunto(e.target.value)} disabled={!proyecto}>
            <option value="">{proyecto && !puntos.length ? 'Sin puntos de muestreo' : 'Elige…'}</option>
            {puntos.map((p) => <option key={p.id} value={p.id}>{textoPunto(p)}</option>)}
          </select>
        </Campo>
      </div>
      {proyecto && !puntos.length && (
        <span className="sec chico">
          Este proyecto no tiene puntos de muestreo. Créalos en <Link to={`/proyecto/${proyecto}?p=equipos`}>Equipos y muestras</Link> y vuelve a subir el PDF.
        </span>
      )}
      {abiertas.length > 0 && (
        <Campo etiqueta="¿Es una muestra que ya está en la app?">
          <select value={muestra} onChange={(e) => setMuestra(e.target.value)}>
            <option value="">No: crear una muestra nueva</option>
            {abiertas.map((m) => (
              <option key={m.id} value={m.id}>{codigoMuestra(m.numero)} · {m.estado} · tomada {fecha(m.fecha_toma)}</option>
            ))}
          </select>
        </Campo>
      )}
      <div><button className="primario chico" disabled={!punto} onClick={() => void listo()}>Usar este punto</button></div>
    </div>
  )
}
