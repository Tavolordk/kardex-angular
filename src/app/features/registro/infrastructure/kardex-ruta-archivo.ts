/** Valida únicamente el formato local. No acredita la existencia del archivo remoto. */
export function rutaArchivoServidor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const ruta = value.trim();
  if (!ruta || Array.from(ruta).length > 300 || /[\x00-\x1f\x7f]/.test(ruta)) return null;
  if (/^(?:data:|blob:|file:|[a-z]:[\\/]|\\\\)/i.test(ruta)) return null;
  if (/^(?:iVBORw0KGgo|\/9j\/|JVBERi0)/.test(ruta)) return null;
  // El contrato documenta rutas de archivos, no datos codificados ni nombres solos.
  if (!/[\/]/.test(ruta) || !/\.[a-z0-9]{1,12}$/i.test(ruta) || /(?:^|\/)\.\.(?:\/|$)/.test(ruta)) return null;
  return ruta;
}
