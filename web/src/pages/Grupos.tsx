import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase, ok } from '../lib/supabase'
import { usePermisos } from '../lib/sesion'
import type { GrupoFila } from '../lib/tipos'
import { dinero } from '../lib/formato'
import { Cargando, ErrorMsg, Pill, Vacio, useCarga } from '../components/ui'
import { EditarGrupo } from './Grupo'

/** Grupos económicos: varias empresas, un solo acuerdo y una sola cartera (migración 0158). */
export default function Grupos() {
  const p = usePermisos()
  const navegar = useNavigate()
  const [nuevo, setNuevo] = useState(false)
  const { datos, error, cargando } = useCarga(async () => ok(await supabase.rpc('b2b_grupos_lista')) as GrupoFila[], [])
  const trancados = (datos ?? []).filter((g) => g.trancado).length

  return (
    <>
      <div className="titulo-pagina">
        <div>
          <h1>Grupos económicos</h1>
          <div className="sec chico">
            Empresas que facturan cada una a su nombre pero son un solo cliente: el team de cada empresa ve todo el grupo, todas cotizan con el mismo acuerdo y, si una se atrasa, se tranca el grupo.
          </div>
        </div>
        {p.gerente && <button className="primario" onClick={() => setNuevo(true)}>+ Grupo</button>}
      </div>
      <ErrorMsg error={error} />
      {trancados > 0 && (
        <div className="aviso alerta" style={{ marginBottom: 12 }}>
          {trancados} grupo{trancados === 1 ? '' : 's'} trancado{trancados === 1 ? '' : 's'} por cartera. La B2B no deja aceptar sus cotizaciones; el despacho se tranca en Profit (Crédito y cobranza).
        </div>
      )}
      {cargando ? (
        <Cargando />
      ) : !datos?.length ? (
        <Vacio>{p.gerente ? 'Todavía no hay grupos. Créalos con "+ Grupo".' : 'Ninguna de tus cuentas está en un grupo económico.'}</Vacio>
      ) : (
        <section className="tarjeta tabla-wrap">
          <table>
            <thead>
              <tr><th>Grupo</th><th className="num">Empresas</th><th className="num">Compras 12 meses</th><th className="num">Cartera</th><th className="num">Vencido</th><th>Estado</th></tr>
            </thead>
            <tbody>
              {datos.map((g) => (
                <tr key={g.id}>
                  <td><Link to={`/grupos/${g.id}`}><b>{g.nombre}</b></Link></td>
                  <td className="num">{g.empresas}</td>
                  <td className="num">{dinero(g.monto_12m)}</td>
                  <td className="num">{dinero(g.saldo)}</td>
                  <td className="num">{g.vencido > 0 ? dinero(g.vencido) : '—'}</td>
                  <td>
                    {g.trancado ? <Pill tono="critico">Trancado</Pill> : <Pill tono="ok">Al día</Pill>}
                    {g.trancado && <div className="sec chico">{g.motivos.join('; ')}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <EditarGrupo abierto={nuevo} g={null} onCerrar={() => setNuevo(false)} onHecho={(id) => navegar(`/grupos/${id}`)} />
    </>
  )
}
