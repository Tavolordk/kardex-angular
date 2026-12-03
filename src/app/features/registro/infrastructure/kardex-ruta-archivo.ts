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

/** Ruta de prueba para comprobantes; nunca representa una carga efectiva al servidor. */
const ESCRITORIO_PRUEBAS = 'C:/Users/Public/Desktop/';
const RUTA_DUMMY = 'files/pruebas/kardex/';
export function entornoLocal(): boolean {
  return typeof window !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
}
export function rutaEscritorioPruebas(nombre: string): string | null {
  if (!entornoLocal() || !nombre || /[\\/:*?"<>|\x00-\x1f\x7f]/.test(nombre) || !/\.(pdf|jpe?g)$/i.test(nombre)) return null;
  const ruta = ESCRITORIO_PRUEBAS + nombre;
  return Array.from(ruta).length <= 300 ? ruta : null;
}
export function esRutaEscritorioPruebas(valor: unknown): boolean {
  if (typeof valor !== 'string') return false;
  const prefijo = [ESCRITORIO_PRUEBAS, RUTA_DUMMY].find(p => valor.startsWith(p));
  return !!prefijo && rutaEscritorioPruebas(valor.slice(prefijo.length)) === ESCRITORIO_PRUEBAS + valor.slice(prefijo.length);
}
/** Acepta la ruta provisional exclusivamente durante las pruebas en localhost. */
export function rutaDocumentoKardex(valor: unknown): string | null {
  const ruta = typeof valor === 'string' ? valor.trim() : '';
  if (ruta.startsWith(ESCRITORIO_PRUEBAS) || ruta.startsWith(RUTA_DUMMY)) {
    if (!esRutaEscritorioPruebas(ruta)) return null;
    const nombre = ruta.slice(ruta.startsWith(ESCRITORIO_PRUEBAS) ? ESCRITORIO_PRUEBAS.length : RUTA_DUMMY.length);
    return rutaArchivoServidor(RUTA_DUMMY + nombre);
  }
  return rutaArchivoServidor(valor);
}
