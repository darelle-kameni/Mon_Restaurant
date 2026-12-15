export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4100').replace(/\/$/, '');
export const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL || API_URL).replace(/\/$/, '');
