// Fichas técnicas de los lubricantes de SAREGO (Andrea, 14/dic/2026;
// migraciones 0170 y 0171). Los ingenieros revisan viscosidad a 40 y 100 °C
// y TBN del aceite nuevo contra la ficha vigente, una vez al año. Sin ficha,
// lo que el primer ingeniero pone en un punto queda para los siguientes.
import { useMemo, useState } from 'react'
import { supabase, ok } from '../lib/supabase'
import { nombreDe, usePermisos, useSesion } from '../lib/sesion'
import { fecha, fechaHora } from '../lib/formato'
import {
  MESES_REVISION, TEXTO_REVISION, estadoRevision, nombreDeProducto, pideMotivo, problemaValores, proximaRevision,
  type DatosLubricante, type EstadoRevision,
} from '../lib/fichaLubricante'
import type { ProductoCatalogo } from '../components/SelectorLubricante'
import { Campo, Cargando, ErrorMsg, Info, Modal, Pill, Vacio, mensajeError, useCarga } from '../components/ui'

interface Fila {
  nombre: string
  marca: string
  categoria: string | null
  ficha: string | null
  datos: DatosLubricante | null
  estado: EstadoRevision
}

interface Historia {
  id: string
  accion: 'primera_carga' | 'cambio' | 'revision'
  antes: Record<string, unknown> | null
  despues: Record<string, unknown> | null
  motivo: string | null
  por: string | null
  created_at: string
}

const TONO: Record<EstadoRevision, 'ok' | 'alerta' | 'critico' | 'ambar'> = {
  al_dia: 'ok', incompleta: 'ambar', por_revisar: 'alerta', sin_datos: 'critico',
}
const ACCION: Record<Historia['accion'], string> = { primera_carga: 'Primera carga', cambio: 'Cambio', revision: 'Revisada sin cambios' }

const num = (v: number | null) => (v == null ? '—' : String(v))

