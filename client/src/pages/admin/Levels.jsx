import React, { useEffect, useState } from "react";
import api from "../../api.js";
import { useApp } from "../../App.jsx";

export default function AdminLevels() {
  const [levels, setLevels] = useState([]);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const { showToast, fetchMe } = useApp();

  const fetch = async () => {
    try {
      const { data } = await api.get("/credit/levels");
      setLevels(data);
    } catch (e) {
      showToast(e.message, "error", "❌");
    }
  };

  useEffect(() => {
    fetch();
  }, []);

  const openEdit = (l) => {
    setEditing(l);
    setForm({ ...l });
  };

  const save = async () => {
    if (!form) return;
    if (!form.name || form.min_points === "" || form.max_points === "")
      return showToast("请填写完整信息", "error", "⚠️");
    setSaving(true);
    try {
      await api.put(`/credit/levels/${form.level_key}`, form);
      showToast("等级配置已更新，所有住户等级已重新计算", "success", "✅");
      setEditing(null);
      setForm(null);
      fetch();
      fetchMe();
    } catch (e) {
      showToast(e.message, "error", "❌");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <h1 className="page-title">🏅 等级权益配置</h1>
      <p className="page-subtitle">
        配置各等级积分区间与对应权益（提前预约天数、并发预约数、优先级权重）。保存后系统会自动重算所有住户等级。
      </p>

      <div className="chart-wrap" style={{ padding: 0, overflow: "hidden" }}>
        <table className="data">
          <thead>
            <tr>
              <th>等级</th>
              <th>积分区间</th>
              <th>提前预约</th>
              <th>最大并发</th>
              <th>优先级权重</th>
              <th>排序</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {levels.map((l) => (
              <tr key={l.id}>
                <td>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <span style={{ fontSize: 22 }}>{l.icon}</span>
                    <div>
                      <b style={{ color: l.color }}>{l.name}</b>
                      <div style={{ fontSize: 11, color: "#6b7280" }}>
                        {l.level_key}
                      </div>
                    </div>
                  </div>
                </td>
                <td>
                  <span className="badge badge-blue">
                    {l.min_points} ~{" "}
                    {l.max_points >= 999999 ? "∞" : l.max_points}
                  </span>
                </td>
                <td>
                  <b>{l.booking_advance_days}</b> 天
                </td>
                <td>
                  <b>{l.max_concurrent_bookings}</b> 个
                </td>
                <td>
                  <b>{l.priority_weight}</b>
                </td>
                <td>#{l.sort_order}</td>
                <td>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => openEdit(l)}
                  >
                    编辑配置
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && form && (
        <div
          className="modal-mask"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditing(null);
          }}
        >
          <div className="modal-box" style={{ maxWidth: 640 }}>
            <h3>
              编辑等级：{form.icon} {form.name}
            </h3>
            <div className="modal-row form-grid">
              <div>
                <label className="label">等级名称</label>
                <input
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div>
                <label className="label">等级图标（Emoji）</label>
                <input
                  className="input"
                  value={form.icon}
                  onChange={(e) => setForm({ ...form, icon: e.target.value })}
                />
              </div>
              <div>
                <label className="label">主题色（HEX）</label>
                <input
                  className="input"
                  value={form.color}
                  onChange={(e) => setForm({ ...form, color: e.target.value })}
                />
              </div>
              <div>
                <label className="label">排序号</label>
                <input
                  type="number"
                  className="input"
                  value={form.sort_order}
                  onChange={(e) =>
                    setForm({ ...form, sort_order: Number(e.target.value) })
                  }
                />
              </div>
              <div>
                <label className="label">最低积分</label>
                <input
                  type="number"
                  className="input"
                  value={form.min_points}
                  onChange={(e) =>
                    setForm({ ...form, min_points: Number(e.target.value) })
                  }
                />
              </div>
              <div>
                <label className="label">最高积分</label>
                <input
                  type="number"
                  className="input"
                  value={form.max_points}
                  onChange={(e) =>
                    setForm({ ...form, max_points: Number(e.target.value) })
                  }
                />
              </div>
              <div>
                <label className="label">可提前预约（天）</label>
                <input
                  type="number"
                  min={0}
                  className="input"
                  value={form.booking_advance_days}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      booking_advance_days: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div>
                <label className="label">最大并发预约数</label>
                <input
                  type="number"
                  min={0}
                  className="input"
                  value={form.max_concurrent_bookings}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      max_concurrent_bookings: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="full">
                <label className="label">
                  优先级权重（候补排序用，越大越优先）
                </label>
                <input
                  type="number"
                  className="input"
                  value={form.priority_weight}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      priority_weight: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="full alert alert-info" style={{ margin: 0 }}>
                ⚠️
                修改积分区间后，系统会自动根据新规则重新计算所有住户的当前等级。
              </div>
            </div>
            <div className="modal-actions">
              <button
                className="btn btn-outline"
                onClick={() => setEditing(null)}
                disabled={saving}
              >
                取消
              </button>
              <button
                className="btn btn-primary"
                onClick={save}
                disabled={saving}
              >
                {saving ? "保存中..." : "保存配置"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
