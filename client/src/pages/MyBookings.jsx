import React, { useEffect, useMemo, useState } from "react";
import api from "../api.js";
import { useApp } from "../App.jsx";

const STATUS_MAP = {
  confirmed: ["badge-blue", "已确认"],
  checked_in: ["badge-green", "已到场"],
  cancelled: ["badge-gray", "已取消"],
  no_show: ["badge-red", "未到场/爽约"],
  promoted: ["badge-purple", "候补补位"],
};

export default function MyBookings() {
  const [bookings, setBookings] = useState([]);
  const [waitlist, setWaitlist] = useState([]);
  const [tab, setTab] = useState("active");
  const { showToast, fetchMe } = useApp();

  const fetchData = async () => {
    try {
      const { data } = await api.get("/bookings/mine");
      setBookings(data.bookings);
      setWaitlist(data.waitlist);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const cancelBooking = async (id) => {
    if (!confirm("确定要取消这条预约吗？")) return;
    try {
      await api.post(`/bookings/${id}/cancel`);
      showToast("已取消", "success", "✅");
      fetchData();
      fetchMe();
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const cancelWait = async (id) => {
    if (!confirm("确定要退出候补队列吗？")) return;
    try {
      await api.post(`/waitlist/${id}/cancel`);
      showToast("已退出候补", "success", "✅");
      fetchData();
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const filtered = useMemo(() => {
    if (tab === "active")
      return bookings.filter(
        (b) => b.status === "confirmed" || b.status === "checked_in",
      );
    if (tab === "history")
      return bookings.filter(
        (b) => b.status !== "confirmed" && b.status !== "checked_in",
      );
    if (tab === "wait") return waitlist;
    return bookings;
  }, [bookings, waitlist, tab]);

  const BookingRow = ({ b, isWait }) => {
    const [sCls, sTxt] = STATUS_MAP[b.status] || ["badge-gray", b.status];
    const isRange = b.booking_type === "range" || b.category === "apartment";
    return (
      <div className="booking-item">
        <div className="booking-ic">{b.category_icon}</div>
        <div className="booking-info">
          <h4>
            {b.resource_name}
            <span style={{ marginLeft: 8 }}>
              {isWait ? (
                <span className="badge badge-yellow">候补 #{b.position}</span>
              ) : (
                <span className={`badge ${sCls}`}>{sTxt}</span>
              )}
            </span>
          </h4>
          <div className="sub">
            <div>
              {isRange
                ? `📅 入住 ${b.start_date} ~ 退房 ${b.end_date} · ${b.qty}套`
                : b.slot_date
                  ? `📅 ${b.slot_date}  ${b.start_time}-${b.end_time} · ${b.qty}人`
                  : `📅 ${b.qty} 单位`}
            </div>
            <div style={{ marginTop: 4 }}>🕒 提交于 {b.created_at}</div>
            {b.status === "no_show" && (
              <div style={{ marginTop: 4, color: "#ef4444" }}>
                ⚠️ 本次爽约已计入信用记录
              </div>
            )}
          </div>
        </div>
        <div className="booking-actions">
          {isWait ? (
            <button
              className="btn btn-outline btn-sm"
              onClick={() => cancelWait(b.id)}
            >
              退出候补
            </button>
          ) : (
            b.status === "confirmed" && (
              <button
                className="btn btn-danger btn-sm"
                onClick={() => cancelBooking(b.id)}
              >
                取消预约
              </button>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="container" style={{ paddingTop: 28, paddingBottom: 60 }}>
      <h1 className="page-title">📋 我的预约</h1>
      <p className="page-subtitle">
        管理你的公寓、运动馆、食堂、书吧的全部预约记录
      </p>

      <div className="tabs">
        <div
          className={`tab ${tab === "active" ? "active" : ""}`}
          onClick={() => setTab("active")}
        >
          当前预约 (
          {
            bookings.filter(
              (b) => b.status === "confirmed" || b.status === "checked_in",
            ).length
          }
          )
        </div>
        <div
          className={`tab ${tab === "wait" ? "active" : ""}`}
          onClick={() => setTab("wait")}
        >
          候补队列 ({waitlist.length})
        </div>
        <div
          className={`tab ${tab === "history" ? "active" : ""}`}
          onClick={() => setTab("history")}
        >
          历史记录 (
          {
            bookings.filter(
              (b) => b.status !== "confirmed" && b.status !== "checked_in",
            ).length
          }
          )
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty" style={{ background: "#fff", borderRadius: 12 }}>
          <div className="icon">{tab === "wait" ? "⌛" : "📭"}</div>
          {tab === "active" && "暂无当前预约，去首页看看吧"}
          {tab === "wait" && "暂无候补记录"}
          {tab === "history" && "暂无历史记录"}
        </div>
      ) : (
        <div className="booking-list">
          {filtered.map((b) => (
            <BookingRow
              key={`${b.id}-${!!b.isWait}`}
              b={b}
              isWait={tab === "wait"}
            />
          ))}
        </div>
      )}
    </div>
  );
}
