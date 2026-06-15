import React, { useEffect, useState } from "react";
import api from "../api.js";
import { useApp } from "../App.jsx";

const TYPE_MAP = {
  reward: ["badge-green", "奖励"],
  penalty: ["badge-red", "处罚"],
};

export default function CreditCenter() {
  const { me, showToast } = useApp();
  const [levels, setLevels] = useState([]);
  const [logs, setLogs] = useState([]);

  const fetchLevels = async () => {
    try {
      const { data } = await api.get("/credit/levels");
      setLevels(data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  useEffect(() => {
    fetchLevels();
    if (me?.creditLogs) setLogs(me.creditLogs);
  }, [me]);

  const credit = me?.credit;
  const currentLevel = credit?.level;
  const nextLevel = credit?.next_level;
  const levelProgress = currentLevel && nextLevel
    ? Math.min(
        100,
        Math.round(
          ((credit.points - currentLevel.min_points) /
            (nextLevel.min_points - currentLevel.min_points)) *
            100,
        ),
      )
    : 100;

  return (
    <div className="container" style={{ paddingTop: 28, paddingBottom: 60 }}>
      <h1 className="page-title">⭐ 信用积分中心</h1>
      <p className="page-subtitle">
        按时到场攒积分，爽约扣积分；积分越高，等级越高，可享受更多预约特权
      </p>

      <div
        className="card"
        style={{
          background: currentLevel
            ? `linear-gradient(135deg, ${currentLevel.color}15, ${currentLevel.color}35)`
            : "linear-gradient(135deg, #eef2ff, #faf5ff)",
          border: currentLevel
            ? `2px solid ${currentLevel.color}66`
            : "1px solid var(--gray-200)",
          marginBottom: 24,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
          <div
            style={{
              width: 96,
              height: 96,
              borderRadius: 24,
              background: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 52,
              boxShadow: "0 4px 14px rgba(0,0,0,0.06)",
            }}
          >
            {currentLevel?.icon || "⭐"}
          </div>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h2
                style={{
                  margin: 0,
                  fontSize: 22,
                  color: currentLevel?.color || "#111827",
                }}
              >
                {currentLevel?.name || "暂无等级"}
              </h2>
              <span className="badge badge-blue" style={{ fontSize: 14 }}>
                ⭐ {credit?.points || 0} 积分
              </span>
              {me?.activeBookings !== undefined && (
                <span className="badge badge-purple">
                  📌 进行中预约 {me.activeBookings}/
                  {currentLevel?.max_concurrent_bookings || 0}
                </span>
              )}
            </div>
            <div style={{ marginTop: 8, fontSize: 14, color: "#4b5563" }}>
              可提前 <b>{currentLevel?.booking_advance_days || 0}</b> 天预约 · 最多同时{" "}
              <b>{currentLevel?.max_concurrent_bookings || 0}</b> 个进行中预约
            </div>

            {nextLevel && (
              <div style={{ marginTop: 14 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    color: "#4b5563",
                    marginBottom: 6,
                  }}
                >
                  <span>
                    距离 <b style={{ color: nextLevel.color }}>{nextLevel.icon} {nextLevel.name}</b> 还差{" "}
                    <b>{credit?.points_to_next || 0}</b> 积分
                  </span>
                  <span>{levelProgress}%</span>
                </div>
                <div className="progress-bar" style={{ height: 10 }}>
                  <div
                    style={{
                      width: `${levelProgress}%`,
                      background: `linear-gradient(90deg, ${currentLevel?.color || "#4f46e5"}, ${nextLevel?.color || "#8b5cf6"})`,
                    }}
                  />
                </div>
              </div>
            )}
            {!nextLevel && (
              <div style={{ marginTop: 12, fontSize: 13, color: "#059669" }}>
                🎉 已达最高等级，继续保持优秀的预约信用！
              </div>
            )}
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
        <div className="chart-wrap">
          <h3 style={{ margin: "0 0 16px", fontSize: 15 }}>📈 积分规则</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="rule-row">
              <span className="badge badge-green">+5 分</span>
              <span style={{ fontSize: 13, color: "#374151" }}>按时到场并核销</span>
            </div>
            <div className="rule-row">
              <span className="badge badge-red">-20 分</span>
              <span style={{ fontSize: 13, color: "#374151" }}>预约后未到场（爽约）</span>
            </div>
            <div className="rule-row">
              <span className="badge badge-gray">管理员调整</span>
              <span style={{ fontSize: 13, color: "#374151" }}>运营可手动奖励或处罚积分</span>
            </div>
          </div>

          <h3 style={{ margin: "20px 0 12px", fontSize: 15 }}>💎 等级权益一览</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {levels.map((l) => {
              const isCurrent = l.level_key === credit?.level_key;
              return (
                <div
                  key={l.level_key}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 10,
                    border: isCurrent
                      ? `2px solid ${l.color}`
                      : "1px solid var(--gray-200)",
                    background: isCurrent ? `${l.color}10` : "#fff",
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <div style={{ fontSize: 22 }}>{l.icon}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, color: l.color, fontSize: 14 }}>
                      {l.name}
                      {isCurrent && (
                        <span className="badge badge-blue" style={{ marginLeft: 6 }}>
                          当前
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: "#6b7280", marginTop: 2 }}>
                      {l.min_points} - {l.max_points >= 999999 ? "∞" : l.max_points} 分 · 提前
                      {l.booking_advance_days}天 · 并发{l.max_concurrent_bookings}个
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="chart-wrap">
          <h3 style={{ margin: "0 0 16px", fontSize: 15 }}>📜 积分变动记录</h3>
          {logs.length ? (
            <table className="data">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>类型</th>
                  <th>原因</th>
                  <th>积分</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => {
                  const [cls, txt] = TYPE_MAP[l.type] || ["badge-gray", l.type];
                  return (
                    <tr key={l.id}>
                      <td style={{ fontSize: 12 }}>{l.created_at}</td>
                      <td>
                        <span className={`badge ${cls}`}>{txt}</span>
                      </td>
                      <td>{l.reason || "-"}</td>
                      <td
                        style={{
                          fontWeight: 600,
                          color: l.points < 0 ? "#ef4444" : "#10b981",
                        }}
                      >
                        {l.points > 0 ? "+" : ""}
                        {l.points}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="empty">
              <div className="icon">📜</div>暂无积分变动记录
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
