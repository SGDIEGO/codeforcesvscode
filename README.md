# Codeforces C++ Workbench

Resuelve problemas de Codeforces desde VS Code con un flujo pensado para C++:
busca el problema, lee el enunciado sin salir del editor, escribe la solución,
pruébala con los ejemplos y tus propios casos, depúrala con gdb y dibuja ideas
en un diagrama draw.io junto al código.

La extensión es solo para **C++** y **codeforces.com**. No envía soluciones de
forma automática: el botón de envío copia tu código y abre la página oficial de
submit para que pegues y confirmes tú.

## Características

- **Lista de problemas** con búsqueda por nombre o ID, paginación y filtros por
  rating, temas y estado (resueltos / no resueltos).
- **Reto diario**: un problema distinto cada día, elegido de forma determinista,
  con rating ajustado al tuyo y sin repetir los últimos días.
- **Perfil con icono propio** en la barra de actividad: avatar, rating, historial
  de concursos y envíos recientes, sin salir de VS Code.
- **Handle opcional**: solo se usa la información pública de tus envíos para
  marcar los problemas resueltos. No hay login ni contraseñas.
- **Enunciado en un panel** con límites de tiempo y memoria, ejemplos y
  fórmulas renderizadas con MathJax. Se abre al instante: el contenido se
  carga después y el panel funciona aunque el navegador interno falle.
- **Plantilla de programa completo** (`#include <bits/stdc++.h>` y `int main()`),
  la forma habitual en Codeforces.
- **IntelliSense listo para `bits/stdc++.h`**: genera `compile_flags.txt` en la
  carpeta de soluciones con las rutas del compilador detectado, de modo que
  clangd encuentra las cabeceras de la biblioteca estándar.
- **Runner local** con g++/clang++, comparación por tokens (como el checker de
  Codeforces), timeout por caso y salida en el panel `Codeforces`.
- **Casos propios** en `tests.json`, junto a `solution.cpp`, y ejemplos también
  integrados en el panel **Testing** de VS Code.
- **Depuración con gdb** a través de la extensión C/C++ de Microsoft.
- **Diagrama draw.io** en `diagram.drawio`, con exportación a PNG o SVG y
  pegado de capturas del portapapeles.
- **Botón de envío** que copia la solución y abre la página oficial de submit.

## Requisitos

- VS Code 1.85 o superior.
- Un compilador de C++ accesible:
  - **Windows**: MSYS2 con `mingw-w64-ucrt-x86_64-gcc` (recomendado), MinGW-w64
    o LLVM. Si está en una ruta no habitual, define `codeforces.cpp.compiler`.
  - **macOS / Linux**: `g++` o `clang++` en el `PATH`.
- **Chrome o Edge** para leer los enunciados. Codeforces protege sus páginas con
  Cloudflare y solo un navegador real recibe el HTML, así que la extensión abre
  un Chrome dedicado fuera de pantalla y lo mantiene oculto en Windows. No
  interfiere con tu navegador normal ni aparece en la barra de tareas.
