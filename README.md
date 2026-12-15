# The Hedron

<img src="frontend/public/hedron.svg" alt="" width="72">

Proyecto personal para gestionar una colección física de **Magic: The Gathering** desde el navegador. Importa tu inventario de ManaBox, monta mazos con las cartas que tienes y consulta qué impresiones te faltan.

- **Colección.** Importa y exporta CSV, filtra por impresión, idioma y acabado, y registra altas y retiradas manuales.
- **Mazos.** Crea listas para ocho formatos, analiza su composición y reserva las copias físicas que vas a usar. [Manual de mazos](DECKS.md)
- **Wants.** Reúne tus próximas compras y calcula el coste estimado de las cartas que faltan para completar un mazo. [Manual de Wants](WANTS.md)

La aplicación se ejecuta en tu ordenador. SQLite guarda el inventario, las preferencias y los mazos. Scryfall aporta las imágenes, los metadatos y los precios orientativos en euros.

[Instalación en Windows](#requisitos-e-instalación-en-windows) · [Copias de seguridad](BACKUPS.md) · [Validación](VALIDATION.md)

## Funciones

**Mis mazos** permite crear e importar listas de ocho formatos, editarlas en vistas horizontal y vertical, analizar su construcción y reservar copias físicas sin alterar el inventario. Incluye autoguardado, deshacer/rehacer, instantáneas y detección de conflictos tras reimportar ManaBox. Consulta el [manual de mazos](DECKS.md) para los flujos, reglas y límites de la validación.

**Wants** ofrece listas de compra independientes y listas automáticas con los faltantes de cada mazo, excluyendo básicas y maybeboard. Incluye impresión/acabado, cantidades, precios unitarios EUR y totales, señalando precios desconocidos. Las listas vinculadas se actualizan con el mazo y el inventario; ninguna lista altera cantidades físicas. Consulta el [manual de Wants](WANTS.md).

La portada es un santuario de cartas favoritas con una **órbita continua**, sin saltos entre cartas ni pausas al pasar el ratón. Se limita a **12 favoritas** para mantenerla legible. Guarda o retira una favorita con la estrella de la cuadrícula o de la ficha; también puedes filtrar por **Solo favoritas**. La preferencia se guarda por Oracle ID, sobrevive a importaciones y actualizaciones de Scryfall, y abarca todas las impresiones de una carta. Puedes abrir la ficha haciendo clic en cualquier carta. Se han retirado los controles y enlaces inferiores de la portada. Al abrir una ficha o cambiar a otra pestaña del navegador, la animación se suspende y después continúa sin saltos. Respeta la preferencia de movimiento reducido del sistema. Si todavía no hay favoritas, muestra una invitación a elegirlas, sin métricas ni cartas inventadas. La cabecera muestra siempre el hedrón animado y el lema de la marca es **Un archivo entre planos**.

El panel de filtros se abre a la **derecha**. En escritorio ajusta su altura al espacio real de la ventana y queda fijo al bajar por las cartas, con una zona propia de desplazamiento para acceder a todos los controles. En móvil es un cajón derecho que se cierra con X, fondo o Escape y mantiene el foco del teclado dentro mientras está abierto.

La ficha presenta las distintas impresiones poseídas apiladas hacia la derecha. Pulsa un borde o selecciona una entrada en **Mis copias** para llevarla al frente. Las diferencias de idioma, acabado o condición de una misma impresión no duplican su imagen en la pila.

Con varias impresiones poseídas, el botón **Usar esta impresión como preferida** guarda la imagen principal de la colección y del carrusel. Se conserva al importar y actualizar metadatos. Si deja de estar poseída, se utiliza otra impresión disponible; si vuelve al inventario, recupera la preferencia. Puedes restablecer la elección automática. La pestaña **Mazos** de la ficha muestra en qué listas y zonas aparece, sus cantidades y las reservas físicas por separado, con enlaces a cada mazo.

## Requisitos e instalación en Windows

- Python **3.11 o superior** instalado desde python.org (comprueba `python --version`; desactiva el alias de Microsoft Store si interfiere).
- Node.js **22.12 o superior** y npm.
- Internet para instalar dependencias y resolver impresiones nuevas. Las consultas posteriores funcionan con los metadatos locales.

Desde PowerShell, en esta carpeta:

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

Si `python` no identifica tu instalación, usa `install.ps1 -Python 'C:\ruta\python.exe'`. La instalación crea `.venv`, instala las dependencias y compila el frontend. Después basta abrir **start.bat** o ejecutar `start.ps1`.

Para crear el acceso directo **The Hedron** en el escritorio, con el logotipo del
hedrón, ejecuta `powershell -ExecutionPolicy Bypass -File .\create-shortcut.ps1`.
El acceso directo inicia el servidor en segundo plano y abre el navegador; si ya
está abierto con el mismo directorio de datos, lo reutiliza. Cerrar el navegador
no detiene ese servidor. Los registros quedan en `data/server-stdout.log` y
`data/server-stderr.log` (o en el directorio de datos configurado). Conserva la
carpeta del proyecto en su ubicación; si la mueves, vuelve a crear el acceso
directo. El icono está incluido en `assets/hedron.ico`; para regenerarlo desde
el SVG, ejecuta `node scripts/build-icon.mjs` dentro de `frontend`, con Chromium
de Playwright instalado y `PLAYWRIGHT_BROWSERS_PATH` configurado si procede.

Abre [http://127.0.0.1:8000](http://127.0.0.1:8000). El mismo servidor sirve la API y el frontend compilado. `Ctrl+C` cierra el servidor. Reiniciarlo conserva la colección. Solo escucha en localhost y admite una instancia por directorio de datos; no uses varios workers.

El botón **Apagar The Hedron**, al pie de la barra lateral, sustituye el bloque
informativo anterior. Solicita confirmación y cierra ordenadamente el servidor y
su lanzador; `start.bat` también termina al cerrar correctamente, sin quedarse en
una pausa. Si hay una escritura en curso, el apagado se rechaza hasta que termine.
El refresco de precios en segundo plano se cancela conservando los lotes ya
guardados. Se muestra una pantalla de apagado y puedes volver mediante el acceso
directo. Termina los cambios pendientes en otras pestañas antes de apagar.
El botón requiere iniciar mediante el acceso directo, `start.bat`, `start.ps1` o
`python -m backend.serve`; un arranque directo con Uvicorn no expone ese control.
Los créditos de Scryfall y Wizards se encuentran en Ajustes.

Para cambiar el almacenamiento, copia `.env.example` a `.env` y define `MTG_DATA_DIR` con un directorio local. Sin configuración, los datos se guardan en `data/` junto al código. No hay secretos ni servicios externos obligatorios.

La actualización de precios se comprueba al arrancar el servidor y al abrir la
interfaz, también si el servidor oculto ya estaba funcionando. Si han pasado
24 horas desde la última actualización completa, se renuevan en segundo plano
las impresiones de tu colección y las impresiones elegidas en mazos y Wants,
en lotes de hasta 75, con una pausa entre lotes y respeto al tiempo de espera
indicado por Scryfall si limita las consultas. La herramienta sigue disponible con los datos guardados.
Un aviso muestra el progreso y Ajustes indica la fecha de la última actualización
completa. Al terminar se recargan los precios visibles. Cada lote válido se guarda;
si hay un fallo, las impresiones no actualizadas conservan sus datos y la operación
no se marca como completa. Los intentos automáticos fallidos tienen una espera de
5 minutos para evitar reintentos repetidos al abrir varias pestañas. El botón de
Ajustes permite reintentar inmediatamente y también se ejecuta en segundo plano.
Puedes desactivar solo el refresco automático con `MTG_AUTO_REFRESH=0` en `.env`.
Los backups incluyen el registro de la última actualización completa.

### Instalación manual

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r backend/requirements.lock
cd frontend
npm ci
npm run build
cd ..
.\.venv\Scripts\python -m backend.serve --host 127.0.0.1 --port 8000
```

En desarrollo, ejecuta el backend como arriba y, en otra terminal, `cd frontend; npm run dev`. Abre [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite redirige `/api` al backend. Las migraciones Alembic se aplican automáticamente en cada arranque. Tras cambios del frontend, vuelve a ejecutar `npm run build` para actualizar la versión servida por FastAPI.

## Exportar e importar ManaBox

En **Mi colección → Exportar CSV completo** puedes descargar `the-hedron-coleccion.csv` con todo el inventario físico actual, incluidas las altas manuales, independientemente de filtros y paginación. Cada registro conserva nombre, cantidad, Scryfall ID, expansión/número, idioma, acabado, estado y carpeta; también se incluyen la cantidad manual pendiente y los campos adicionales conservados de los CSV originales (por ejemplo precios de compra). Se excluyen registros históricos con cantidad cero. No consulta Scryfall ni modifica datos.

El archivo usa UTF-8 con BOM, separador `;` y escapado CSV para acentos, comillas y saltos de línea, y se puede leer con el importador de la herramienta. La columna `Manual quantity` es informativa: una reimportación trata las cantidades como las del CSV y no restaura el historial de altas manuales. Este CSV exporta inventario; para recuperar además mazos, Wants, reservas y preferencias utiliza las copias ZIP descritas en `BACKUPS.md`.

También puedes añadir cartas sin CSV: en **Mi colección → Añadir cartas**, busca por nombre, elige la impresión exacta y especifica cantidad, idioma, acabado, estado y carpeta. La búsqueda consulta Scryfall automáticamente para localizar impresiones nuevas y conserva los resultados locales como alternativa si no hay conexión. La carpeta se elige mediante un desplegable de las carpetas existentes; si no hay carpetas, se utiliza «Sin carpeta». Solo se admiten impresiones físicas. El alta suma copias al inventario SQLite local (`data/collection.db`), conserva el identificador si ya existe ese registro y no las asigna a mazos. Crea un backup y una entrada «Alta manual» en el historial; reintentar la misma operación no duplica cantidades. Cerrar o reiniciar la aplicación no pierde esas altas.

Las altas manuales pendientes están **protegidas** en importaciones completas y parciales. Si el registro no aparece en el CSV, se conserva su cantidad manual pendiente. Si mezclaba tres copias importadas y dos añadidas a mano, al faltar en el CSV quedan las dos manuales; no se conserva automáticamente la parte importada. La previsualización indica cuántas copias manuales se conservarán y ajusta las copias retiradas a este resultado real.

Si aparece un registro con la misma impresión, idioma, estado, acabado y carpeta, se toma **exactamente la cantidad del CSV** y sus altas manuales se consideran incorporadas a ManaBox. No se suman otra vez: dos copias manuales y un CSV posterior con cinco dejan cinco, no siete. Una vez incorporado, el registro sigue el comportamiento normal de ManaBox; una importación posterior que lo retire podrá reducirlo a cero. No se fusionan automáticamente registros con atributos diferentes, porque podrían corresponder a otras copias físicas.

Si coincide la impresión pero cambian idioma, carpeta, estado o acabado, la previsualización muestra un **posible duplicado** y exige elegir si es una copia adicional o si ManaBox ya incluye parte o toda la cantidad manual. En el segundo caso se descuentan únicamente las copias manuales indicadas y se conservan los datos del CSV; la cantidad absorbida deja de estar protegida y no reaparece en futuras importaciones. Se valida que no se absorban más copias que las manuales pendientes ni que las disponibles en el CSV para esa impresión, contando también las coincidencias exactas. Si la copia retirada tenía reservas, se conservan sus referencias para revisar el montaje; la lista del mazo no se elimina. El historial guarda la decisión y se crea la copia de seguridad habitual antes de confirmar.

En modo parcial solo se actualizan y concilian las carpetas incluidas en el alcance; las demás permanecen intactas. The Hedron no escribe de vuelta a ManaBox. La migración `0005` identifica las altas manuales ya existentes a partir de su historial confirmado, sin cambiar las cantidades actuales ni recuperar copias retiradas antes de esta mejora. Las previsualizaciones creadas con la política antigua deben generarse de nuevo.

En ManaBox, abre tu colección y usa su opción **Exportar → CSV**, seleccionando las carpetas físicas que quieras incluir. Los nombres concretos del menú dependen de la versión. Conserva, si están disponibles, las columnas `Scryfall ID`, `Set code`, `Collector number`, `Quantity`, `Foil`, `Language`, `Condition`, `Binder Name` y `Binder Type`.

1. Abre **Importar colección**, arrastra el CSV o selecciónalo.
2. Elige **colección completa** para actualizar toda la colección, o **parcial** para actualizar solo determinadas carpetas. En ambos casos se protegen las altas manuales ausentes. Sin selección explícita, la importación parcial afecta a las carpetas reconocidas presentes en el CSV. Con selección explícita, solo se importan filas de esas carpetas, aunque el archivo contenga otras.
3. Usa la correspondencia avanzada si tus encabezados difieren. Se reconocen encabezados comunes en inglés y español, UTF-8 con BOM, Windows-1252 y delimitadores coma, punto y coma o tabulador.
4. Pulsa **Previsualizar**. Se consulta primero la caché local. Los Scryfall ID nuevos se deduplican y se descargan mediante `POST /cards/collection` en lotes de hasta 75, reutilizando la conexión. Se prioriza Scryfall ID; después expansión/número; por último nombre exacto/expansión si identifica una sola impresión. Las filas sin Scryfall ID conservan la resolución individual cuando necesitan Internet. Se rechazan coincidencias ambiguas en lugar de escoger un arte arbitrario.
5. Revisa copias reconocidas, nuevas, retiradas, cantidades modificadas, filas excluidas y errores. Todas las filas inválidas o sin resolver bloquean la confirmación. Corrige el CSV o su correspondencia y vuelve a previsualizar.
6. Pulsa **Confirmar importación** para aplicar los cambios. La previsualización por sí sola no cambia las cantidades. Sí guarda los metadatos resueltos en caché, el archivo archivado y un registro de previsualización.

Las cantidades de los registros presentes en el CSV se **sustituyen**, nunca se suman al inventario anterior; las cantidades manuales pendientes de registros ausentes se conservan. Las filas repetidas de una misma impresión, idioma, condición, acabado y carpeta se agregan dentro del archivo. Importar otra vez el mismo CSV deja las mismas cantidades. Las previsualizaciones dejan de ser válidas si cambia el inventario o su cantidad manual pendiente antes de confirmarlas.

La opción **Usar solo la caché local (sin consultar Scryfall)** permite actualizar cantidades y carpetas sin red cuando todas las impresiones ya están guardadas. Si falta alguna, aparece como no resuelta y se bloquea la confirmación; no se omiten cartas silenciosamente ni se inventan metadatos. Incluso sin marcar esta opción, las impresiones en caché no generan peticiones. La previsualización informa de cuántas estaban guardadas, cuántas se descargaron y cuántos lotes se consultaron.

Los lotes completados guardan exclusivamente metadatos en caché antes de continuar. Si se interrumpe la conexión, se conservan para el siguiente intento y se detienen los lotes pendientes, evitando reintentos por cada una de las cartas restantes. Las cantidades personales siguen cambiando solo al confirmar.

Las listas marcadas como `list`, `wishlist`, `deck`, `lista` o `mazo` se excluyen por defecto. La casilla de inclusión permite decidir expresamente tratarlas como inventario físico. Si no hay columna que identifique el tipo de lista, el programa no puede inferirlo: exporta solo las carpetas físicas o selecciona el alcance correcto.

Una importación completa vacía está bloqueada. Para retirar las copias importadas de una carpeta, usa un CSV con encabezados válidos, modo parcial, selecciona expresamente esa carpeta y confirma la retirada. Las altas manuales pendientes siguen protegidas. No se modifican carpetas ajenas al alcance.

Antes de cada confirmación se crea una copia consistente de SQLite en `data/backups/` mediante la API de backup de SQLite, que incluye los datos del WAL. El reemplazo del inventario y el registro de confirmación se guardan en una transacción. Solo se ejecuta una escritura de importación/actualización a la vez. Las importaciones recientes aparecen en la pantalla de importación; el historial completo está paginado en la API.

## Explorar y consultar cartas

Desde la ficha abierta en **Mi colección**, **Eliminar carta de mi colección** retira todas las impresiones y cantidades de esa carta. En **Mis copias → Retirar copias** puedes elegir una cantidad de un registro concreto, conservando las demás impresiones, idiomas, estados, acabados y carpetas. Ambas opciones requieren confirmación, crean un backup y registran una «Retirada manual» en el historial. Reintentar la misma operación no descuenta otra vez; si el inventario cambia mientras revisas la confirmación, debes recargar la ficha.

Si la retirada deja reservas sin cubrir, se indican los mazos afectados y se exige confirmación adicional. Sus entradas y asignaciones no se borran: pasan a conflicto para revisión, y sus Wants automáticos se recalculan. Los registros retirados permanecen con cantidad cero cuando corresponde para mantener esas referencias. Las copias manuales pendientes se descuentan primero para que la protección de altas ausentes del CSV no conserve copias que acabas de retirar. Una importación posterior puede reincorporar cantidades que sigan figurando en ManaBox: actualiza también allí tu inventario.

- Cuadrícula paginada de imágenes, agrupada por **Oracle ID**. Entradas sin Oracle ID permanecen separadas por impresión. La imagen principal corresponde siempre a una impresión poseída: se elige el menor Scryfall ID lexicográfico, de forma determinista.
- Búsqueda por nombre, texto Oracle de ambas caras, expansión/código, número, colores o identidad, cuatro modos de coincidencia, maná, tipo/subtipo, rareza, legalidad, inventario y precios.
- Rangos de fuerza y resistencia de criaturas, incluidos valores negativos. Los valores variables (`*`, `1+*`, etc.) no se convierten a cero y quedan fuera del rango numérico. En cartas de dos caras, ambos rangos deben coincidir en una misma cara de criatura.
- Tratamientos por impresión: borderless, extended art, showcase, full art, marco retro y numeradas. Se distinguen del acabado foil/no foil y se combinan con expansión, idioma y demás condiciones sobre la misma copia.
- Al cambiar de página, la colección vuelve al principio de la ventana.
- El modo de color predeterminado es **Exacta**: seleccionar verde devuelve solo identidad verde, sin identidades incoloras o multicolores. Seleccionar incoloro representa el conjunto vacío. En modo «cualquiera», añade cartas incoloras a las de los colores seleccionados si marcas expresamente incoloro. En el modo **Commander: contenida en la selección**, las identidades incoloras siempre están permitidas, por compatibilidad con ese formato. El modo «todos» comprueba los colores cromáticos seleccionados, o incoloro si no se selecciona ninguno.
- Tipos, subtipos, expansiones y formatos se obtienen de las cartas poseídas. Los nombres y textos Oracle son los de Scryfall; la interfaz está en español.
- Las categorías combinan condiciones AND. Expansión, número, rareza, carpeta, idioma, condición, acabado y precio unitario deben coincidir **en la misma fila de inventario**. La tarjeta conserva el total de copias y muestra cuántas coinciden cuando difiere.
- Los límites de copias y valor total se aplican al grupo completo. El filtro «sin precio» actúa sobre las copias candidatas: una carta parcialmente valorada puede tener tanto copias con precio como copias sin precio.
- Ordenación estable con desempate por nombre y Oracle ID, compatible con la paginación. El precio unitario de un grupo para ordenar es el **máximo precio conocido entre sus copias**; el valor total suma cantidades por precio de cada acabado; rareza usa la más alta poseída. Los precios desconocidos se ordenan al final. La ordenación siempre usa el inventario total, incluso con filtros de impresión.
- Filtros y página se guardan en la URL. La modal conserva el scroll y filtros, permite cambiar la impresión, girar cartas de dos caras, consultar todas las legalidades y navegar entre los resultados de la página actual. Tiene cierre con Escape, X o fondo y gestión de foco.

## Precios, Scryfall y uso sin conexión

En **Ajustes**, pulsa **Actualizar metadatos y precios** para refrescar las impresiones poseídas. La operación no altera cantidades ni atributos personales. Si falla la red, conserva los datos anteriores; la respuesta indica cuántas impresiones se actualizaron y el primer error. Si algunas ya se actualizaron antes del fallo, se conservan esas actualizaciones.

Se usa la [API oficial de Scryfall](https://scryfall.com/docs/api), con User-Agent descriptivo, Accept JSON, timeout de 20 segundos, al menos 120 ms entre peticiones y hasta tres intentos ante errores transitorios. No se consulta Scryfall al filtrar o renderizar la colección. En el editor de mazos se puede activar expresamente la búsqueda externa del catálogo. No se hace scraping.

Se utiliza `eur` para no foil y `eur_foil` para foil. Otros acabados, incluido etched, no se equiparan automáticamente a foil y figuran sin precio si Scryfall no proporciona una cotización específica en euros. Los importes son referencias sin ajuste por idioma o estado. No se emplean precios de compra de ManaBox como sustituto ni se convierten dólares. Se muestran valoraciones parciales y copias sin precio; nunca se inventan valores.

SQLite conserva toda la información necesaria para explorar offline. Las imágenes usan las URLs de Scryfall y carga diferida; no hay descargador de imágenes en esta versión. Offline pueden verse las imágenes que el navegador tenga en caché; las demás muestran un marcador con el nombre.

Datos e imágenes atribuidos a Scryfall. Magic: The Gathering pertenece a Wizards of the Coast. Proyecto personal sin afiliación con ManaBox, Scryfall o Wizards.

## Arquitectura y archivos

```text
backend/
  main.py                  API FastAPI y frontend de producción
  database.py              SQLite, sesiones y directorio configurable
  models.py                Catálogo, inventario, favoritas, mazos y reservas
  deck_api.py              Biblioteca, editor, versiones y asignaciones
  deck_schemas.py          Validación de operaciones de mazos
  schemas.py               Validación Pydantic de filtros y confirmación
  services/
    manabox.py             Parsing, correspondencia y normalización
    imports.py             Diff, transacciones, backups e idempotencia
    scryfall.py            Cliente asíncrono y caché de metadatos
    search.py              Agrupación SQL, filtros, orden y paginación
    instance.py            Exclusión entre procesos
  migrations/              Migraciones Alembic versionadas
  tests/                   Fixtures aisladas y pruebas críticas
frontend/
  src/
    App.tsx                Navegación y rutas
    Dashboard.tsx          Santuario de favoritas y acceso al explorador
    Collection.tsx         Explorador y estado de filtros en URL
    Import.tsx             Previsualización y confirmación
    Settings.tsx           Estado local y actualización de Scryfall
    components/            CollectionCard, CardDetailModal y Filters
    api.ts, types.ts       Cliente HTTP y tipos TypeScript
    styles.css             Tema oscuro y diseño responsive
  e2e/                     Recorrido Playwright con Scryfall real
data/                      SQLite, CSV archivados y backups (ignorados)
install.ps1, start.ps1      Instalación y arranque Windows
```

React, TypeScript, Vite, Tailwind, React Router, TanStack Query y Lucide en el frontend. Python, FastAPI, SQLAlchemy 2, Pydantic y Alembic en el backend. Las consultas filtran y agregan en SQLite antes de paginar; solo se recuperan las imágenes representativas de la página y los detalles al abrir la modal. Índices por nombre, maná, Oracle ID, expansión, rareza, impresión y carpeta. Los JSON almacenan los campos variables del catálogo sin mezclar datos personales.

## API

Documentación interactiva: [OpenAPI / Swagger](http://127.0.0.1:8000/docs).

| Endpoint | Uso |
| --- | --- |
| `GET /api/health` | Estado, versión, ruta y última importación |
| `GET /api/runtime/status` | Disponibilidad del apagado y autorización temporal de esta sesión local |
| `POST /api/runtime/shutdown` | Apagado ordenado; exige origen local y autorización de sesión, rechaza escrituras activas |
| `GET /api/collection` | Grupos filtrados y paginados |
| `GET /api/cards/{oracle_id}` | Detalles y copias poseídas |
| `POST /api/cards/{oracle_id}/favorite` | JSON: favorite (true/false), preferencia idempotente |
| `GET /api/favorites?page=1&page_size=12` | Favoritas poseídas, agrupadas y paginadas |
| `GET /api/stats` | Totales reales y cartas de mayor valor |
| `GET /api/filters/options` | Opciones presentes en la colección |
| `POST /api/imports/preview` | Multipart: file, mode, mapping JSON, folders JSON, include_lists y cache_only |
| `POST /api/imports/confirm` | JSON: id y allow_empty_scope opcional |
| `GET /api/imports?page=1` | Historial, 20 registros por página |
| `POST /api/scryfall/refresh` | Actualización independiente de impresiones poseídas |
| `GET /api/scryfall/status` | Caché, progreso, último refresco completo y errores |
| `POST /api/scryfall/refresh/start` | Iniciar refresco en segundo plano si han pasado 24 h; `?force=true` para el botón manual |
| `GET /api/inventory/catalog` | Impresiones físicas locales o consulta externa explícita por nombre |
| `POST /api/inventory/additions` | Alta física con identificador idempotente, atributos y cantidad |
| `POST /api/inventory/removals` | Retirada por registro/carta, stock esperado y aceptación explícita de conflictos |
| `GET/POST /api/decks` | Biblioteca filtrada y creación de mazos |
| `GET/PUT/DELETE /api/decks/{id}` | Consultar, autoguardar o eliminar con control de revisión |
| `GET /api/decks/formats` | Registro de formatos y reglas de construcción |
| `GET /api/decks/{id}/catalog` | Buscar cartas poseídas o del catálogo, con caché externa opcional |
| `GET /api/decks/{id}/analysis` | Estadísticas y validación de la lista |
| `GET /api/decks/{id}/inventory` | Copias físicas elegibles |
| `POST /api/decks/{id}/allocations` | Guardar reservas o marcar montado |
| `POST /api/decks/{id}/actions` | Duplicar, archivar o desarchivar |
| `GET/POST /api/decks/{id}/versions` | Consultar o crear instantáneas |
| `POST /api/decks/{id}/versions/{version_id}/restore` | Restaurar una lista |
| `POST /api/decks/imports/preview` | Resolver y previsualizar lista de texto |
| `POST /api/decks/imports/confirm` | Crear el mazo importado |
| `GET /api/decks/{id}/export` | Texto genérico o estilo Arena |
| `GET/POST /api/wants` | Biblioteca filtrada y creación de listas independientes |
| `GET/PUT/DELETE /api/wants/{id}` | Consultar, renombrar o eliminar con revisión |
| `POST /api/wants/{id}/entries` | Añadir impresión, acabado y cantidad |
| `PUT/DELETE /api/wants/{id}/entries/{entry_id}` | Cambiar cantidad o retirar entrada |
| `POST /api/wants/{id}/duplicate` | Crear copia independiente de cualquier lista |
| `POST /api/wants/{id}/refresh` | Actualizar explícitamente precios de la lista |

Ejemplo de consulta: `/api/collection?colors=UG&color_mode=subset&color_field=color_identity&format=commander&mana_max=4&sort=name&page=1&page_size=36`. Los filtros admitidos y sus restricciones se documentan en OpenAPI. Se rechazan rangos invertidos y páginas/tamaños inválidos.

## Pruebas

```powershell
.\.venv\Scripts\python -m pytest -q
cd frontend
npm test
npm run build
```

El backend cubre parsing, cantidades, importación inicial/completa/parcial/repetida, backups, conflictos de previsualización, agrupación, filtros en la misma copia, identidad, precios ausentes, orden, paginación, ambas caras, errores de Scryfall, migraciones y bloqueo entre procesos. Añade reglas de mazos, listas virtuales, asignación física, conflictos tras reimportar, versiones, importación/exportación y caché de catálogo. Las pruebas de componentes cubren además colas de autoguardado y conservación del borrador ante conflictos. Se usan datos identificados como fixtures; no se añaden al inventario real. Los tests crean bases aisladas bajo `data/tests/`.

Para el recorrido de navegador con Internet y Scryfall real:

```powershell
cd frontend
$env:PLAYWRIGHT_BROWSERS_PATH="$PWD\..\.browsers"
npm exec playwright -- install chromium
npm run build
npm run test:e2e
```

Playwright arranca y cierra automáticamente un servidor **de prueba**, en el puerto 8001, con el directorio aislado `data/e2e`. Rechaza reutilizar un servidor ya abierto en ese puerto. El test reemplaza ese inventario de prueba con dos impresiones reales de Sol Ring obtenidas de Scryfall. **No cambies la configuración para usar tu colección personal.** Incluye confirmación, agrupación, detalles, filtros, recarga, reimportación idempotente y capturas escritorio/móvil en `frontend/test-results/`.

## Backups y limitaciones

Para configurar copias diarias verificadas a una carpeta de Google Drive y recuperar los datos en otro ordenador, consulta [BACKUPS.md](BACKUPS.md). El código se versiona con Git; los datos personales quedan fuera del repositorio. Las copias automáticas ZIP se verifican mediante extracción temporal, SHA-256 e integridad SQLite. No hay restauración desde la interfaz en v0.1.

- Las exportaciones no reconocidas pueden requerir correspondencia de campos.
- La primera importación se ejecuta en una petición larga. El refresco de precios automático y desde Ajustes usa una tarea en segundo plano con progreso por lotes. Los metadatos de cada lote terminado quedan guardados para el siguiente intento. El listado normal utiliza paginación y caché.
- Las imágenes no se descargan para uso offline; el resto de datos sí persiste localmente.
- La navegación anterior/siguiente de la modal está limitada a la página de resultados actual.
- Búsquedas de texto literales, sin búsqueda semántica ni normalización de acentos en SQLite. El texto Oracle permanece en su idioma de catálogo.
- El historial y backups no se purgan automáticamente. Revisa el espacio de disco con el tiempo.
- El servidor es de uso personal en localhost, sin autenticación ni soporte multiusuario.

Quedan para futuras fases la descarga opcional de imágenes, el progreso de importación por fila, estadísticas globales avanzadas e integración de un LLM local. Wants y el análisis de mazos ya están implementados.
