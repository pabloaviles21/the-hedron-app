# Mis mazos · The Hedron

Abre **Mis mazos** en el menú, o `/decks`. Se mantiene la colección de ManaBox como fuente del inventario físico. Crear una lista, buscar cartas o cambiar cantidades del mazo nunca modifica ese inventario.

## Crear y organizar

El asistente permite empezar con una lista vacía, buscar en tu colección o pegar/subir una lista de texto. Están disponibles Commander, Standard, Pioneer, Modern, Legacy, Vintage, Pauper y Personalizado. La biblioteca permite filtrar por formato y estado, ordenar, renombrar, duplicar, archivar y eliminar con confirmación.

El comandante es la portada predeterminada de Commander. En las acciones de una carta puedes elegirla como portada. La duplicación copia la lista y sus preferencias, pero comienza como borrador y no reserva copias físicas. Archivar solicita confirmación y libera las reservas; desarchivar no vuelve a reservarlas automáticamente.

## Editor visual

- **Horizontal:** catálogo arriba y pilas del mazo debajo, inicialmente 55/45. Arrastra el separador o usa sus flechas del teclado. Las franjas de las cartas cubiertas siguen siendo seleccionables.
- **Vertical:** catálogo a la izquierda y lista compacta a la derecha, inicialmente 65/35. Cada panel tiene su propio desplazamiento.
- La distribución, agrupación y proporción se guardan. Cambiar de vista conserva la búsqueda y las modificaciones. En pantallas pequeñas los paneles se adaptan al ancho disponible.
- Durante la edición se oculta la barra lateral para aprovechar el ancho; la flecha junto al nombre vuelve a la biblioteca y recupera la navegación. En escritorio las acciones se colocan junto al nombre; en móvil pasan a otra fila. Las ventanas de creación y asignación se centran en la pantalla, con altura limitada y desplazamiento interno.
- Haz clic en una carta del catálogo para añadirla. Usa los controles de cantidad, retirar, ficha y menú de acciones para moverla de zona, cambiar su categoría o elegir portada. En dispositivos con ratón hay previsualización ampliada.
- Las zonas son comandante, mazo principal, sideboard y maybeboard. Las reglas señalan zonas incompatibles con el formato. El maybeboard queda fuera de la validación de construcción, las reservas y los costes necesarios.

La agrupación visual por tipo usa una sola categoría, en este orden: criatura, planeswalker, batalla, artefacto, encantamiento, instantáneo, conjuro, tierra y otros. Por ejemplo, una criatura artefacto aparece una vez entre criaturas. Las estadísticas sí la cuentan en ambos tipos.

El autoguardado comienza tras 750 ms sin cambios y muestra el estado pendiente, guardando o error. Las peticiones llevan revisión para impedir sobrescribir cambios de otra ventana. Ante error se mantiene el borrador; no cierres la página sin resolverlo. Deshacer/rehacer conserva hasta 50 pasos de la sesión. Las instantáneas manuales guardan listas recuperables, sin duplicar ni restaurar automáticamente reservas físicas. Si restauras una lista con reservas incompatibles, debes revisarlas.

## Buscar cartas

**Mi colección** y **Solo cartas que poseo** usan exclusivamente el inventario local. **Catálogo de Magic** incluye cartas guardadas como metadatos aunque no las poseas. Activa **Consultar también Scryfall** y escribe al menos dos caracteres para descubrir cartas nuevas. La búsqueda externa admite la sintaxis de búsqueda de Scryfall, respeta el cliente y los límites existentes y guarda cada consulta/página durante 24 horas. No descarga todo el catálogo.

Las consultas de colección no generan peticiones externas. Si falla Scryfall se informa del fallo y se reutiliza la consulta guardada o los resultados locales disponibles. Las búsquedas envían términos de búsqueda y filtros; no cantidades personales, carpetas ni asignaciones.