- Para depurar: la extensión [C/C++](https://marketplace.visualstudio.com/items?itemName=ms-vscode.cpptools)
  y `gdb`.
- Para pegar capturas en el diagrama: **Windows** (ver más abajo).

## Instalación

Desde el Marketplace, busca **Codeforces C++ Workbench** y pulsa *Install*.

Para instalar un VSIX descargado:

```bash
code --install-extension codeforces-cpp-workbench-0.5.0.vsix
```

## Primeros pasos

1. Abre una carpeta de trabajo en VS Code.
2. Pulsa el icono de **Codeforces** en la barra de actividad.
3. Usa la lupa para buscar un problema (por ejemplo `1920A` o `Watermelon`).
4. Al abrirlo se crea `codeforces/<id><letra>-<slug>/solution.cpp` con la
   plantilla y se muestra el enunciado al lado.
5. Escribe tu solución y pulsa **Probar localmente**.
6. Si quieres seguir tus progresos, conecta tu handle desde la barra de estado
   o con **Codeforces: Conectar handle**.

La estructura queda así:

```text
codeforces/
  compile_flags.txt     # rutas de C++ para clangd
  1920A-satisfying-constraints/
    solution.cpp
    tests.json
    diagram.drawio
    diagram.png        # solo si exportas
```

## Reto diario

El icono de calendario del panel abre el **Reto diario** y lo muestra destacado
al principio del árbol. Se elige una vez por día, de forma determinista a partir
de la fecha: el mismo problema durante todo el día, aunque reinicies VS Code.

- Si conectaste tu handle, el rating se ajusta a tu rating actual en una banda de
  ±200 (redondeada a centenas).
- Sin handle, se usa el rango `codeforces.daily.minRating` y
  `codeforces.daily.maxRating`.
- Se excluyen los problemas ya resueltos y los elegidos en los últimos 14 días.
- Si todos los candidatos están resueltos, se permite repetir uno para que el
  reto nunca falte.
- El reto cambia a medianoche local y el historial se guarda en el estado global
  de la extensión, no en la carpeta del proyecto.

## Problema aleatorio

El icono de llama abre un **reto aleatorio** que se queda fijado hasta que lo
resuelvas, igual que el diario pero sin fecha de caducidad.

- Pulsar **Problema aleatorio** otra vez abre el mismo problema mientras siga
  pendiente; si ya lo aceptaste en Codeforces, elige uno nuevo automáticamente.
- **Elegir otro aleatorio** fuerza un problema distinto; si el anterior seguía
  pendiente, pide confirmación antes de descartarlo.
- **Marcar aleatorio como resuelto** libera el reto a mano, útil si no tienes
  handle conectado.
- Con handle, el rating se ajusta a tu rating actual ±200; sin handle se usa
  `codeforces.random.minRating` y `codeforces.random.maxRating`.
- Se excluyen los problemas resueltos, el reto diario y las últimas elecciones
  aleatorias. El estado vive en el estado global de la extensión.

## Perfil

El icono de persona de la barra de actividad abre la vista **Perfil** en la
barra lateral. No se abre junto al problema ni invade el editor.

- Avatar, handle, rango, país, organización y fecha de registro.
- Rating actual y máximo, contribución, amigos, problemas resueltos y concursos.
- Gráfico de evolución del rating.
- Últimos envíos con veredicto, lenguaje, tiempo y memoria. Al pulsar uno se
  abre ese problema en la extensión.
- Botones para actualizar, abrir tu perfil, ver todos los envíos y **editar el
  perfil en Codeforces**.

La edición se hace en la web oficial: Codeforces no permite modificar el perfil
desde su API. La extensión abre `codeforces.com/settings/profile` en tu
navegador y no guarda contraseñas ni sesiones.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `Codeforces: Buscar problema` | Selector rápido con búsqueda y filtros. |
| `Codeforces: Reto diario` | Abre el problema del día. |
| `Codeforces: Problema aleatorio` | Abre el reto aleatorio pendiente o elige uno nuevo si ya lo resolviste. |
| `Codeforces: Elegir otro aleatorio` | Fuerza un problema aleatorio distinto aunque el anterior siga pendiente. |
| `Codeforces: Marcar aleatorio como resuelto` | Libera el reto aleatorio sin resolver (útil sin handle). |
| `Codeforces: Ver perfil` | Muestra la vista de perfil en la barra lateral. |
| `Codeforces: Actualizar perfil` | Recarga los datos del perfil. |
| `Codeforces: Editar perfil en Codeforces` | Abre los ajustes del perfil en la web oficial. |
| `Codeforces: Abrir problema` | Crea la carpeta si hace falta y abre la solución. |
| `Codeforces: Ver enunciado` | Abre el panel del enunciado y el diagrama. |
| `Codeforces: Probar localmente` | Compila y ejecuta ejemplos y casos propios. |
| `Codeforces: Depurar localmente` | Compila sin optimizar y lanza gdb en el caso elegido. |
| `Codeforces: Añadir caso de prueba` | Crea un caso desde un ejemplo o desde el portapapeles. |
| `Codeforces: Editar casos de prueba` | Abre `tests.json`. |
| `Codeforces: Quitar caso de prueba` | Borra un caso propio. |
| `Codeforces: Copiar y abrir envío` | Copia la solución y abre el submit oficial. |
| `Codeforces: Abrir en el navegador` | Abre el enunciado en tu navegador habitual. |
| `Codeforces: Conectar handle` | Activa el marcado de problemas resueltos. |
| `Codeforces: Configurar IntelliSense` | Genera o actualiza `compile_flags.txt` en la carpeta de soluciones. |
| `Codeforces: Cerrar navegador interno` | Cierra el Chrome dedicado de la extensión. |

También hay botones en la barra del editor cuando el archivo abierto es
`solution.cpp`, y atajos desde el propio panel del enunciado.

## Pruebas locales

El runner compila una sola vez por versión del código y ejecuta cada caso con
la entrada por `stdin`. La comparación ignora espacios y saltos de línea, igual
que Codeforces. En el panel *Codeforces* se muestra la salida completa que
imprimió el programa en cada caso correcto.

- Los **ejemplos** salen del enunciado y se ejecutan siempre.
- Tus **casos propios** viven en `tests.json`:

```json
[
  {
    "input": "4\n1 3\n2 10\n3 1\n3 5\n",
    "expected": "1\n2\n1\n0\n"
  },
  {
    "input": "1\n5\n"
  }
]
```

`expected` es opcional: si no lo pones, el caso se ejecuta y solo se muestra la
salida. Los objetos también aceptan el alias `output`, y una entrada suelta se
puede escribir como texto.

El panel **Testing** de VS Code muestra un elemento por problema y un caso por
ejemplo o test; puede ejecutarlos con el botón de play.

### Depuración

`Codeforces: Depurar localmente` compila `solution.cpp` con `-O0 -g3`, un
`main` auxiliar que redirige `stdin` desde el archivo del caso y lanza `cppdbg`.
Los breakpoints se ponen directamente en tu código. Si no tienes la extensión
C/C++, la propia extensión ofrece instalarla.

## Diagrama y capturas

La pestaña **Diagrama** abre un draw.io incrustado. El diagrama se guarda en
`diagram.drawio` junto a `solution.cpp`; los cambios se autoguardan y puedes
exportarlo a PNG o SVG desde el propio draw.io.

Para pegar una captura:

- **Windows**: copia la imagen (por ejemplo con `Win+Shift+S`) y pulsa el botón
  de imagen en la pestaña del diagrama, o `Ctrl+Shift+V`. La extensión lee el
  portapapeles y la inserta como una celda más.
- **macOS / Linux**: usa **Arrange → Insert → Image** dentro de draw.io.

## Envío

`Codeforces: Copiar y abrir envío` (o el icono de la barra del panel) copia
`solution.cpp` al portapapeles y abre la página de submit del problema en
Codeforces. Pega el código, revisa el lenguaje y envía. La extensión nunca
pulsa *Submit* por ti.

## Ajustes

| Ajuste | Por defecto | Descripción |
| --- | --- | --- |
| `codeforces.workspace.folder` | `codeforces` | Carpeta de soluciones dentro del workspace. |
| `codeforces.cpp.compiler` | vacío | Ruta al compilador; vacío = autodetección. |
| `codeforces.cpp.flags` | `-std=gnu++20 -O2 -Wall` | Flags del runner local. |
| `codeforces.cpp.setupIntelliSense` | `true` | Genera `compile_flags.txt` para clangd al abrir un problema. |
| `codeforces.cpp.debugger` | vacío | Ruta a gdb; vacío = autodetección. |
| `codeforces.cpp.timeoutMs` | `5000` | Timeout base por caso, en ms. |
| `codeforces.browser.preference` | `auto` | `auto`, `chrome`, `edge` o ruta a un Chromium. |
| `codeforces.problemsPageSize` | `100` | Problemas por página en el árbol. |
| `codeforces.cache.minutes` | `360` | Minutos de caché de la lista de problemas. |
| `codeforces.daily.autoRating` | `true` | Ajusta el rating del reto diario a tu rating (±200). |
| `codeforces.daily.minRating` | `800` | Rating mínimo del reto diario; `0` = sin límite. |
| `codeforces.daily.maxRating` | `1600` | Rating máximo del reto diario; `0` = sin límite. |
| `codeforces.random.autoRating` | `true` | Ajusta el rating del reto aleatorio a tu rating (±200). |
| `codeforces.random.minRating` | `800` | Rating mínimo del reto aleatorio; `0` = sin límite. |
| `codeforces.random.maxRating` | `1600` | Rating máximo del reto aleatorio; `0` = sin límite. |

## Privacidad y red

- La lista de problemas y los envíos públicos se consultan en la API pública de
  `codeforces.com`.
- El perfil muestra solo información pública: rating, historial y envíos. La
  edición se realiza en la web oficial y no pasa por la extensión.
- Los enunciados se leen con un Chrome dedicado que guarda su perfil dentro de
  `globalStorage` de la extensión.
- No se recogen credenciales. El handle es público y solo sirve para marcar
  problemas resueltos.
- El código que compilas y ejecutas es tuyo: el runner local usa tu compilador
  y tu equipo. No se sube nada a ningún servidor.

## Problemas frecuentes

**No encuentro un compilador.**  
Instala MSYS2 y ejecuta `pacman -S mingw-w64-ucrt-x86_64-gcc`, o define
`codeforces.cpp.compiler` con la ruta a `g++.exe`.

**clangd marca `bits/stdc++.h` como no encontrado.**  
Abre cualquier problema y la extensión generará `compile_flags.txt` en la
carpeta de soluciones con las rutas de tu compilador. Si cambias de compilador,
ejecuta **Codeforces: Configurar IntelliSense**. Con la extensión C/C++ de
Microsoft, desactiva su IntelliSense (`C_Cpp.intelliSenseEngine: "disabled"`)
para que ambos motores no compitan.

**El enunciado no carga.**  
La primera visita puede necesitar unos segundos para que Cloudflare valide el
navegador interno. Si falla, el panel ofrece *Reintentar* y *Abrir en
Codeforces*. Los enunciados ya visitados se conservan en caché.

**No puedo pegar una imagen.**  
El pegado directo del portapapeles está disponible en Windows. En macOS y Linux
usa **Arrange → Insert → Image** dentro de draw.io.

**No arranca la depuración.**  
Comprueba que `gdb` está instalado y que la extensión C/C++ de Microsoft está
habilitada. En MSYS2: `pacman -S mingw-w64-ucrt-x86_64-gdb`.

## Desarrollo

```bash
npm install
npm run typecheck
npm test          # compila a out/ y ejecuta las pruebas
npm run build     # genera dist/extension.js
npm run package   # crea el VSIX
```

Las pruebas no necesitan VS Code: usan módulos simulados y un fixture real del
enunciado `1920A` en `scripts/fixtures/`.

## Licencia

MIT. Consulta [LICENSE](LICENSE).
