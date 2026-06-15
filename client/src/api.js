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

export const groupBookings = {
  public: () => api.get("/group-bookings/public"),
  active: (resourceId, slotId) =>
    api.get(`/group-bookings/active/${resourceId}`, {
      params: slotId ? { slot_id: slotId } : {},
    }),
  mine: () => api.get("/group-bookings/mine"),
  detail: (id) => api.get(`/group-bookings/${id}`),
  create: (payload) => api.post("/group-bookings", payload),
  join: (id, qty = 1) => api.post(`/group-bookings/${id}/join`, { qty }),
  leave: (id) => api.post(`/group-bookings/${id}/leave`),
  cancel: (id, reason) => api.post(`/group-bookings/${id}/cancel`, { reason }),
  memberCheckIn: (memberId) =>
    api.post(`/group-bookings/members/${memberId}/checkin`),
  memberNoShow: (memberId) =>
    api.post(`/group-bookings/members/${memberId}/noshow`),
};

export const groupStats = {
  overview: (from, to) =>
    api.get("/stats/group-bookings", { params: from ? { from, to } : {} }),
  adminList: (params) => api.get("/admin/group-bookings", { params }),
  adminDetail: (id) => api.get(`/admin/group-bookings/${id}`),
};

export { getUid, setUid };
export default api;