Se reutilizan los filtros de colección, con filtros adicionales de disponibilidad, legalidad, identidad del comandante y cartas aún no incluidas. En Commander se guía la selección: primero aparecen únicamente comandantes elegibles; al escoger uno, el catálogo cambia al principal y aplica obligatoriamente legalidad e identidad de color. Para escoger un segundo comandante, abre su zona: solo aparecen parejas compatibles determinadas por las reglas implementadas, permitiendo ampliar la identidad conjunta. Los cambios de comandante se guardan antes de actualizar los resultados para no mostrar opciones de la identidad anterior. En los demás formatos los filtros de legalidad y color siguen siendo opcionales. Las listas importadas y las entradas existentes se conservan y sus errores aparecen en Análisis.

Las impresiones, idiomas, acabados y condiciones concretas se consultan desde la ficha y **Montar mazo**. Los filtros de inventario en el catálogo general requieren que exista una copia física coincidente; precio, expansión y rareza se comprueban en la misma impresión. Para incorporar nuevas copias al inventario, utiliza **Mi colección → Añadir cartas**, fuera del editor de mazos.

## Listas y copias físicas

En **Maybeboard**, cada carta incluye **Sustituiría a** para señalar una carta de las zonas de juego que estás pensando retirar. «Sin decidir» deja la propuesta abierta. Se guarda por carta candidata, puede cambiarse o quitarse y se conserva al duplicar el mazo o restaurar una instantánea. Elegir una propuesta no modifica las cantidades. Puedes proponer varias alternativas para una misma salida. Si retiras la carta de salida de todas las zonas de juego, o mueves la candidata fuera del maybeboard, se limpia la asociación; deshacer recupera la propuesta junto con la lista anterior. Las listas de texto de cartas no incluyen esta anotación. La migración `0008` añade el campo opcional sin modificar las listas existentes.

**Aplicar cambio** intercambia las dos cartas: la candidata entra en la zona de la carta elegida y esta pasa al maybeboard, enlazada ahora con la que acaba de entrar. Puedes aplicar el cambio inverso desde ella. Si existen varias copias, elige cuántas intercambiar (por defecto una); entran y salen cantidades iguales para conservar el tamaño de esa zona. Las copias restantes permanecen donde estaban, y se combinan las entradas de una misma carta y zona respetando el máximo de 1000. Se conservan impresión y categoría al mover una entrada nueva; si ya existía una pila de destino, conserva sus preferencias. Si la carta de salida figura en varias zonas, se muestra y utiliza primero principal, después sideboard y finalmente comandante. El intercambio se guarda con el autoguardado habitual como una sola edición y admite deshacer/rehacer. Las reservas físicas siguen el comportamiento del editor: si el cambio invalida reservas de un mazo montado, revisa el montaje para asignar las nuevas copias; no se toman reservas de otros mazos ni se cambia el inventario.

Una carta puede aparecer en tantas listas virtuales como quieras. **Montar mazo** prepara automáticamente una propuesta de reservas, conserva primero las copias actuales que sigan disponibles y completa con la impresión elegida en la lista (o la preferida de la colección), recurriendo a otras impresiones cuando haga falta. Nunca toma copias reservadas por otros mazos. Al confirmar **Marcar como montado**, la propuesta se guarda y se cambia el estado. Si faltan copias, se muestran las cartas afectadas y puedes **Guardar avance**; esas reservas parciales también dejan de estar libres para otros mazos. El detalle **Revisar o cambiar las copias elegidas** permite escoger manualmente impresión, idioma, estado, acabado y carpeta. Abrir o cancelar la ventana no modifica las reservas.

