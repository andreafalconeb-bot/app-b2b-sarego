# Notas para Claude

- **FASE PREPARATORIA: NO HAY NINGÚN CLIENTE ACTIVO** (Andrea, 2/ene/2027: "recuerda todo el tiempo").
  Ni en la B2B ni en Cuídalo IA. Todo lo que hay en las bases es de prueba o de demostración. Nada de lo que se decida debe suponer
  clientes reales, usuarios que molestar ni historia que cuidar (p. ej., subir la versión de los términos
  no afecta a nadie). Cuando entre el primer cliente real, Andrea lo dirá y se quita esta nota.
- App B2B de SAREGO. La base de datos es la **misma Supabase de la app
  retail** (`andreafalconeb-bot/app-retail-lubricantes`). Los cambios de
  esquema van como migración **en ese repo** (tablas `b2b_*`, desde
  `0119_b2b_base.sql`), nunca aquí.
- El método sale del curso 06 "Prospección corporativa B2B" del repo
  `academia-sarego`. Si el curso cambia, se ajustan `b2b_etapas` (desde
  Equipo → Etapas y curso) y los textos de `src/lib/catalogos.ts`.
- Decisiones de Andrea (22/nov/2026): primero prospecta la oficina con la
  gerencia y después se asigna a un ingeniero, que es dueño de la cuenta;
  el traspaso exige motivo y nota; un ingeniero solo ve lo suyo y lo que
  le comparten; los descuentos los aprueba el gerente; los 5 criterios
  del cliente ideal son informativos (consumo: 20 o más camiones o 10
  o más equipos de maquinaria pesada, Andrea 23/nov/2026; el curso decía
  30 vehículos o equipos); estancado = 15 días; laboratorio
  Smart Assistance; un resultado crítico crea 3 compromisos (avisar en
  24 h, cambio de aceite, repetir la muestra); líneas: lubricantes,
  grasas y neumáticos; correo de la empresa en `mad4performance.com`.
- Sucursales B2B: `01` Caracas, `02` Valencia y `03` Ciudad Bolívar (Andrea,
  23/nov/2026; `03` lo asignó la app, el ERP no tiene código para Ciudad
  Bolívar). Las Semillas deducen la sucursal del punto (`sucursalPorPunto`).
- Clientes activos (Andrea, 25/nov/2026): se activan desde cualquier
  etapa con el código del ERP (`Cliente.tsx`, `b2b_activar_cliente`,
  migración 0141). Agenda automática: contacto cada 30 días y revisión
  cada 90, configurable por cliente. Se crea siempre su empresa en Flota
  SAREGO, la use o no. Conviven con el vendedor retail: aquí se leen sus
  compras, cartera y cobros del ERP en solo lectura. Sin visitas de ruta:
  son ventas por proyecto. Lista en `/clientes`.
- Equipo de la cuenta (Andrea, 30/nov/2026; migraciones 0145 y 0146):
  siempre hay un responsable de la cuenta (`responsable_id`): ingeniero,
  ingeniero en jefe o vendedor (roles `ingeniero_jefe` y `vendedor`); lo
  define la gerencia. Lubricantes y grasas van siempre juntos; neumáticos
  puede tener un experto: `b2b_responsables_linea` (`lubricantes` /
  `neumaticos`), lo asigna la gestión con `b2b_asignar_linea`. Sin fila,
  la línea la lleva el responsable de la cuenta. Cada uno tiene su
  contacto en la agenda; la revisión es del responsable de la cuenta. El
  ingeniero en jefe ve todo. Comisión: sin esquema todavía; la ingeniería
  suele ser complementaria y no cobra, salvo que sea el vendedor
  principal. La app no calcula comisiones.
- Los datos de la app de flotas (EnMarcha) son del cliente (Andrea,
  31/dic/2026; migración 0177): la B2B sabe que la empresa existe, pero no
  ve sus activos ni su sincronización, salvo el ingeniero que el cliente
  autorizó.
