import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from "react";
import { Outlet, NavLink, useNavigate, useLocation } from "react-router-dom";
import api, { getUid, setUid } from "./api.js";

const AppCtx = createContext();
export const useApp = () => useContext(AppCtx);

const Toast = ({ toast }) => {
  if (!toast) return null;
  return (
    <div className={`toast ${toast.type}`}>
      {toast.icon || "💡"} {toast.msg}
    </div>
  );
};

export default function App() {
  const [me, setMe] = useState(null);
  const [users, setUsers] = useState([]);
  const [toast, setToast] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();
  const isAdminPage = location.pathname.startsWith("/admin");

  const fetchMe = useCallback(async () => {
    try {
      const { data } = await api.get("/me");
      setMe(data);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const fetchUsers = useCallback(async () => {
    try {
      const { data } = await api.get("/users");
      setUsers(data);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const showToast = useCallback((msg, type = "info", icon) => {
    setToast({ msg, type, icon });
    setTimeout(() => setToast(null), 2500);
  }, []);

  const switchUser = (id) => {
    setUid(id);
    fetchMe();
    showToast("已切换身份", "success", "🔁");
  };

  useEffect(() => {
    fetchMe();
    fetchUsers();
  }, [fetchMe, fetchUsers]);

  const changeUid = (e) => switchUser(Number(e.target.value));

  return (
    <AppCtx.Provider value={{ me, users, fetchMe, fetchUsers, showToast, api }}>
      <div>
        <header className="app-header">
          <div className="container header-inner">
            <div
              className="logo"
              onClick={() => navigate("/")}
              style={{ cursor: "pointer" }}
            >
              🏡 智慧社区 · 预约平台
            </div>
            {!isAdminPage ? (
              <nav className="nav-links">
                <NavLink
                  to="/"
                  end
                  className={({ isActive }) =>
                    `nav-link ${isActive ? "active" : ""}`
                  }
                >
                  🏘 首页
                </NavLink>
                <NavLink
                  to="/mine"
                  className={({ isActive }) =>
                    `nav-link ${isActive ? "active" : ""}`
                  }
                >
                  📋 我的预约
                </NavLink>
                <NavLink
                  to="/credit"
                  className={({ isActive }) =>
                    `nav-link ${isActive ? "active" : ""}`
                  }
                >
                  ⭐ 信用积分
                </NavLink>
                {me?.user?.is_admin && (
                  <NavLink
                    to="/admin/stats"
                    className={({ isActive }) =>
                      `nav-link ${isActive ? "active" : ""}`
                    }
                  >
                    ⚙️ 管理后台
                  </NavLink>
                )}
              </nav>
            ) : (
              <nav className="nav-links">
                <NavLink to="/" className="nav-link">
                  ← 返回前台
                </NavLink>
                <NavLink
                  to="/admin/stats"
                  className={({ isActive }) =>
                    `nav-link ${isActive ? "active" : ""}`
                  }
                >
                  📊 数据看板
                </NavLink>
                <NavLink
                  to="/admin/levels"
                  className={({ isActive }) =>
                    `nav-link ${isActive ? "active" : ""}`
                  }
                >
                  🏅 等级权益
                </NavLink>
                <NavLink
                  to="/admin/resources"
                  className={({ isActive }) =>
                    `nav-link ${isActive ? "active" : ""}`
                  }
                >
                  🏢 资源管理
                </NavLink>
                <NavLink
                  to="/admin/bookings"
                  className={({ isActive }) =>
                    `nav-link ${isActive ? "active" : ""}`
                  }
                >
                  📝 预约管理
                </NavLink>
                <NavLink
                  to="/admin/users"
                  className={({ isActive }) =>
                    `nav-link ${isActive ? "active" : ""}`
                  }
                >
                  👥 住户信用
                </NavLink>
              </nav>
            )}
            <div className="user-switch">
              <select value={me?.user?.id || getUid()} onChange={changeUid}>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.room_no ? ` (${u.room_no})` : ""}
                    {u.is_admin ? " · 管理员" : ""}
                  </option>
                ))}
              </select>
              {me?.credit?.level && (
                <span
                  className="badge"
                  style={{
                    background: me.credit.level.color + "22",
                    color: me.credit.level.color,
                    border: `1px solid ${me.credit.level.color}44`,
                  }}
                >
                  {me.credit.level.icon} {me.credit.level.name}
                </span>
              )}
              {me?.credit && (
                <span className="badge badge-blue">
                  ⭐ {me.credit.points} 分
                </span>
              )}
              {me?.suspended && <span className="badge badge-red">已封禁</span>}
              {!me?.suspended && me?.noShow30 > 0 && (
                <span className="badge badge-yellow">
                  爽约 {me.noShow30}/30天
                </span>
              )}
            </div>
          </div>
        </header>
        <Outlet />
        <Toast toast={toast} />
      </div>
    </AppCtx.Provider>
  );
}
