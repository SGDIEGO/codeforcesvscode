# Changelog

## 0.5.0

- Nuevo **reto aleatorio** persistente: se queda fijado hasta que lo resuelvas y
  se muestra destacado en el árbol junto al reto diario.
- **Problema aleatorio** reabre el pendiente; solo elige otro cuando ya lo
  aceptaste en Codeforces.
- **Elegir otro aleatorio** fuerza un problema nuevo, con confirmación si el
  anterior seguía pendiente.
- **Marcar aleatorio como resuelto** libera el reto a mano sin handle.
- Rating adaptativo a tu handle (±200) o rango fijo con
  `codeforces.random.autoRating`, `minRating` y `maxRating`.
- Se excluyen resueltos, el reto diario y las últimas elecciones para no repetir.

## 0.4.1

- El panel **Codeforces** muestra la salida completa del programa en cada caso
  correcto, sin truncar, además del veredicto.
- Los casos sin salida esperada también muestran todo lo que imprimió el
  programa.

## 0.4.0

- El navegador interno ya no aparece en la barra de tareas ni roba el foco:
  se mantiene oculto en Windows con `ShowWindow(SW_HIDE)`.
- Flags anti-throttling para que Chrome no frene la página (ni el reto de
  Cloudflare) mientras está oculto.
- IntelliSense listo para `bits/stdc++.h`: `compile_flags.txt` se genera en la
  carpeta de soluciones con el estándar y las rutas reales del compilador.
- Nuevo comando **Codeforces: Configurar IntelliSense** y ajuste
  `codeforces.cpp.setupIntelliSense` para desactivar la generación automática.

## 0.3.0

- Nueva vista de perfil con icono propio en la barra de actividad.
- Avatar, rating, rango, país, organización y fecha de registro.
- Estadísticas, gráfico de evolución del rating y últimos envíos.
- Botones para actualizar, abrir el perfil, ver envíos y editar el perfil en la
  web oficial de Codeforces.
- Estado vacío con conexión de handle y avisos si falla parte de la carga.

## 0.2.0

- Reto diario determinista: un problema por día, con rating ajustado al usuario
  (±200) o a un rango fijo configurable.
- El reto se destaca al principio del árbol y se conserva aunque se reinicie
  VS Code.
- Se excluyen los problemas resueltos y los elegidos en los últimos 14 días.

## 0.1.0

- Primera versión.
- Lista de problemas de Codeforces con búsqueda, paginación y filtros por
  rating, temas y estado.
- Handle público opcional para marcar problemas resueltos.
- Panel del enunciado con límites, ejemplos y MathJax.
- Plantilla de programa completo para C++.
- Runner local con comparación por tokens, timeout y `tests.json`.
- Integración con el panel Testing y depuración con gdb.
- Diagrama draw.io junto a `solution.cpp`, exportación PNG/SVG y pegado de
  capturas en Windows.
- Copia de la solución y apertura de la página oficial de envío.
