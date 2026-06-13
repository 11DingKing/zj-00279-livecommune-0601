import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import api from "../../api.js";
import { useApp } from "../../App.jsx";

const STATUS_MAP = {
  confirmed: ["badge-blue", "已确认"],
  checked_in: ["badge-green", "已到场"],
  cancelled: ["badge-gray", "已取消"],
  no_show: ["badge-red", "爽约"],
};

export default function AdminBookings() {
  const [bookings, setBookings] = useState([]);
  const [resources, setResources] = useState([]);
  const [filterRes, setFilterRes] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");
  const { showToast, fetchUsers } = useApp();

  const fetchBookings = async () => {
    try {
      const params = {};
      if (filterRes) params.resource_id = filterRes;
      if (filterStatus) params.status = filterStatus;
      if (filterFrom) params.from = filterFrom + " 00:00:00";
      if (filterTo) params.to = filterTo + " 23:59:59";
      const { data } = await api.get("/bookings", { params });
      setBookings(data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const fetchRes = async () => {
    try {
      const { data } = await api.get("/resources");
      setResources(data);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchRes();
  }, []);
  useEffect(() => {
    fetchBookings();
  }, [filterRes, filterStatus, filterFrom, filterTo]);

  const act = async (fn, id, okMsg) => {
    try {
      const r = await fn(id);
      showToast(
        r.data?.suspendedNow ? okMsg + "，已自动封禁该用户14天" : okMsg,
        "success",
        "✅",
      );
      fetchBookings();
      fetchUsers();
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  return (
    <div>
      <h1 className="page-title">📝 预约管理</h1>
      <p className="page-subtitle">
        全量预约记录查询 · 核销到场 · 标记爽约 · 取消预约
      </p>

      <div className="chart-wrap">
        <div className="toolbar">
          <div style={{ minWidth: 240 }}>
            <label className="label">资源</label>
            <select
              className="select"
              value={filterRes}
              onChange={(e) => setFilterRes(e.target.value)}
            >
              <option value="">全部</option>
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.category_icon} {r.name}
                </option>
              ))}
            </select>
          </div>
          <div style={{ minWidth: 160 }}>
            <label className="label">状态</label>
            <select
              className="select"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="">全部</option>
              {Object.entries(STATUS_MAP).map(([k, [, v]]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">起始日期</label>
            <input
              type="date"
              className="input"
              value={filterFrom}
              onChange={(e) => setFilterFrom(e.target.value)}
            />
          </div>
          <div>
            <label className="label">结束日期</label>
            <input
              type="date"
              className="input"
              value={filterTo}
              onChange={(e) => setFilterTo(e.target.value)}
            />
          </div>
          <div style={{ alignSelf: "flex-end" }}>
            <button
              className="btn btn-outline"
              onClick={() => {
                setFilterRes("");
                setFilterStatus("");
                setFilterFrom("");
                setFilterTo("");
              }}
            >
              重置
            </button>
          </div>
        </div>
      </div>

      <div
        className="chart-wrap"
        style={{ marginTop: 20, padding: 0, overflow: "hidden" }}
      >
        <table className="data">
          <thead>
            <tr>
              <th>预约编号</th>
              <th>资源</th>
              <th>住户</th>
              <th>房号</th>
              <th>时段信息</th>
              <th>人数</th>
              <th>状态</th>
              <th>创建时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => {
              const [sCls, sTxt] = STATUS_MAP[b.status] || [
                "badge-gray",
                b.status,
              ];
              return (
                <tr key={b.id}>
                  <td>#{b.id}</td>
                  <td>
                    {b.category_icon} <b>{b.resource_name}</b>
                    <div style={{ fontSize: 11, color: "#8b5cf6" }}>
                      {b.category_label}
                    </div>
                  </td>
                  <td>
                    <b>{b.user_name}</b>
                    <div style={{ fontSize: 11, color: "#6b7280" }}>
                      {b.phone}
                    </div>
                  </td>
                  <td>{b.room_no || "-"}</td>
                  <td style={{ fontSize: 12 }}>
                    {b.booking_type === "range" ||
                    b.category === "apartment" ? (
                      <div>
                        🏠 <b>{b.start_date}</b>
                        <br />→ {b.end_date}
                      </div>
                    ) : b.slot_date ? (
                      <div>
                        📅 <b>{b.slot_date}</b>
                        <br />⏰ {b.start_time} - {b.end_time}
                      </div>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td>{b.qty}</td>
                  <td>
                    <span className={`badge ${sCls}`}>{sTxt}</span>
                  </td>
                  <td style={{ fontSize: 12 }}>{b.created_at}</td>
                  <td>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {b.status === "confirmed" && (
                        <>
                          <button
                            className="btn btn-sm btn-outline"
                            onClick={() =>
                              act(
                                (id) => api.post(`/bookings/${id}/checkin`),
                                b.id,
                                "已核销入场",
                              )
                            }
                          >
                            ✓ 到场
                          </button>
                          <button
                            className="btn btn-sm btn-danger"
                            onClick={() =>
                              confirm(
                                "确认标记该用户爽约？将计入信用并可能触发封禁",
                              ) &&
                              act(
                                (id) => api.post(`/bookings/${id}/noshow`),
                                b.id,
                                "已标记爽约",
                              )
                            }
                          >
                            × 爽约
                          </button>
                          <button
                            className="btn btn-sm btn-outline"
                            onClick={() =>
                              confirm("确认取消该预约？") &&
                              act(
                                (id) => api.post(`/bookings/${id}/cancel`),
                                b.id,
                                "已取消预约",
                              )
                            }
                          >
                            取消
                          </button>
                        </>
                      )}
                      {(b.status === "checked_in" ||
                        b.status === "no_show" ||
                        b.status === "cancelled") && (
                        <span style={{ color: "#9ca3af", fontSize: 12 }}>
                          —
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {bookings.length === 0 && (
          <div className="empty" style={{ background: "#fff" }}>
            <div className="icon">📭</div>暂无符合条件的预约
          </div>
        )}
      </div>
    </div>
  );
}