Las **tierras básicas**, incluidas las nevadas con supertipo Basic, aparecen en el catálogo del editor incluso sin copias físicas, siempre que sus metadatos estén guardados. También se muestran con «Solo disponibles» sin requerir stock; las no básicas mantienen el comportamiento habitual. Puedes introducir directamente la cantidad de una básica en su pila/lista y confirmar con Enter o al salir del campo, respetando los límites técnicos de la aplicación. Si falta una básica en la caché, búscala en el catálogo general con Scryfall activado. Las básicas no cuentan como faltantes ni para su coste pendiente: si solo faltan básicas, el editor y la biblioteca muestran el mazo como completo al 100 %. No se añaden copias al inventario ni se inventan reservas. El análisis informa aparte de las básicas sin stock físico registrado; las básicas tampoco bloquean el estado Montado y su reserva es opcional. Se siguen aplicando la legalidad, la identidad de color y los filtros de características e impresión.

**Montado** solo se establece mediante una acción explícita y con todas las copias no básicas de comandante, principal y sideboard asignadas. Las tierras básicas, incluidas las nevadas, no requieren reserva ni stock físico; sus reservas existentes válidas se conservan y se pueden modificar en el detalle. Poseer suficientes cartas no cambia el estado automáticamente. La asignación se valida en una transacción y no permite superar el inventario ni la cantidad de una entrada, también cuando hay cambios simultáneos en otra ventana. Liberar reservas no elimina cartas de la colección.

Si ManaBox reduce o retira una copia reservada, se conserva su registro físico con cantidad cero cuando corresponde, y el mazo muestra **Conflicto**. Las reservas permanecen visibles hasta que las corrijas o liberes. Reimportar las mismas impresiones con los mismos atributos conserva sus identificadores. Cambiar carpeta, idioma, condición o acabado representa otro registro: no se reasignan copias silenciosamente.

Para buscar básicas, selecciona **Mazo principal** tras elegir comandante. Se aceptan los nombres ingleses y los alias españoles **llanura, isla, pantano, montaña, bosque y yermos**, incluidas las variantes nevadas y los acentos. Los alias se aplican a búsquedas locales y a nombres españoles completos enviados al catálogo externo. En Commander siguen limitadas por identidad: Veyran permite Island/Isla y Mountain/Montaña, pero no Forest/Bosque, Swamp/Pantano o Plains/Llanura. Otros filtros activos, como fuerza, resistencia o rareza, pueden excluir tierras. Si la básica no está en los metadatos locales, usa Catálogo de Magic y activa Scryfall.

## Análisis y reglas

Los faltantes no básicos del mazo generan una lista automática en **Wants** con precios de referencia y cantidades pendientes. Se actualiza al cambiar la lista o el inventario; el enlace **Ver Wants del mazo** abre su detalle. Básicas y maybeboard se excluyen. Consulta [WANTS.md](WANTS.md) para su sincronización y las listas independientes.

Se muestran cantidades, tierras, maná medio/mediano, curva, tipos, colores e identidad. El recuento y las distribuciones consideran principal y comandante. La curva y las medidas de maná excluyen tierras por defecto; el control permite incluirlas. Los costes y necesidades consideran además el sideboard, nunca el maybeboard.

La valoración es orientativa: impresión preferida, o una impresión local representativa; precio EUR normal y, si falta, EUR foil. No identifica automáticamente el precio de cada copia reservada, ni ajusta por idioma/condición. Los precios desconocidos se muestran como valoración parcial, sin inventar su coste. Se distingue lo que falta en colección de lo que posees pero está reservado para otro mazo.

Las reglas están centralizadas en el backend, con un registro extensible de formatos. Se comprueban tamaño, sideboard, copias entre zonas de juego, prohibiciones/restricciones de Scryfall e identidad Commander. Se reconocen tierras básicas y excepciones de copias expresadas en Oracle, sin una lista rígida de nombres. Se contemplan comandantes con permiso explícito, Partner, Partner with, Friends forever, Background y Doctor’s companion. Variantes especiales o condiciones de construcción no determinadas producen advertencias y requieren revisión manual. No hay puntuación de calidad estratégica ni garantía universal de legalidad para todas las excepciones de Magic.

