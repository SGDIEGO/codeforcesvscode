# Changelog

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
