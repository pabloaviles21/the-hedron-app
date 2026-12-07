# Validación del MVP v0.1

## CSV completo de colección · 7 de diciembre de 2026

- Botón «Exportar CSV completo» en Mi colección y descarga `the-hedron-coleccion.csv` desde `GET /api/collection/export`. Exporta todo el stock positivo, incluidas altas manuales y todas las carpetas, sin aplicar filtros ni paginación ni consultar Scryfall.
- Datos físicos actuales e impresión, cantidad manual informativa y campos adicionales originales conservados. UTF-8 con BOM, separador `;`, cabecera incluso con colección vacía y escapado de campos con comillas, separadores y saltos de línea. La descarga no modifica inventario y los CSV se pueden analizar con el importador existente.
- Dos pruebas de backend específicas, 31 de interfaz y los 5 recorridos Chromium de colección superados; Ruff y compilación correctos. Regresiones de totalidad con filtros activos, datos manuales, campos adicionales, caracteres especiales, compatibilidad de lectura y exclusión de registros históricos con cantidad cero.

## Compras manuales en Wants de mazos · 18 de noviembre de 2026

- Las listas vinculadas aceptan altas del selector e importaciones de texto. Se almacenan como entradas manuales independientes de los faltantes calculados; cada fila indica su origen. Las manuales permiten editar cantidad y retirar, mientras los faltantes siguen protegidos y sincronizados con el mazo.
- Las compras extra sobreviven a cambios del mazo, actualización de precios e importaciones de inventario; se suman al total aunque compartan impresión/acabado con un faltante. Duplicar una lista combina ambos orígenes por impresión/acabado y valida el máximo de 1000 antes de crearla. No hay migración adicional ni cambios de cantidades físicas.
- 122 pruebas de backend, 31 de interfaz y los 3 recorridos Chromium de Wants superados; Ruff y compilación correctos. Regresiones de altas/importación en listas vinculadas, precios, duplicación con misma impresión, edición y retirada de manuales, protección de faltantes y persistencia tras actualizar mazo y CSV. Captura revisada

## Aplicar intercambios desde maybeboard · 18 de noviembre de 2026

- Botón «Aplicar cambio» junto a la propuesta. Intercambia cantidades iguales entre maybeboard y la zona original de la salida, y guarda el enlace inverso en la nueva candidata. Cantidad seleccionable cuando hay varias copias, con combinación de pilas, conservación de copias restantes y límites de 1000.
- Operación sobre una sola edición del borrador, con autoguardado transaccional existente, deshacer/rehacer y persistencia tras recargar. Conserva los atributos de cartas y las preferencias de pilas existentes. No cambia inventario ni inventa reservas físicas.
- 31 pruebas de interfaz y 20 recorridos Chromium superados; compilación correcta. Regresiones de inversión, inmutabilidad, intercambio parcial, destino existente, zonas sideboard/comandante y límites. Recorrido de intercambio, enlace inverso, recarga, vuelta al mazo original, deshacer/rehacer y comprobación del inventario superado; captura revisada.

## Propuestas de sustitución en maybeboard · 18 de noviembre de 2026

- Campo opcional «Sustituiría a» por candidata, con cartas actuales de comandante/principal/sideboard sin repetir nombres por zonas. Es una propuesta y no ejecuta intercambios ni asignaciones físicas.
- Persistencia mediante migración aditiva `0008`, duplicación e instantáneas. Se limpia al desaparecer la salida de las zonas de juego o al mover la candidata fuera del maybeboard; deshacer conserva la relación original. Opciones visibles tanto en pilas como en vista compacta.
- 121 pruebas de backend, 28 de interfaz y 20 recorridos Chromium superados; Ruff y compilación correctos. Comprobados recarga, duplicación, restauración, limpieza de referencias, autorreferencias, deshacer y ausencia de cambios de inventario. Captura revisada.

