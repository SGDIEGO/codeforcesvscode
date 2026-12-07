# Notas de portado

Este proyecto es independiente: tiene su propio repositorio, su propio
`package.json`, su propio publisher, sus pruebas y su propio listing. No hay
submódulos ni dependencias de otras extensiones en tiempo de ejecución.

Durante el desarrollo se reutilizó lógica ya probada de la extensión de LeetCode
0.10.0 del mismo autor, adaptada a Codeforces:

| Módulo nuevo | Origen | Cambios |
| --- | --- | --- |
| `src/cache/store.ts` | caché en disco de la extensión anterior | Se añadió `remove`; claves y carpeta propias. |
| `src/editor/clipboard-image.ts` | lectura del portapapeles en Windows | Mensajes específicos y sin dependencias del modelo anterior. |
| `src/editor/diagram-image.ts` | inserción de imágenes en draw.io | Sin cambios de fondo; estilos y límites compartidos. |
| `src/editor/diagram-format.ts` | validación y exportación de diagramas | El id de página es `codeforces-page-1`. |
| `src/editor/diagram.ts` | lectura/escritura de `diagram.drawio` | Rutas junto a `solution.cpp`. |
| `src/runner/toolchain.ts` | autodetección de compilador y gdb | Ajustes renombrados a `codeforces.*`. |
| `src/webview/statement.ts` | panel del enunciado con pestañas | Reescrito para Codeforces: MathJax con `$$$`, límites, samples y diagrama. |

El resto del proyecto se escribió desde cero para Codeforces: cliente de la API,
parser del enunciado, árbol de problemas, filtros, runner local, depuración,
`tests.json`, comandos y flujos de envío.

Las partes portadas se han adaptado para que no quede ninguna referencia a
LeetCode en comandos, ajustes, nombres de clases, canales de salida, caché,
documentación de usuario ni cadenas de la interfaz.
