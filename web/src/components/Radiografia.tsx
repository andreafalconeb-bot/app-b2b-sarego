import { useState } from 'react'
import { supabase, ok } from '../lib/supabase'
import type { Radiografia } from '../lib/tipos'
import { LINEAS_EQUIPO, etiqueta } from '../lib/catalogos'
import { dinero, fecha, numero } from '../lib/formato'
import { Cargando, ErrorMsg, Pill, Vacio, useCarga } from './ui'

/** Carga la radiografía de un cliente del ERP por su código (0155). */
export function useRadiografia(codigo: string | null | undefined) {
  return useCarga(async () => {
    if (!codigo) return null
    return ok(await supabase.rpc('b2b_radiografia_cliente_erp', { p_codigo: codigo })) as Radiografia | null
  }, [codigo])
}

function variacion(actual: number, anterior: number) {
  if (!anterior) return actual ? 'nuevo' : '—'
  const v = ((actual - anterior) / anterior) * 100
  return `${v >= 0 ? '+' : ''}${numero(v)} %`
}

function Dato({ t, v, nota, alerta }: { t: string; v: string; nota?: string; alerta?: boolean }) {
  return (
    <div>
      <div className="sec chico">{t}</div>
      <div style={{ fontWeight: 600, color: alerta ? 'var(--critico)' : undefined }}>{v}</div>
      {nota && <div className="sec chico">{nota}</div>}
    </div>
  )
}

