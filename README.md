# RL MMR Tracker

Aplicacion de escritorio para streamers de Rocket League que rastrea tu MMR competitivo y actualiza el comando de tu bot de StreamElements automaticamente.

> Repositorio: https://github.com/SiliusJM/rl-mmr-tracker

---

## Capturas

| Tracker activo | Configuracion | Resultado en Twitch | Temporadas |
|---|---|---|---|
| ![Tracker](assets/screenshots/tracker-activo.png) | ![Configuracion](assets/screenshots/configuracion.png) | ![Twitch](assets/screenshots/twitch-chat.png) | ![Temporadas](assets/screenshots/temporadas.png) |

| Perfil Completo | Formato Comando Twitch | Estadísticas en Comando | URL en OBS |
|---|---|---|---|
| ![Perfil](assets/screenshots/perfil-completo.jpg) | ![Formato](assets/screenshots/formato-comando-twitch.png) | ![Stats](assets/screenshots/estadisticas-comando.png) | ![URL](assets/screenshots/url-obs.png) |

> Para ver las capturas en GitHub se encuentra dentro de la carpeta `assets/screenshots/`.

---

## Caracteristicas

### Tracking de MMR y Rangos
- Muestra todos los modos clasificados de tu perfil (1v1, 2v2, 3v3, Rumble, Hoops, Dropshot, Snowday...)
- **Modos auto-detectados desde la API** -- si Psyonix agrega o elimina un modo, la app lo refleja automaticamente sin actualizaciones
- Contador de ganados/perdidos del dia (se resetea a medianoche)
- Soporte para temporadas anteriores (hasta 2 temporadas atrás)
- **Deteccion inmediata del resultado de la partida** mediante la Stats API local de Rocket League
- **Vigilancia rapida de Tracker.gg despues de cada partida** para actualizar el MMR tan pronto como Tracker.gg publique el cambio

### Vista de Perfil Completo (OBS)
- **URL:** `http://localhost:3030/obs/profile`
- Estadísticas de la carrera: Tiros, Goles, Salvadas, Asistencias, MVPs, Ganados
- Rango mayor alcanzado en la temporada
- Visión general de todos tus modos ranqueados con:
  - Rango y MMR actual
  - Partidos jugados
  - Pico de MMR alcanzado
- Actualización en vivo solo cuando los datos del tracker cambian
- Diseño profesional con fondo oscuro
- Grid de 3 columnas con scroll horizontal para ver todos los modos

### Comando de Twitch Personalizable
Elige qué información mostrar en tu chat:
- **Solo modos:** Muestra rangos y MMR (comportamiento por defecto)
- **Solo estadísticas:** Muestra goles, tiros, salvadas, etc. de toda la carrera
- **Ambos:** Combinación de modos + estadísticas

Selecciona exactamente qué estadísticas incluir:
- ⚽ Goles
- 🎯 Tiros
- 🛡️ Salvadas
- 🤝 Asistencias
- ⭐ MVPs
- 🏆 Ganados

### Interfaz y Experiencia
- UI oscura con log de actividad en tiempo real
- Configuracion guardada localmente en `config.json` (no se sube a GitHub)
- Servidor OBS integrado para overlays personalizados
- Compatible con todas las plataformas: Epic Games, Steam, PlayStation, Xbox

---

## Inicio rapido (despues de `git clone`)

### Requisitos previos

