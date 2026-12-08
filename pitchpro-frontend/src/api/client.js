import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || (import.meta.env.PROD ? `${window.location.origin}/api/v1` : 'http://localhost:5000/api/v1');
let accessTokenMemory = null;
let refreshRequest = null;
let mutationRevision = 0;
let mutationsInFlight = 0;
export function getMutationState() { return { revision: mutationRevision, pending: mutationsInFlight }; }
export function setAccessToken(token) { accessTokenMemory = token; }
export function getAccessToken() { return accessTokenMemory; }
export const apiClient = axios.create({ baseURL: API_BASE_URL, withCredentials: true, headers: { 'Content-Type': 'application/json' } });
export function refreshSession() {
  if (!refreshRequest) refreshRequest = axios.post(`${API_BASE_URL}/auth/refresh`, {}, { withCredentials: true }).then((response) => { setAccessToken(response.data.accessToken); return response.data; }).finally(() => { refreshRequest = null; });
  return refreshRequest;
}
apiClient.interceptors.request.use((config) => {
  if (!['get', 'head', 'options'].includes((config.method || 'get').toLowerCase())) { mutationRevision += 1; mutationsInFlight += 1; config._mutationTracked = true; }
  if (accessTokenMemory) config.headers.Authorization = `Bearer ${accessTokenMemory}`;
  return config;
});
apiClient.interceptors.response.use((response) => { if (response.config?._mutationTracked) { mutationsInFlight -= 1; response.config._mutationTracked = false; } return response; }, async (error) => {
  const original = error.config;
  if (original?._mutationTracked) { mutationsInFlight -= 1; original._mutationTracked = false; }
  if (original && error.response?.status === 401 && !original._retry && !original.url?.startsWith('/auth/')) {
    original._retry = true;
    try {
      const session = await refreshSession();
      original.headers.Authorization = `Bearer ${session.accessToken}`;
      return apiClient(original);
    } catch { setAccessToken(null); }
  }
  return Promise.reject(error);
});
