/** Identificadores enteros positivos compatibles con el contrato de usuarios. */
export function idUsuarioValido(valor: unknown): number | null {
  if (typeof valor !== 'number' && typeof valor !== 'string') return null;
  if (typeof valor === 'string' && !/^\d+$/.test(valor.trim())) return null;
  const id = Number(valor);
  return Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}

export function esCuentaActual(ejecutor: unknown, objetivo: unknown): boolean {
  const id = idUsuarioValido(ejecutor);
  return id !== null && id === idUsuarioValido(objetivo);
}

/** Devuelve el motivo de bloqueo, o null si se puede solicitar el cambio. */
export function errorCambioUsuario(ejecutor: unknown, objetivo: unknown, permiteAlta = false): string | null {
  if (idUsuarioValido(ejecutor) === null) return 'No se pudo identificar la sesión actual. Vuelve a iniciar sesión.';
  if (permiteAlta && objetivo === null) return null;
  if (idUsuarioValido(objetivo) === null) return 'El usuario seleccionado no tiene un identificador válido.';
  if (esCuentaActual(ejecutor, objetivo)) return 'No puedes editar ni revocar el acceso de tu propia cuenta.';
  return null;
}