## Wants: texto y selección de impresiones · 16 de noviembre de 2026

- Importación desde texto pegado o archivo `.txt`, revisión de errores e impresiones antes de sumar, validación atómica de cantidades/acabados y revisión de lista. Exportación con cantidades, expansión, número y acabado para copiar o descargar; listas automáticas exportables y protegidas ante importación directa.
- Búsqueda con una opción por Oracle ID antes de paginar y consulta posterior de impresiones por ese ID, con precios EUR por acabado y alternativa local si falla Scryfall. El alta manual mantiene por defecto su catálogo de impresiones.
- 119 pruebas de backend, 28 de interfaz y 19 recorridos Chromium superados; Ruff y compilación correctos. Regresiones de agrupación, parámetros remotos, intercambio de texto conservando impresión/acabado/cantidad, nombres simples, errores, máximos, confirmación con revisión antigua y protección de listas automáticas. Recorridos de Wants con selector de precios, archivo de importación, revisión y descarga de texto comprobados. Capturas revisadas y el alta manual compartida mantiene su comportamiento.
- Consulta real de Kilo contra Scryfall comprobada: un resultado de carta y consulta de sus impresiones por Oracle ID, sin modificar listas ni inventario. El catálogo de Wants participa en la invalidación global cuando termina el refresco de precios.

## Conciliación de altas manuales con ManaBox · 16 de noviembre de 2026

