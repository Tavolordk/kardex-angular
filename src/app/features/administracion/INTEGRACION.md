# Gestión de usuarios — Kárdex SSPC

Diseño implementado desde KARDEX-compartido en Figma:

- Gestión de usuarios: `1218:792`
- Modal registrar usuario: `1218:1038`
- Modal eliminar usuario: `1218:1347`

Ruta: `/administracion/usuarios` (también disponible desde `/administracion`).
La opción Administración del menú lateral ya apunta a esta vista. Conserva los componentes institucionales existentes.

## Estado de integración

**Es una implementación de interfaz con interacciones locales**, no un CRUD conectado al servidor. El ZIP de origen no incorpora contratos/endpoints de administración de usuarios.

Para facilitar la revisión visual se incluyen los nueve usuarios que aparecen en el diseño y se guardan altas, ediciones y bajas **solo en `sessionStorage`** bajo `kardex.demo.gestion-usuarios.figma.v1`. Los datos demostrativos se restablecen en otra sesión de navegador. No se llama a APIs ni se altera la autenticación existente.

Cuando Backend defina el contrato, integrar un repositorio/servicio que recupere los usuarios, estadísticas, perfiles y roles desde servidor, y ejecute altas, ediciones y bajas con autorización validada **en backend**. El guard actual exige una sesión autenticada, pero no sustituye controles de autorización por rol en el servidor.

## Adaptación responsiva

- Vista de escritorio: métricas en tres columnas, filtros y directorio tabular como Figma.
- Pantallas intermedias: métricas ajustadas, directorio en tarjetas legibles.
- Móvil: tarjetas de una columna y filtros reorganizados.
- Registro/edición: campos en tres, dos o una columna dependiendo del ancho disponible.
- Eliminación: modal flexible y desplazamiento interior en dispositivos de baja altura.
- Los modales pueden cerrarse desde el fondo, con Escape, o con el botón de cierre del formulario.

Se conservaron los iconos vectoriales originales de información, persona, lápiz, escudo, lupa y eliminación del diseño Figma.
