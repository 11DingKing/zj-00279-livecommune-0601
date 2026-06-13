import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import api from "../../api.js";
import { useApp } from "../../App.jsx";

const STATUS_OPTIONS = [
  { v: "available", t: "可预约", c: "badge-green" },
  { v: "full", t: "已满", c: "badge-yellow" },
  { v: "maintenance", t: "维护停用", c: "badge-red" },
];

const CATS = [
  { key: "apartment", label: "🏠 智慧人才公寓" },
  { key: "sports", label: "🏀 充气膜运动馆" },
  { key: "canteen", label: "🍱 智慧食堂" },
  { key: "cafe", label: "☕ 云咖书吧" },
];

const EMPTY = {
  category: "sports",
  name: "",
  description: "",
  capacity: 10,
  open_time: "08:00",
  close_time: "22:00",
  slot_minutes: 60,
  status: "available",
};

export default function AdminResources() {
  const [list, setList] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [waitlistRes, setWaitlistRes] = useState(null);
  const [waitlist, setWaitlist] = useState([]);
  const { showToast, fetchUsers } = useApp();

  const fetch = async () => {
    try {
      const { data } = await api.get("/resources");
      setList(data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  useEffect(() => {
    fetch();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY);
    setShowModal(true);
  };

  const openEdit = (r) => {
    setEditing(r);
    setForm({
      category: r.category,
      name: r.name,
      description: r.description || "",
      capacity: r.capacity,
      open_time: r.open_time,
      close_time: r.close_time,
      slot_minutes: r.slot_minutes,
      status: r.status,
      meta: r.meta,
    });
    setShowModal(true);
  };

  const save = async () => {
    if (!form.name || !form.capacity)
      return showToast("请填写名称和容量", "error", "⚠️");
    try {
      if (editing) {
        await api.put(`/resources/${editing.id}`, form);
        showToast("资源已更新", "success", "✅");
      } else {
        await api.post("/resources", form);
        showToast("资源已创建", "success", "✅");
      }
      setShowModal(false);
      fetch();
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const changeStatus = async (id, status) => {
    try {
      await api.patch(`/resources/${id}/status`, { status });
      showToast(
        `已切换状态为${STATUS_OPTIONS.find((s) => s.v === status).t}`,
        "success",
        "🔄",
      );
      fetch();
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const remove = async (id) => {
    if (!confirm("确定删除该资源？关联的预约记录也会被清除")) return;
    try {
      await api.delete(`/resources/${id}`);
      showToast("已删除", "success", "🗑");
      fetch();
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  const viewWaitlist = async (r) => {
    setWaitlistRes(r);
    try {
      const { data } = await api.get(`/resources/${r.id}/waitlist`);
      setWaitlist(data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          marginBottom: 10,
        }}
      >
        <div>
          <h1 className="page-title">🏢 资源管理</h1>
          <p className="page-subtitle">
            管理公寓、运动馆、食堂、书吧的基础信息、排期、容量和状态
          </p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}>
          + 新增资源
        </button>
      </div>

      <div className="chart-wrap" style={{ padding: 0, overflow: "hidden" }}>
        <table className="data">
          <thead>
            <tr>
              <th>资源</th>
              <th>分类</th>
              <th>容量</th>
              <th>开放时段</th>
              <th>时段长度</th>
              <th>当前状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => {
              const st = STATUS_OPTIONS.find((s) => s.v === r.status);
              return (
                <tr key={r.id}>
                  <td>
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 10 }}
                    >
                      <span style={{ fontSize: 24 }}>{r.category_icon}</span>
                      <div>
                        <b>{r.name}</b>
                        <div
                          style={{
                            fontSize: 12,
                            color: "#6b7280",
                            marginTop: 2,
                          }}
                        >
                          {r.description}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="badge badge-purple">
                      {r.category_label}
                    </span>
                  </td>
                  <td>{r.capacity}</td>
                  <td>
                    {r.open_time} - {r.close_time}
                  </td>
                  <td>
                    {r.category === "apartment"
                      ? "按天计"
                      : `${r.slot_minutes}分钟`}
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {STATUS_OPTIONS.map((s) => (
                        <span
                          key={s.v}
                          className={`badge ${st.v === s.v ? s.c : "badge-gray"}`}
                          style={{
                            cursor: "pointer",
                            opacity: st.v === s.v ? 1 : 0.55,
                          }}
                          onClick={() => changeStatus(r.id, s.v)}
                          title={`切换为${s.t}`}
                        >
                          {s.t}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => openEdit(r)}
                      >
                        编辑
                      </button>
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => viewWaitlist(r)}
                      >
                        候补
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => remove(r.id)}
                      >
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div
          className="modal-mask"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowModal(false);
          }}
        >
          <div className="modal-box">
            <h3>{editing ? "编辑资源" : "新增资源"}</h3>
            <div className="modal-row form-grid">
              <div>
                <label className="label">分类</label>
                <select
                  className="select"
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value })
                  }
                >
                  {CATS.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">状态</label>
                <select
                  className="select"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s.v} value={s.v}>
                      {s.t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="full">
                <label className="label">资源名称</label>
                <input
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="如：篮球主场 A"
                />
              </div>
              <div className="full">
                <label className="label">描述</label>
                <textarea
                  className="textarea"
                  rows={2}
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                />
              </div>
              <div>
                <label className="label">容量上限</label>
                <input
                  type="number"
                  min={1}
                  className="input"
                  value={form.capacity}
                  onChange={(e) =>
                    setForm({ ...form, capacity: Number(e.target.value) })
                  }
                />
              </div>
              {form.category !== "apartment" ? (
                <>
                  <div>
                    <label className="label">时段长度（分钟）</label>
                    <input
                      type="number"
                      min={15}
                      step={15}
                      className="input"
                      value={form.slot_minutes}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          slot_minutes: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className="label">开门时间</label>
                    <input
                      type="time"
                      className="input"
                      value={form.open_time}
                      onChange={(e) =>
                        setForm({ ...form, open_time: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="label">关门时间</label>
                    <input
                      type="time"
                      className="input"
                      value={form.close_time}
                      onChange={(e) =>
                        setForm({ ...form, close_time: e.target.value })
                      }
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="full" />
                  <div>
                    <label className="label">入住时间</label>
                    <input
                      type="time"
                      className="input"
                      value={form.open_time}
                      onChange={(e) =>
                        setForm({ ...form, open_time: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="label">退房时间</label>
                    <input
                      type="time"
                      className="input"
                      value={form.close_time}
                      onChange={(e) =>
                        setForm({ ...form, close_time: e.target.value })
                      }
                    />
                  </div>
                </>
              )}
            </div>
            <div className="modal-actions">
              <button
                className="btn btn-outline"
                onClick={() => setShowModal(false)}
              >
                取消
              </button>
              <button className="btn btn-primary" onClick={save}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {waitlistRes && (
        <div
          className="modal-mask"
          onClick={(e) => {
            if (e.target === e.currentTarget) setWaitlistRes(null);
          }}
        >
          <div className="modal-box" style={{ maxWidth: 640 }}>
            <h3>候补队列 — {waitlistRes.name}</h3>
            {waitlist.length ? (
              <table className="data">
                <thead>
                  <tr>
                    <th>排位</th>
                    <th>住户</th>
                    <th>联系方式</th>
                    <th>房号</th>
                    <th>需求</th>
                    <th>候补时间</th>
                  </tr>
                </thead>
                <tbody>
                  {waitlist.map((w) => (
                    <tr key={w.id}>
                      <td>
                        <span className="badge badge-yellow">
                          #{w.position}
                        </span>
                      </td>
                      <td>
                        <b>{w.user_name}</b>
                      </td>
                      <td>{w.user_phone}</td>
                      <td>{w.room_no || "-"}</td>
                      <td>
                        {w.slot_id
                          ? `${w.slot_date || ""} ${w.start_time || ""}-${w.end_time || ""} · ${w.qty}人`
                          : `${w.start_date} ~ ${w.end_date} · ${w.qty}套`}
                      </td>
                      <td style={{ fontSize: 12, color: "#6b7280" }}>
                        {w.created_at}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="empty">
                <div className="icon">⌛</div>暂无候补用户
              </div>
            )}
            <div className="modal-actions">
              <button
                className="btn btn-outline"
                onClick={() => setWaitlistRes(null)}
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
