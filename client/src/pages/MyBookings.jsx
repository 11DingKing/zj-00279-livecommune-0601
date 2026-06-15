import React, { useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import api, { groupBookings } from "../api.js";
import { useApp } from "../App.jsx";

const STATUS_MAP = {
  confirmed: ["badge-blue", "已确认"],
  checked_in: ["badge-green", "已到场"],
  cancelled: ["badge-gray", "已取消"],
  no_show: ["badge-red", "未到场/爽约"],
  promoted: ["badge-purple", "候补补位"],
};

const GROUP_STATUS_MAP = {
  collecting: ["badge-yellow", "招募中"],
  confirmed: ["badge-blue", "已成单"],
  cancelled: ["badge-gray", "已取消"],
  completed: ["badge-green", "已完成"],
};

export default function MyBookings() {
  const [bookings, setBookings] = useState([]);
  const [waitlist, setWaitlist] = useState([]);
  const [myGroups, setMyGroups] = useState([]);
  const [tab, setTab] = useState("active");
  const { showToast, fetchMe } = useApp();

  const fetchData = async () => {
    try {
      const [bRes, gRes] = await Promise.all([
        api.get("/bookings/mine"),
        groupBookings.mine(),
      ]);
      setBookings(bRes.data.bookings);
      setWaitlist(bRes.data.waitlist);
      setMyGroups(gRes.data);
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

  const leaveGroup = async (g) => {
    const isInitiator = g.role === "initiator";
    const msg = g.status === "collecting"
      ? isInitiator
        ? "作为发起人退出会解散整个拼场，确认吗？"
        : "确定要退出这个拼场吗？"
      : "拼场已成单，确定要取消整个拼场预约吗？（发起人取消会影响全部成员）";
    if (!confirm(msg)) return;
    try {
      if (g.status === "collecting") {
        await groupBookings.leave(g.id);
        showToast(isInitiator ? "拼场已解散" : "已退出拼场", "success", "✅");
      } else {
        await groupBookings.cancel(g.id);
        showToast("拼场预约已取消", "success", "✅");
      }
      fetchData();
      fetchMe();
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

  const groupsActive = useMemo(
    () => myGroups.filter((g) => g.status === "collecting"),
    [myGroups],
  );
  const groupsConfirmed = useMemo(
    () => myGroups.filter((g) => g.status === "confirmed"),
    [myGroups],
  );
  const groupsHistory = useMemo(
    () => myGroups.filter((g) => g.status !== "collecting" && g.status !== "confirmed"),
    [myGroups],
  );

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

  const GroupCard = ({ g }) => {
    const [sCls, sTxt] = GROUP_STATUS_MAP[g.status] || [
      "badge-gray",
      g.status,
    ];
    const roleBadge =
      g.role === "initiator" ? (
        <span className="badge badge-blue">👑 我是发起人</span>
      ) : g.role === "member_booked" ? (
        <span className="badge badge-green">🤝 已成单成员</span>
      ) : (
        <span className="badge badge-gray">🤝 加入中</span>
      );
    const isRange = g.booking_type === "range";
    const myMember = g.members.find(
      (m) => m.id === (g.members.find((x) => x.user_id === me?.user?.id)?.id),
    );
    return (
      <div className="group-card group-card-mine">
        <div className="group-card-head">
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 20 }}>{g.category_icon}</span>
            <b style={{ fontSize: 15 }}>{g.resource_name}</b>
            <span className={`badge ${sCls}`}>{sTxt}</span>
            {roleBadge}
          </div>
          <div style={{ fontSize: 12, color: "#6b7280" }}>
            创建 {g.created_at}
          </div>
        </div>

        <div className="group-progress-wrap" style={{ margin: "10px 0" }}>
          <div className="progress-bar" style={{ flex: 1 }}>
            <div
              style={{
                width: `${Math.min(100, g.progress)}%`,
                background:
                  g.status === "cancelled"
                    ? "#9ca3af"
                    : g.progress >= 100
                      ? "#10b981"
                      : g.progress >= 60
                        ? "#f59e0b"
                        : "#6366f1",
              }}
            />
          </div>
          <b style={{ marginLeft: 10, color: "#4f46e5" }}>
            {g.current_count} / {g.total_needed} 人
          </b>
        </div>

        <div className="sub" style={{ fontSize: 13 }}>
          {isRange ? (
            <div>
              📅 {g.start_date} ~ {g.end_date}
            </div>
          ) : (
            <div>
              📅{" "}
              {g.members[0]?.booking_id
                ? ""
                : ""}
              {g.id /* placeholder */}
            </div>
          )}
          {g.status === "collecting" && (
            <div style={{ color: "#b45309", marginTop: 2 }}>
              ⏰ 招募截止：{g.deadline}
              {g.remaining > 0 && ` · 还差 ${g.remaining} 人`}
            </div>
          )}
          {g.note && (
            <div
              style={{
                marginTop: 6,
                background: "#f9fafb",
                padding: "6px 8px",
                borderRadius: 6,
                color: "#374151",
              }}
            >
              💬 {g.note}
            </div>
          )}
        </div>

        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 12, color: "#6b7280", marginBottom: 4 }}>
            成员（{g.members.length}）：
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {g.members.map((m) => {
              const [msCls, msTxt] =
                {
                  joined: ["badge-gray", "加入中"],
                  confirmed: ["badge-blue", "已成单"],
                  checked_in: ["badge-green", "已到场"],
                  no_show: ["badge-red", "爽约"],
                }[m.status] || ["badge-gray", m.status];
              return (
                <span
                  key={m.id}
                  className={`badge ${msCls}`}
                  style={{ fontSize: 11 }}
                  title={msTxt}
                >
                  {m.is_initiator && "👑 "}
                  {m.name}
                  {m.qty > 1 ? ` ×${m.qty}` : ""}
                  {m.status === "no_show" && " ⚠️"}
                  {m.status === "checked_in" && " ✓"}
                </span>
              );
            })}
          </div>
        </div>

        {(g.status === "collecting" ||
          (g.status === "confirmed" && g.role === "initiator")) && (
          <div style={{ marginTop: 12, textAlign: "right" }}>
            <button
              className="btn btn-danger btn-sm"
              onClick={() => leaveGroup(g)}
            >
              {g.role === "initiator"
                ? g.status === "collecting"
                  ? "解散拼场"
                  : "取消拼场预约"
                : "退出拼场"}
            </button>
          </div>
        )}
      </div>
    );
  };

  const { me } = useApp();

  return (
    <div className="container" style={{ paddingTop: 28, paddingBottom: 60 }}>
      <h1 className="page-title">📋 我的预约</h1>
      <p className="page-subtitle">
        管理你的公寓、运动馆、食堂、书吧的全部预约与拼场记录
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
          className={`tab ${tab === "groupActive" ? "active" : ""}`}
          onClick={() => setTab("groupActive")}
        >
          拼场招募中 ({groupsActive.length})
        </div>
        <div
          className={`tab ${tab === "groupConfirmed" ? "active" : ""}`}
          onClick={() => setTab("groupConfirmed")}
        >
          拼场已成单 ({groupsConfirmed.length})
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
            ).length + groupsHistory.length
          }
          )
        </div>
      </div>

      {tab === "groupActive" && (
        <div>
          {groupsActive.length === 0 ? (
            <div
              className="empty"
              style={{ background: "#fff", borderRadius: 12 }}
            >
              <div className="icon">🫂</div>
              暂无正在招募的拼场，去资源详情页发起或加入一个吧～
            </div>
          ) : (
            <div className="group-list">
              {groupsActive.map((g) => (
                <GroupCard key={`g-${g.id}`} g={g} />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "groupConfirmed" && (
        <div>
          {groupsConfirmed.length === 0 ? (
            <div
              className="empty"
              style={{ background: "#fff", borderRadius: 12 }}
            >
              <div className="icon">✅</div>
              暂无已成单的拼场
            </div>
          ) : (
            <div className="group-list">
              {groupsConfirmed.map((g) => (
                <GroupCard key={`g-${g.id}`} g={g} />
              ))}
            </div>
          )}
        </div>
      )}

      {(tab === "active" || tab === "history" || tab === "wait") && (
        <>
          {filtered.length === 0 ? (
            <div
              className="empty"
              style={{ background: "#fff", borderRadius: 12 }}
            >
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
        </>
      )}

      {tab === "history" && groupsHistory.length > 0 && (
        <>
          <h3
            style={{
              margin: "28px 0 14px",
              fontSize: 15,
              color: "#374151",
              fontWeight: 600,
            }}
          >
            拼场历史
          </h3>
          <div className="group-list">
            {groupsHistory.map((g) => (
              <GroupCard key={`g-${g.id}`} g={g} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