- Recuperar contraseña (Andrea, 31/dic/2026): `pages/OlvideClave.tsx` y
  `pages/NuevaClave.tsx`, con la Edge Function `recuperar-clave` del repo
  retail (0181). Iguales en Cuídalo IA.
  **Las tres apps son totalmente independientes** (Andrea, 31/dic/2026): la recuperación
  solo usa la cuenta de la app donde se pide y nunca manda el enlace de otra; si ahí no
  tiene cuenta y el correo es conocido, le avisa "No tienes cuenta de <app>" sin nombrar
  la otra. `NuevaClave` revisa `cuenta_de_app` y rechaza un enlace de otra app.
- Cuentas aparte (0184, Andrea 31/dic/2026): la B2B no comparte usuarios
  ni claves con la retail ni EnMarcha (`lib/entrar.ts`). "Crear cuenta"
  hace una cuenta de la B2B aunque el correo ya exista en otra app.
- Todo texto de la interfaz en español de Venezuela, tuteando.
- **Publicación:** Andrea (23/nov/2026) autorizó que Claude publique solo
  los cambios de esta app: abrir el PR, unirlo a `main` cuando `tsc`, las
  pruebas y el build pasen, revisar que el deploy a Cloudflare termine en
  verde y avisarle qué se publicó. Si el cambio necesita una migración en
  `app-retail-lubricantes`, se une primero esa (y se espera su workflow)
  y después la de aquí.
- Roles y cuentas (Andrea, 5/dic/2026; migración 0151 del repo retail):
  en pantalla los roles se llaman Administrador (`gerente`), Jefe de
  ingeniería, Ingeniero de proyecto, Asesor técnico (`vendedor`; Andrea
  6/dic/2026, no es ingeniero y lleva cuentas), Prospectador (`oficina`),
  Marketing (lee todo y no edita) y Crédito y cobranza; siguen
  laboratorio y gerencia general. La cuenta se crea desde Equipo →
  "Crear cuenta" (Edge Function `b2b-crear-usuario` del repo retail):
  clave provisional por correo, que la app obliga a cambiar
  (`CambiarClave.tsx`). En la retail queda como asesor sin código de
  vendedor (no ve clientes ni visitas). Si era cliente de Flota, pasa a
  personal de SAREGO y sigue en su empresa de Flota.
- La cuenta y su bitácora son de la empresa (Andrea, 6/dic/2026; migración
  0152): nada se borra. Quien escribió una gestión, comentario o medición,
  o subió un documento, lo corrige o quita dentro de 24 h. Contactos: "Ya
  no trabaja ahí" con motivo (`Decisores.tsx`); compromisos: cancelar pide
  motivo (`Compromisos.tsx`). Fuera de la oficina la cuenta exige
  responsable (no se activa como cliente sin él); en la oficina hay un
  prospectador a cargo (`ProspectadorACargo.tsx`). La gestión ve
  "Seguimiento del equipo" en Inicio (`b2b_seguimiento_equipo`), con las
  gestiones que inició el cliente (`iniciativa`).
- Clientes B2B del ERP (Andrea, 7/dic/2026; migración 0155): además de
  semillas y prospectos se trabajan como proyecto los clientes B2B de
  Profit que se hablan, no todos. B2B = segmento de 4 dígitos que no
  empieza por 01 (redistribución, retail) o formato viejo de 2 dígitos;
  los particulares (0601) no cuentan (Andrea, 7/dic/2026; migración 0160).
  Lista en "Clientes ERP" (`/erp`, quien lee todo) y radiografía en
  `/erp/:codigo` (`components/Radiografia.tsx`: ficha, compras, artículos,
  facturas, cartera, pagos), que también sale en la pestaña Cliente del
  proyecto. "Abrir proyecto" (gestión) pide responsable y nota, y deja la
  cuenta asignada y activada. Las Semillas no ligan solas al ERP: el
  parecido de nombre es solo una pista (`posible_cliente_erp`).
