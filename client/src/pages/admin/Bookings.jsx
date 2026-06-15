import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import api, { groupBookings, groupStats } from "../../api.js";
import { useApp } from "../../App.jsx";

const STATUS_MAP = {
  confirmed: ["badge-blue", "已确认"],
  checked_in: ["badge-green", "已到场"],
  cancelled: ["badge-gray", "已取消"],
  no_show: ["badge-red", "爽约"],
};

const GROUP_STATUS_MAP = {
  collecting: ["badge-yellow", "招募中"],
  confirmed: ["badge-blue", "已成单"],
  completed: ["badge-green", "已完成"],
  cancelled: ["badge-gray", "已取消"],
};

export default function AdminBookings() {
  const [bookings, setBookings] = useState([]);
  const [resources, setResources] = useState([]);
  const [filterRes, setFilterRes] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");
  const [activeTab, setActiveTab] = useState("bookings");

  const [groupFilterRes, setGroupFilterRes] = useState("");
  const [groupFilterStatus, setGroupFilterStatus] = useState("");
  const [groupFilterFrom, setGroupFilterFrom] = useState("");
  const [groupFilterTo, setGroupFilterTo] = useState("");
  const [adminGroups, setAdminGroups] = useState([]);

  const [expandedGroup, setExpandedGroup] = useState(null);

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

  const fetchAdminGroups = async () => {
    try {
      const params = {};
      if (groupFilterRes) params.resource_id = groupFilterRes;
      if (groupFilterStatus) params.status = groupFilterStatus;
      if (groupFilterFrom) params.from = groupFilterFrom + " 00:00:00";
      if (groupFilterTo) params.to = groupFilterTo + " 23:59:59";
      const { data } = await groupStats.adminList(params);
      setAdminGroups(data);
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
  }, [filterRes, filterStatus, filterFrom, filterTo, activeTab]);
  useEffect(() => {
    if (activeTab === "groups") fetchAdminGroups();
  }, [activeTab, groupFilterRes, groupFilterStatus, groupFilterFrom, groupFilterTo]);

  const act = async (fn, id, okMsg) => {
    try {
      const r = await fn(id);
      showToast(
        r.data?.suspendedNow ? okMsg + "，已自动封禁该用户14天" : okMsg,
        "success",
        "✅",
      );
      fetchBookings();
      fetchAdminGroups();
      fetchUsers();
      if (expandedGroup) loadGroupDetail(expandedGroup.id);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const loadGroupDetail = async (gid) => {
    try {
      const { data } = await groupStats.adminDetail(gid);
      setExpandedGroup(data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  return (
    <div>
      <h1 className="page-title">📝 预约管理</h1>
      <p className="page-subtitle">
        全量预约记录查询 · 核销到场 · 标记爽约 · 拼场逐个成员处理
      </p>

      <div className="tabs" style={{ marginBottom: 20 }}>
        <div
          className={`tab ${activeTab === "bookings" ? "active" : ""}`}
          onClick={() => setActiveTab("bookings")}
        >
          📋 预约记录
        </div>
        <div
          className={`tab ${activeTab === "groups" ? "active" : ""}`}
          onClick={() => setActiveTab("groups")}
        >
          🤝 拼场列表（按局管理）
        </div>
      </div>

      {activeTab === "bookings" && (
        <>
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
                  <th>编号</th>
                  <th>资源</th>
                  <th>住户</th>
                  <th>房号</th>
                  <th>时段信息</th>
                  <th>人数</th>
                  <th>状态</th>
                  <th>创建</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => {
                  const [sCls, sTxt] =
                    STATUS_MAP[b.status] || ["badge-gray", b.status];
                  return (
                    <React.Fragment key={b.id}>
                      <tr style={b.is_group ? { background: "#f5f3ff" } : {}}>
                        <td>
                          #{b.id}
                          {b.is_group && (
                            <>
                              <br />
                              <span className="badge badge-purple">🤝 拼场</span>
                            </>
                          )}
                        </td>
                        <td>
                          {b.category_icon} <b>{b.resource_name}</b>
                          <div style={{ fontSize: 11, color: "#8b5cf6" }}>
                            {b.category_label}
                          </div>
                          {b.is_group && (
                            <div
                              style={{
                                fontSize: 10,
                                color: "#7c3aed",
                                marginTop: 4,
                              }}
                            >
                              👑 {b.initiator_name} 发起
                              <br />
                              🎯 拼场状态：{b.group_status}
                            </div>
                          )}
                        </td>
                        <td>
                          <b>{b.user_name}</b>
                          <div style={{ fontSize: 11, color: "#6b7280" }}>
                            {b.phone}
                          </div>
                          {b.is_group && b.group_member_is_initiator && (
                            <span
                              className="badge badge-blue"
                              style={{ marginTop: 4, fontSize: 10 }}
                            >
                              👑 发起人
                            </span>
                          )}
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
                          <div
                            style={{
                              display: "flex",
                              gap: 6,
                              flexWrap: "wrap",
                            }}
                          >
                            {b.is_group && (
                              <button
                                className="btn btn-sm btn-purple"
                                onClick={() => {
                                  setActiveTab("groups");
                                  setTimeout(() => {
                                    loadGroupDetail(b.group_id);
                                  }, 200);
                                }}
                              >
                                查看拼场
                              </button>
                            )}
                            {b.status === "confirmed" && (
                              <>
                                <button
                                  className="btn btn-sm btn-outline"
                                  onClick={() =>
                                    act(
                                      (id) =>
                                        api.post(`/bookings/${id}/checkin`),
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
                                      (id) =>
                                        api.post(`/bookings/${id}/noshow`),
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
                                      (id) =>
                                        api.post(`/bookings/${id}/cancel`),
                                      b.id,
                                      "已取消预约",
                                    )
                                  }
                                >
                                  取消
                                </button>
                              </>
                            )}
                            {b.status === "checked_in" ||
                            b.status === "no_show" ||
                            b.status === "cancelled" ? (
                              <span
                                style={{ color: "#9ca3af", fontSize: 12 }}
                              >
                                —
                              </span>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    </React.Fragment>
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
        </>
      )}

      {activeTab === "groups" && (
        <>
          <div className="chart-wrap">
            <div className="toolbar">
              <div style={{ minWidth: 240 }}>
                <label className="label">资源</label>
                <select
                  className="select"
                  value={groupFilterRes}
                  onChange={(e) => setGroupFilterRes(e.target.value)}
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
                  value={groupFilterStatus}
                  onChange={(e) => setGroupFilterStatus(e.target.value)}
                >
                  <option value="">全部</option>
                  {Object.entries(GROUP_STATUS_MAP).map(([k, [, v]]) => (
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
                  value={groupFilterFrom}
                  onChange={(e) => setGroupFilterFrom(e.target.value)}
                />
              </div>
              <div>
                <label className="label">结束日期</label>
                <input
                  type="date"
                  className="input"
                  value={groupFilterTo}
                  onChange={(e) => setGroupFilterTo(e.target.value)}
                />
              </div>
              <div style={{ alignSelf: "flex-end" }}>
                <button
                  className="btn btn-outline"
                  onClick={() => {
                    setGroupFilterRes("");
                    setGroupFilterStatus("");
                    setGroupFilterFrom("");
                    setGroupFilterTo("");
                  }}
                >
                  重置
                </button>
              </div>
            </div>
          </div>

          {expandedGroup && (
            <div
              className="card"
              style={{
                marginTop: 20,
                border: "2px solid #8b5cf6",
                background: "#faf5ff",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 12,
                }}
              >
                <div>
                  <h3 style={{ margin: 0, fontSize: 16 }}>
                    🤝 拼场详情 #{expandedGroup.id} ·{" "}
                    {expandedGroup.resource_name}
                  </h3>
                  <div style={{ fontSize: 12, color: "#6b7280", marginTop: 4 }}>
                    发起人：{expandedGroup.initiator_name}（
                    {expandedGroup.initiator_room_no || "无房号"}
                    ）· 目标{" "}
                    <b>
                      {expandedGroup.current_count}/
                      {expandedGroup.total_needed}
                    </b>{" "}
                    人
                  </div>
                </div>
                <span
                  className={`badge ${GROUP_STATUS_MAP[expandedGroup.status]?.[0] || "badge-gray"}`}
                >
                  {GROUP_STATUS_MAP[expandedGroup.status]?.[1] ||
                    expandedGroup.status}
                </span>
              </div>

              {expandedGroup.members.length > 0 && (
                <table className="data" style={{ marginTop: 10 }}>
                  <thead>
                    <tr>
                      <th>成员</th>
                      <th>角色</th>
                      <th>人数</th>
                      <th>加入</th>
                      <th>签到</th>
                      <th>状态</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expandedGroup.members.map((m) => {
                      const mStatusCls = {
                        joined: "badge-yellow",
                        confirmed: "badge-blue",
                        checked_in: "badge-green",
                        no_show: "badge-red",
                        cancelled: "badge-gray",
                      }[m.status];
                      return (
                        <tr key={m.id}>
                          <td>
                            <b>{m.name}</b>
                            <div style={{ fontSize: 11, color: "#6b7280" }}>
                              {m.phone}
                            </div>
                            <div style={{ fontSize: 10, color: "#8b5cf6" }}>
                              房号：{m.room_no || "-"}
                            </div>
                          </td>
                          <td>
                            {m.is_initiator ? (
                              <span className="badge badge-blue">👑 发起人</span>
                            ) : (
                              <span className="badge badge-gray">🤝 成员</span>
                            )}
                          </td>
                          <td>{m.qty}</td>
                          <td style={{ fontSize: 11 }}>{m.joined_at}</td>
                          <td style={{ fontSize: 11 }}>
                            {m.checked_in_at || "—"}
                          </td>
                          <td>
                            <span className={`badge ${mStatusCls}`}>
                              {m.status === "no_show"
                                ? "爽约"
                                : m.status === "checked_in"
                                  ? "已到场"
                                  : m.status === "confirmed"
                                    ? "已确认"
                                    : m.status === "joined"
                                      ? "已加入"
                                      : m.status === "cancelled"
                                        ? "已退"
                                        : m.status}
                            </span>
                          </td>
                          <td>
                            <div
                              style={{
                                display: "flex",
                                gap: 6,
                                flexWrap: "wrap",
                              }}
                            >
                              {(expandedGroup.status === "confirmed" ||
                                expandedGroup.status === "collecting") &&
                                (m.status === "joined" ||
                                  m.status === "confirmed") && (
                                  <>
                                    <button
                                      className="btn btn-sm btn-green"
                                      onClick={() =>
                                        act(
                                          (mid) =>
                                            groupBookings.memberCheckIn(mid),
                                          m.id,
                                          `${m.name} 已签到`,
                                        )
                                      }
                                    >
                                      ✓ 签到
                                    </button>
                                    <button
                                      className="btn btn-sm btn-danger"
                                      onClick={() =>
                                        confirm(
                                          `确认标记【${m.name}】爽约？\n- 扣信用分\n- 若累计3次自动封禁14天\n（发起人不连带，仅记该成员个人信用）`,
                                        ) &&
                                        act(
                                          (mid) =>
                                            groupBookings.memberNoShow(mid),
                                          m.id,
                                          `${m.name} 已标记爽约`,
                                        )
                                      }
                                    >
                                      × 爽约
                                    </button>
                                  </>
                                )}
                              {m.status === "checked_in" ||
                              m.status === "no_show" ? (
                                <span
                                  style={{ color: "#9ca3af", fontSize: 12 }}
                                >
                                  已结算
                                </span>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              <div
                style={{
                  marginTop: 14,
                  textAlign: "right",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 12, color: "#6b7280" }}>
                  {expandedGroup.note && (
                    <span>💬 备注：{expandedGroup.note}</span>
                  )}
                </div>
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => setExpandedGroup(null)}
                >
                  收起详情
                </button>
              </div>
            </div>
          )}

          <div
            className="chart-wrap"
            style={{ marginTop: 20, padding: 0, overflow: "hidden" }}
          >
            <table className="data">
              <thead>
                <tr>
                  <th>拼场ID</th>
                  <th>场馆</th>
                  <th>发起人</th>
                  <th>目标/实际</th>
                  <th>状态</th>
                  <th>招募截止</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {adminGroups.map((g) => {
                  const [sCls, sTxt] =
                    GROUP_STATUS_MAP[g.status] || [
                      "badge-gray",
                      g.status,
                    ];
                  return (
                    <tr key={g.id}>
                      <td>#{g.id}</td>
                      <td>
                        {g.category_icon} <b>{g.resource_name}</b>
                        <div style={{ fontSize: 11, color: "#8b5cf6" }}>
                          {g.category_label}
                        </div>
                      </td>
                      <td>
                        <b>{g.initiator_name}</b>
                        <div style={{ fontSize: 11, color: "#6b7280" }}>
                          {g.initiator_phone}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center" }}>
                          <div
                            style={{
                              width: 60,
                              height: 6,
                              borderRadius: 3,
                              background: "#e5e7eb",
                              marginRight: 8,
                              overflow: "hidden",
                            }}
                          >
                            <div
                              style={{
                                width: `${Math.min(100, (g.current_count / Math.max(g.total_needed, 1)) * 100)}%`,
                                height: "100%",
                                background:
                                  g.current_count >= g.total_needed
                                    ? "#10b981"
                                    : "#6366f1",
                              }}
                            />
                          </div>
                          <b>
                            {g.current_count}/{g.total_needed}
                          </b>
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${sCls}`}>{sTxt}</span>
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {g.deadline}
                        <div style={{ fontSize: 10, color: "#6b7280" }}>
                          发起 {g.created_at}
                        </div>
                      </td>
                      <td>
                        <div
                          style={{
                            display: "flex",
                            gap: 6,
                            flexWrap: "wrap",
                          }}
                        >
                          <button
                            className="btn btn-sm btn-purple"
                            onClick={() => loadGroupDetail(g.id)}
                          >
                            查看成员
                          </button>
                          {(g.status === "collecting" ||
                            g.status === "confirmed") && (
                            <button
                              className="btn btn-sm btn-danger"
                              onClick={() =>
                                confirm(
                                  `确认取消拼场 #${g.id}？\n- 已成单：全员释放时段资源，不扣信用\n- 招募中：直接解散`,
                                ) &&
                                act(
                                  (gid) =>
                                    groupBookings.cancel(gid, "管理员取消"),
                                  g.id,
                                  "拼场已取消",
                                )
                              }
                            >
                              取消
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {adminGroups.length === 0 && (
              <div className="empty" style={{ background: "#fff" }}>
                <div className="icon">📭</div>暂无拼场数据
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
