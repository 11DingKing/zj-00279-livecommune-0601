import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import api, { groupStats } from "../../api.js";
import { useApp } from "../../App.jsx";

export default function AdminStats() {
  const [overview, setOverview] = useState({});
  const [byResource, setByResource] = useState([]);
  const [trend, setTrend] = useState([]);
  const [slotStats, setSlotStats] = useState([]);
  const [selectedRes, setSelectedRes] = useState("");
  const [selectedDate, setSelectedDate] = useState(
    dayjs().format("YYYY-MM-DD"),
  );
  const [levelDist, setLevelDist] = useState({ total: 0, distribution: [] });
  const [highLevelByRes, setHighLevelByRes] = useState([]);
  const [groupStatsData, setGroupStatsData] = useState({
    overall: {},
    by_resource: [],
  });
  const { showToast } = useApp();

  const fetchOverview = async () => {
    try {
      const { data } = await api.get("/stats/overview");
      setOverview(data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const fetchByRes = async () => {
    try {
      const { data } = await api.get("/stats/by-resource");
      setByResource(data);
      if (data.length && !selectedRes) setSelectedRes(String(data[0].id));
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const fetchTrend = async () => {
    try {
      const { data } = await api.get("/stats/trend", { params: { days: 7 } });
      setTrend(data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const fetchSlot = async () => {
    if (!selectedRes) return;
    try {
      const { data } = await api.get("/stats/by-slot", {
        params: { resource_id: selectedRes, date: selectedDate },
      });
      setSlotStats(data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const fetchLevelDist = async () => {
    try {
      const { data } = await api.get("/stats/level-distribution");
      setLevelDist(data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const fetchHighLevelByRes = async () => {
    try {
      const { data } = await api.get("/stats/high-level-by-resource");
      setHighLevelByRes(data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const fetchGroupStats = async () => {
    try {
      const { data } = await groupStats.overview();
      setGroupStatsData(data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  useEffect(() => {
    fetchOverview();
    fetchByRes();
    fetchTrend();
    fetchLevelDist();
    fetchHighLevelByRes();
    fetchGroupStats();
  }, []);
  useEffect(() => {
    fetchSlot();
  }, [selectedRes, selectedDate]);

  const maxTrend = Math.max(1, ...trend.map((t) => t.total));
  const maxByRes = Math.max(1, ...byResource.map((r) => r.total_bookings));
  const maxDistPercent = Math.max(
    1,
    ...levelDist.distribution.map((d) => d.percentage),
  );

  return (
    <div>
      <h1 className="page-title">📊 运营数据看板</h1>
      <p className="page-subtitle">
        实时掌握社区配套资源使用热度、预约率与爽约率
      </p>

      <div className="stat-cards">
        <div className="stat-card">
          <div className="val">{overview.totalUsers || 0}</div>
          <div className="lab">社区住户总数</div>
        </div>
        <div className="stat-card">
          <div className="val">{overview.totalResources || 0}</div>
          <div className="lab">已上架资源数</div>
        </div>
        <div className="stat-card">
          <div className="val" style={{ color: "#4f46e5" }}>
            {overview.todayBookings || 0}
          </div>
          <div className="lab">今日新预约</div>
          <div className="trend">↑ 持续流动中</div>
        </div>
        <div className="stat-card">
          <div className="val" style={{ color: "#f59e0b" }}>
            {overview.waitingCount || 0}
          </div>
          <div className="lab">候补队列人数</div>
        </div>
      </div>

      <div className="stat-cards" style={{ marginBottom: 24 }}>
        <div className="stat-card">
          <div className="val" style={{ color: "#8b5cf6" }}>
            {groupStatsData.overall?.collecting_now || 0}
          </div>
          <div className="lab">🫂 正在招募拼场</div>
        </div>
        <div className="stat-card">
          <div className="val">{groupStatsData.overall?.total_groups || 0}</div>
          <div className="lab">30天拼场总数</div>
        </div>
        <div className="stat-card">
          <div
            className="val"
            style={{
              color:
                (groupStatsData.overall?.success_rate || 0) >= 80
                  ? "#10b981"
                  : (groupStatsData.overall?.success_rate || 0) >= 50
                    ? "#f59e0b"
                    : "#ef4444",
            }}
          >
            {groupStatsData.overall?.success_rate || 0}%
          </div>
          <div className="lab">✅ 拼场成功率</div>
        </div>
        <div className="stat-card">
          <div className="val" style={{ color: "#0891b2" }}>
            {groupStatsData.overall?.avg_people_success || 0}
          </div>
          <div className="lab">👥 成功场次平均人数</div>
        </div>
        <div className="stat-card">
          <div className="val" style={{ color: "#d97706" }}>
            {groupStatsData.overall?.avg_people_target || 0}
          </div>
          <div className="lab">🎯 平均目标人数</div>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 20,
          marginBottom: 24,
        }}
      >
        <div className="chart-wrap">
          <h3 style={{ margin: "0 0 16px", fontSize: 15 }}>📈 近7日预约趋势</h3>
          <div className="chart-row">
            {trend.map((t) => (
              <div key={t.date} className="chart-col">
                <div
                  className="chart-bar"
                  style={{
                    height: `${(t.total / maxTrend) * 140}px`,
                    minHeight: 4,
                  }}
                >
                  <span className="num">{t.total || ""}</span>
                </div>
                <span className="lab">{dayjs(t.date).format("MM/DD")}</span>
                {t.no_show > 0 && (
                  <span
                    className="badge badge-red badge-sm"
                    style={{ fontSize: 10 }}
                  >
                    爽约{t.no_show}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="chart-wrap">
          <h3 style={{ margin: "0 0 16px", fontSize: 15 }}>
            🔥 各资源热度排行（30天）
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {byResource.slice(0, 6).map((r) => (
              <div key={r.id}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    marginBottom: 4,
                  }}
                >
                  <span>
                    {r.category_icon} {r.name}
                    <span
                      className="badge badge-blue"
                      style={{ marginLeft: 6 }}
                    >
                      {r.total_bookings}单
                    </span>
                  </span>
                  <span
                    style={{
                      color: r.no_show_rate > 10 ? "#ef4444" : "#6b7280",
                    }}
                  >
                    爽约 {r.no_show_rate}%
                  </span>
                </div>
                <div className="progress-bar">
                  <div
                    style={{
                      width: `${(r.total_bookings / maxByRes) * 100}%`,
                      background:
                        r.no_show_rate > 10
                          ? "linear-gradient(90deg,#f59e0b,#ef4444)"
                          : "linear-gradient(90deg,#6366f1,#8b5cf6)",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="chart-wrap">
        <h3 style={{ margin: "0 0 16px", fontSize: 15 }}>
          ⏱ 按时段分析（预约率 / 爽约率）
        </h3>
        <div className="toolbar">
          <div style={{ minWidth: 240 }}>
            <label className="label">选择资源</label>
            <select
              className="select"
              value={selectedRes}
              onChange={(e) => setSelectedRes(e.target.value)}
            >
              {byResource.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.category_icon} {r.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">选择日期</label>
            <input
              type="date"
              className="input"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </div>
        </div>
        {slotStats.length ? (
          <table className="data">
            <thead>
              <tr>
                <th>时段</th>
                <th>容量</th>
                <th>已订</th>
                <th>剩余</th>
                <th>预约率</th>
                <th>到场</th>
                <th>爽约</th>
                <th>爽约率</th>
              </tr>
            </thead>
            <tbody>
              {slotStats.map((s) => (
                <tr key={s.id}>
                  <td>
                    <b>
                      {s.start_time} - {s.end_time}
                    </b>
                  </td>
                  <td>{s.capacity}</td>
                  <td>{s.booked}</td>
                  <td>{s.capacity - s.booked}</td>
                  <td>
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 8 }}
                    >
                      <div className="progress-bar" style={{ width: 80 }}>
                        <div
                          style={{
                            width: `${s.booking_rate}%`,
                            background:
                              s.booking_rate > 80
                                ? "#ef4444"
                                : s.booking_rate > 50
                                  ? "#f59e0b"
                                  : "#10b981",
                          }}
                        />
                      </div>
                      {s.booking_rate}%
                    </div>
                  </td>
                  <td>{s.checked_in_slot}</td>
                  <td
                    style={{ color: s.no_show_in_slot ? "#ef4444" : "inherit" }}
                  >
                    {s.no_show_in_slot}
                  </td>
                  <td>
                    <span
                      className={`badge ${s.noshow_rate > 10 ? "badge-red" : s.noshow_rate > 5 ? "badge-yellow" : "badge-green"}`}
                    >
                      {s.noshow_rate}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty">
            <div className="icon">📭</div>该日期无时段数据
          </div>
        )}
      </div>

      <div className="chart-wrap" style={{ marginTop: 24 }}>
        <h3 style={{ margin: "0 0 16px", fontSize: 15 }}>
          🗂 30天完整使用明细
        </h3>
        <table className="data">
          <thead>
            <tr>
              <th>资源</th>
              <th>分类</th>
              <th>总预约</th>
              <th>已到场</th>
              <th>爽约数</th>
              <th>到场率</th>
              <th>爽约率</th>
            </tr>
          </thead>
          <tbody>
            {byResource.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.category_icon} <b>{r.name}</b>
                </td>
                <td>
                  <span className="badge badge-purple">{r.category_label}</span>
                </td>
                <td>{r.total_bookings}</td>
                <td>{r.checked_in_count}</td>
                <td style={{ color: r.no_show_count ? "#ef4444" : "inherit" }}>
                  {r.no_show_count}
                </td>
                <td>
                  <span
                    className={`badge ${r.checkin_rate >= 80 ? "badge-green" : r.checkin_rate >= 60 ? "badge-yellow" : "badge-red"}`}
                  >
                    {r.checkin_rate}%
                  </span>
                </td>
                <td>
                  <span
                    className={`badge ${r.no_show_rate > 10 ? "badge-red" : r.no_show_rate > 5 ? "badge-yellow" : "badge-green"}`}
                  >
                    {r.no_show_rate}%
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 20,
          marginTop: 24,
        }}
      >
        <div className="chart-wrap">
          <h3 style={{ margin: "0 0 16px", fontSize: 15 }}>
            🧮 住户等级分布
            <span className="badge badge-blue" style={{ marginLeft: 8 }}>
              共 {levelDist.total} 位住户
            </span>
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {levelDist.distribution.map((d) => (
              <div key={d.level_key}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    marginBottom: 4,
                    alignItems: "center",
                  }}
                >
                  <span style={{ color: d.color, fontWeight: 600 }}>
                    {d.icon} {d.name}
                  </span>
                  <span style={{ color: "#6b7280" }}>
                    <b>{d.user_count}</b> 人 · {d.percentage}%
                  </span>
                </div>
                <div className="progress-bar">
                  <div
                    style={{
                      width: `${(d.percentage / maxDistPercent) * 100}%`,
                      background: d.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="chart-wrap">
          <h3 style={{ margin: "0 0 16px", fontSize: 15 }}>
            🏆 各场馆高等级用户占比
            <span
              className="badge badge-yellow"
              style={{ marginLeft: 8, fontSize: 11 }}
            >
              黄金及以上
            </span>
          </h3>
          <table className="data">
            <thead>
              <tr>
                <th>场馆</th>
                <th>使用用户</th>
                <th>高等级用户</th>
                <th>占比</th>
              </tr>
            </thead>
            <tbody>
              {highLevelByRes.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span>{r.category_icon}</span> <b>{r.name}</b>
                    <div style={{ fontSize: 11, color: "#8b5cf6" }}>
                      {r.category_label}
                    </div>
                  </td>
                  <td>{r.total_users}</td>
                  <td style={{ color: "#d97706", fontWeight: 600 }}>
                    {r.high_level_users}
                  </td>
                  <td>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <div className="progress-bar" style={{ width: 80 }}>
                        <div
                          style={{
                            width: `${r.high_level_ratio}%`,
                            background:
                              r.high_level_ratio >= 50
                                ? "#d97706"
                                : r.high_level_ratio >= 30
                                  ? "#f59e0b"
                                  : "#6366f1",
                          }}
                        />
                      </div>
                      <span
                        className={`badge ${r.high_level_ratio >= 50 ? "badge-yellow" : r.high_level_ratio >= 30 ? "badge-blue" : "badge-gray"}`}
                      >
                        {r.high_level_ratio}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
              {highLevelByRes.length === 0 && (
                <tr>
                  <td colSpan={4}>
                    <div className="empty">
                      <div className="icon">📊</div>暂无数据
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="chart-wrap" style={{ marginTop: 24 }}>
        <h3 style={{ margin: "0 0 16px", fontSize: 15 }}>
          🤝 各场馆拼场统计（30天成功率 / 场均人数）
        </h3>
        <table className="data">
          <thead>
            <tr>
              <th>场馆</th>
              <th>分类</th>
              <th>发起拼场数</th>
              <th>成功成单数</th>
              <th>已取消/失败</th>
              <th>成功率</th>
              <th>场均实际人数</th>
              <th>场均目标人数</th>
            </tr>
          </thead>
          <tbody>
            {groupStatsData.by_resource?.map((r) => (
              <tr key={r.id}>
                <td>
                  <span>{r.category_icon}</span> <b>{r.name}</b>
                  <div style={{ fontSize: 11, color: "#8b5cf6" }}>
                    {r.category_label}
                  </div>
                </td>
                <td>
                  <span className="badge badge-purple">{r.category_label}</span>
                </td>
                <td>{r.total_groups || 0}</td>
                <td style={{ color: "#10b981", fontWeight: 600 }}>
                  {r.success_groups || 0}
                </td>
                <td style={{ color: r.failed_groups ? "#ef4444" : "inherit" }}>
                  {r.failed_groups || 0}
                </td>
                <td>
                  <span
                    className={`badge ${r.success_rate >= 80 ? "badge-green" : r.success_rate >= 50 ? "badge-yellow" : "badge-red"}`}
                  >
                    {r.success_rate || 0}%
                  </span>
                </td>
                <td>
                  {r.avg_people_success || "-"}
                  {r.total_groups > 0 && (
                    <span style={{ color: "#6b7280" }}> 人</span>
                  )}
                </td>
                <td>
                  {r.avg_people_target || "-"}
                  {r.total_groups > 0 && (
                    <span style={{ color: "#6b7280" }}> 人</span>
                  )}
                </td>
              </tr>
            ))}
            {(!groupStatsData.by_resource ||
              groupStatsData.by_resource.length === 0) && (
              <tr>
                <td colSpan={8}>
                  <div className="empty" style={{ background: "#fff" }}>
                    <div className="icon">📊</div>暂无拼场数据
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