- [Node.js v18 o superior](https://nodejs.org) -- solo esto es necesario.
- Una cuenta de [StreamElements](https://streamelements.com) con el bot activado en tu canal.

### Primer uso

1. Clona el repositorio:
   ```bash
   git clone https://github.com/SiliusJM/rl-mmr-tracker.git
   cd rl-mmr-tracker
   ```
2. Haz doble clic en **`RL-MMR.bat`**.
   - La primera vez detecta que `node_modules/` no existe y ejecuta `npm install` automaticamente (puede tardar 1-2 minutos dependiendo de tu internet).
   - Las siguientes veces abre la app directamente.
3. Haz clic en **Configuracion**, completa los campos y guarda.
4. Configura la **Rocket League Stats API** siguiendo la seccion correspondiente de este README.
5. Presiona **INICIAR**.
6. Despues del primer ciclo abre **Configuracion**, selecciona los modos que quieres en tu chat y guarda.

> Si prefieres la linea de comandos: `npm install` una sola vez, luego `npm start` cada vez.

### Icono en Windows

RL MMR Tracker usa el icono de cohete en la ventana, la barra de tareas y los paquetes de Windows. Si un acceso directo antiguo conserva el icono anterior, vuelve a anclar la aplicación desde la ventana actualizada.

---

## Configuracion de Rocket League Stats API

La detección inmediata de victorias y derrotas utiliza la Stats API local de Rocket League. Esto permite que el resultado de la partida se publique en StreamElements sin esperar a que Tracker.gg actualice el MMR. El polling de Tracker.gg sigue funcionando aunque Rocket League cierre la conexión local.

### Archivo de configuracion

En Windows, abre el archivo dentro de la **carpeta de instalación** de Rocket League. Por ejemplo:

```text
C:\Program Files\Epic Games\rocketleague\TAGame\Config\TAStatsAPI.ini
```

En Steam suele estar en `C:\Program Files (x86)\Steam\steamapps\common\rocketleague\TAGame\Config\TAStatsAPI.ini`. Si `TAStatsAPI.ini` no existe, edita `DefaultStatsAPI.ini` en esa misma carpeta. No uses la copia de `Documents\My Games`: la Stats API oficial se configura en la instalación del juego.

El archivo debe contener al menos:

```ini
[TAGame.MatchStatsExporter_TA]
Port=49123
WebPort=49124
PacketSendRate=10

[IniVersion]
0=1785885193.000000
```

**Importante:** `PacketSendRate=0` desactiva la Stats API. Para que el RL MMR Tracker pueda detectar el final de la partida, usa un valor positivo como `10`.

### Después de modificar el archivo

1. Cierra completamente Rocket League.
2. Guarda `TAStatsAPI.ini`.
3. Abre Rocket League nuevamente.
4. Inicia RL MMR Tracker.
5. Verifica en el log que aparezca:
   ```text
   Rocket League Stats API conectada. Polling de Tracker.gg iniciado.
   ```

No es necesario cambiar `Port=49123` ni `WebPort=49124` salvo que tengas una configuración diferente de forma intencionada.

### ¿Qué hace la Stats API?

Cuando termina una partida, Rocket League informa el resultado al tracker mediante la conexión local. El programa puede entonces actualizar inmediatamente el contador `📊 Hoy: X Ganados - Y Perdidos`. Si sales de una partida después de que termina pero antes de permanecer en la pantalla final, Rocket League envía `MatchDestroyed`: el tracker inicia igualmente la vigilancia de MMR. Tracker.gg sigue consultándose por separado para obtener el nuevo MMR. Durante una partida activa, las lecturas de Tracker.gg pueden variar; el MMR visible sigue sincronizándose, pero esos cambios intermedios no suman partidas. Al terminar, el resultado se compara con el último MMR de una partida cerrada.

---

## Guia de configuracion

### 1. Cuenta de juego

| Campo | Que poner |
|---|---|
| Plataforma | `Epic Games`, `Steam`, `PSN` o `Xbox Live` |
| Nombre de usuario | Tu nombre exacto en Rocket League (ej: `SILIUS XIX YT`). Los espacios se incluyen. |

### 2. StreamElements -- Twitch o YouTube

StreamElements funciona tanto si vinculaste Twitch como YouTube. Cada plataforma tiene su propio Channel ID dentro de StreamElements.

1. Ve a [streamelements.com](https://streamelements.com) e inicia sesion.
2. Haz clic en tu avatar (arriba a la derecha) -> **Mi Cuenta** o **Channel settings** -> pestana **Channels**.
3. **JWT Token:** copialo desde la columna JWT Token. Empieza con `eyJ...`
4. **Account ID / Channel ID:** copialo desde la columna Account ID (ej: `69f239c3...`).
   - Si tienes Twitch Y YouTube vinculados, asegurate de copiar los datos del canal donde tienes el bot de StreamElements **activo**, no el otro.

> **Importante:** mezclar el Account ID de una plataforma con el bot activo en la otra causa error de conexion aunque el JWT Token sea correcto.

### 3. Comando de chat

- **Nombre:** el comando que usaran los viewers (ej: `rangoo` -> el viewer escribe `!rangoo`).
- El tracker actualiza ese comando automaticamente en cada ciclo.

---

## Intervalos de actualizacion y rendimiento

El intervalo normal por defecto es de **30 segundos**. Se mantiene un minimo efectivo de 30 segundos y un maximo de 10 minutos para evitar consultas innecesarias a Tracker.gg.

Durante una partida, la Stats API local informa el final para activar una vigilancia rápida de Tracker.gg. Si se pierde ese evento al salir pronto, el evento de salida de partida también la activa. Si Rocket League se desconecta por completo, el polling normal de Tracker.gg continúa para que el MMR no quede congelado.

Los overlays de OBS ya no hacen una consulta repetida cada 5 segundos. Mantienen una conexion local ligera con el tracker y se actualizan solo cuando cambian los datos visibles.

### Vigilancia post-partida

Las consultas rapidas se realizan con este esquema:

```text
2 / 2 / 4 / 4 / 7 / 7 / 12 / 12 / 20 / 20 / 30 / 30 / 45 / 45 / 60 / 90 / 120 / 180 / 240 / 300s
```

El proceso se detiene inmediatamente cuando Tracker.gg publica el nuevo MMR. Si no hay cambio, continúa hasta agotar la secuencia de reintentos.

Durante esta vigilancia se pausa temporalmente el polling normal para evitar consultas duplicadas.

### Respaldo si falta un evento de Rocket League

Para evitar que una salida rápida obligue a detener e iniciar la aplicación, las lecturas normales también pueden sincronizar el MMR. Un cambio se acepta solo cuando Tracker.gg devuelve el mismo valor en **dos lecturas consecutivas**. Esta confirmación sincroniza el MMR, pero durante una partida activa no añade una victoria ni una derrota al contador. Si no hay una partida activa detectada o se pierde la conexión con Rocket League, el cambio confirmado sigue sirviendo como respaldo para el contador.

### Verificación de Tracker.gg (HTTP 403/429)

Tracker.gg puede pedir una comprobación del navegador o limitar temporalmente las consultas con HTTP `403` o `429`. Después de validar StreamElements, al pulsar **INICIAR** el tracker abre automáticamente `https://rocketleague.tracker.network/` en el navegador predeterminado de Windows para sincronizar la sesión antes de comenzar el polling. Si aun así Tracker.gg devuelve `403` o `429` durante el polling normal, la aplicación muestra únicamente el aviso `Tracker.gg pidió verificación. Se abrirá cuando termine la partida.`, sin repetir el error HTTP. Al detectar el fin de la siguiente partida, abre Tracker si hay una verificación pendiente; si el error ocurre durante la vigilancia post-partida, también intenta abrirlo en ese momento. Las aperturas de recuperación respetan un máximo de una cada 5 minutos, mientras que cada nuevo inicio del tracker vuelve a abrir el navegador para sincronizar.

La aplicación no resuelve, automatiza ni intenta eludir CAPTCHA alguno: solo abre la página pública de Tracker.gg para que su verificación normal del navegador pueda completarse. Si el sitio exige intervención humana en vez de una comprobación automática, será necesario completar esa verificación directamente en el navegador.

En una sesión real de **30 partidas clasificatorias 3v3** (15:42–17:59), Tracker.gg solicitó verificación en **6 ocasiones**. El intervalo entre solicitudes consecutivas fue de **20:05, 20:04, 23:26, 24:18 y 20:16**, con un promedio de **21 minutos 38 segundos**. La apertura inicial del navegador al pulsar **INICIAR** no se cuenta como una solicitud de verificación.

### Mensajes al terminar una partida

La consola mantiene solo estos mensajes propios del resultado inmediato:

```text
🏁 Fin de partida detectado.
❌ Derrota detectada desde Rocket League.
📡 Publicando resultado en StreamElements...
✅ Resultado Ganado/Perdido actualizado en StreamElements.
```

Para una victoria, el segundo mensaje sera:

```text
🏆 Victoria detectada desde Rocket League.
```

Los mensajes de las consultas de Tracker.gg y del resto del tracker permanecen sin cambios.

### ¿Cuántas veces se actualizó el MMR y cuánto tardó?

En el registro de **30 partidas clasificatorias reales de 3v3**, el MMR se actualizó o corrigió **30 veces**: **20** cambios quedaron asociados a un evento registrado de fin o salida de partida y **10** se sincronizaron mediante la comprobación de dos lecturas normales consecutivas. El registro repite una vez el bloque de 16:45–16:50; esa copia se excluyó del conteo.

Para las **20 partidas con hora de fin/salida y hora de confirmación visibles**, la espera hasta que la aplicación detectó el nuevo MMR de Tracker.gg promedió **54 segundos**. La espera máxima fue **3 minutos 24 segundos (204 segundos)**. Estas duraciones se miden desde el evento de Rocket League hasta la confirmación que muestra el programa; el registro no revela el instante exacto en que Tracker.gg publicó internamente los puntos. Los 10 cambios sincronizados por lecturas normales no se incluyen en el promedio porque no tienen un evento de fin identificable para medir su espera.

### Consumo de recursos

El tracker esta diseñado para correr en segundo plano sin afectar tu juego ni tu internet.

| Recurso | Consumo aproximado |
|---|---|
| **RAM** | ~180-250 MB (Electron + Chromium en modo headless) |
| **CPU** | <1% en reposo. Puede subir durante unos segundos cuando se consulta Tracker.gg |
| **Red** | ~0.5-2 MB por ciclo (carga la pagina del perfil en tracker.gg) |
| **Disco** | Sin escritura continua. Solo guarda `config.json` al cambiar configuracion |

**Impacto real en streaming/gaming: ninguno.**
- El navegador corre headless (sin ventana visible) y solo se activa durante el scraping.
- Las consultas rapidas post-partida son temporales y se detienen cuando Tracker.gg publica el MMR o al llegar a 5 minutos.
- No interfiere con OBS, Rocket League ni con el ancho de banda de tu partida.

---

## Sobre los modos -- se actualiza si Psyonix agrega o elimina alguno?

**Si, completamente automatico.** El programa no tiene ninguna lista de modos escrita en el codigo. En cada ciclo consulta la API de tracker.gg y lee los modos disponibles en ese momento. Esto significa:

- Si Psyonix **elimina** un modo (ej. Snowday deja de tener ranked), desaparece solo de la app.
- Si Psyonix **agrega** un modo nuevo, aparece en la app en el siguiente ciclo sin actualizar nada.
- Los modos que no hayas jugado o que no aparezcan en tu perfil simplemente no se muestran.

**No requiere mantenimiento del codigo.**

---

## Ejemplo del comando en chat

### Formato: Solo Modos (por defecto)
```
🚀 Ranked Doubles 2v2: Champion II (1197) | Ranked Standard 3v3: Champion I (1162) | 📊 Hoy: 4 Ganados - 1 Perdidos
```

### Formato: Solo Estadísticas
```
🚀 ⚽ 15,325 Goles | 🎯 34,176 Tiros | 🛡️ 13,818 Salvadas | 🤝 7,134 Asistencias
```

### Formato: Ambos
```
🚀 Ranked Doubles 2v2: Champion II (1197) | ⚽ 15,325 Goles | 🎯 34,176 Tiros | 📊 Hoy: 4 Ganados - 1 Perdidos
```

---

## OBS Overlays

El tracker incluye un servidor HTTP local que proporciona varias vistas para usar como fuentes de navegador en OBS:

### Pantalla principal de overlays

Abre en tu navegador:

```text
http://localhost:3030
```

Desde ahi puedes ver una vista previa de cada overlay, copiar su URL y usar el tamaño recomendado en OBS.

La interfaz mantiene los textos principales en español. Los nombres de modos y rangos se mantienen en ingles porque vienen asi desde Rocket League/Tracker.gg. En los overlays mas pequenos de sesion se usa `WIN` / `LOSS` para evitar que el texto se salga del espacio.

### Vista de Perfil Completo
**URL:** `http://localhost:3030/obs/profile`

Muestra tu perfil completo de Rocket League con:
- Estadísticas de la carrera (Tiros, Goles, Salvadas, Asistencias, MVPs, Ganados)
- Rango mayor alcanzado
- Todos tus modos ranqueados con detalles completos

**Configuración en OBS:**
1. Fuentes → + → Fuente de navegador
2. URL: `http://localhost:3030/obs/profile`
3. Tamaño: 1200×900 px (recomendado)
4. **NO** marcar "Fondo transparente" (la vista tiene su propio fondo)

### Sesion - Ganados / Perdidos

Hay 8 variantes de tamano para usar segun el espacio disponible en tu directo:

- `http://localhost:3030/obs/session?variant=classic`
- `http://localhost:3030/obs/session?variant=scoreboard`
- `http://localhost:3030/obs/session?variant=compact`
- `http://localhost:3030/obs/session?variant=pills`
- `http://localhost:3030/obs/session?variant=stacked`
- `http://localhost:3030/obs/session?variant=neon`
- `http://localhost:3030/obs/session?variant=minimal`
- `http://localhost:3030/obs/session?variant=wide`

### Modos individuales

Cada modo seleccionado tiene 8 disenos con URL propia. Ejemplo:

```text
http://localhost:3030/obs/card?mode=11&season=current&variant=broadcast
```

Puedes cambiar:

- `mode`: ID del modo que aparece en la pantalla principal de overlays.
- `season`: `current`, `prev1` o `prev2`.
- `variant`: `classic`, `broadcast`, `compact`, `rankline`, `neon`, `minimal`, `split` o `tall`.

Los overlays individuales muestran icono de rango, nombre del modo, rango, MMR y, cuando ya existe una lectura anterior, el MMR ganado o perdido desde la ultima actualizacion.

### Todos los modos seleccionados (horizontal)

Estas URLs se adaptan automaticamente si el usuario selecciona uno, dos, tres o mas modos en la app. Las temporadas `prev1` y `prev2` solo se muestran cuando estan activadas en Configuracion > Temporadas anteriores; si se desactivan, desaparecen de la pantalla principal y los overlays indican que la temporada esta deshabilitada.

- `http://localhost:3030/obs/all?season=current&variant=cards`
- `http://localhost:3030/obs/all?season=current&variant=compact`
- `http://localhost:3030/obs/all?season=prev1&variant=cards`
- `http://localhost:3030/obs/all?season=prev1&variant=compact`
- `http://localhost:3030/obs/all?season=prev2&variant=cards`
- `http://localhost:3030/obs/all?season=prev2&variant=compact`

**Nota:** El puerto por defecto es 3030, pero puedes cambiarlo en Configuración → OBS Overlay.

---

## Limitaciones Importantes

Las tarjetas de la pantalla principal incluyen una previsualización HTML de cada diseño (icono, rango, MMR y distribución), no una imagen estática compartida. Las URLs de OBS realizan una carga inicial inmediata desde `/api/data` y luego se actualizan por eventos locales cuando cambian los datos del tracker.

La pantalla principal también muestra un resumen en vivo de los modos activos, su rango/MMR, las partidas de hoy y las temporadas anteriores habilitadas. Cada modo se puede desplegar para consultar sus variantes y URLs por separado.

El orden de la pantalla es: perfil completo, resumen actual, sesión, modos individuales, todos los modos seleccionados y temporadas anteriores. Las secciones de overlays se pueden minimizar o expandir; al seleccionar una tarjeta de modo o partidas de hoy se abre automáticamente el bloque correspondiente.


### Ajustes recientes de overlays

- Se corrigieron las colisiones de CSS usando selectores específicos por variante para que los tamaños configurados se apliquen de forma estable.
- Se actualizaron las dimensiones y el contenido interno de `classic`, `neon`, `minimal`, `split`, `rankline`, `broadcast` y `tall`.
- Los textos de rango pueden dividirse en líneas sin cortar palabras.
- Se ajustaron tamaños de delta MMR, etiquetas, iconos, títulos y espaciado para facilitar la lectura en OBS.
- La pantalla principal mantiene secciones desplegables, resumen dinámico, enlaces directos y visibilidad según las temporadas configuradas.
- El perfil completo incluye estadísticas en español, rango mayor alcanzado con icono, partidos y MMR máximo.

### Estadísticas por Temporada

Las estadísticas mostradas (Tiros, Goles, Salvadas, Asistencias, MVPs, Ganados) son de **TODA tu carrera** (lifetime), no solo de la temporada actual.

**¿Por qué?**
- La API de tracker.gg no proporciona estadísticas separadas por temporada
- Epic Games no tiene una API pública para datos históricos por temporada
- Los datos que ves en el cliente de Epic provienen de bases de datos privadas

**Lo que SÍ está disponible por temporada (por modo):**
- ✅ Partidos jugados
- ✅ Racha de victorias/derrotas
- ✅ Pico de MMR alcanzado
- ✅ Rango actual

**Lo que NO está disponible por temporada:**
- ❌ Tiros de la temporada
- ❌ Goles de la temporada
- ❌ Salvadas de la temporada
- ❌ Tiempo jugado
- ❌ % de victorias exacto

Esto es una limitación de las APIs públicas disponibles, no del tracker.

---

## Estructura del proyecto

```
rl-mmr-tracker/
├── main.js                    # Proceso principal de Electron
├── preload.js                 # Puente IPC seguro (contextBridge)
├── scraper.js                 # Scraper de tracker.gg (puppeteer-extra + stealth)
├── streamElements.js          # Cliente API de StreamElements
├── sessionTracker.js          # Contador de ganados/perdidos
├── rlStatsApi.js              # Listener local de Rocket League Stats API
├── obs-server.js              # Servidor HTTP para overlays de OBS
├── renderer/
│   ├── index.html             # UI principal
│   ├── app.js                 # Logica del frontend
│   └── style.css              # Tema oscuro
├── assets/
│   └── screenshots/           # Capturas para el README
├── RL-MMR.bat                # Lanzador Windows (auto-instala dependencias)
├── package.json
└── .gitignore                 # config.json y tokens no se suben
```

> **Seguridad:** `config.json` (contiene nombre de usuario, JWT Token y Channel ID) esta en `.gitignore` y nunca se sube a los repositorios. Cada usuario configura sus propios datos localmente.

---

## Changelog - Versión 1.2.0

### Cambios recientes en OBS y rendimiento

- La pantalla `http://localhost:3030` fue reorganizada en español y ahora muestra vistas previas antes de copiar cada URL.
- Cada overlay de sesion tiene URL propia y 8 variantes de tamano: clasico, marcador ancho, compacto, pastillas, vertical corto, neon, minimo y horizontal fino.
- Los overlays de sesion reducen espacios vacios y usan `WIN` / `LOSS` solo en disenos pequenos donde `Ganados` / `Perdidos` puede ocupar demasiado.
- Cada modo individual seleccionado muestra URLs completas por diseno y por temporada: actual, anterior y hace 2 temporadas.
- Los modos individuales ahora tienen 8 variantes: clasico, estilo Rocket League, compacto, linea de rango, neon, minimo, dividido y vertical.
- Los overlays individuales muestran icono de rango, nombre del modo, rango, MMR y cambio de MMR cuando existe una lectura anterior.
- Volvio el apartado de todos los modos seleccionados en horizontal, con URLs que se ajustan solas segun los modos activos.
- Los overlays dejaron de redibujarse cada 5 segundos y ahora se actualizan por eventos locales solo cuando cambian los datos.
- El intervalo normal de Tracker.gg quedo en 30 segundos como minimo, con vigilancia rapida separada al terminar una partida.
- El servidor `obs-server.js` ahora queda incluido en el build del instalador.

### Nuevas Funcionalidades

**Vista de Perfil Completo para OBS**
- Nueva URL: `http://localhost:3030/obs/profile`
- Muestra estadísticas de carrera (Tiros, Goles, Salvadas, Asistencias, MVPs, Ganados)
- Rango mayor alcanzado con icono
- Visión general de todos los modos ranqueados
- Actualización automática cada 5 segundos

**Comando de Twitch Personalizable**
- 3 formatos disponibles: Solo modos, Solo estadísticas, Ambos
- Selección individual de qué estadísticas mostrar
- Configuración flexible desde la interfaz

**Mejoras en el Scraper**
- Extracción de estadísticas de carrera (lifetime)
- Datos extendidos por modo: partidos jugados, rachas, pico de MMR
- Mejor manejo de datos de temporadas anteriores

---

## Construir instalador .exe (opcional)

```bash
npm run dist
```

El instalador aparece en la carpeta `dist/`.

---

## Licencia

MIT
