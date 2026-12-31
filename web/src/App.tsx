import { Navigate, Route, Routes } from 'react-router-dom'
import { useSesion } from './lib/sesion'
import { configFaltante } from './lib/supabase'
import Layout from './components/Layout'
import Login from './pages/Login'
import CambiarClave from './pages/CambiarClave'
import NuevaClave from './pages/NuevaClave'
import Inicio from './pages/Inicio'
import Clientes from './pages/Clientes'
import ClientesErp from './pages/ClientesErp'
import ClienteErp from './pages/ClienteErp'
import Prospectos from './pages/Prospectos'
import Semillas from './pages/Semillas'
import ProyectoPagina from './pages/Proyecto'
import Muestras from './pages/Muestras'
import ImportarLab from './pages/ImportarLab'
import RegistroSA from './pages/RegistroSA'
import RegistroEquiposSA from './pages/RegistroEquiposSA'
import MuestraPagina from './pages/Muestra'
import QrPunto from './pages/QrPunto'
import Kits from './pages/Kits'
import Lubricantes from './pages/Lubricantes'
import Equipo from './pages/Equipo'
import Notificaciones from './pages/Notificaciones'
import Grupos from './pages/Grupos'
import GrupoPagina from './pages/Grupo'
import { Cargando } from './components/ui'

export default function App() {
  const { cargando, session, yo, salir } = useSesion()

  if (configFaltante) {
    return (
      <div className="contenido">
        <div className="aviso error">Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (mismo proyecto Supabase que la app retail).</div>
      </div>
    )
  }
  // Enlace del correo para recuperar la contraseña
  if (window.location.pathname === '/nueva-clave') return <NuevaClave />
  if (cargando) return <Cargando />
  if (!session) return <Login />
  if (yo?.debeCambiarClave) return <CambiarClave />
  if (!yo?.rol && !yo?.esAdmin) {
    return (
      <div className="contenido" style={{ maxWidth: 520 }}>
        <div className="tarjeta pila">
          <h1>Sin acceso a la app B2B</h1>
          <p className="sec">Tu cuenta ({session.user.email}) existe, pero todavía no tiene un rol B2B. Pídele al Administrador de la B2B que te asigne tu rol desde la sección Team.</p>
          <div><button onClick={() => void salir()}>Salir</button></div>
        </div>
      </div>
    )
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Inicio />} />
        <Route path="/prospectos" element={<Prospectos />} />
        <Route path="/clientes" element={<Clientes />} />
        <Route path="/erp" element={<ClientesErp />} />
        <Route path="/erp/:codigo" element={<ClienteErp />} />
        <Route path="/grupos" element={<Grupos />} />
        <Route path="/grupos/:id" element={<GrupoPagina />} />
        <Route path="/semillas" element={<Semillas />} />
        <Route path="/proyecto/:id" element={<ProyectoPagina />} />
        <Route path="/muestras" element={<Muestras />} />
        <Route path="/muestra/:id" element={<MuestraPagina />} />
        <Route path="/importar-lab" element={<ImportarLab />} />
        <Route path="/smart-assistance" element={<RegistroSA />} />
        <Route path="/smart-assistance/equipos" element={<RegistroEquiposSA />} />
        <Route path="/qr/:token" element={<QrPunto />} />
        <Route path="/kits" element={<Kits />} />
        <Route path="/lubricantes" element={<Lubricantes />} />
        <Route path="/equipo" element={<Equipo />} />
        <Route path="/notificaciones" element={<Notificaciones />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
