import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import api from "../../api.js";
import { useApp } from "../../App.jsx";

export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [userLogs, setUserLogs] = useState({});
  const [viewLogsOf, setViewLogsOf] = useState(null);
  const [suspendModal, setSuspendModal] = useState(null);
  const [suspendDays, setSuspendDays] = useState(7);
  const [suspendReason, setSuspendReason] = useState("");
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

  const viewLogs = async (u) => {
    setViewLogsOf(u);
    if (!userLogs[u.id]) {
      try {
        const res = await fetch(`/users/${u.id}/logs`);
      } catch (e) {}
    }
    api
      .get("/me", { headers: { "X-User-Id": u.id } })
      .then((r) => {
        setUserLogs((p) => ({ ...p, [u.id]: r.data.creditLogs || [] }));
      })
      .catch(() => {});
  };

  const today = dayjs().format("YYYY-MM-DD");

  return (
    <div>
      <h1 className="page-title">👥 住户信用管理</h1>
      <p className="page-subtitle">
        30天内累计爽约3次自动封禁14天，管理员可手动封禁/解除 ·
        查看每一条信用变动
      </p>

      <div className="chart-wrap" style={{ padding: 0, overflow: "hidden" }}>
        <table className="data">
          <thead>
            <tr>
              <th>住户</th>
              <th>联系方式</th>
              <th>房号</th>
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
                      #{u.id}
                    </div>
                  </td>
                  <td>{u.phone}</td>
                  <td>{u.room_no || "-"}</td>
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
                        <div
                          style={{
                            fontSize: 11,
                            color: "#991b1b",
                            marginTop: 3,
                          }}
                        >
                          至{" "}
                          {dayjs().add(14, "day").isBefore(dayjs("2099"))
                            ? ""
                            : ""}
                          {""}
                          <br />
                          (到 {dayjs().add(14, "day").format("YYYY-MM-DD")})
                        </div>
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

      {viewLogsOf && (
        <div
          className="modal-mask"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewLogsOf(null);
          }}
        >
          <div className="modal-box" style={{ maxWidth: 640 }}>
            <h3>信用记录 — {viewLogsOf.name}</h3>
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
