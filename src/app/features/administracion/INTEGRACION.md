# Gestión de usuarios — Kárdex SSPC

Diseño implementado desde KARDEX-compartido en Figma:

- Gestión de usuarios: `1218:792`
- Modal registrar usuario: `1218:1038`
- Modal eliminar usuario: `1218:1347`

Ruta: `/administracion/usuarios` (también disponible desde `/administracion`).
La opción Administración del menú lateral ya apunta a esta vista. Conserva los componentes institucionales existentes.

## Estado de integración

La pantalla consulta el directorio mediante `POST /api/users/Users/users` con páginas de 20 usuarios. La búsqueda y el filtro de rol se aplican a la página visible. El total del directorio proviene de `totalUsuarios`.

El alta y la edición utilizan `POST /api/users/Users/new-user`. El alta envía `idUsuario: null` y la edición envía el ID de la fila seleccionada. La confirmación de baja utiliza `POST /api/users/Users/revoke-user`. Cada solicitud incluye el identificador de la sesión en `idUsuarioEjecutor` y el token Bearer.

El formulario utiliza las claves del dump del 2 de diciembre de 2026. Las opciones de rol provienen de las filas activas y asignables de `cat_rol`. Las entidades provienen de las filas activas de `cat_entidad_federativa`. Ambos catálogos están incluidos en el front. En el alta, una entidad sin asignar se envía como null. En edición solo se habilitan y envían campos con información disponible. Los valores de catálogo sin coincidencia se omiten. El alta y la edición muestran una confirmación después de que el servidor confirma el guardado.

## Adaptación responsiva

- Vista de escritorio: métricas en tres columnas, filtros y directorio tabular como Figma.
- Pantallas intermedias: métricas ajustadas, directorio en tarjetas legibles.
- Móvil: tarjetas de una columna y filtros reorganizados.
- Registro/edición: campos en tres, dos o una columna dependiendo del ancho disponible.
- Eliminación: modal flexible y desplazamiento interior en dispositivos de baja altura.
- Los modales pueden cerrarse desde el fondo, con Escape, o con el botón de cierre del formulario.

Se conservaron los iconos vectoriales originales de información, persona, lápiz, escudo, lupa y eliminación del diseño Figma.
