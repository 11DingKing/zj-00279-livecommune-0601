import React, { useEffect, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import api, { getUid } from "../api.js";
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
  const { me, showToast } = useApp();

  const fetchData = async () => {
    try {
      const [rRes, cRes] = await Promise.all([
        api.get("/resources"),
        api.get("/meta/categories"),
      ]);
      setResources(rRes.data);
      setCategories(cRes.data);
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

  return (
    <div className="container" style={{ paddingTop: 28, paddingBottom: 60 }}>
      <section className="hero">
        <h1>你好{me?.user?.name ? `，${me.user.name}` : ""} 👋</h1>
        <p>社区把住宿、吃饭、运动、会客这些配套都备齐了。</p>
        <p>
          智慧人才公寓、智慧食堂、充气膜运动馆、云咖书吧——点一点就能约，约满自动候补，有人退订按序补位。
        </p>
      </section>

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
