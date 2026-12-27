import axios from 'axios';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
// The real-time server is the same server as the API, without the /api path.
export const SOCKET_URL = import.meta.env.VITE_SERVER_URL || API_URL.replace(/\/api\/?$/, '');

const API = axios.create({
    baseURL: API_URL,
    headers: { 'Content-Type': 'application/json' },
    timeout: 20000,
});

API.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
});

API.interceptors.response.use(
    (response) => response,
    (error) => {
        const url = error.config?.url || '';
        const isAuthAttempt = url.includes('/auth/login') || url.includes('/auth/register');
        // A rejected token on any other request means the session is over.
        if (error.response?.status === 401 && !isAuthAttempt && localStorage.getItem('token')) {
            window.dispatchEvent(new Event('auth:expired'));
        }
        return Promise.reject(error);
    },
);

/** A sentence that is safe and useful to show for any failed request. */
export function errorMessage(err, fallback = 'Something went wrong. Please try again.') {
    if (!err?.response) {
        return err?.code === 'ECONNABORTED'
            ? 'The server took too long to answer. Please try again.'
            : 'Cannot reach the server. Check your connection and try again.';
    }
    const { status, data } = err.response;
    if (status === 503) return 'The service is temporarily unavailable. Please try again in a moment.';
    if (status === 429) return data?.message || 'Too many attempts. Please wait a moment.';
    if (status >= 500) return data?.requestId ? `${fallback} (reference ${data.requestId.slice(0, 8)})` : fallback;
    return data?.message || fallback;
}

/** { fieldName: message } from a 422 response, for showing errors beside inputs. */
export function fieldErrors(err) {
    const out = {};
    for (const e of err?.response?.data?.errors || []) if (e.field && !out[e.field]) out[e.field] = e.message;
    return out;
}

export default API;
