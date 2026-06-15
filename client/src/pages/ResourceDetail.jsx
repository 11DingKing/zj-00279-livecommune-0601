import React, { useEffect, useMemo, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import api, { groupBookings } from "../api.js";
import { useApp } from "../App.jsx";

const GROUP_STATUS_MAP = {
  collecting: ["badge-yellow", "招募中"],
  confirmed: ["badge-blue", "已成单"],
  cancelled: ["badge-gray", "已取消"],
  completed: ["badge-green", "已完成"],
};

export default function ResourceDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { me, showToast, fetchMe } = useApp();

  const [resource, setResource] = useState(null);
  const [date, setDate] = useState(dayjs().format("YYYY-MM-DD"));
  const [slots, setSlots] = useState([]);
  const [rangeInfo, setRangeInfo] = useState(null);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(false);

  const [mode, setMode] = useState("normal");
  const [groupSubMode, setGroupSubMode] = useState("create");
  const [activeGroups, setActiveGroups] = useState([]);
  const [createTotalNeeded, setCreateTotalNeeded] = useState(2);
  const [createDeadline, setCreateDeadline] = useState(
    dayjs().add(6, "hour").format("YYYY-MM-DDTHH:mm"),
  );
  const [createNote, setCreateNote] = useState("");

  const fetchResource = async () => {
    try {
      const { data } = await api.get(`/resources/${id}`);
      setResource(data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const fetchSlots = async () => {
    try {
      const { data } = await api.get(`/resources/${id}/slots`, {
        params: { date, from: rangeStart || date, to: rangeEnd || undefined },
      });
      if (data.bookingType === "slot") setSlots(data.slots);
      else {
        setRangeInfo(data);
        if (!rangeStart)
          setRangeStart(dayjs().add(1, "day").format("YYYY-MM-DD"));
        if (!rangeEnd) setRangeEnd(dayjs().add(31, "day").format("YYYY-MM-DD"));
      }
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const fetchActiveGroups = async () => {
    if (!resource) return;
    try {
      const slotId =
        resource.category === "apartment" ? undefined : selectedSlot?.id;
      if (resource.category !== "apartment" && !slotId) {
        setActiveGroups([]);
        return;
      }
      const { data } = await groupBookings.active(Number(id), slotId);
      setActiveGroups(data);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchResource();
  }, [id]);

  useEffect(() => {
    if (resource) fetchSlots();
  }, [resource, date, rangeStart, rangeEnd]);

  useEffect(() => {
    if (mode === "group") fetchActiveGroups();
  }, [mode, resource, selectedSlot, rangeStart, rangeEnd]);

  const canBookRange = useMemo(() => {
    if (!resource || !rangeInfo || !rangeStart || !rangeEnd)
      return { ok: false, msg: "请选择起止日期" };
    if (dayjs(rangeEnd).diff(dayjs(rangeStart), "day") < 1)
      return { ok: false, msg: "租期至少1天" };
    if (dayjs(rangeStart).isBefore(dayjs(), "day"))
      return { ok: false, msg: "起始日期不能早于今天" };
    for (const o of rangeInfo.occupied) {
      if (!(rangeEnd < o.start_date || rangeStart > o.end_date))
        return {
          ok: false,
          msg: "该时段部分日期已被占用，可选择候补",
          overlap: true,
        };
    }
    return { ok: true };
  }, [resource, rangeInfo, rangeStart, rangeEnd]);

  const submit = async (wait = false) => {
    if (!resource) return;
    if (me?.suspended) return showToast("账号已被限制预约", "error", "🚫");
    setLoading(true);
    try {
      const payload = {
        resource_id: resource.id,
        booking_type: resource.category === "apartment" ? "range" : "slot",
        qty,
        to_waitlist: wait,
      };
      if (resource.category === "apartment") {
        payload.start_date = rangeStart;
        payload.end_date = rangeEnd;
      } else {
        if (!selectedSlot) return showToast("请选择时段", "error", "⏰");
        payload.slot_id = selectedSlot.id;
      }
      const { data } = await api.post("/bookings", payload);
      if (data.waitlist) {
        showToast(
          `已加入候补，当前排位第 ${data.position} 位`,
          "success",
          "🗒️",
        );
      } else {
        showToast("预约成功 🎉", "success", "✅");
      }
      fetchMe();
      fetchSlots();
      setTimeout(() => navigate("/mine"), 900);
    } catch (e) {
      showToast(e.message, "error", "❌");
    } finally {
      setLoading(false);
    }
  };

  const createGroup = async () => {
    if (!resource) return;
    if (me?.suspended) return showToast("账号已被限制预约", "error", "🚫");
    setLoading(true);
    try {
      const payload = {
        resource_id: resource.id,
        total_needed: Number(createTotalNeeded),
        deadline: dayjs(createDeadline).format("YYYY-MM-DD HH:mm:ss"),
        note: createNote || undefined,
        qty: Math.max(1, Number(qty) || 1),
      };
      if (resource.category === "apartment") {
        payload.start_date = rangeStart;
        payload.end_date = rangeEnd;
        if (!canBookRange.ok && !canBookRange.overlap)
          return showToast(canBookRange.msg, "error", "⚠️");
      } else {
        if (!selectedSlot) return showToast("请选择时段", "error", "⏰");
        payload.slot_id = selectedSlot.id;
      }
      const { data } = await groupBookings.create(payload);
      showToast(
        `拼场已发起！已通知邻居们来凑人啦～当前进度 ${data.group.current_count}/${data.group.total_needed}`,
        "success",
        "🤝",
      );
      fetchMe();
      fetchActiveGroups();
      setTimeout(() => navigate("/mine"), 900);
    } catch (e) {
      showToast(e.message, "error", "❌");
    } finally {
      setLoading(false);
    }
  };

  const joinGroup = async (gid) => {
    if (me?.suspended) return showToast("账号已被限制预约", "error", "🚫");
    setLoading(true);
    try {
      const { data } = await groupBookings.join(gid, Math.max(1, Number(qty) || 1));
      if (data.confirmed) {
        showToast("加入成功！拼场人数已凑齐，自动成单 🎉", "success", "✅");
      } else {
        showToast(
          `加入成功！当前进度 ${data.group.current_count}/${data.group.total_needed}`,
          "success",
          "🤝",
        );
      }
      fetchMe();
      fetchActiveGroups();
      fetchSlots();
      setTimeout(() => navigate("/mine"), 900);
    } catch (e) {
      showToast(e.message, "error", "❌");
    } finally {
      setLoading(false);
    }
  };

  const statusText = (s) =>
    ({
      available: ["badge-green", "可预约"],
      full: ["badge-yellow", "已满"],
      maintenance: ["badge-red", "维护中"],
    })[s] || ["badge-gray", s];

  if (!resource)
    return (
      <div className="container" style={{ paddingTop: 40 }}>
        加载中...
      </div>
    );
  const [sbCls, sbTxt] = statusText(resource.status);
  const isApartment = resource.category === "apartment";
  const supportsGroup = !isApartment;

  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 60 }}>
      <Link to="/" className="back-link">
        ← 返回资源列表
      </Link>

      <section className="detail-head">
        <div className="detail-icon">{resource.category_icon}</div>
        <div>
          <h1>{resource.name}</h1>
          <p style={{ margin: "4px 0 0", color: "#4b5563", fontSize: 14 }}>
            {resource.description}
          </p>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <span className={`badge ${sbCls}`}>{sbTxt}</span>
            <span className="badge badge-purple">
              {resource.category_label}
            </span>
          </div>
          <div className="meta-row">
            <span>
              <b>⏰ 开放时间</b>
              {resource.open_time} - {resource.close_time}
            </span>
            <span>
              <b>👥 容量上限</b>
              {resource.capacity}
            </span>
            {resource.slot_minutes && !isApartment && (
              <span>
                <b>⌛ 时段单位</b>
                {resource.slot_minutes} 分钟
              </span>
            )}
            {resource.meta?.price && (
              <span>
                <b>💰 月租</b>¥{resource.meta.price}
              </span>
            )}
            {resource.meta?.area && (
              <span>
                <b>📐 面积</b>
                {resource.meta.area} ㎡
              </span>
            )}
          </div>
        </div>
      </section>

      {me?.suspended && (
        <div className="alert alert-danger">
          🚫{" "}
          <div>
            <b>账号已被限制预约</b>
            <div style={{ marginTop: 4 }}>
              原因：{me.suspended.reason}（{me.suspended.start_date} ~{" "}
              {me.suspended.end_date}）
            </div>
          </div>
        </div>
      )}

      {supportsGroup && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ margin: "0 0 12px", fontSize: 15 }}>
            🏀 预约方式
          </h3>
          <div className="mode-switch">
            <div
              className={`mode-chip ${mode === "normal" ? "active" : ""}`}
              onClick={() => setMode("normal")}
            >
              🎫 直接预约（一个人）
            </div>
            <div
              className={`mode-chip ${mode === "group" ? "active" : ""}`}
              onClick={() => setMode("group")}
            >
              🤝 发起/加入拼场（凑人更划算）
            </div>
          </div>
          {mode === "group" && (
            <div className="mode-switch" style={{ marginTop: 10 }}>
              <div
                className={`sub-chip ${groupSubMode === "create" ? "active" : ""}`}
                onClick={() => setGroupSubMode("create")}
              >
                ➕ 发起新拼场
              </div>
              <div
                className={`sub-chip ${groupSubMode === "join" ? "active" : ""}`}
                onClick={() => setGroupSubMode("join")}
              >
                👥 加入已有拼场（{activeGroups.length}）
              </div>
            </div>
          )}
        </div>
      )}

      {isApartment ? (
        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>🏠 公寓租期选择</h3>
          <div className="form-grid">
            <div>
              <label className="label">起始日期（入住）</label>
              <input
                type="date"
                className="input"
                value={rangeStart}
                min={dayjs().format("YYYY-MM-DD")}
                onChange={(e) => setRangeStart(e.target.value)}
              />
            </div>
            <div>
              <label className="label">结束日期（退房）</label>
              <input
                type="date"
                className="input"
                value={rangeEnd}
                min={rangeStart || dayjs().format("YYYY-MM-DD")}
                onChange={(e) => setRangeEnd(e.target.value)}
              />
            </div>
          </div>
          <div style={{ marginTop: 16, fontSize: 13, color: "#6b7280" }}>
            {rangeInfo?.occupied?.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <b>已被占用的区间：</b>
                {rangeInfo.occupied.map((o, i) => (
                  <span
                    key={i}
                    className="badge badge-red"
                    style={{ marginLeft: 8 }}
                  >
                    {o.start_date} ~ {o.end_date}
                  </span>
                ))}
              </div>
            )}
            {rangeStart && rangeEnd && (
              <div>
                共{" "}
                <b style={{ color: "#4f46e5" }}>
                  {Math.max(0, dayjs(rangeEnd).diff(dayjs(rangeStart), "day"))}
                </b>{" "}
                天
              </div>
            )}
          </div>
          <div style={{ marginTop: 18, display: "flex", gap: 10 }}>
            <button
              className="btn btn-primary"
              disabled={loading || me?.suspended || !canBookRange.ok}
              onClick={() => submit(false)}
            >
              {loading
                ? "提交中..."
                : canBookRange.overlap
                  ? "时段已占用"
                  : "确认预订"}
            </button>
            {canBookRange.overlap && (
              <button
                className="btn btn-outline"
                disabled={loading || me?.suspended}
                onClick={() => submit(true)}
              >
                加入候补队列
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="date-picker-row">
            <div>
              <label className="label">预约日期</label>
              <input
                type="date"
                className="input"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setSelectedSlot(null);
                }}
              />
            </div>
            <div style={{ minWidth: 140 }}>
              <label className="label">
                {mode === "group" && groupSubMode === "create"
                  ? "自己占几个名额"
                  : "预约人数 / 数量"}
              </label>
              <input
                type="number"
                min={1}
                max={resource.capacity}
                className="input"
                value={qty}
                onChange={(e) =>
                  setQty(Math.max(1, Number(e.target.value) || 1))
                }
              />
            </div>
          </div>

          <h4 style={{ margin: "12px 0 8px", fontSize: 14, color: "#374151" }}>
            可选时段
          </h4>
          <div className="slot-grid">
            {slots.map((s) => {
              const remaining = s.capacity - s.booked;
              const full =
                s.status === "maintenance" ? false : remaining < qty;
              let cls = "slot-cell avail";
              if (s.status === "maintenance") cls = "slot-cell maintenance";
              else if (full) cls = "slot-cell full";
              else if (selectedSlot?.id === s.id) cls = "slot-cell selected";
              return (
                <div
                  key={s.id}
                  className={cls}
                  onClick={() => {
                    if (s.status === "maintenance" || full) return;
                    setSelectedSlot(selectedSlot?.id === s.id ? null : s);
                  }}
                >
                  <div className="time">
                    {s.start_time} - {s.end_time}
                  </div>
                  <div className="count">
                    {s.status === "maintenance"
                      ? "🛠 维护"
                      : `余 ${remaining}/${s.capacity}`}
                  </div>
                  <div className="bar">
                    <div style={{ width: `${s.rate || 0}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          {slots.length === 0 && (
            <div className="empty" style={{ padding: 30 }}>
              <div className="icon">📭</div>该日期暂无开放时段
            </div>
          )}

          {mode === "group" && groupSubMode === "create" && selectedSlot && (
            <div
              className="group-create-box"
              style={{
                marginTop: 20,
                padding: 16,
                background: "#fafbff",
                border: "1px solid #e0e7ff",
                borderRadius: 12,
              }}
            >
              <h4 style={{ margin: "0 0 12px", fontSize: 14, color: "#4338ca" }}>
                ➕ 发起拼场
              </h4>
              <div className="form-grid">
                <div>
                  <label className="label">总共需要凑几个人</label>
                  <input
                    type="number"
                    min={2}
                    max={resource.capacity}
                    className="input"
                    value={createTotalNeeded}
                    onChange={(e) =>
                      setCreateTotalNeeded(
                        Math.max(2, Number(e.target.value) || 2),
                      )
                    }
                  />
                </div>
                <div>
                  <label className="label">招募截止时间</label>
                  <input
                    type="datetime-local"
                    className="input"
                    value={createDeadline}
                    min={dayjs().format("YYYY-MM-DDTHH:mm")}
                    onChange={(e) => setCreateDeadline(e.target.value)}
                  />
                </div>
                <div className="full">
                  <label className="label">拼场说明（选填）</label>
                  <textarea
                    className="input textarea"
                    placeholder="例如：打羽毛球3v3，水平中等，欢迎来战～"
                    value={createNote}
                    onChange={(e) => setCreateNote(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {mode === "group" && groupSubMode === "join" && selectedSlot && (
            <div style={{ marginTop: 20 }}>
              <h4
                style={{
                  margin: "0 0 12px",
                  fontSize: 14,
                  color: "#374151",
                }}
              >
                🤝 该时段正在招募的拼场
              </h4>
              {activeGroups.length === 0 ? (
                <div
                  className="empty"
                  style={{
                    background: "#fff",
                    borderRadius: 12,
                    border: "1px dashed #d1d5db",
                    padding: 30,
                  }}
                >
                  <div className="icon">🕊️</div>
                  暂无拼场 · 切到「发起新拼场」自己做发起人吧～
                </div>
              ) : (
                <div className="group-list">
                  {activeGroups.map((g) => {
                    const [gsCls, gsTxt] = GROUP_STATUS_MAP[g.status] || [
                      "badge-gray",
                      g.status,
                    ];
                    const initiator = g.members.find((m) => m.is_initiator);
                    return (
                      <div key={g.id} className="group-card">
                        <div className="group-card-head">
                          <div>
                            <span className={`badge ${gsCls}`}>{gsTxt}</span>
                            <span
                              className="badge badge-blue"
                              style={{ marginLeft: 6 }}
                            >
                              发起人：{initiator?.name || "?"}
                              {initiator?.room_no ? ` (${initiator.room_no})` : ""}
                            </span>
                          </div>
                          <div style={{ fontSize: 13, color: "#6b7280" }}>
                            截止：{g.deadline}
                          </div>
                        </div>
                        <div className="group-progress-wrap">
                          <div className="progress-bar" style={{ flex: 1 }}>
                            <div
                              style={{
                                width: `${Math.min(100, g.progress)}%`,
                                background:
                                  g.progress >= 100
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
                        <div
                          style={{
                            fontSize: 12,
                            color: "#6b7280",
                            marginTop: 8,
                          }}
                        >
                          还缺 <b style={{ color: "#ef4444" }}>{g.remaining}</b>{" "}
                          人凑齐
                        </div>
                        {g.note && (
                          <div
                            style={{
                              marginTop: 8,
                              fontSize: 13,
                              color: "#374151",
                              background: "#f9fafb",
                              padding: "8px 10px",
                              borderRadius: 8,
                            }}
                          >
                            💬 {g.note}
                          </div>
                        )}
                        <div style={{ marginTop: 10 }}>
                          <div style={{ fontSize: 12, color: "#6b7280", marginBottom: 4 }}>
                            已加入成员：
                          </div>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {g.members.map((m) => (
                              <span
                                key={m.id}
                                className={`badge ${m.is_initiator ? "badge-blue" : "badge-gray"}`}
                                style={{ fontSize: 11 }}
                              >
                                {m.is_initiator && "👑 "}
                                {m.name}
                                {m.qty > 1 ? ` ×${m.qty}` : ""}
                              </span>
                            ))}
                          </div>
                        </div>
                        <div style={{ marginTop: 12, textAlign: "right" }}>
                          <button
                            className="btn btn-primary btn-sm"
                            disabled={loading || me?.suspended}
                            onClick={() => joinGroup(g.id)}
                          >
                            {loading ? "提交中..." : `我要加入（占 ${qty} 个名额）`}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div
            style={{
              marginTop: 20,
              display: "flex",
              gap: 10,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            {mode === "normal" && (
              <>
                <button
                  className="btn btn-primary"
                  disabled={
                    loading ||
                    me?.suspended ||
                    !selectedSlot ||
                    resource.status === "maintenance"
                  }
                  onClick={() => submit(false)}
                >
                  {loading ? "提交中..." : "确认预约"}
                </button>
                <button
                  className="btn btn-outline"
                  disabled={loading || me?.suspended || !selectedSlot}
                  onClick={() => submit(true)}
                >
                  已满？加入候补
                </button>
              </>
            )}
            {mode === "group" && groupSubMode === "create" && (
              <button
                className="btn btn-primary"
                disabled={
                  loading ||
                  me?.suspended ||
                  !selectedSlot ||
                  resource.status === "maintenance"
                }
                onClick={createGroup}
              >
                {loading ? "提交中..." : `发起拼场（我占 ${qty} / 共 ${createTotalNeeded} 人）`}
              </button>
            )}
            {selectedSlot && (
              <div
                style={{ marginLeft: "auto", fontSize: 13, color: "#6b7280" }}
              >
                已选{" "}
                <b style={{ color: "#4f46e5" }}>
                  {selectedSlot.start_time} - {selectedSlot.end_time}
                </b>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
