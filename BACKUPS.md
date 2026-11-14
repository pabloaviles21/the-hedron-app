# Copias de seguridad de The Hedron

El repositorio Git guarda el programa y su historial. La colección, mazos, reservas,
favoritas, impresiones preferidas, Wants e historial se guardan en SQLite y quedan
fuera de Git. Las copias ZIP contienen una instantánea consistente de SQLite
(también cuando la aplicación está abierta), los CSV archivados de importación y
un manifiesto con sumas SHA-256. No contienen contraseñas ni `.env`.

## Google Drive

Instala Google Drive para escritorio, inicia sesión y crea una carpeta dedicada
para las copias. No muevas la base de datos activa a Drive.

Si usas la carpeta local `sincronizacion_drive` del proyecto, selecciona
**únicamente esa carpeta** en las preferencias de Drive, dentro de «Mi portátil».
Selecciona solo la carpeta de copias para evitar sincronizar la base activa y las cachés.
El código ya está respaldado en GitHub. Pausar Drive detiene la subida, pero la
tarea diaria seguirá creando los ZIP locales hasta que se reanude.

Desde PowerShell, en la carpeta del proyecto:

```powershell
.\configure-backup.ps1 -Destination 'G:\Mi unidad\The Hedron\Copias'
```

La ruta es un ejemplo: usa la ruta real de tu carpeta. Se crea y verifica una
primera copia antes de registrar la tarea diaria a las 20:00, en la zona horaria
de Windows. Puedes cambiar la hora con `-DailyAt '21:30'`. La tarea usa tu sesión
actual, sin contraseña ni permisos de administrador. El equipo debe estar
encendido, la sesión iniciada y la carpeta de Drive disponible. Windows intenta
recuperar ejecuciones omitidas cuando vuelve a estar disponible.

Una copia local correcta no demuestra que Drive haya terminado de subirla:
comprueba el estado en Drive y que el ZIP aparece en drive.google.com.
Después de cada copia nueva verificada se retiran las copias obsoletas de The Hedron.
Se conservan las **7 copias más recientes**, la más reciente de cada una de las
**4 semanas naturales** actuales/anteriores y la más reciente de cada uno de los
**6 meses naturales** actuales/anteriores. Los periodos se calculan en UTC; una misma
copia puede cubrir varias reglas. Los periodos sin copias no se rellenan. Las siete
últimas se conservan aunque sean antiguas, y siempre se conserva la recién creada.
La limpieza se aplica tanto a las ejecuciones diarias como a `backup.bat`.

Solo se borran archivos del directorio de destino cuyo nombre y contenido
corresponden a copias verificables de The Hedron. Los ZIP dañados, los archivos
ajenos, los subdirectorios y `data/backups/` no se purgan. Si falla la creación o
verificación de la copia nueva, no se realiza la limpieza. Drive sincroniza también
los borrados locales cuando esté conectado; no se vacía la papelera de Drive.
La tarea no se ejecuta con el equipo apagado.

Después de configurar, abre `backup.bat` para hacer una copia manual.
El resultado de la última ejecución queda en `data/backup-last-run.log`
(o en tu directorio `MTG_DATA_DIR`). Una carpeta de Drive desconectada produce un
error y no sustituye una copia anterior. Para ver la tarea:

```powershell
Get-ScheduledTask -TaskName 'TheHedron-Backup-*'
```

## Verificar o recuperar

Puedes probar la extracción, sumas e integridad de SQLite sin tocar la colección:

```powershell
.\.venv\Scripts\python.exe -m backend.backup --verify 'G:\Mi unidad\The Hedron\Copias\the-hedron-....zip'
```

Para recuperar en otro ordenador: descarga el código de GitHub, ejecuta
`install.ps1`, verifica el ZIP y extráelo en una carpeta **nueva y vacía**. Configura
`MTG_DATA_DIR` en `.env` con esa carpeta y arranca con `start.bat`. La aplicación
actualiza el esquema si hace falta. Conserva intactos los datos anteriores hasta
comprobar colección, mazos y Wants. Nunca sustituyas SQLite ni sus archivos WAL
mientras el servidor esté abierto. No necesitas los CSV originales para conservar
las cantidades y mazos: están en la base de datos.

## Git y GitHub

GitHub guarda los commits que se hayan subido. Conserva tus datos en las copias de seguridad.
Después de cambios en el programa, revisa y guarda los archivos:

```powershell
git status
git add .
git diff --cached --stat
git commit -m 'Describe el cambio'
git push
```

Los datos de `data/`, bases SQLite, `.env`, claves, ZIP y dependencias están
excluidos. Revisa los archivos preparados antes de crear cada commit. Elimina credenciales de cualquier archivo antes de versionarlo.
Conserva además una copia independiente en disco externo si quieres protección
ante borrados sincronizados o pérdida de acceso a la cuenta de Google.
