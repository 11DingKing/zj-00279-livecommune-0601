import axios from "axios";

const UID_KEY = "lc_uid";
const getUid = () => Number(localStorage.getItem(UID_KEY) || 1);
const setUid = (id) => localStorage.setItem(UID_KEY, String(id));

const api = axios.create({
  baseURL: "/api",
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  config.headers["X-User-Id"] = getUid();
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const msg = err.response?.data?.error || err.message || "请求失败";
    return Promise.reject(new Error(msg));
  },
);

export { getUid, setUid };
export default api;
