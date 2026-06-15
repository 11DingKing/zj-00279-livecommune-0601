import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import api from "../../api.js";
import { useApp } from "../../App.jsx";

export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [userLogs, setUserLogs] = useState({});
  const [userCredit, setUserCredit] = useState({});
  const [viewLogsOf, setViewLogsOf] = useState(null);
  const [suspendModal, setSuspendModal] = useState(null);
  const [suspendDays, setSuspendDays] = useState(7);
  const [suspendReason, setSuspendReason] = useState("");
  const [adjustModal, setAdjustModal] = useState(null);
  const [adjustPoints, setAdjustPoints] = useState(0);
  const [adjustReason, setAdjustReason] = useState("");
  const { showToast, fetchUsers, fetchMe } = useApp();

  const fetch = async () => {
    try {
      const { data } = await api.get("/users");
      setUsers(data.filter((u) => !u.is_admin));
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  useEffect(() => {
    fetch();
  }, []);

  const openSuspend = (u) => {
    setSuspendModal(u);
    setSuspendDays(7);
    setSuspendReason(u.no_show_30 >= 3 ? "30天内爽约累计达3次" : "");
  };

  const doSuspend = async () => {
    try {
      await api.post(`/users/${suspendModal.id}/suspend`, {
        days: suspendDays,
        reason: suspendReason,
      });
      showToast(
        `已封禁至 ${dayjs().add(suspendDays, "day").format("YYYY-MM-DD")}`,
        "success",
        "🚫",
      );
      setSuspendModal(null);
      fetch();
      fetchUsers();
      fetchMe();
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const doUnsuspend = async (u) => {
    try {
      await api.post(`/users/${u.id}/unsuspend`);
      showToast("已解除封禁", "success", "✅");
      fetch();
      fetchUsers();
      fetchMe();
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const openAdjust = (u) => {
    setAdjustModal(u);
    setAdjustPoints(0);
    setAdjustReason("");
  };

  const doAdjust = async () => {
    if (!adjustPoints || isNaN(Number(adjustPoints)))
      return showToast("请输入有效的积分数值", "error", "⚠️");
    try {
      const { data } = await api.post(
        `/users/${adjustModal.id}/adjust-credit`,
        {
          points: Number(adjustPoints),
          reason: adjustReason,
        },
      );
      let msg = `已调整 ${data.points_adjusted > 0 ? "+" : ""}${data.points_adjusted} 积分`;
      if (data.level_changed && data.new_level) {
        msg += `，等级变更为 ${data.new_level.icon} ${data.new_level.name}`;
      }
      showToast(msg, "success", data.points_adjusted > 0 ? "🎁" : "⚠️");
      setAdjustModal(null);
      fetch();
      fetchUsers();
      fetchMe();
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const viewLogs = async (u) => {
    setViewLogsOf(u);
    api
      .get(`/users/${u.id}/credit`)
      .then((r) => {
        setUserCredit((p) => ({ ...p, [u.id]: r.data }));
        setUserLogs((p) => ({ ...p, [u.id]: r.data.logs || [] }));
      })
      .catch(() => {});
  };

  const today = dayjs().format("YYYY-MM-DD");

  return (
    <div>
      <h1 className="page-title">👥 住户信用管理</h1>
      <p className="page-subtitle">
        查看住户积分等级、信用记录；手动调整积分、封禁/解除封禁
      </p>

      <div className="chart-wrap" style={{ padding: 0, overflow: "hidden" }}>
        <table className="data">
          <thead>
            <tr>
              <th>住户</th>
              <th>等级</th>
              <th>积分</th>
              <th>30天爽约</th>
              <th>当前状态</th>
              <th>信用记录</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const noShowBadge =
                u.no_show_30 >= 3
                  ? "badge-red"
                  : u.no_show_30 >= 2
                    ? "badge-yellow"
                    : u.no_show_30 >= 1
                      ? "badge-blue"
                      : "badge-green";
              return (
                <tr key={u.id}>
                  <td>
                    <b>{u.name}</b>
                    <div style={{ fontSize: 11, color: "#6b7280" }}>
                      #{u.id} · {u.phone} · {u.room_no || "无房号"}
                    </div>
                  </td>
                  <td>
                    {u.level_name ? (
                      <span
                        className="badge"
                        style={{
                          background: u.level_color + "22",
                          color: u.level_color,
                          border: `1px solid ${u.level_color}55`,
                        }}
                      >
                        {u.level_icon} {u.level_name}
                      </span>
                    ) : (
                      <span className="badge badge-gray">未分级</span>
                    )}
                  </td>
                  <td>
                    <b
                      style={{
                        color:
                          (u.credit_points || 0) >= 300
                            ? "#d97706"
                            : (u.credit_points || 0) < 0
                              ? "#dc2626"
                              : "#111827",
                      }}
                    >
                      ⭐ {u.credit_points ?? 0}
                    </b>
                  </td>
                  <td>
                    <span className={`badge ${noShowBadge}`}>
                      {u.no_show_30} 次
                    </span>
                    {u.no_show_30 >= 2 && u.no_show_30 < 3 && (
                      <div
                        style={{ fontSize: 11, color: "#f59e0b", marginTop: 4 }}
                      >
                        再爽约 {3 - u.no_show_30} 次将触发自动封禁
                      </div>
                    )}
                  </td>
                  <td>
                    {u.suspended ? (
                      <div>
                        <span className="badge badge-red">🚫 已封禁</span>
                      </div>
                    ) : (
                      <span className="badge badge-green">✅ 正常</span>
                    )}
                  </td>
                  <td>
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => viewLogs(u)}
                    >
                      查看记录
                    </button>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => openAdjust(u)}
                      >
                        ± 调积分
                      </button>
                      {u.suspended ? (
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => doUnsuspend(u)}
                        >
                          解除封禁
                        </button>
                      ) : (
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => openSuspend(u)}
                        >
                          手动封禁
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {users.length === 0 && (
          <div className="empty">
            <div className="icon">👥</div>暂无住户
          </div>
        )}
      </div>

      {suspendModal && (
        <div
          className="modal-mask"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSuspendModal(null);
          }}
        >
          <div className="modal-box">
            <h3>封禁住户：{suspendModal.name}</h3>
            <div className="modal-row">
              <div>
                <label className="label">封禁天数</label>
                <input
                  type="number"
                  min={1}
                  className="input"
                  value={suspendDays}
                  onChange={(e) => setSuspendDays(Number(e.target.value))}
                />
              </div>
              <div>
                <label className="label">封禁原因</label>
                <input
                  className="input"
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  placeholder="请输入原因"
                />
              </div>
              <div className="alert alert-warn" style={{ margin: 0 }}>
                ⚠️ 封禁期间该用户无法提交任何新预约。
              </div>
            </div>
            <div className="modal-actions">
              <button
                className="btn btn-outline"
                onClick={() => setSuspendModal(null)}
              >
                取消
              </button>
              <button className="btn btn-primary" onClick={doSuspend}>
                封禁至 {dayjs().add(suspendDays, "day").format("YYYY-MM-DD")}
              </button>
            </div>
          </div>
        </div>
      )}

      {adjustModal && (
        <div
          className="modal-mask"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdjustModal(null);
          }}
        >
          <div className="modal-box">
            <h3>调整积分 — {adjustModal.name}</h3>
            <div style={{ marginBottom: 12, fontSize: 13, color: "#6b7280" }}>
              当前积分：<b>⭐ {adjustModal.credit_points ?? 0}</b>
            </div>
            <div className="modal-row">
              <div>
                <label className="label">调整分值（正数奖励，负数处罚）</label>
                <input
                  type="number"
                  className="input"
                  value={adjustPoints}
                  onChange={(e) => setAdjustPoints(Number(e.target.value))}
                  placeholder="如 +10 或 -5"
                />
              </div>
              <div>
                <label className="label">调整原因</label>
                <input
                  className="input"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="请输入原因，将记入信用记录"
                />
              </div>
              <div className="alert alert-info" style={{ margin: 0 }}>
                💡 积分调整后系统会自动根据等级规则重新计算该住户的当前等级。
              </div>
            </div>
            <div className="modal-actions">
              <button
                className="btn btn-outline"
                onClick={() => setAdjustModal(null)}
              >
                取消
              </button>
              <button className="btn btn-primary" onClick={doAdjust}>
                确认调整
              </button>
            </div>
          </div>
        </div>
      )}

      {viewLogsOf && (
        <div
          className="modal-mask"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewLogsOf(null);
          }}
        >
          <div className="modal-box" style={{ maxWidth: 680 }}>
            <h3>信用记录 — {viewLogsOf.name}</h3>
            {userCredit[viewLogsOf.id] && (
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: 10,
                  background: userCredit[viewLogsOf.id].level?.color + "15",
                  border: `1px solid ${userCredit[viewLogsOf.id].level?.color}44`,
                  marginBottom: 14,
                  display: "flex",
                  gap: 12,
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <span style={{ fontSize: 24 }}>
                  {userCredit[viewLogsOf.id].level?.icon}
                </span>
                <div>
                  <b
                    style={{
                      color: userCredit[viewLogsOf.id].level?.color,
                      fontSize: 15,
                    }}
                  >
                    {userCredit[viewLogsOf.id].level?.name}
                  </b>
                  <div style={{ fontSize: 12, color: "#4b5563" }}>
                    ⭐ {userCredit[viewLogsOf.id].points} 分
                    {userCredit[viewLogsOf.id].next_level && (
                      <>
                        {" · 距下一级还差 "}
                        <b>{userCredit[viewLogsOf.id].points_to_next}</b> 分
                      </>
                    )}
                  </div>
                </div>
                <div
                  style={{ marginLeft: "auto", fontSize: 12, color: "#6b7280" }}
                >
                  共 {userCredit[viewLogsOf.id].total_logs} 条变动记录
                </div>
              </div>
            )}
            <table className="data">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>类型</th>
                  <th>原因</th>
                  <th>变动</th>
                </tr>
              </thead>
              <tbody>
                {(userLogs[viewLogsOf.id] || []).map((l) => (
                  <tr key={l.id}>
                    <td style={{ fontSize: 12 }}>{l.created_at}</td>
                    <td>
                      <span
                        className={`badge ${l.type === "penalty" ? "badge-red" : "badge-green"}`}
                      >
                        {l.type === "penalty" ? "处罚" : "奖励"}
                      </span>
                    </td>
                    <td>{l.reason || "-"}</td>
                    <td
                      style={{
                        color: l.points < 0 ? "#ef4444" : "#10b981",
                        fontWeight: 600,
                      }}
                    >
                      {l.points > 0 ? "+" : ""}
                      {l.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(!userLogs[viewLogsOf.id] ||
              userLogs[viewLogsOf.id].length === 0) && (
              <div className="empty">
                <div className="icon">🪪</div>暂无信用记录
              </div>
            )}
            <div className="modal-actions">
              <button
                className="btn btn-outline"
                onClick={() => setViewLogsOf(null)}
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