function BarrasMes({ datos }: { datos: { mes: string; monto: number }[] }) {
  if (!datos.length) return <p className="sec chico">Sin compras en los últimos 24 meses.</p>
  const max = Math.max(...datos.map((d) => d.monto), 1)
  return (
    <div className="fila" style={{ alignItems: 'flex-end', gap: 3, height: 100, marginTop: 12 }} aria-label="Compras por mes, últimos 24 meses">
      {datos.map((d) => (
        <div key={d.mes} title={`${d.mes}: ${dinero(d.monto)}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, minWidth: 0 }}>
          <div style={{ width: '100%', background: 'var(--acento)', borderRadius: 3, height: Math.max(2, (d.monto / max) * 76) }} />
          <span className="sec" style={{ fontSize: '.6rem' }}>{d.mes.slice(5)}</span>
        </div>
      ))}
    </div>
  )
}

/** Muestra una tabla larga con "ver más". */
function useVerMas<T>(filas: T[], inicial = 10) {
  const [todo, setTodo] = useState(false)
  return {
    visibles: todo ? filas : filas.slice(0, inicial),
    boton:
      filas.length > inicial ? (
        <button className="chico" onClick={() => setTodo(!todo)}>{todo ? 'Ver menos' : `Ver los ${filas.length}`}</button>
      ) : null,
  }
}

/**
 * Radiografía del cliente con lo que tiene el ERP: lo primero para abrir o
 * trabajar un proyecto (Andrea, 7/dic/2026). Solo lectura: lo lleva el ERP.
 * `sinFicha` la omite cuando la página ya muestra los datos del cliente.
 */
export default function RadiografiaCliente({ codigo, sinFicha }: { codigo: string; sinFicha?: boolean }) {
  const { datos: r, error, cargando } = useRadiografia(codigo)
  if (cargando) return <Cargando />
  if (error) return <ErrorMsg error={error} />
  if (!r) return <Vacio>No se encontró el cliente {codigo} en el ERP.</Vacio>
  return <RadiografiaVista r={r} sinFicha={sinFicha} />
}

export function RadiografiaVista({ r, sinFicha }: { r: Radiografia; sinFicha?: boolean }) {
  const f = r.ficha
  const c = r.compras
  const articulos = useVerMas(r.articulos)
  const facturas = useVerMas(r.facturas)
  const documentos = useVerMas(r.cartera.documentos)
  const cobros = useVerMas(r.cobros)
  const lineas = Object.entries(r.por_linea).sort((a, b) => b[1].monto_12m - a[1].monto_12m)

  return (
    <div className="pila">
      {!sinFicha && (
        <div className="tarjeta">
          <div className="fila-entre">
            <h2>Ficha en el ERP</h2>
            <div className="fila">
              {f.inactivo && <Pill tono="alerta">Inactivo en el ERP</Pill>}
              {!f.es_b2b && <Pill tono="alerta">Segmento de redistribución (retail)</Pill>}
            </div>
          </div>
          <dl className="datos">
            <dt>Código</dt><dd className="mono">{f.codigo}</dd>
            <dt>Nombre</dt><dd>{f.nombre}</dd>
            <dt>RIF</dt><dd>{f.rif ?? '—'}</dd>
            <dt>Segmento</dt><dd>{f.segmento_nombre ?? (f.segmento ? `Formato viejo (${f.segmento})` : '—')}</dd>
            <dt>Dirección</dt><dd>{[f.direccion, f.ciudad].filter(Boolean).join(', ') || '—'}</dd>
            <dt>Teléfono</dt><dd>{f.telefono ?? '—'}</dd>
            <dt>Correo</dt><dd>{f.email ?? '—'}</dd>
            <dt>Vendedor en el ERP</dt>
            <dd>{f.vendedor_erp ? `${f.vendedor_erp.nombre} (${f.vendedor_erp.codigo})${f.vendedor_erp.telefono ? ' · ' + f.vendedor_erp.telefono : ''}` : '—'}</dd>
            <dt>Asesor de la app retail</dt>
            <dd>
              {f.asesor_retail?.nombre ?? '—'}
              {f.asesor_retail?.frecuencia_visita_dias ? <span className="sec chico"> · visita cada {f.asesor_retail.frecuencia_visita_dias} días</span> : null}
            </dd>
          </dl>
        </div>
      )}

      <div className="tarjeta">
        <h2>Compras</h2>
        <div className="grid grid-3">
          <Dato t="Últimos 12 meses" v={dinero(c.monto_12m)} nota={`vs. 12 meses antes: ${variacion(c.monto_12m, c.monto_12m_anterior)}`} />
          <Dato t="Últimos 90 días" v={dinero(c.monto_90d)} nota={`vs. 90 días antes: ${variacion(c.monto_90d, c.monto_90d_anterior)}`} />
          <Dato t="Última compra" v={fecha(c.ultima)} nota={c.primera ? `cliente desde ${fecha(c.primera)}` : undefined} />
          <Dato t="Facturas en 12 meses" v={numero(c.facturas_12m)} />
          <Dato t="Total histórico sincronizado" v={dinero(c.monto_total)} />
        </div>
        <BarrasMes datos={r.por_mes} />
        {lineas.length > 0 && (
          <div className="tabla-wrap" style={{ marginTop: 12 }}>
            <table>
              <thead><tr><th>Línea</th><th className="num">12 meses</th><th className="num">12 meses antes</th><th className="num">Variación</th><th>Última compra</th></tr></thead>
              <tbody>
                {lineas.map(([l, x]) => (
                  <tr key={l}>
                    <td>{etiqueta(LINEAS_EQUIPO, l)}</td>
                    <td className="num">{dinero(x.monto_12m)}</td>
                    <td className="num">{dinero(x.monto_12m_anterior)}</td>
                    <td className="num">{variacion(x.monto_12m, x.monto_12m_anterior)}</td>
                    <td>{fecha(x.ultima)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-2">
        <div className="tarjeta">
          <h2>Qué compra (12 meses)</h2>
          {!r.articulos.length ? <Vacio>Sin compras en los últimos 12 meses.</Vacio> : (
            <>
              <div className="tabla-wrap">
                <table>
                  <thead><tr><th>Artículo</th><th className="num">Unidades</th><th className="num">Monto</th><th>Última</th></tr></thead>
                  <tbody>
                    {articulos.visibles.map((a) => (
                      <tr key={a.codigo ?? a.nombre ?? ''}>
                        <td><b>{a.nombre ?? '—'}</b><div className="sec chico mono">{a.codigo} · {etiqueta(LINEAS_EQUIPO, a.linea)}</div></td>
                        <td className="num">{numero(a.unidades)}</td>
                        <td className="num">{dinero(a.monto)}</td>
                        <td className="chico">{fecha(a.ultima)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {articulos.boton}
            </>
          )}
        </div>

        <div className="tarjeta">
          <h2>Facturas</h2>
          {!r.facturas.length ? <Vacio>No hay facturas sincronizadas.</Vacio> : (
            <>
              <div className="tabla-wrap">
                <table>
                  <thead><tr><th>Documento</th><th>Fecha</th><th className="num">Renglones</th><th className="num">Monto</th></tr></thead>
                  <tbody>
                    {facturas.visibles.map((x) => (
                      <tr key={x.documento}>
                        <td className="mono">{x.documento}<div className="sec chico">{(x.lineas ?? '').split(', ').map((l) => etiqueta(LINEAS_EQUIPO, l)).join(', ')}</div></td>
                        <td>{fecha(x.fecha)}</td>
                        <td className="num">{numero(x.renglones)}</td>
                        <td className="num">{dinero(x.monto)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {facturas.boton}
            </>
          )}
        </div>
      </div>

      <div className="grid grid-2">
        <div className="tarjeta">
          <h2>Cartera</h2>
          <div className="grid grid-3">
            <Dato t="Saldo" v={dinero(r.cartera.saldo)} />
            <Dato t="Vencido" v={dinero(r.cartera.vencido)} alerta={r.cartera.vencido > 0} />
            <Dato t="Mora máxima" v={`${numero(r.cartera.max_dias_mora)} días`} alerta={r.cartera.max_dias_mora > 0} />
          </div>
          {!r.cartera.documentos.length ? <p className="sec chico">Sin documentos con saldo.</p> : (
            <>
              <div className="tabla-wrap" style={{ marginTop: 12 }}>
                <table>
                  <thead><tr><th>Documento</th><th>Vence</th><th className="num">Mora</th><th className="num">Saldo</th></tr></thead>
                  <tbody>
                    {documentos.visibles.map((d) => (
                      <tr key={d.documento + d.nro_doc}>
                        <td>{d.documento} <span className="mono">{d.nro_doc}</span><div className="sec chico">Emitido {fecha(d.emision)} · {d.moneda ?? '—'}</div></td>
                        <td>{fecha(d.vencimiento)}</td>
                        <td className="num" style={{ color: (d.dias_mora ?? 0) > 0 && (d.vencido ?? 0) > 0 ? 'var(--critico)' : undefined }}>{(d.vencido ?? 0) > 0 ? `${numero(d.dias_mora)} d` : '—'}</td>
                        <td className="num">{dinero(d.saldo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {documentos.boton}
            </>
          )}
        </div>

        <div className="tarjeta">
          <h2>Pagos</h2>
          {!r.cobros.length ? <Vacio>No hay cobros sincronizados.</Vacio> : (
            <>
              <div className="tabla-wrap">
                <table>
                  <thead><tr><th>Cobro</th><th>Fecha</th><th>Facturas</th><th className="num">Monto</th></tr></thead>
                  <tbody>
                    {cobros.visibles.map((x) => (
                      <tr key={x.cobro}>
                        <td className="mono">{x.cobro}<div className="sec chico">{[x.forma_pago, x.moneda].filter(Boolean).join(' · ')}</div></td>
                        <td>{fecha(x.fecha)}</td>
                        <td className="chico mono">{x.facturas ?? '—'}</td>
                        <td className="num">{dinero(x.monto)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {cobros.boton}
            </>
          )}
        </div>
      </div>
      <p className="sec chico" style={{ margin: 0 }}>
        Datos del ERP (Profit) en solo lectura, sincronizados a diario. Los montos van como los da el ERP; la columna de moneda dice la del documento original.
      </p>
    </div>
  )
}