- Fases que usa Andrea (7/dic/2026): Semilla → Prospecto → **Cliente con
  seguimiento** (la mejor fase; en la base, `cliente_activo_at` y etapa
  Cuenta ganada). Un cliente del ERP que se decide trabajar pasa directo a
  Cliente con seguimiento ("Pasar a Cliente con seguimiento", antes "Abrir
  proyecto" / "Activar como cliente"). Lista en `/clientes` ("Con
  seguimiento" en el menú). Cambio de segmento desde el detalle del
  cliente (`components/Segmento.tsx`, migración 0156): lo pide el equipo
  con motivo y lo aprueba el Administrador.
- Sucursales de la persona (Andrea, 7/dic/2026; migración 0157): todas
  (lista vacía) o una selección, en Team (`ElegirSucursales` en
  `pages/Equipo.tsx`). No limita lo que ve; sirve para sugerir
  asignaciones. La sección del personal se llama **Team** en pantalla
  (ruta `/equipo`), para no confundirla con los equipos (activos) del
  cliente: "Team de la cuenta", "Seguimiento del team".
- Grupos económicos (Andrea, 7/dic/2026; migración 0158): empresas que
  facturan cada una a su nombre pero son un cliente. Los arma el
  Administrador en "Grupos" (`pages/Grupos.tsx`, `pages/Grupo.tsx`). El
  team de cualquier empresa ve todo el grupo (números, cartera,
  cotizaciones, bitácora) y edita solo lo suyo. Acuerdo único: la
  cotización nace con él y salirse lo aprueba el Administrador
  (`Cotizaciones.tsx`). Tranque por cartera: mora sobre los días de
  gracia en cualquier empresa o deuda sobre el límite del grupo; no deja
  aceptar cotizaciones. El despacho se tranca en Profit, no aquí. Aviso
  en el proyecto y la radiografía (`components/Grupo.tsx`). Aviso de
  tranque (Andrea, 7/dic/2026; migración 0159): cuando un grupo
  se tranca o se destranca, el team de cada empresa, los Administradores y
  Crédito y cobranza reciben una notificación (`grupo_id`, lleva a
  `/grupos/:id`) y queda en la bitácora. Lo revisa la sincronización de
  cartera de cada noche y, al momento, cualquier cambio del grupo. El
  historial está en la página del grupo (`b2b_grupo_tranques`).
- Límites del semáforo (Andrea, 8/dic/2026; migración 0161): genéricos en
  Team → Límites del semáforo (los cambia el Administrador) y los de cada
  cliente en Equipos y muestras del proyecto (quien edita la cuenta o el
  Jefe de ingeniería; piden motivo y quedan en la bitácora). Editor común:
  `components/LimitesSemaforo.tsx`. Lógica en `lib/semaforo.ts` (con
  pruebas): primero el límite del cliente; con el aceite nuevo del punto
  (viscosidad, TBN) se compara en %; después componente y tipo de equipo;
  el ISO 4406 se evalúa número por número (`semaforoIso`).
- Límites por cliente, equipo y fluido (Andrea, 8/dic/2026; migración
  0162): el semáforo automático usa **solo** los límites del proyecto; los
  genéricos son "Límites sugeridos" (Team) y la app los propone para cada
  combinación tipo de equipo · componente · fluido de los puntos del
  cliente (`sugeridosPara`). El equipo los ajusta y adopta con motivo
  (`b2b_adoptar_limites`, una nota en la bitácora). Fluido = tipo + grado,
  no marca: catálogo `b2b_fluidos` (Team → Límites sugeridos → Fluidos,
  lo edita el Administrador) y `fluido_codigo` en el punto y en el límite.
  Sin límites del cliente, la muestra no tiene semáforo y avisa.
- Informes PDF del laboratorio (Andrea, 8/dic/2026; migración 0163):
  `/importar-lab` (`pages/ImportarLab.tsx`) lee los PDF de Smart Assistance
  con pdf.js y reglas, **sin IA** (`lib/pdfLab.ts`, con pruebas; los datos
  del cliente no salen a ningún servicio). La llave es el **número de
  botella** (`numero_botella`, se anota al tomar la muestra en el QR); si
  no está, el número del laboratorio y después el equipo como lo nombra el
  laboratorio, asociado una vez a un punto (`b2b_lab_equipos`). Si no se
  ubica, la persona elige el punto; nunca se adivina. Guarda los valores
  (`origen` 'pdf', `lab_min`/`lab_max` del laboratorio como referencia), el
  semáforo con los límites del cliente, `datos_lab` y el PDF en la muestra;
  queda en "Resultado cargado" para que el ingeniero interprete. Avisa si
  la muestra tardó más de 10 días en llegar al laboratorio o si faltan las
  horas del componente.
- Cuenta del laboratorio (Andrea, 8/dic/2026): Smart Assistance factura a
  Servicaucho Los Gallos, el importador de Mobil, a quien SAREGO le compra
  el lubricante. Por eso en el informe la columna **CLIENTE** es siempre Los
  Gallos y el cliente de SAREGO es la **OPERACIÓN** (p. ej. RJK CORP). La
  app ubica y recuerda el equipo por la operación, nunca por el cliente
  del informe.
- Quién asocia la botella (Andrea, 8/dic/2026; migración 0164): el
  encargado de la cuenta ("Registrar botella" en cada punto de Equipos y
  muestras, `b2b_registrar_botella`) o el mismo cliente desde Flota
  (`flota_registrar_muestra`). Si el punto tiene una muestra abierta sin
  botella se usa esa; una botella ya registrada en otro punto se rechaza.
  Queda en la bitácora ("El cliente registró la botella…", iniciativa
  cliente).
- Botella confirmada dos veces (Andrea, 12/dic/2026; migración 0166): el
  número de botella se escanea (QR o código de barras de la etiqueta, en el
  mismo teléfono, sin internet: `BarcodeDetector` o ZXing) y se escribe, o
  se escribe dos veces (la segunda no deja pegar). Componente común
  `components/CampoBotella.tsx` y lógica en `lib/botella.ts` (con pruebas),
  en la toma (QR del punto y Muestra), "Registrar botella" y el envío. La
  base lo exige: si cambia `numero_botella` sin `botella_verificacion`
  ('escaneo', 'doble', 'pdf') y un `botella_verificada_at` nuevo, se rechaza.
  El QR de la botella trae el mismo número impreso (p000324191, foto de
  Andrea 12/dic/2026); el formato no se valida porque puede crecer.
- Próxima muestra (Andrea, 12/dic/2026; migración 0167): el punto se
  muestrea cada N días, horas o km (`frecuencia_km` nuevo). Con días la
  fecha es exacta; con horas o km es **aproximada, solo un recordatorio**
  ("≈", "Revisar lectura"): la base la estima con el ritmo de uso del
  equipo entre dos tomas; con varias frecuencias, la que llegue primero.
  Textos en `lib/muestreo.ts` (con pruebas).
- Lubricante del punto y Nueva muestra (Andrea, 13/dic/2026; migración
  0168): el lubricante en uso se elige del catálogo de SAREGO
  (`components/SelectorLubricante.tsx`, rpc `flota_catalogo_fluidos`, el
  mismo de Flota) o "Otro proveedor"; `producto_codigo` guarda el SKU. Del
  grado del nombre se sugiere el tipo de fluido si calza uno solo
  (`lib/lubricante.ts`, con pruebas). Menú Muestras → "+ Nueva muestra"
  (`components/NuevaMuestra.tsx`): cliente → equipo → componente (con su
  lubricante) → botella; si falta el equipo o el componente se crea ahí
  (`EditarEquipo` / `EditarPunto` exportados de `EquiposMuestras.tsx`).
  "Registrar muestra" (con botella) o "Solo programar".
- Smart Assistance con Excel (Andrea, 13/dic/2026; migración 0169), mientras
  Terpel da la API (la documentada en Postman solo lee resultados y equipos,
  con `x-api-key` + token por cliente). Registro: `/smart-assistance`
  (`pages/RegistroSA.tsx`) llena la plantilla que baja Smart Assistance por
  operación ("Registro de muestras con Excel") con las muestras con botella
  sin `sa_registrada_at`; la persona la sube allá y marca "las aceptó".
  Proyecto = operación (`sa_operacion`, `sa_nivel_servicio`); punto =
  componente (`sa_componente`, único por proyecto, se aprende al leer
  resultados). Edad del componente = lectura del equipo menos
  `horas_equipo_componente` / `km_equipo_componente` del punto (lectura al
  instalarlo o repararlo, 0170; vacío = original); del producto = horas o
  km del aceite. Resultados: `/importar-lab` acepta el Excel de
  "Descargar resultados" (mismos campos que la API; `lib/excelLab.ts`,
  `lib/xlsx.ts`, con pruebas, sin IA ni servicios): cruza por botella, luego
  por `sa_componente`; origen 'excel'; el Excel no se adjunta (trae a varios
  clientes). Agua solo de Karl Fischer (ppm seguro). "alerta" de Smart
  Assistance se toma como crítico (0171, ver abajo).
- Ficha del lubricante (Andrea, 14/dic/2026; migración 0170): al elegir un
  lubricante de SAREGO en el punto se cargan viscosidad a 40 y 100 °C y TBN
  del aceite nuevo desde `b2b_lubricante_datos` (por el nombre del
  catálogo; valores típicos leídos de `productos.ficha_tecnica_url`, la
  corrigen el Administrador o el Jefe de ingeniería). La fecha del punto se
  llama "Chequeo próxima muestra", con ⓘ (`Info` en `components/ui.tsx`):
  con horas o km es aproximada y hay que chequear la lectura.
- Fichas de lubricantes (Andrea, 14/dic/2026; migración 0171): menú
  **Lubricantes** (`pages/Lubricantes.tsx`, lógica en `lib/fichaLubricante.ts`
  con pruebas). Cada producto del catálogo con viscosidad 40/100 °C, TBN,
  ficha y estado de revisión: se compara con la ficha vigente cada 12 meses
  (casi siempre cambia solo el nivel de servicio). Revisan y corrigen el
  Administrador, Jefe de ingeniería, Ingeniero de proyecto y laboratorio
  (`fichas` en `usePermisos`); cambiar un valor que ya estaba pide motivo;
  historial en `b2b_lubricante_historial`. Sin ficha, lo primero que alguien
  pone en un punto con ese producto queda para los siguientes (trigger de la
  base, solo llena vacíos). "alerta" de Smart Assistance = **crítico** (es su
  nivel más grave: normal / precaución / alerta).
- Catálogos de Smart Assistance al crear equipos (Andrea, 14/dic/2026;
  migración 0172): copia de los catálogos del laboratorio (tipos de equipo,
  tipos de componente con lo que piden obligatorio, marcas y modelos),
  cargada una vez y guardada en el teléfono (`components/useCatalogoSA.ts`).
  En `EditarEquipo`: "Tipo en Smart Assistance" (`sa_tipo_equipo`,
  sugerido desde el tipo propio con `SA_TIPO_EQUIPO`) y marca / modelo con
  lista y la escritura del laboratorio al salir del campo (avisa si no
  está). En `EditarPunto`: "Tipo de componente en Smart Assistance"
  (`sa_tipo_componente`, `SA_TIPO_COMPONENTE`) y lo que allá piden
  obligatorio. Lógica en `lib/catalogoSA.ts` (con pruebas). El tipo propio
  sigue mandando en el semáforo.
- Equipos a Smart Assistance con Excel (Andrea, 14/dic/2026; migración
  0173), mientras se confirma la API: `/smart-assistance/equipos`
  (`pages/RegistroEquiposSA.tsx`, lógica en `lib/plantillaEquiposSA.ts` con
  pruebas). Se sube la plantilla de Equipos → Carga masiva (trae los equipos
  que ya están allá: se reconocen por el tag y no se reenvían); la app la
  llena con los equipos activos sin `sa_registrado_at`: tag = `sa_equipo`
  (por defecto la placa), clase = `sa_tipo_equipo`, fabricante y modelo de
  la lista u OTRO con el texto aparte (como las filas de Smart Assistance;
  OTRO no está en su lista de validación pero su hoja de apoyo lo admite).
  CODIGO DE COMPONENTE va vacío. La persona sube el archivo y marca "los
  aceptó". La B2B no escribe en Smart Assistance.
- Cuídalo IA en su base propia (Andrea, 1/ene/2027; migraciones 0191 y 0192 del repo
  retail): la B2B y el CRM siguen juntos. "Exportar a Cuídalo IA" (`ExportarFlota.tsx`) va
  por la Edge Function `canal-cuidalo` (acción `exportar`) y la empresa se lee con
  `b2b_empresa_cuidalo` (nombre, plan, usuarios). Activar un cliente la deja en la salida y
  Cuídalo IA la recoge en unos minutos. Nada de aquí lee tablas `flota_*`.
- La app de flotas de los clientes se llama **Cuídalo IA** y vive en
  `cuidaloia.app` (Andrea, 31/dic/2026; antes EnMarcha en flota.distribuidorasarego.com).
