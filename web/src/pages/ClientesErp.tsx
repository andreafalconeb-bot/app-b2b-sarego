import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, ok } from '../lib/supabase'
import { usePermisos, useSesion } from '../lib/sesion'
import type { ClienteErpB2B } from '../lib/tipos'
import { codigoProyecto, dinero, fecha } from '../lib/formato'
import { ThOrden, useOrden } from '../components/Orden'
import { Cargando, Campo, ErrorMsg, Pill, Selector, Vacio, useCarga } from '../components/ui'

interface SolicitudPendiente {
  id: string
  codigo: string
  cliente: string
  anterior: string | null
  nuevo: string
  nuevo_nombre: string | null
  motivo: string
  solicitado_por: string | null
  created_at: string
}

const MAXIMO = 200
const PAGINA = 1000

// Clientes B2B del ERP (Andrea, 7/dic/2026): además de las semillas y los
// prospectos, la B2B trabaja como proyecto a los clientes B2B de Profit que
// se hablan. Aquí se ven todos con su radiografía; el proyecto se abre solo
// para los que se deciden. B2B = segmento de 4 dígitos que no empieza por 01
// (01xx es redistribución, de la retail) o formato viejo de 2 dígitos.
export default function ClientesErp() {
  const p = usePermisos()
  const { etapas } = useSesion()
  const nav = useNavigate()
  const [texto, setTexto] = useState('')
  const [segmento, setSegmento] = useState('')
  const [compras, setCompras] = useState('12m')
  const [proyecto, setProyecto] = useState('')

  // La base entrega como máximo 1000 filas por consulta: se piden por páginas,
  // ordenadas por código (único) para que ninguna se repita ni se pierda.
  const { datos, error, cargando } = useCarga(async () => {
    const todos: ClienteErpB2B[] = []
    for (let desde = 0; ; desde += PAGINA) {
      const parte = (ok(await supabase.rpc('b2b_clientes_erp').order('codigo').range(desde, desde + PAGINA - 1)) as ClienteErpB2B[]) ?? []
      todos.push(...parte)
      if (parte.length < PAGINA) return todos
    }
  }, [])
  const clientes = useMemo(() => datos ?? [], [datos])
  const segmentos = useMemo(
    () => Object.fromEntries([...new Map(clientes.map((c) => [c.segmento, `${c.segmento} · ${c.segmento_nombre}`])).entries()].sort()),
    [clientes],
  )
  const nombreEtapa = (c: string | null) => etapas.find((e) => e.codigo === c)?.nombre ?? c ?? ''
  const orden = useOrden<ClienteErpB2B, 'nombre' | 'segmento' | 'vendedor' | 'monto' | 'ultima' | 'vencido' | 'proyecto'>(
    {
      nombre: (c) => c.nombre,
      segmento: (c) => c.segmento_nombre,
      vendedor: (c) => c.vendedor,
      monto: (c) => c.monto_12m || null,
      ultima: (c) => c.ultima_compra,
      vencido: (c) => c.vencido || null,
      proyecto: (c) => c.proyecto_numero,
    },
    'monto',
  )

  const filtrados = orden.ordenar(clientes).filter((c) => {
    const t = texto.trim().toLowerCase()
    if (t && !`${c.nombre} ${c.rif ?? ''} ${c.codigo} ${c.ciudad ?? ''} ${c.vendedor ?? ''}`.toLowerCase().includes(t)) return false
    if (segmento && c.segmento !== segmento) return false
    if (compras === '12m' && !(c.monto_12m > 0)) return false
    if (compras === '90d' && !(c.monto_90d > 0)) return false
    if (compras === 'sin' && c.monto_12m > 0) return false
    if (compras === 'cartera' && !(c.vencido > 0)) return false
    if (proyecto === 'con' && !c.proyecto_id) return false
    if (proyecto === 'sin' && c.proyecto_id) return false
    return true
  })

  const pendientes = useCarga(
    async () => (ok(await supabase.rpc('b2b_solicitudes_segmento_pendientes')) as SolicitudPendiente[]) ?? [],
    [],
  )

  if (!p.leeTodo) {
    return <div className="aviso">La lista de clientes del ERP es de la gerencia y la oficina. Los clientes que llevas los ves en Clientes.</div>
  }

  const conProyecto = clientes.filter((c) => c.proyecto_id).length
  const compran = clientes.filter((c) => c.monto_12m > 0).length

  return (
    <>
      <div className="titulo-pagina">
        <div>
          <h1>Clientes B2B del ERP</h1>
          <div className="sec chico">
            {clientes.length} cliente(s) B2B en Profit · {compran} compraron en los últimos 12 meses · {conProyecto} ya están en seguimiento
          </div>
        </div>
      </div>

      {(pendientes.datos ?? []).length > 0 && (
        <div className="tarjeta" style={{ marginBottom: 12 }}>
          <h2>Cambios de segmento por aprobar ({pendientes.datos!.length})</h2>
          <div className="tabla-wrap">
            <table>
              <thead><tr><th>Cliente</th><th>Cambio</th><th>Motivo</th><th>Pidió</th></tr></thead>
              <tbody>
                {pendientes.datos!.map((s) => (
                  <tr key={s.id} className="clic" onClick={() => nav('/erp/' + encodeURIComponent(s.codigo))}>
                    <td><b>{s.cliente}</b><div className="sec chico mono">{s.codigo}</div></td>
                    <td className="chico">{s.anterior ?? '—'} → <b>{s.nuevo} · {s.nuevo_nombre}</b></td>
                    <td className="chico">{s.motivo}</td>
                    <td className="chico">{s.solicitado_por ?? '—'}<div className="sec">{fecha(s.created_at)}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sec chico" style={{ margin: 0 }}>{p.gerente ? 'Ábrelo para aprobarlo o rechazarlo.' : 'Los aprueba el Administrador de la B2B.'}</p>
        </div>
      )}

      <div className="tarjeta" style={{ marginBottom: 12 }}>
        <div className="grid grid-4">
          <Campo etiqueta="Buscar">
            <input id="erp-buscar" placeholder="Nombre, RIF, código, ciudad o vendedor" value={texto} onChange={(e) => setTexto(e.target.value)} />
          </Campo>
          <Campo etiqueta="Segmento">
            <Selector valor={segmento} onCambio={setSegmento} opciones={segmentos} vacio="Todos" />
          </Campo>
          <Campo etiqueta="Compras">
            <Selector
              valor={compras}
              onCambio={setCompras}
              opciones={{ '12m': 'Compraron en 12 meses', '90d': 'Compraron en 90 días', sin: 'Sin compras en 12 meses', cartera: 'Con saldo vencido' }}
              vacio="Todos"
            />
          </Campo>
          <Campo etiqueta="Seguimiento">
            <Selector valor={proyecto} onCambio={setProyecto} opciones={{ sin: 'Sin seguimiento', con: 'Con seguimiento' }} vacio="Todos" />
          </Campo>
        </div>
      </div>

      <ErrorMsg error={error} />
      {cargando ? (
        <Cargando />
      ) : (
        <div className="tarjeta tabla-wrap">
          {filtrados.length === 0 ? <Vacio>No hay clientes con estos filtros.</Vacio> : (
            <>
              <table>
                <thead>
                  <tr>
                    <ThOrden k="nombre" orden={orden}>Cliente</ThOrden>
                    <ThOrden k="segmento" orden={orden}>Segmento</ThOrden>
                    <ThOrden k="vendedor" orden={orden}>Vendedor ERP</ThOrden>
                    <ThOrden k="monto" orden={orden} num primero="desc">12 meses</ThOrden>
                    <ThOrden k="ultima" orden={orden} primero="desc">Última compra</ThOrden>
                    <ThOrden k="vencido" orden={orden} num primero="desc">Vencido</ThOrden>
                    <ThOrden k="proyecto" orden={orden} primero="desc">Seguimiento</ThOrden>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.slice(0, MAXIMO).map((c) => (
                    <tr key={c.cliente_erp_id} className="clic" onClick={() => nav('/erp/' + encodeURIComponent(c.codigo))}>
                      <td>
                        <b>{c.nombre}</b>
                        <div className="sec chico"><span className="mono">{c.codigo}</span>{c.rif ? ' · ' + c.rif : ''}{c.ciudad ? ' · ' + c.ciudad : ''}</div>
                        {c.inactivo && <Pill tono="alerta">Inactivo en el ERP</Pill>}
                      </td>
                      <td className="chico">{c.segmento_nombre}</td>
                      <td className="chico">{c.vendedor ?? '—'}</td>
                      <td className="num">{c.monto_12m ? dinero(c.monto_12m) : <span className="sec">—</span>}</td>
                      <td className="num">{fecha(c.ultima_compra)}</td>
                      <td className="num">{c.vencido > 0 ? <Pill tono="critico">{dinero(c.vencido)}</Pill> : <span className="sec">—</span>}</td>
                      <td>
                        {c.proyecto_numero != null ? (
                          <Pill tono={c.cliente_activo ? 'ok' : 'acento'}>{codigoProyecto(c.proyecto_numero)} · {nombreEtapa(c.proyecto_etapa)}</Pill>
                        ) : (
                          <span className="sec chico">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filtrados.length > MAXIMO && (
                <p className="sec chico">Se muestran los primeros {MAXIMO} de {filtrados.length} según el orden elegido. Usa la búsqueda o los filtros para encontrar el resto.</p>
              )}
            </>
          )}
        </div>
      )}
    </>
  )
}