- Causa comprobada: Iron Spider, Civil Warrior (impresión MAR #39 de Alibou) estaba en inglés en el alta manual y en español en ManaBox. La clave física incluye idioma y conservaba ambos registros.
- Las coincidencias de impresión con atributos distintos requieren elección explícita en la previsualización: conservar como copias adicionales o indicar cantidad ya incluida en ManaBox. Se conservan las altas realmente ausentes, el alcance parcial, los límites por impresión y la idempotencia. La política v2 invalida previsualizaciones anteriores; el historial conserva la elección.
- La otra impresión EOC #113 se conserva.
- 115 pruebas de backend, 28 de interfaz y 18 recorridos Chromium superados; Ruff y compilación correctos. Regresiones de idioma, conservación explícita, cantidades parciales, límites, ámbito parcial, reintento y nueva importación sin resurrección.

## Montaje simplificado y reservas automáticas · 15 de noviembre de 2026

- «Montar mazo» propone automáticamente copias, conserva primero reservas válidas y prioriza después la impresión elegida. El detalle manual queda plegado y los faltantes permiten guardar el avance. No hay escrituras hasta confirmar; las reservas de otros mazos se respetan y se vuelve a validar todo en la transacción.
- Las básicas, incluidas las nevadas, dejan de bloquear Montado sin generar inventario ni reservas ficticias. Las no básicas siguen exigiendo copias físicas para todas las zonas de juego, con reparto compartido entre zonas; el maybeboard queda fuera.
- **112 pruebas de backend**, **28 de interfaz** y **17 recorridos Chromium** superados; Ruff y compilación correctos. Regresiones de impresión preferida, conservación y reparación de reservas, stock compartido y ocupado por otros mazos, montaje con básicas sin stock, rechazo de no básicas sin reserva y confirmación desde la ventana con detalle plegado.

## Llanuras para Kilo y plurales de básicas · 15 de noviembre de 2026

- La identidad guardada de Kilo es blanca/azul/roja; el bloqueo no se debía al color. Faltaba Plains en la caché y los alias solo contemplaban el singular en castellano. Se reconocen también plurales, mayúsculas, tildes y variantes nevadas, sin duplicar nombres canónicos en la consulta externa.
- Completados los metadatos del catálogo de básicas desde Scryfall sin incorporar cantidades ni entradas a mazos. los totales físicos se conservan.
- **111 pruebas de backend** superadas y Ruff correcto. Regresión con comandante de identidad blanca/azul/roja, fuentes colección/catálogo, singular/plural/inglés, «Solo disponibles», básicas de color prohibido excluidas y 30 Llanuras virtuales sin stock físico.

## Wants conectado y catálogo estable al guardar · 15 de noviembre de 2026

- Wants consulta Scryfall automáticamente sin casilla, con resultados locales como alternativa ante fallo de red. Se comprueba añadir una impresión no poseída sin modificar inventario.
- El catálogo del editor deja de depender de la revisión de cada autoguardado. Las incorporaciones renuevan los datos sin desmontar la cuadrícula ni reiniciar su desplazamiento; los cambios reales de consulta o comandante siguen diferenciando búsquedas. Las consultas canceladas no generan avisos y los errores de recarga conservan resultados y borrador.
- La conexión al servidor local tiene un mensaje explícito; no se atribuye un error genérico de fetch a Scryfall sin evidencia. No se encontró un registro que permita determinar el origen del fallo original comunicado por el usuario.
- **25 pruebas de interfaz** y **17 recorridos Chromium** superados; compilación y Ruff correctos. Regresión con cinco incorporaciones consecutivas en Commander, desplazamiento previo y fallo de red provocado en la cuarta: se conserva el mismo nodo de cuadrícula, la posición y el borrador, y las cinco cartas quedan guardadas.

## Apagado desde la barra lateral · 15 de noviembre de 2026

- Sustituido el bloque informativo inferior por «Apagar The Hedron», con confirmación, aviso si hay operaciones en curso y pantalla final. Disponible también como icono en móvil. Los créditos se conservan en Ajustes.
- Nuevo arranque `python -m backend.serve` compartido por el acceso directo y los scripts de inicio. El apagado usa el cierre ordenado de Uvicorn, termina el servidor y permite salir a sus lanzadores; `start.bat` no mantiene abierta una pausa tras un cierre correcto. No se busca ni se termina ningún otro proceso del sistema.
- Control limitado al host local, con validación de origen y autorización aleatoria por sesión. Se rechazan escrituras nuevas después de aceptar el apagado y se rechaza la petición si hay una escritura activa. El refresco de precios se cancela mediante el cierre de la aplicación, conservando lo ya guardado.
- **110 pruebas de backend**, **21 de interfaz** y **16 recorridos Chromium** superados; Ruff y compilación correctos. El test real inicia un proceso aislado, solicita el cierre, comprueba su salida correcta y la liberación del puerto, y vuelve a abrir la misma base conservando un registro guardado. Probados origen ajeno, sesión incorrecta, doble apagado, rechazo durante escritura, cancelación del diálogo y cierre visual móvil. Capturas revisadas.

## Alta manual, catálogo Commander y portada · 15 de noviembre de 2026

- El alta manual consulta Scryfall sin casilla de activación y conserva la alternativa local ante fallos. La carpeta utiliza un select nativo de las opciones existentes, con «Sin carpeta» al empezar sin carpetas.
- En Commander se ocultan las cartas al alcanzar su límite entre comandante, principal y sideboard. Las básicas y las excepciones del texto Oracle siguen disponibles. El servidor filtra antes de paginar y el cliente oculta inmediatamente las cartas del borrador sin esperar al autoguardado; deshacer o retirar permite recuperarlas. El maybeboard no consume el límite real.
- Se elimina la casilla duplicada de fuente; las reglas obligatorias de Commander dejan de aparecer como filtros deshabilitados y «No incluidas» es automático. Los filtros opcionales se muestran solo donde resultan aplicables. La portada conserva la órbita y el acceso a fichas al pulsar las cartas, retirando los controles, límite textual, botones inferiores y frase de la captura.
- **107 pruebas de backend**, **21 de interfaz** y **15 recorridos Chromium** superados. Comprobación adicional de deshacer, ocultación antes del autoguardado y dos incorporaciones consecutivas de una básica. Ruff y compilación correctos; capturas de portada, alta manual y editor revisadas.

## Precios automáticos en segundo plano · 15 de noviembre de 2026

- Comprobación al arrancar FastAPI y al abrir la interfaz, incluida la reapertura con servidor oculto existente. Ventana de 24 horas desde el último refresco completo, persistida en SQLite mediante Alembic `0007`; no se usa la fecha de una carta aislada. Espera de 5 minutos tras intentos fallidos y opción manual que permite reintentar inmediatamente.
- Tarea única, peticiones de hasta 75 impresiones y conexión HTTP reutilizada. Incluye inventario físico e impresiones elegidas en mazos y Wants; no se refresca todo el catálogo en caché. El bloqueo de escritura se mantiene solo al guardar cada lote, sin ocuparlo durante peticiones de red. Las respuestas parciales conservan los precios no recibidos y no registran éxito completo; el cierre cancela la tarea de forma controlada.
- Aviso global con progreso, detalle en Ajustes y recarga de precios visibles al terminar. La navegación sigue disponible; comprobada adaptación a 390 px y refresco del precio mostrado al finalizar.
- **106 pruebas de backend**, **18 de interfaz** y **15 recorridos Chromium** superados; Ruff y compilación correctos. Pruebas específicas de 152 impresiones en lotes 75/75/2, deduplicación de arranques concurrentes, escritura de inventario durante la espera de red, persistencia entre coordinadores, fallo tras el primer lote, respuestas incompletas, reintentos y cancelación. Las respuestas HTTP 429 respetan Retry-After; el trabajo deja un segundo entre lotes. Los recorridos generales usan actualización automática desactivada para mantener sus datos de prueba controlados.
- Se comprobó que una nueva apertura no repite el trabajo y que las diez tablas de inventario, preferencias, mazos, asignaciones, versiones, historial y Wants conservan sus filas exactas mediante huellas anteriores/posteriores. Copia ZIP nueva creada y verificada después de completar la actualización.

## Retirada de copias desde la ficha · 14 de noviembre de 2026

- Acciones en la ficha de Mi colección para retirar una cantidad por registro físico o todas las impresiones de la carta. Confirmación centrada con atributos y cantidades; reservas afectadas requieren aceptación explícita y se conservan como conflictos revisables. No se ofrece edición del inventario desde las fichas del editor de mazos o Wants.
- POST /api/inventory/removals con UUID idempotente, validación estricta y fingerprint del stock revisado. Backup consistente antes de escribir, historial de retirada, actualización de Wants y descontado prioritario de cantidades manuales pendientes. Se mantienen registros a cero, metadatos y referencias. Las previsualizaciones CSV anteriores quedan invalidadas por cambios de stock.
- Gestión compartida del bloqueo de scroll para diálogos anidados; probado Escape para cancelar solo la confirmación y restauración del desplazamiento al cerrar ambas ventanas. La colección vuelve a una página válida cuando se retira la última carta de su página.
- **89 pruebas de backend**, **16 de interfaz** y **14 recorridos Chromium** superados, más repetición específica de la retirada en la última página tras ese ajuste. Ruff y build correctos. Comprobadas retirada parcial/completa, reintentos, límites, rechazo de otro registro, stock concurrente, referencias de reservas, Wants y protección manual posterior.

## Wants · listas de compra · 14 de noviembre de 2026

- Biblioteca /wants y detalle /wants/:id accesibles desde el menú, con estética arcana y adaptación móvil. Listas independientes con nombre/notas, búsqueda de impresiones locales o consulta externa explícita, acabado, cantidades, edición, retirada, duplicación y eliminación con confirmación.
- Una lista automática por mazo con faltantes reales, agregados por carta entre comandante/principal/sideboard y descontando el inventario poseído. Excluye básicas, maybeboard y compras adicionales de cartas que ya se poseen aunque estén reservadas. Se sincroniza con guardado/importación/duplicación/restauración del mazo, altas físicas e importaciones ManaBox; se revisan mazos existentes al arrancar. Vaciarse mantiene el enlace; archivar oculta la lista y eliminar el mazo elimina solo su lista vinculada. Las copias independientes permanecen.
- Precios unitarios y por cantidad en EUR de la impresión/acabado, totales con Decimal, cero válido y precios desconocidos explícitos. Subtotal parcial cuando corresponda. Refresco explícito de impresiones en lotes de hasta 75; fallos mantienen los datos anteriores. Abrir listas no consulta Scryfall ni modifica inventario.
- Alembic `0006`, integridad referencial, unicidad de vínculo a mazo, cantidades/acabados validados, revisiones y bloqueo compartido de escrituras. API nueva documentada en README y flujos completos en WANTS.md.
- **84 pruebas de backend**, **16 de interfaz** y **13 recorridos Chromium** superados; Ruff y build correctos. Los recorridos nuevos verifican creación, cantidades/precios, desconocidos, renombrado, copia, confirmación de borrado, enlace desde el mazo, exclusión de básicas/maybeboard, desaparición de faltantes al adquirir por CSV, cascada al eliminar el mazo y ausencia de desbordamiento móvil. Capturas Wants revisadas visualmente.

## Completitud sin faltantes de básicas · 14 de noviembre de 2026

- Las básicas se excluyen de faltantes, coste pendiente y porcentaje de completitud. Si todas las cartas no básicas de las zonas de juego están poseídas, el mazo figura «Completo · 100%», aunque las básicas no tengan stock. Maybeboard no interviene y las listas vacías no se consideran completas. Las tierras no básicas siguen bloqueando la completitud.
- Se mantienen las cantidades reales poseídas y el recuento separado de básicas sin stock. No se crean copias ni reservas, no se cambia automáticamente el estado Montado y las comprobaciones de legalidad continúan independientes de la disponibilidad.
- **75 pruebas de backend** y **16 de interfaz** superadas; dos recorridos Chromium verifican el nuevo indicador en editor/biblioteca y el flujo de asignación/análisis/exportación. Ruff y build correctos. Sin migraciones ni escrituras de inventario para este ajuste.

## Búsqueda de básicas en español · 14 de noviembre de 2026

- Añadidos alias españoles de básicas y nevadas, con normalización de acentos y prefijos en local y traducción de nombres completos para búsquedas externas explícitas.
- Se conservan los filtros de identidad, legalidad, atributos y zona. Probado que Bosque no aparece con comandante azul/rojo y que las tierras no aparecen al escoger comandante. **73 pruebas de backend superadas**, Ruff correcto.

## Protección de altas manuales al importar ManaBox · 14 de noviembre de 2026

- Cantidad manual pendiente por registro físico, separada de su cantidad total. Las importaciones completas y parciales conservan esta parte cuando el registro está ausente del CSV; en registros mixtos retiran solo la parte previamente importada. Si el mismo registro figura en el CSV, toman exactamente su cantidad y absorben las altas pendientes, sin sumarlas otra vez ni recuperarlas en importaciones posteriores.
- Coincidencia exacta por impresión, idioma, condición, acabado y carpeta. La previsualización y sus diferencias incluyen las cantidades conservadas. Se invalida cualquier previsualización de la política anterior y el fingerprint considera también la procedencia manual. Las carpetas ajenas al alcance parcial no cambian.
- Alembic `0005` recupera las cantidades manuales ya existentes desde el historial confirmado y las importaciones posteriores por alcance, sin modificar cantidades físicas ni revivir registros retirados antes de esta mejora. Las reservas mantienen los mismos IDs; probado un mazo montado cuyas copias manuales sobreviven a la reimportación.
- **71 pruebas de backend**, **16 de interfaz** y **11 recorridos Chromium** superados; Ruff y build correctos. La comprobación de navegador añade copias, importa un CSV que las omite, verifica el aviso y confirma que siguen contándose. La limpieza de fixtures usa primero una importación coincidente y luego la retirada, respetando la misma política que producción.

## Filtros, impresiones preferidas y referencias a mazos · 14 de noviembre de 2026

- Fuerza/resistencia numéricas en colección y editor, incluidos negativos y comprobación de una misma cara de criatura en cartas de dos caras. Los valores variables no se convierten a cero. Tratamientos por impresión: borderless, extended art, showcase, full art, marco retro y numeradas; se combinan con atributos de la misma copia.
- Preferencia de impresión poseída por carta, persistida mediante Alembic `0004`. Compartida por colección y favoritas/carrusel. Verificados rechazo de otra carta, conservación tras reimportación, alternativa cuando se retira del stock y recuperación al volver, y restablecimiento automático.
- Ficha con pestaña Mazos, enlaces, zonas, cantidades virtuales, reservas reales y estado de archivo. Sin confundir pertenencia a una lista con asignación física.
- Básicas, incluidas nevadas, disponibles virtualmente desde metadatos locales incluso con cero inventario y filtro «Solo disponibles». Las no básicas no reciben esta excepción. Cantidad editable directamente; probadas 40 copias sin aumentar el inventario ni permitir marcar montado sin asignaciones. El análisis conserva las necesidades físicas.
- Eliminado «El Santuario» de la esquina de Inicio. La paginación de colección vuelve al principio de la ventana. Manual ampliado con persistencia SQLite y semántica de sustitución completa/parcial de las altas manuales.
- **64 pruebas de backend**, **16 de interfaz** y **11 recorridos Chromium** superados; build y Ruff correctos. Los recorridos nuevos verifican preferencia tras recarga, imagen del carrusel, enlaces a mazos, filtros de criaturas/tratamiento, desplazamiento y cantidades de básicas sin stock. Ficha revisada visualmente tras situar la preferencia junto al nombre.
- Los datos de prueba permanecen separados.

## Correcciones del editor y altas físicas · 14 de noviembre de 2026

- Ventanas nativas centradas mediante posición fija, inset y márgenes automáticos. Chromium comprueba el centro horizontal/vertical y anchura máxima en creación y asignación; comprobada también el alta desde colección.
- Editor con barra lateral oculta, acciones junto al nombre en escritorio, controles de filtros mayores y más altura útil. Se restaura la navegación al salir. Excluidas ventanas y previsualización flotante de las reglas de anchura del contenido. Corregida la superposición de la imagen sobre los controles de cantidad en las pilas.
- Commander guiado en backend: elegibilidad inicial, permiso explícito para comandantes no criatura, parejas compatibles y posterior identidad/legales obligatorios. Probadas identidad incolora, exclusión de colores ajenos y prohibidas, y Partner de colores distintos. El navegador comprueba elección inicial, cambio automático a principal, filtros fijados y conservación del líder.
- Alta física separada en «Mi colección»: selección de impresión, cantidad/idioma/acabado/estado/carpeta, búsqueda local o Scryfall explícito con caché, rechazo de impresiones digitales y acabados inexistentes. Operación transaccional e idempotente, backup previo e historial. No crea mazos ni reservas; invalida previsualizaciones CSV anteriores al cambio. La interfaz explica el reemplazo posterior por una importación completa de ManaBox.
- **59 pruebas de backend**, **16 de interfaz** y **9 recorridos de navegador** superados; Ruff y build correctos.
- Integridad SQLite correcta.

## Mis mazos · 14 de noviembre de 2026

- Biblioteca y asistente para ocho formatos; editor horizontal con pilas, separador de altura y desplazamiento independiente, y editor vertical compacto. Se conserva el tema arcano de The Hedron, las preferencias y la búsqueda al alternar vistas.
- Listas virtuales independientes del inventario; reservas por registro físico, control transaccional de cantidades, reservas parciales y acción explícita para marcar montado. Duplicar no reserva copias. Archivar avisa y libera reservas.
- Reimportaciones ManaBox conservan identificadores; las copias retiradas permanecen como registros históricos de cantidad cero. Las reservas afectadas se conservan y producen conflicto visible. Probada retirada y posterior reposición sin perder la referencia física.
- Reglas de construcción y legalidad en backend, con maybeboard excluido, excepciones de copias basadas en Oracle, múltiples comandantes compatibles y advertencias para casos no determinados. Curva, media/mediana ponderadas, tipos, identidad y costes orientativos con precios desconocidos explícitos. El alcance y las limitaciones se documentan en `DECKS.md`.
- Importación con resolución local/externa, errores y ambigüedades que bloquean confirmación; exportación genérica y estilo Arena. Autoguardado con cola y revisiones, deshacer/rehacer e instantáneas manuales. Se comprobó específicamente el borrado de mazos importados junto con sus previsualizaciones para respetar las claves foráneas.
- **54 pruebas de backend**, **16 de interfaz** y **7 recorridos Chromium** superados. Los recorridos cubren además creación/importación, bloqueo de cantidades inválidas, zonas, cambio de vista conservando búsqueda, teclado del separador, cantidades, deshacer/rehacer, asignación, exportación, duplicación, borrado y ausencia de desbordamiento móvil. Ruff y build de producción correctos. Capturas revisadas en `frontend/test-results/`; las imágenes externas pueden mostrar el marcador de fallo si el CDN no responde.
- Es una medida local individual; no incluye renderizado, red HTTP ni descarga de imágenes. La búsqueda obtiene los IDs coincidentes en una consulta, sin recorrer ni cargar todas las páginas de imágenes.

Manual: [DECKS.md](DECKS.md).

## Órbita continua y filtros derechos · 14 de noviembre de 2026

- Carrusel sustituido por una órbita continua calculada con requestAnimationFrame: todas las cartas permanecen montadas y se mueven suavemente; no hay intervalos por carta, saltos al cerrar la vuelta ni pausa al pasar el ratón. Se actualizan transformaciones directamente sin renderizar React en cada fotograma. Pausa explícita, suspensión al abrir ficha/ocultar pestaña y movimiento reducido con reanudación voluntaria.
- Máximo de 12 nuevas favoritas en el backend, con mensaje claro al alcanzar el límite, operaciones idempotentes y posibilidad de quitar una para elegir otra. Las favoritas existentes no se borran.
- Cabecera simplificada: se quitan enlace superior derecho y los dos textos solicitados; el hedrón animado aparece siempre. Lema cambiado a «Un archivo entre planos».
- Filtros movidos a la derecha. Altura ajustada al espacio de ventana mediante medición al desplazar/redimensionar; encabezado fijo y área desplazable propia que permite acceder al último control. En móvil, cajón derecho con fondo, Escape, cierre y gestión de foco. Los resultados anteriores se conservan mientras llega una consulta para evitar saltos de altura al filtrar desde una posición desplazada.
- Pruebas: 40 de backend, 14 de interfaz y cuatro recorridos de navegador. La órbita se comprueba en ocho fotogramas sucesivos mientras el ratón está encima; los filtros se verifican tras bajar 800 px y hasta el último selector, en escritorio y móvil. Build de producción correcto. Las pruebas de navegador validan las URLs de imágenes guardadas sin depender de la disponibilidad puntual del CDN externo.

## The Hedron · Rediseño y favoritas · 14 de noviembre de 2026

- Marca y favicon nuevos: hedrón octaédrico con runas en SVG, dibujado para la aplicación. Tema arcano con piedra oscura, oro envejecido, luz violeta y tipografía serif, sin fuentes remotas.
- Portada sin métricas: carrusel de favoritas con levitación y giro suave, navegación, pausa, movimiento reducido y acceso directo a la colección. Estado vacío sin cartas inventadas. Las pruebas de cinco cartas utilizan una respuesta interceptada claramente identificada como fixture; no alteran preferencias personales.
- Preferencias persistentes por Oracle ID, independientes de importaciones y metadatos. Estrella en cuadrícula y modal, filtro de favoritas y endpoints idempotentes. Migración Alembic `0002`.
- Cada impresión distinta aparece una vez en la pila de la ficha; seleccionar su borde o una fila de copias la lleva al frente. Comprobado en navegador que la imagen no invade el panel de información.
- El filtro predeterminado de colores pasa a Exacta. Las incoloras se incluyen expresamente en Cualquiera o por las reglas del modo Commander, que ahora se identifica y explica en la interfaz.
- 39 pruebas de backend y 13 de componentes superadas. Tres recorridos Chromium verifican importación, selección de impresiones, guardado de favoritas, portada, navegación, pausa y ausencia de desbordamiento en escritorio/móvil. Build de producción correcto y Ruff sin incidencias.
- No se han marcado favoritas automáticamente ni cambiado sus cantidades durante el rediseño.

## Mejora de importaciones grandes · 14 de noviembre de 2026

- 35 pruebas de backend, 7 pruebas de componentes y 2 recorridos de navegador superados tras introducir resolución por lotes y modo de caché local. Build de producción correcto. Un intento de navegador falló al cargar una imagen externa; la repetición completa pasó.
- No se enviaron cantidades, carpetas ni precios personales a Scryfall.
- Son tiempos del endpoint local medidos en este equipo, sin incluir la selección del archivo ni el renderizado del navegador.
- No se confirmó ninguna de estas importaciones: el inventario permaneció con cero copias.
- Pruebas específicas: límites 75/75/2, deduplicación, respuesta desordenada, IDs no encontrados, caché sin red, fallo que detiene lotes pendientes y conservación de los lotes ya guardados.

Verificado el 13 de noviembre de 2026, en Windows con Python 3.12 y Node 24.

- `python -m pytest -q`: **30 pruebas superadas**. Incluyen importación, reemplazo completo/parcial, idempotencia, backups, conflictos, agrupación, filtros, precios ausentes, ambas caras, fallos y actualización de Scryfall, migraciones y bloqueo entre procesos.
- `npm test`: **6 pruebas superadas** de componentes e interacciones.
- `npm run test:e2e`: **2 recorridos superados** en Chromium. Importación confirmada de dos impresiones reales de Sol Ring, cuatro copias agrupadas, imágenes, modal, legalidades, búsqueda, filtros conservados tras recarga y reimportación sin duplicación. Revisión de Inicio, Importar y Ajustes en escritorio y móvil, sin desbordamiento horizontal.
- `npm run build`: TypeScript y compilación de producción correctos.
- `ruff check backend`: sin incidencias.
- Instalador `install.ps1`: ejecutado correctamente, incluyendo preparación de pip, dependencias fijadas y build.
- Auditoría npm tras actualizar herramientas: **0 vulnerabilidades**.
- API oficial de Scryfall: solicitudes reales correctas, sin scraping.
- Los datos de prueba permanecen separados en `data/e2e` y `data/tests`.
- Migraciones comprobadas desde una base nueva y tras reabrirla. La base de integración se reutilizó entre reinicios conservando sus copias.

Se revisaron las capturas de las pantallas principales y se corrigió el panel de filtros en móvil. Las capturas reproducibles quedan en `frontend/test-results/` después de ejecutar Playwright.

La compatibilidad se comprobó con fixtures y un CSV de prueba con impresiones verificadas en Scryfall. Las imágenes dependen de conexión o caché del navegador; los metadatos e inventario se consultan en SQLite.

El entorno aislado impedía crear los sockets locales necesarios para asyncio en Windows; las pruebas del backend y Chromium se ejecutaron con esos permisos habilitados. Hay un aviso de deprecación de Starlette TestClient sobre httpx que no afecta al resultado de las pruebas.