Fuentes: [Comprehensive Rules, 6 de noviembre de 2026](https://media.wizards.com/2026/downloads/MagicCompRules%2020261106.pdf), especialmente 100.2, 100.4, 702.124 y 903; [datos de cartas de Scryfall](https://scryfall.com/docs/api/cards), incluida su legalidad en caché. Las listas de prohibidas pueden cambiar: actualiza metadatos y precios desde Ajustes para refrescar las cartas poseídas; las consultas externas refrescan las nuevas cartas consultadas.

## Importar y exportar

Se admiten texto pegado y archivos de texto con cantidades, nombres y, opcionalmente, `(SET) número`. Se reconocen `Commander`, `Deck`, `Mainboard`, `Sideboard` y `Maybeboard`, con algunos alias en español. Sin encabezados se usa principal. Las líneas `#` y comentarios `//` se ignoran. Las entradas repetidas de la misma carta y zona se agregan. Los errores y las ambigüedades bloquean la confirmación; se pueden elegir las coincidencias propuestas y volver a previsualizar.

La resolución usa primero los metadatos locales y consulta nombres exactos o impresiones en Scryfall cuando hace falta. Puede importar cartas no poseídas. Este flujo crea listas; **no es una importación de inventario ManaBox CSV**.

La exportación **genérica** incluye el nombre como comentario y todas las zonas. La exportación **estilo Arena** incluye Deck y Sideboard y omite el maybeboard; se ofrece para formatos construidos, no Commander o Personalizado. Se reconoce su estructura de texto, pero no se garantiza que Arena admita todas las cartas, impresiones o formatos disponibles en la aplicación. Los archivos exportados se pueden volver a previsualizar en The Hedron.

## Persistencia

La migración Alembic `0003` añade mazos, entradas, asignaciones, instantáneas, previsualizaciones y consultas en caché. Las claves foráneas y restricciones se completan con validación transaccional de asignaciones y control de revisión. Se comparte el bloqueo de escritura con la importación/actualización de colección. El inventario conserva sus cantidades e identificadores y las pruebas usan directorios de datos separados.


En Commander, el catálogo oculta automáticamente las cartas que ya han alcanzado
su límite de copias, incluso antes del autoguardado. Se conservan las tierras
básicas y las excepciones que permiten varias copias según el texto de la carta.
El límite se cuenta por carta, entre comandante, principal y sideboard; el
maybeboard no consume ese límite. Al retirar una carta o deshacer su incorporación,
vuelve a estar disponible tras actualizar el catálogo. El filtrado se aplica antes
de paginar los resultados.

El selector de fuente distingue colección y catálogo sin una casilla duplicada.
En Commander, legalidad e identidad son automáticas y no se muestran como casillas;
tampoco se ofrece «No incluidas», porque ya se respeta el límite de copias. «Solo
disponibles» aparece con la fuente de colección. En otros formatos se mantienen
los filtros de legalidad y de cartas no incluidas cuando resultan aplicables.


El catálogo conserva las cartas y el desplazamiento durante los autoguardados.
Cambiar la búsqueda, página, filtros o comandante sigue actualizando los resultados;
añadir una carta no reconstruye la cuadrícula. Si falla una recarga en segundo plano,
se mantienen el catálogo anterior y el borrador, con un aviso para reintentar. Una
pérdida de conexión con el servidor local se identifica como tal, sin atribuirla a
Scryfall. Las búsquedas que se cancelan al cambiar filtros no muestran un error.


Las búsquedas de básicas admiten singular y plural en castellano: «Llanura» o
«Llanuras», «Isla» o «Islas», «Montaña» o «Montañas», etc., además de las variantes
nevadas. Los nombres se relacionan con Plains, Island y demás nombres canónicos;
no es necesario tener copias físicas, pero sus metadatos deben estar en la caché.
Si falta una básica, búscala una vez en el catálogo con Scryfall activado para
incorporar sus metadatos; eso no añade cantidades a la colección.
