import React, { useEffect, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import api, { groupBookings } from "../api.js";
import { useApp } from "../App.jsx";

const StatusBadge = ({ status }) => {
  const map = {
    available: ["badge-green", "可预约"],
    full: ["badge-yellow", "已满"],
    maintenance: ["badge-red", "维护中"],
  };
  const [cls, txt] = map[status] || ["badge-gray", status];
  return <span className={`badge ${cls}`}>{txt}</span>;
};

export default function Home() {
  const navigate = useNavigate();
  const [resources, setResources] = useState([]);
  const [categories, setCategories] = useState([]);
  const [activeCat, setActiveCat] = useState("all");
  const [publicGroups, setPublicGroups] = useState([]);
  const { me, showToast } = useApp();

  const fetchData = async () => {
    try {
      const [rRes, cRes, gRes] = await Promise.all([
        api.get("/resources"),
        api.get("/meta/categories"),
        groupBookings.public(),
      ]);
      setResources(rRes.data);
      setCategories(cRes.data);
      setPublicGroups(gRes.data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const filtered = useMemo(() => {
    return activeCat === "all"
      ? resources
      : resources.filter((r) => r.category === activeCat);
  }, [resources, activeCat]);

  const catCount = useMemo(() => {
    const o = { all: resources.length };
    categories.forEach((c) => {
      o[c.key] = resources.filter((r) => r.category === c.key).length;
    });
    return o;
  }, [resources, categories]);

  const gotoDetail = (id) => navigate(`/resource/${id}`);

  const joinPublicGroup = async (gid, resourceId) => {
    try {
      const { data } = await groupBookings.join(gid, 1);
      showToast(
        data.confirmed
          ? "加入成功！人数已凑齐，自动成单 🎉"
          : `加入成功！当前进度 ${data.group.current_count}/${data.group.total_needed}`,
        "success",
        "🤝",
      );
      navigate("/mine");
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  return (
    <div className="container" style={{ paddingTop: 28, paddingBottom: 60 }}>
      <section className="hero">
        <h1>你好{me?.user?.name ? `，${me.user.name}` : ""} 👋</h1>
        <p>社区把住宿、吃饭、运动、会客这些配套都备齐了。</p>
        <p>
          智慧人才公寓、智慧食堂、充气膜运动馆、云咖书吧——点一点就能约，约满自动候补，有人退订按序补位。
        </p>
        <p style={{ marginTop: 10, fontSize: 14, opacity: 0.95 }}>
          🏀{" "}
          <b>
            运动馆一个人不划算？去「拼场」凑邻居一起 AA！
          </b>
        </p>
      </section>

      {publicGroups.length > 0 && (
        <div className="card" style={{ marginBottom: 28 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 14,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 16 }}>
              🫂 邻居正在凑人（{publicGroups.length}）
            </h3>
            <span style={{ fontSize: 12, color: "#6b7280" }}>
              点「加入拼场」一秒入伙
            </span>
          </div>
          <div className="group-list">
            {publicGroups.slice(0, 6).map((g) => {
              const initiator = g.members.find((m) => m.is_initiator);
              return (
                <div key={g.id} className="group-card group-card-public">
                  <div className="group-card-head">
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <span style={{ fontSize: 20 }}>{g.category_icon}</span>
                      <b>{g.resource_name}</b>
                      <span className="badge badge-yellow">招募中</span>
                      <span className="badge badge-blue" style={{ fontSize: 11 }}>
                        👑 {initiator?.name || "?"}
                        {initiator?.room_no ? ` (${initiator.room_no})` : ""}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "#6b7280" }}>
                      截止 {g.deadline}
                    </div>
                  </div>
                  <div className="group-progress-wrap" style={{ margin: "8px 0" }}>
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
                      {g.current_count}/{g.total_needed}
                    </b>
                  </div>
                  {g.note && (
                    <div
                      style={{
                        fontSize: 12,
                        background: "#f9fafb",
                        padding: "6px 8px",
                        borderRadius: 6,
                        color: "#374151",
                        marginBottom: 8,
                      }}
                    >
                      💬 {g.note}
                    </div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginTop: 6,
                    }}
                  >
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {g.members.slice(0, 6).map((m) => (
                        <span
                          key={m.id}
                          className={`badge ${m.is_initiator ? "badge-blue" : "badge-gray"}`}
                          style={{ fontSize: 10 }}
                        >
                          {m.is_initiator && "👑"}
                          {m.name}
                        </span>
                      ))}
                      {g.members.length > 6 && (
                        <span className="badge badge-gray" style={{ fontSize: 10 }}>
                          +{g.members.length - 6}
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => gotoDetail(g.resource_id)}
                      >
                        查看
                      </button>
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => joinPublicGroup(g.id, g.resource_id)}
                      >
                        加入拼场
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {publicGroups.length > 6 && (
            <div
              style={{
                marginTop: 10,
                textAlign: "center",
                fontSize: 13,
                color: "#4f46e5",
                cursor: "pointer",
              }}
              onClick={() => navigate("/mine")}
            >
              查看全部 {publicGroups.length} 个拼场 →
            </div>
          )}
        </div>
      )}

      <div className="category-filter">
        <div
          className={`cat-chip ${activeCat === "all" ? "active" : ""}`}
          onClick={() => setActiveCat("all")}
        >
          🌟 全部 <span style={{ opacity: 0.7 }}>({catCount.all})</span>
        </div>
        {categories.map((c) => (
          <div
            key={c.key}
            className={`cat-chip ${activeCat === c.key ? "active" : ""}`}
            onClick={() => setActiveCat(c.key)}
          >
            {c.icon} {c.label}{" "}
            <span style={{ opacity: 0.7 }}>({catCount[c.key] || 0})</span>
          </div>
        ))}
      </div>

      <div className="res-grid">
        {filtered.map((r) => (
          <div key={r.id} className="res-card" onClick={() => gotoDetail(r.id)}>
            <div className="res-card-head">
              <div className="res-card-icon">{r.category_icon}</div>
              <h3>{r.name}</h3>
              <div style={{ marginBottom: 8 }}>
                <StatusBadge status={r.status} />
              </div>
              <div className="desc">{r.description}</div>
            </div>
            <div className="res-card-foot">
              <div className="res-meta">
                <div>
                  <b>{r.category_label}</b>
                </div>
                <div>
                  容量 {r.capacity} · 时段 {r.open_time} - {r.close_time}
                </div>
              </div>
              <button className="btn btn-primary btn-sm">立即预约 →</button>
            </div>
          </div>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="empty">
          <div className="icon">📭</div>暂无该类资源
        </div>
      )}
    </div>
  );
}
