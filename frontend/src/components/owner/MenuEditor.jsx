import React, { useMemo, useState } from "react";

function slugifySKU(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function toInt(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export default function MenuEditor({
  ownerMenu,
  onOwnerMenuChange,
  onSave,            // bulk save
  onToggleActive,    // async (sku, active) => Promise
  onDeleteItem,      // async (sku) => Promise
  onAddAndSave,      // async (item) => Promise<boolean>
}) {
  const rows = Array.isArray(ownerMenu) ? ownerMenu : [];
  const [busySku, setBusySku] = useState(""); // busy per existing item
  const [adding, setAdding] = useState(false);

  // draft (create new item)
  const [draftName, setDraftName] = useState("");
  const [draftPrice, setDraftPrice] = useState(0);
  const [draftSort, setDraftSort] = useState(0);
  const [draftActive, setDraftActive] = useState(true);

  const draftSku = useMemo(() => slugifySKU(draftName), [draftName]);

  function patchRowBySku(sku, patch) {
    const next = rows.map((r) => (r.sku === sku ? { ...r, ...patch } : r));
    onOwnerMenuChange(next);
  }

  async function addDraftAsNewItem() {
    const name = String(draftName || "").trim();
    const sku = slugifySKU(name);

    if (!name) return alert("Thiếu tên món");
    if (!sku) return alert("Tên không hợp lệ để tạo SKU");

    // chống trùng sku (so sánh case-insensitive)
    if (rows.some((x) => String(x.sku || "").toLowerCase() === sku.toLowerCase())) {
      return alert(`SKU bị trùng: "${sku}". Đổi tên món khác.`);
    }

    const newItem = {
      sku,
      name,
      price: toInt(draftPrice, 0),
      sort_order: toInt(draftSort, 0),
      active: !!draftActive,
    };

    // ✅ Add = lưu luôn nếu có handler
    if (onAddAndSave) {
      setAdding(true);
      try {
        const ok = await onAddAndSave(newItem);
        if (!ok) return;
      } finally {
        setAdding(false);
      }
    } else {
      // fallback: add local thôi
      onOwnerMenuChange([newItem, ...rows]);
    }

    // reset draft
    setDraftName("");
    setDraftPrice(0);
    setDraftSort(0);
    setDraftActive(true);
  }

  async function toggleActive(sku, nextActive) {
    if (!onToggleActive) return;
    setBusySku(sku);
    try {
      await onToggleActive(sku, nextActive);
    } catch (e) {
      console.error("toggle active failed", e);
      alert("Không đổi được trạng thái. Thử lại.");
    } finally {
      setBusySku("");
    }
  }

  async function deleteHard(sku, name) {
    if (!onDeleteItem) return;
    const ok = window.confirm(`Xoá hẳn "${name || sku}"?`);
    if (!ok) return;

    setBusySku(sku);
    try {
      await onDeleteItem(sku);
    } catch (e) {
      console.error("delete failed", e);
      alert("Không xoá được. Thử lại.");
    } finally {
      setBusySku("");
    }
  }

  return (
    <div className="card menu-wrap">
      <div className="menu-head">
        <div>
          <div className="h3" style={{ margin: 0 }}>Menu</div>
          <div className="muted" style={{ marginTop: 6, fontSize: 12 }}>
            SKU tự sinh từ tên (không sửa) • Add sẽ lưu luôn • Edit nhiều món thì bấm Save
          </div>
        </div>

        <div className="row">
          <button className="btn primary" onClick={onSave} disabled={adding || !!busySku}>
            Save
          </button>
        </div>
      </div>

      {/* Create new item */}
      <div className="card soft" style={{ marginTop: 12 }}>
        <div className="h3" style={{ margin: 0 }}>Tạo item mới</div>

        <div className="menu-table menu-table-create" style={{ marginTop: 10 }}>
          <div className="menu-th">Tên món</div>
          <div className="menu-th">SKU</div>
          <div className="menu-th">Giá</div>
          <div className="menu-th">Sort</div>
          <div className="menu-th" style={{ textAlign: "right" }}>Thao tác</div>

          <div className="menu-td">
            <input
              className="input"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="Ví dụ: Nem chua rán"
              disabled={adding}
              onKeyDown={(e) => {
                if (e.key === "Enter") addDraftAsNewItem();
              }}
            />
          </div>

          <div className="menu-td">
            <div className="sku-pill" title={draftSku}>
              {draftSku || "-"}
            </div>
          </div>

          <div className="menu-td">
            <input
              className="input"
              inputMode="numeric"
              value={String(toInt(draftPrice, 0))}
              onChange={(e) => setDraftPrice(toInt(e.target.value, 0))}
              placeholder="6500"
              disabled={adding}
            />
          </div>

          <div className="menu-td">
            <input
              className="input"
              inputMode="numeric"
              value={String(toInt(draftSort, 0))}
              onChange={(e) => setDraftSort(toInt(e.target.value, 0))}
              placeholder="0"
              disabled={adding}
            />
          </div>

          <div className="menu-td" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button className="btn primary" onClick={addDraftAsNewItem} disabled={adding}>
              {adding ? "Đang thêm mới..." : "+ Thêm mới"}
            </button>
          </div>
        </div>
      </div>

      {/* Existing items */}
      <div style={{ marginTop: 14 }}>
        <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>
          Danh sách item ({rows.length})
        </div>

        <div className="menu-table menu-table-list">
          <div className="menu-th">Tên món</div>
          <div className="menu-th">SKU</div>
          <div className="menu-th">Giá</div>
          <div className="menu-th">Sort</div>
          <div className="menu-th">Trạng thái</div>
          <div className="menu-th" style={{ textAlign: "right" }}>Thao tác</div>

          {rows.map((r) => {
            const sku = r.sku || slugifySKU(r.name);
            const isBusy = busySku === sku;

            return (
              <React.Fragment key={sku}>
                <div className="menu-td">
                  <input
                    className="input"
                    value={r.name || ""}
                    onChange={(e) => patchRowBySku(sku, { name: e.target.value })}
                    placeholder="Tên món..."
                    disabled={isBusy || adding}
                  />
                </div>

                <div className="menu-td">
                  <div className="sku-pill" title={sku}>{sku || "-"}</div>
                </div>

                <div className="menu-td">
                  <input
                    className="input"
                    inputMode="numeric"
                    value={String(toInt(r.price, 0))}
                    onChange={(e) => patchRowBySku(sku, { price: toInt(e.target.value, 0) })}
                    disabled={isBusy || adding}
                  />
                </div>

                <div className="menu-td">
                  <input
                    className="input"
                    inputMode="numeric"
                    value={String(toInt(r.sort_order, 0))}
                    onChange={(e) => patchRowBySku(sku, { sort_order: toInt(e.target.value, 0) })}
                    disabled={isBusy || adding}
                  />
                </div>

                <div className="menu-td">
                  <button
                    className={`btn ${r.active ? "primary" : ""}`}
                    onClick={() => toggleActive(sku, !r.active)}
                    disabled={isBusy || adding}
                  >
                    {isBusy ? "..." : r.active ? "Đang bán" : "Tạm ẩn"}
                  </button>
                </div>

                <div className="menu-td" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button
                    className="btn danger"
                    disabled={isBusy || adding}
                    onClick={() => deleteHard(sku, r.name)}
                  >
                    {isBusy ? "..." : "Xoá"}
                  </button>
                </div>
              </React.Fragment>
            );
          })}

          {rows.length === 0 ? (
            <div className="muted" style={{ gridColumn: "1 / -1", padding: "10px 0" }}>
              Chưa có item nào.
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
