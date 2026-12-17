// En production, le backend sert le frontend : l'API est sur la même origine (URL relative).
// En développement, le backend tourne séparément sur http://localhost:4100.
const DEFAULT_API_URL = import.meta.env.PROD ? '' : 'http://localhost:4100';

export const API_URL = (import.meta.env.VITE_API_URL || DEFAULT_API_URL).replace(/\/$/, '');
export const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL || API_URL).replace(/\/$/, '');
