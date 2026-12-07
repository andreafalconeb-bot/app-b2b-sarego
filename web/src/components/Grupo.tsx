import { Link } from 'react-router-dom'
import { supabase, ok } from '../lib/supabase'
import type { AcuerdoGrupo, GrupoResumen } from '../lib/tipos'
import { dinero } from '../lib/formato'
import { useCarga } from './ui'

/** El grupo económico de un proyecto o de un cliente del ERP (migración 0158). */
export function useGrupo(proyectoId?: string | null, clienteErpId?: string | null) {
  return useCarga(async () => {
    if (!proyectoId && !clienteErpId) return null
    return ok(await supabase.rpc('b2b_grupo_de', { p_proyecto: proyectoId ?? null, p_cliente_erp: clienteErpId ?? null })) as GrupoResumen | null
  }, [proyectoId, clienteErpId])
}

export function textoAcuerdo(a: AcuerdoGrupo) {
  return [
    a.descuento_pct ? `descuento ${a.descuento_pct} %` : 'sin descuento',
    a.plazo_dias ? `${a.plazo_dias} días de plazo` : 'de contado',
    a.moneda === 'USD' ? 'en divisas' : 'en Bs a tasa BCV',
  ].join(', ')
}

/** Aviso del grupo: a qué grupo pertenece, su acuerdo y si está trancado. */
export function AvisoGrupo({ g }: { g: GrupoResumen | null | undefined }) {
  if (!g) return null
  const t = g.tranque
  return (
    <div className={'aviso chico' + (t.trancado ? ' alerta' : '')} style={{ marginBottom: 12 }}>
      <b>Grupo económico <Link to={`/grupos/${g.id}`}>{g.nombre}</Link></b> ({g.empresas} empresa{g.empresas === 1 ? '' : 's'}) · Acuerdo: {textoAcuerdo(g.acuerdo)}.
      {' '}Cartera del grupo: {dinero(t.saldo)}{t.vencido > 0 ? `, vencido ${dinero(t.vencido)}` : ''}.
      {t.trancado && (
        <div style={{ marginTop: 4 }}>
          <b>TRANCADO por cartera:</b> no se acepta ninguna cotización del grupo hasta que se pongan al día. {t.motivos.join('; ')}.
        </div>
      )}
    </div>
  )
}
