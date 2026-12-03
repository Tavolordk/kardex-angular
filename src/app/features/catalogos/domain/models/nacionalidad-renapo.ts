import type { CatalogoOption } from './catalogo.model';

const normalize = (value: string): string => value.normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').trim().toUpperCase().replace(/\s+/g, ' ');

// Equivalencias explícitas; no usar prefijos ambiguos ni IDs de otros catálogos.
const aliases: Record<string, string[]> = {
  MEX: ['MEXICANA', 'MEXICANO', 'MEXICO', 'MEX'],
  AFG: ['AFGANISTAN', 'AFGANA', 'AFGANO'], ALB: ['ALBANA', 'ALBANO', 'ALBANIA'],
  DEU: ['ALEMANA', 'ALEMAN', 'ALEMANIA'], AND: ['ANDORRA', 'ANDORRANA'],
  AGO: ['ANGOLA', 'ANGOLANA'], DZA: ['ARGELIA', 'ARGELINA'], ARG: ['ARGENTINA', 'ARGENTINO'],
  AUS: ['AUSTRALIANA', 'AUSTRALIANO', 'AUSTRALIA'], AUT: ['AUSTRIACA', 'AUSTRIACO', 'AUSTRIA'],
  BGD: ['BANGLADESH', 'BANGLADESI'], BEL: ['BELGA', 'BELGICA'], BLZ: ['BELICE', 'BELICENA', 'BELICE¥A'],
  MMR: ['BIRMANA', 'BIRMANO', 'BIRMANIA', 'MYANMAR'], BOL: ['BOLIVIANA', 'BOLIVIANO', 'BOLIVIA'],
  BRA: ['BRASILENA', 'BRASILENO', 'BRASIL', 'BRASILE¥A'], BGR: ['BULGARA', 'BULGARO', 'BULGARIA'],
  BDI: ['BURUNDI', 'BURUNDESA'], KHM: ['CAMBOYA (KAMPUCHEA)', 'CAMBOYA', 'CAMBOYANA'],
  CMR: ['CAMERUNESA', 'CAMERUN'], CAN: ['CANADIENSE', 'CANADA'], CAF: ['CENTROAFRICANA (REP.)', 'CENTROAFRICANA'],
  COL: ['COLOMBIANA', 'COLOMBIANO', 'COLOMBIA'], COD: ['CONGO (REP.DOM)', 'REPUBLICA DEMOCRATICA DEL CONGO'],
  CIV: ['COSTA DE MARFIL', 'MARFILENA'], CRI: ['COSTA RICENSE', 'COSTARRICENSE', 'COSTA RICA'],
  CUB: ['CUBANA', 'CUBANO', 'CUBA'], TCD: ['CHAD', 'CHADIANA'], CHL: ['CHILENA', 'CHILENO', 'CHILE'],
  CHN: ['CHINA COMUNISTA', 'CHINA'], TWN: ['CHINA NACIONALISTA (TAIWAN)', 'TAIWAN', 'TAIWANESA'],
  CYP: ['CHIPRE', 'CHIPRIOTA'], DNK: ['DINAMARCA', 'DANESA', 'DANES'], DOM: ['DOMINICANA (REP.)', 'DOMINICANA', 'REPUBLICA DOMINICANA'],
  ECU: ['ECUATORIANA', 'ECUATORIANO', 'ECUADOR'], EGY: ['EGIPCIA', 'EGIPCIO', 'EGIPTO'],
  ESP: ['ESPANOLA', 'ESPANOL', 'ESPANA'], USA: ['ESTADO UNIDENSE', 'ESTADOUNIDENSE', 'ESTADOS UNIDOS'],
  ETH: ['ETIOPE', 'ETIOPIA'], PHL: ['FILIPINA', 'FILIPINO', 'FILIPINAS'], FIN: ['FINLANDESA', 'FINLANDES', 'FINLANDIA'],
  FRA: ['FRANCESA', 'FRANCES', 'FRANCIA'], GAB: ['GABON', 'GABONESA'], GMB: ['GAMBIA', 'GAMBIANA'],
  GHA: ['GHANA', 'GHANESA'], GRC: ['GRIEGA', 'GRIEGO', 'GRECIA'], BEN: ['BENIN (DAHOMEY)', 'BENIN', 'BENINESA']
};

export function nacionalidadRenapo(opciones: CatalogoOption[], valor?: string | null): CatalogoOption | undefined {
  const code = normalize(valor ?? '') || 'MEX';
  const expected = new Set([code, ...(aliases[code] ?? [])].map(normalize));
  // También aceptar una descripción completa o una variante conocida de México.
  if (aliases['MEX'].some(label => normalize(label) === code) || code === 'MX') {
    for (const label of aliases['MEX']) expected.add(normalize(label));
  }
  const matches = opciones.filter(option => {
    if (!Number.isSafeInteger(Number(option.id)) || Number(option.id) <= 0) return false;
    const raw = option.raw && typeof option.raw === 'object' ? option.raw as Record<string, unknown> : {};
    if (raw['activo'] === false || raw['activo'] === 0 || raw['activo'] === '0') return false;
    if (expected.has(normalize(option.label))) return true;
    return Object.entries(raw).some(([key, value]) =>
      ['codigo', 'clave', 'iso2', 'iso3', 'codigorenapo', 'claverenapo'].includes(key.toLowerCase()) &&
      typeof value === 'string' && normalize(value) === code);
  });
  return matches.length === 1 ? matches[0] : undefined;
}
