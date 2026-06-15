import React from "react";
import { Outlet, NavLink } from "react-router-dom";
import { useApp } from "../App.jsx";

export default function Admin() {
  const { me } = useApp();
  return (
    <div className="admin-layout">
      <aside className="admin-side">
        <div className="admin-side-title">运营控制台</div>
        <NavLink
          to="/admin/stats"
          className={({ isActive }) =>
            `admin-nav-item ${isActive ? "active" : ""}`
          }
        >
          📊 数据看板
        </NavLink>
        <NavLink
          to="/admin/resources"
          className={({ isActive }) =>
            `admin-nav-item ${isActive ? "active" : ""}`
          }
        >
          🏢 资源管理
        </NavLink>
        <NavLink
          to="/admin/bookings"
          className={({ isActive }) =>
            `admin-nav-item ${isActive ? "active" : ""}`
          }
        >
          📝 预约管理
        </NavLink>
        <NavLink
          to="/admin/levels"
          className={({ isActive }) =>
            `admin-nav-item ${isActive ? "active" : ""}`
          }
        >
          🏅 等级权益
        </NavLink>
        <NavLink
          to="/admin/users"
          className={({ isActive }) =>
            `admin-nav-item ${isActive ? "active" : ""}`
          }
        >
          👥 住户信用
        </NavLink>
        <div className="admin-side-title" style={{ marginTop: 24 }}>
          管理员信息
        </div>
        <div
          style={{
            padding: "0 20px",
            fontSize: 13,
            color: "#6b7280",
            lineHeight: 1.7,
          }}
        >
          <div>{me?.user?.name || "-"}</div>
          <div style={{ fontSize: 12, opacity: 0.7 }}>
            {me?.user?.phone || ""}
          </div>
        </div>
      </aside>
      <main className="admin-main">
        <Outlet />
      </main>
    </div>
  );
}