export default function Lubricantes() {
  const p = usePermisos()
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState<EstadoRevision | ''>('')
  const [editar, setEditar] = useState<Fila | null>(null)

  const { datos, error, cargando, recargar } = useCarga(async () => {
    const [cat, dat, fic] = await Promise.all([
      supabase.rpc('flota_catalogo_fluidos'),
      supabase.from('b2b_lubricante_datos').select('*'),
      supabase.from('productos').select('nombre, ficha_tecnica_url').eq('activo', true).not('ficha_tecnica_url', 'is', null),
    ])
    const catalogo = ok(cat) as ProductoCatalogo[]
    const porNombre = new Map((ok(dat) as DatosLubricante[]).map((d) => [d.nombre, d]))
    const fichas = new Map<string, string>()
    for (const f of (fic.data ?? []) as { nombre: string; ficha_tecnica_url: string }[]) fichas.set(nombreDeProducto(f.nombre), f.ficha_tecnica_url)
    const vistos = new Set<string>()
    const filas: Fila[] = []
    for (const c of catalogo) {
      if (vistos.has(c.nombre)) continue
      vistos.add(c.nombre)
      const d = porNombre.get(c.nombre) ?? null
      filas.push({ nombre: c.nombre, marca: c.marca, categoria: c.categoria, ficha: d?.fuente ?? fichas.get(c.nombre) ?? null, datos: d, estado: estadoRevision(d) })
    }
    return filas
  }, [])

  const filas = datos ?? []
  const conteo = useMemo(() => {
    const c: Record<string, number> = {}
    for (const f of filas) c[f.estado] = (c[f.estado] ?? 0) + 1
    return c
  }, [filas])
  const visibles = useMemo(() => {
    const t = q.trim().toUpperCase()
    return filas.filter((f) => (!filtro || f.estado === filtro) && (!t || `${f.marca} ${f.nombre}`.toUpperCase().includes(t)))
  }, [filas, q, filtro])

  return (
    <div className="pila">
      <h1>Lubricantes de SAREGO</h1>
      <p className="sec">
        Viscosidad a 40 y 100 °C y TBN del aceite nuevo, sacados de la ficha técnica. Con ellos se llena solo el punto de muestreo cuando
        eliges el producto. Cada {MESES_REVISION} meses hay que abrir la ficha vigente y comparar: casi siempre cambia solo el nivel de
        servicio, no los valores. Si el producto no tiene ficha, lo que el primer ingeniero pone en un punto queda guardado para todos los
        siguientes.
      </p>
      <div className="fila" style={{ flexWrap: 'wrap', gap: 8 }}>
        <input placeholder="Buscar producto" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 280 }} />
        {(['', 'por_revisar', 'sin_datos', 'incompleta', 'al_dia'] as const).map((e) => (
          <button key={e || 'todos'} className={filtro === e ? 'primario chico' : 'chico'} onClick={() => setFiltro(e)}>
            {e ? `${TEXTO_REVISION[e]} (${conteo[e] ?? 0})` : `Todos (${filas.length})`}
          </button>
        ))}
      </div>
      <ErrorMsg error={error} />
      {cargando && !datos ? <Cargando /> : visibles.length === 0 ? <Vacio>No hay productos con ese filtro.</Vacio> : (
        <div className="tabla-wrap">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Visc. 40 °C</th>
                <th>Visc. 100 °C</th>
                <th>TBN</th>
                <th>Ficha</th>
                <th>Revisión</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visibles.map((f) => (
                <tr key={f.nombre}>
                  <td>
                    <div>{f.nombre}</div>
                    <div className="sec chico">{f.marca}{f.categoria ? ` · ${f.categoria}` : ''}{f.datos?.origen === 'ingeniero' ? ' · valores del equipo, sin ficha' : ''}</div>
                  </td>
                  <td>{num(f.datos?.visc40 ?? null)}</td>
                  <td>{num(f.datos?.visc100 ?? null)}</td>
                  <td>{num(f.datos?.tbn ?? null)}</td>
                  <td>{f.ficha ? <a href={f.ficha} target="_blank" rel="noreferrer">Abrir</a> : <span className="sec">No hay</span>}</td>
                  <td>
                    <Pill tono={TONO[f.estado]}>{TEXTO_REVISION[f.estado]}</Pill>
                    {f.datos?.revisada_at && <div className="sec chico">{fecha(f.datos.revisada_at)} · próxima {fecha(proximaRevision(f.datos.revisada_at))}</div>}
                  </td>
                  <td><button className="chico" onClick={() => setEditar(f)}>{p.fichas ? 'Revisar' : 'Ver'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editar && <EditarFicha fila={editar} puede={p.fichas} onCerrar={() => setEditar(null)} onHecho={recargar} />}
    </div>
  )
}

function EditarFicha({ fila, puede, onCerrar, onHecho }: { fila: Fila; puede: boolean; onCerrar: () => void; onHecho: () => Promise<void> }) {
  const { usuarios } = useSesion()
  const d = fila.datos
  const [v40, setV40] = useState(d?.visc40?.toString() ?? '')
  const [v100, setV100] = useState(d?.visc100?.toString() ?? '')
  const [tbn, setTbn] = useState(d?.tbn?.toString() ?? '')
  const [fuente, setFuente] = useState(d?.fuente ?? fila.ficha ?? '')
  const [nota, setNota] = useState(d?.nota ?? '')
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const { datos: historia } = useCarga(
    async () => ok(await supabase.from('b2b_lubricante_historial').select('*').eq('nombre', fila.nombre).order('created_at', { ascending: false }).limit(30)) as Historia[],
    [fila.nombre],
  )

  const n = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')))
  const nuevo = { visc40: n(v40), visc100: n(v100), tbn: n(tbn) }
  const conMotivo = pideMotivo(d, nuevo)
  const sinCambios = !!d && !conMotivo && nuevo.visc40 === d.visc40 && nuevo.visc100 === d.visc100 && nuevo.tbn === d.tbn
    && (fuente.trim() || null) === (d.fuente ?? null) && (nota.trim() || null) === (d.nota ?? null)

  const correr = async (fn: () => Promise<void>) => {
    setError(null)
    setEnviando(true)
    try {
      await fn()
      onCerrar()
      await onHecho()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setEnviando(false)
    }
  }

  const guardar = () => correr(async () => {
    if ([nuevo.visc40, nuevo.visc100, nuevo.tbn].some((x) => x != null && Number.isNaN(x))) throw new Error('Escribe los valores como números.')
    const prob = problemaValores(nuevo)
    if (prob) throw new Error(prob)
    if (conMotivo && motivo.trim().length < 5) throw new Error('Cambiar un valor que ya estaba pide el motivo.')
    ok(await supabase.rpc('b2b_guardar_lubricante_datos', {
      p_nombre: fila.nombre, p_visc40: nuevo.visc40, p_visc100: nuevo.visc100, p_tbn: nuevo.tbn,
      p_fuente: fuente.trim() || null, p_nota: nota.trim() || null, p_motivo: motivo.trim() || null,
    }))
  })
  const revisada = () => correr(async () => {
    ok(await supabase.rpc('b2b_marcar_lubricante_revisado', { p_nombre: fila.nombre, p_nota: motivo.trim() || null }))
  })

  const pie = puede ? (
    <>
      <button onClick={onCerrar}>Cancelar</button>
      {d && sinCambios && <button className="primario" disabled={enviando} onClick={() => void revisada()}>Revisada: sigue igual</button>}
      {!sinCambios && <button className="primario" disabled={enviando} onClick={() => void guardar()}>Guardar</button>}
    </>
  ) : <button onClick={onCerrar}>Cerrar</button>

  return (
    <Modal abierto titulo={fila.nombre} onCerrar={onCerrar} pie={pie}>
      <p className="sec chico" style={{ marginTop: 0 }}>
        {fila.ficha ? <>Abre la <a href={fila.ficha} target="_blank" rel="noreferrer">ficha técnica</a> y compara los valores típicos. </> : 'Este producto no tiene ficha técnica cargada. '}
        {d?.revisada_at
          ? `Última revisión: ${fechaHora(d.revisada_at)}${d.revisada_por ? ` por ${nombreDe(usuarios, d.revisada_por)}` : ''}.`
          : 'Nadie la ha revisado todavía.'}
      </p>
      <div className="grid grid-2">
        <Campo etiqueta="Viscosidad a 40 °C (cSt)"><input type="number" step="any" inputMode="decimal" value={v40} disabled={!puede} onChange={(e) => setV40(e.target.value)} /></Campo>
        <Campo etiqueta="Viscosidad a 100 °C (cSt)"><input type="number" step="any" inputMode="decimal" value={v100} disabled={!puede} onChange={(e) => setV100(e.target.value)} /></Campo>
        <Campo etiqueta="TBN (mg KOH/g)"><input type="number" step="any" inputMode="decimal" value={tbn} disabled={!puede} onChange={(e) => setTbn(e.target.value)} /></Campo>
        <Campo etiqueta={<>Ficha técnica (enlace) <Info texto="El PDF de donde salen los valores. Vacío = los puso el equipo sin ficha." /></>}>
          <input value={fuente} disabled={!puede} onChange={(e) => setFuente(e.target.value)} placeholder="https://…" />
        </Campo>
      </div>
      <Campo etiqueta="Nota"><input value={nota} disabled={!puede} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: la ficha no trae TBN" /></Campo>
      {puede && (
        <Campo etiqueta={conMotivo ? 'Motivo del cambio (obligatorio)' : 'Comentario (opcional)'}>
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={conMotivo ? 'Ej.: revisión de la ficha de marzo 2027' : 'Ej.: ficha 2026 sin cambios'} />
        </Campo>
      )}
      <p className="sec chico">Cambiar un valor solo afecta los puntos que elijan este producto desde ahora; los puntos que ya lo tienen conservan sus valores.</p>
      <ErrorMsg error={error} />
      {historia && historia.length > 0 && (
        <details>
          <summary>Historial ({historia.length})</summary>
          <ul className="sec chico">
            {historia.map((h) => (
              <li key={h.id}>
                {fechaHora(h.created_at)} · {ACCION[h.accion]} · {nombreDe(usuarios, h.por)}
                {h.despues ? ` · 40 °C ${num((h.despues.visc40 as number | null) ?? null)}, 100 °C ${num((h.despues.visc100 as number | null) ?? null)}, TBN ${num((h.despues.tbn as number | null) ?? null)}` : ''}
                {h.antes ? ` (antes ${num((h.antes.visc40 as number | null) ?? null)} / ${num((h.antes.visc100 as number | null) ?? null)} / ${num((h.antes.tbn as number | null) ?? null)})` : ''}
                {h.motivo ? ` · ${h.motivo}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Modal>
  )
}
