import axios from 'axios';

const api = axios.create({ baseURL: (import.meta.env.VITE_API_URL || (location.hostname === 'localhost' ? 'http://localhost:5000' : 'https://fire-qr-tracking.onrender.com')).trim().replace(/\/+$/, '').replace(/\/api$/, '') + '/api', timeout: 60000 });

api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem('fq_token');
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401 && localStorage.getItem('fq_token') && !err.config.url.startsWith('/auth/')) {
      localStorage.removeItem('fq_token');
      localStorage.removeItem('fq_user');
      window.dispatchEvent(new Event('fq-logout'));
    }
    return Promise.reject(err);
  },
);

// Readable error text from any failed request
export const errMsg = (e) =>
  e?.response?.data?.message || (e?.code === 'ECONNABORTED' ? 'Server is waking up, please try again in a few seconds.' : 'Network error. Check internet and try again.');

export default api;
