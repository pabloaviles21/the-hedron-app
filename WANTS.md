# Wants · listas de compra

Abre **Wants** en el menú lateral. Las listas y sus entradas se guardan localmente en SQLite, separadas del inventario físico, las reservas de mazos y las favoritas. Crear, editar o duplicar una lista no compra cartas ni cambia lo que posees.

## Listas independientes

Pulsa **Nueva lista**, escribe nombre y notas y utiliza **Añadir cartas**. La búsqueda consulta Scryfall automáticamente, sin casilla de activación, para localizar también cartas que no poseas. Si no hay conexión, utiliza las impresiones locales disponibles. Puedes añadir cartas que ya poseas o que aún no tengas, escoger impresión y acabado e indicar la cantidad deseada.

Cada impresión/acabado ocupa una entrada. Añadir otra vez la misma combinación suma su cantidad; distintas impresiones o acabados permanecen separados. Puedes aumentar/reducir cantidades, introducir un número y confirmarlo con Enter o el botón de guardar, retirar entradas, renombrar, editar notas, duplicar o eliminar la lista con confirmación. El límite técnico es de 1000 copias por entrada. Las listas independientes no se vacían automáticamente al adquirir cartas: su contenido expresa lo que tú quieres comprar y se edita manualmente.

## Listas automáticas por mazo

Cuando un mazo necesita más copias de una carta de las que posees, se crea una lista **Faltantes · nombre del mazo**. Se agrupa por carta y se resta el inventario total: necesitar cuatro y poseer una genera tres copias pendientes. Las cantidades se agregan entre comandante, principal y sideboard. **Básicas y maybeboard quedan excluidos**. Las copias reservadas en otros mazos siguen siendo poseídas; no se vuelven a añadir como compras pendientes.

La lista se actualiza al guardar/importar/duplicar/restaurar el mazo, añadir copias físicas o confirmar una importación de ManaBox. Si una reducción de inventario deja incompleto un mazo antes completo, aparece su lista automáticamente. También se revisan los mazos existentes al arrancar la aplicación. Al adquirir todas las cartas, se conserva la lista vacía con **No quedan cartas por comprar**, manteniendo el mismo enlace si vuelven a aparecer faltantes.

En el editor hay un enlace **Ver Wants del mazo** cuando existe una lista vinculada. Sus entradas se calculan desde el mazo y el inventario: no se modifican directamente. **Crear copia independiente** permite convertir el resultado actual en una lista editable sin cambiar la sincronización original.

Archivar el mazo oculta su lista automática de la biblioteca Wants; desarchivarlo la recupera. Eliminar el mazo elimina su lista vinculada, conservando las copias independientes. Cada mazo tiene su propia lista: no se presenta un total global que sume o deduzca automáticamente necesidades de distintas listas.

## Precios

Retirar copias desde la ficha de colección también recalcula las listas automáticas. Si vuelve a faltar una carta, aparece de nuevo como compra pendiente; las listas independientes conservan el contenido que tú elegiste.

Se muestra precio unitario, cantidad, total por entrada y total de la lista. Son referencias en **euros** de Scryfall para la impresión y acabado indicados, sin envío ni ajustes por idioma o condición. No se usan los costes de compra personales ni se convierten dólares. Los totales se calculan con aritmética decimal.

Si una impresión no tiene precio EUR para ese acabado, muestra **Sin precio**. El total pasa a **Subtotal conocido** y señala cuántas copias quedan sin valorar. Si ninguna tiene precio conocido, tampoco se inventa un total. Una lista vacía tiene total cero.

Las listas automáticas usan una impresión de referencia del mazo o del catálogo local, respetando su acabado disponible. No representan una búsqueda del vendedor o de la impresión más barata. Para planificar una edición concreta, crea una lista independiente o una copia editable y selecciona la impresión deseada.

Abrir una lista no consulta la red. **Actualizar precios** solicita explícitamente sus impresiones a Scryfall en lotes de hasta 75, con el cliente y límites existentes. Solo envía IDs públicos de impresiones, no cantidades, nombres de listas, carpetas ni reservas. Los lotes completados se conservan; si falla la conexión o alguna impresión no se devuelve, se informa y se mantienen sus datos anteriores. Los precios también reflejan las actualizaciones realizadas desde Ajustes para impresiones poseídas.

## Persistencia y comprobaciones

La migración Alembic `0006` añade listas y entradas con claves foráneas, cantidades positivas, acabados válidos y una sola lista automática por mazo. Las mutaciones comparten el bloqueo de escritura de colección y mazos y usan revisiones para detectar cambios de otra ventana. Las listas automáticas se calculan sobre el inventario actual y no almacenan cantidades físicas duplicadas. Las pruebas y capturas usan datos separados de la colección personal.
