# Wants · listas de compra

Abre **Wants** en el menú lateral. Las listas y sus entradas se guardan localmente en SQLite, separadas del inventario físico, las reservas de mazos y las favoritas. Crear, editar o duplicar una lista no compra cartas ni cambia lo que posees.

## Listas independientes

Pulsa **Nueva lista**, escribe nombre y notas y utiliza **Añadir cartas**. La búsqueda consulta Scryfall automáticamente, sin casilla de activación, para localizar también cartas que no poseas. Si no hay conexión, utiliza las impresiones locales disponibles. Puedes añadir cartas que ya poseas o que aún no tengas, escoger impresión y acabado e indicar la cantidad deseada.

La búsqueda muestra una sola opción por carta (Oracle ID), agrupada antes de paginar. Al pulsarla se abre el paso de impresiones de esa carta, con imagen, expansión, número, idioma y precio EUR de cada acabado. Puedes recorrer sus páginas, comparar versiones y escoger una antes de indicar cantidad y acabado. «Cambiar impresión» vuelve a las versiones; «Volver a buscar cartas» recupera la búsqueda. La consulta de impresiones está limitada al ID de la carta elegida, para evitar mezclar cartas con nombres parecidos.

Cada impresión/acabado ocupa una entrada. Añadir otra vez la misma combinación suma su cantidad; distintas impresiones o acabados permanecen separados. Puedes aumentar/reducir cantidades, introducir un número y confirmarlo con Enter o el botón de guardar, retirar entradas, renombrar, editar notas, duplicar o eliminar la lista con confirmación. El límite técnico es de 1000 copias por entrada. Las listas independientes no se vacían automáticamente al adquirir cartas: su contenido expresa lo que tú quieres comprar y se edita manualmente.

## Importar y exportar texto

En cualquier lista, incluida una vinculada a un mazo, **Importar texto** permite pegar una lista o abrir un archivo `.txt` (hasta 200 KB y 500 líneas de cartas por operación). Acepta una carta por línea, con cantidad opcional, por ejemplo `2 Sol Ring` o `1 Sol Ring (CMM) 410 [foil]`. Los acabados explícitos son `[nonfoil]`, `[foil]` y `[etched]`; también se reconoce `*F*` como foil. Sin acabado se usa no foil si está disponible. Sin expansión/número se propone una impresión local, respetando la preferencia existente, o se busca el nombre exacto en Scryfall. Los comentarios que empiezan por `#` se ignoran.

**Revisar importación** muestra cantidades, impresiones, acabados y precios unitarios antes de guardar. Las líneas con errores impiden confirmar y no se omiten silenciosamente. Editar el texto invalida la revisión. Al confirmar se **suman** cantidades a la lista; no se reemplaza ni vacía el contenido existente. Se agrupan líneas repetidas por impresión/acabado y el límite de 1000 incluye las copias ya presentes. La revisión puede guardar metadatos de Scryfall, pero solo la confirmación modifica la lista y nunca añade inventario físico. Una revisión antigua no puede sobrescribir cambios realizados en otra ventana.

**Exportar texto** funciona en listas independientes y automáticas: permite copiar o descargar `.txt`, con nombre de carta canónico, cantidad, expansión, número y acabado, para conservar versiones al reimportar. Los precios no se fijan en el archivo: se calculan con los metadatos disponibles al abrir o importar la lista. Las listas automáticas siguen vinculadas al mazo; importar texto añade entradas manuales que se conservan junto a los faltantes calculados. El archivo no conserva el origen automático/manual: al reimportarlo, todas sus líneas son altas manuales de compra.

## Listas automáticas por mazo

Cuando un mazo necesita más copias de una carta de las que posees, se crea una lista **Faltantes · nombre del mazo**. Se agrupa por carta y se resta el inventario total: necesitar cuatro y poseer una genera tres copias pendientes. Las cantidades se agregan entre comandante, principal y sideboard. **Básicas y maybeboard quedan excluidos**. Las copias reservadas en otros mazos siguen siendo poseídas; no se vuelven a añadir como compras pendientes.

La lista se actualiza al guardar/importar/duplicar/restaurar el mazo, añadir copias físicas o confirmar una importación de ManaBox. Si una reducción de inventario deja incompleto un mazo antes completo, aparece su lista automáticamente. También se revisan los mazos existentes al arrancar la aplicación. Al adquirir todas las cartas se retiran los faltantes calculados, conservando el mismo enlace y cualquier entrada añadida manualmente. Solo cuando tampoco quedan entradas manuales se muestra **No quedan cartas por comprar**.

En el editor hay un enlace **Ver Wants del mazo** cuando existe una lista vinculada. Las entradas **Faltante del mazo** se calculan desde el mazo y el inventario y no se modifican directamente. Puedes usar **Añadir cartas** o **Importar texto** para incorporar compras extra a la misma lista. Aparecen como **Añadida manualmente**, con controles para cambiar cantidades y retirarlas. Se conservan al editar el mazo, actualizar precios o importar ManaBox, aunque ya poseas esas cartas. Si coinciden impresión y acabado con un faltante automático, se muestran como entradas separadas y sus cantidades y precios se suman: son copias adicionales, no una sustitución del faltante. **Crear copia independiente** copia ambos orígenes y combina sus cantidades cuando comparten impresión y acabado, respetando el límite de 1000.

Archivar el mazo oculta su lista automática de la biblioteca Wants; desarchivarlo la recupera. Eliminar el mazo elimina su lista vinculada y sus compras extra, conservando las copias independientes. Cada mazo tiene su propia lista: no se presenta un total global que sume o deduzca automáticamente necesidades de distintas listas.

## Precios

Retirar copias desde la ficha de colección también recalcula las listas automáticas. Si vuelve a faltar una carta, aparece de nuevo como compra pendiente; las listas independientes conservan el contenido que tú elegiste.

Se muestra precio unitario, cantidad, total por entrada y total de la lista. Son referencias en **euros** de Scryfall para la impresión y acabado indicados, sin envío ni ajustes por idioma o condición. No se usan los costes de compra personales ni se convierten dólares. Los totales se calculan con aritmética decimal.

Si una impresión no tiene precio EUR para ese acabado, muestra **Sin precio**. El total pasa a **Subtotal conocido** y señala cuántas copias quedan sin valorar. Si ninguna tiene precio conocido, tampoco se inventa un total. Una lista vacía tiene total cero.

Las listas automáticas usan una impresión de referencia del mazo o del catálogo local, respetando su acabado disponible. No representan una búsqueda del vendedor o de la impresión más barata. Para planificar una edición concreta, crea una lista independiente o una copia editable y selecciona la impresión deseada.

Abrir una lista no consulta la red. **Actualizar precios** solicita explícitamente sus impresiones a Scryfall en lotes de hasta 75, con el cliente y límites existentes. Solo envía IDs públicos de impresiones, no cantidades, nombres de listas, carpetas ni reservas. Los lotes completados se conservan; si falla la conexión o alguna impresión no se devuelve, se informa y se mantienen sus datos anteriores. Los precios también reflejan las actualizaciones realizadas desde Ajustes para impresiones poseídas.

## Persistencia y comprobaciones

La migración Alembic `0006` añade listas y entradas con claves foráneas, cantidades positivas, acabados válidos y una sola lista automática por mazo. Las mutaciones comparten el bloqueo de escritura de colección y mazos y usan revisiones para detectar cambios de otra ventana. Las listas automáticas se calculan sobre el inventario actual y no almacenan cantidades físicas duplicadas. Las pruebas y capturas usan datos separados de la colección personal.
