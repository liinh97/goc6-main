import React, { useMemo, useState } from "react";

function parseCsvSkus(s) {
  return (s || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

function joinCsvSkus(arr) {
  return (arr || []).map((x) => String(x).trim()).filter(Boolean).join(", ");
}

export default function BestSellerPanel({
  ownerMenu,
  bsInfo,
  bsInput,
  onBsInputChange,
  onSaveManual,
  onSetMode,
}) {
  const mode = (bsInfo?.mode || "?").toUpperCase();
  const isManual = mode === "MANUAL";

  const [pickedSku, setPickedSku] = useState("");

  const menuItems = useMemo(() => {
    const arr = Array.isArray(ownerMenu) ? ownerMenu : [];
    return arr
      .filter((it) => it && it.sku)
      .map((it) => ({
        sku: String(it.sku),
        name: it.name || it.title || it.label || "",
        active: it.active !== false,
      }));
  }, [ownerMenu]);

  const selectedSkus = useMemo(() => parseCsvSkus(bsInput), [bsInput]);
  const selectedSet = useMemo(() => new Set(selectedSkus), [selectedSkus]);

  const isFull = selectedSkus.length >= 3;

  const availableOptions = useMemo(() => {
    return menuItems
      .filter((it) => !selectedSet.has(it.sku))
      .sort((a, b) => Number(b.active) - Number(a.active));
  }, [menuItems, selectedSet]);

  const toggleMode = () => {
    onSetMode(isManual ? "AUTO" : "MANUAL");
  };

  const addSkuBySelect = (sku) => {
    if (!isManual) return;
    if (!sku) return;

    const v = String(sku).trim();
    if (!v) return;
    if (selectedSet.has(v)) return;
    if (selectedSkus.length >= 3) return;

    const next = [...selectedSkus, v];
    onBsInputChange(joinCsvSkus(next));

    // reset select về placeholder để lần sau chọn tiếp
    setPickedSku("");
  };

  const removeSku = (sku) => {
    if (!isManual) return;
    const next = selectedSkus.filter((x) => x !== sku);
    onBsInputChange(joinCsvSkus(next));
  };

  const canSave = isManual && selectedSkus.length > 0 && selectedSkus.length <= 3;

  return (
    <div className="card">
      <div className="h3" style={{ margin: 0 }}>Best seller</div>

      <div className="row" style={{ marginTop: 10, alignItems: "center", gap: 10 }}>
        <div className="muted">
          Mode: <b>{mode}</b>
        </div>

        {/* 1 nút toggle */}
        <button className="btn" onClick={toggleMode} title="Chuyển mode">
          {isManual ? "Đổi sang AUTO" : "Đổi sang MANUAL"}
        </button>
      </div>

      <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>
        Override: {(bsInfo?.override_skus || []).join(", ") || "(none)"}
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        Default: {(bsInfo?.default_skus || []).join(", ") || "(none)"}
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        Auto: {(bsInfo?.auto_skus || []).join(", ") || "(none)"}
      </div>

      <div style={{ marginTop: 14 }}>
        <div style={{ fontWeight: 900 }}>
          Chọn thủ công (tối đa 3 món)
        </div>

        {/* Select = add luôn */}
        <div className="row" style={{ marginTop: 8, gap: 8 }}>
          <select
            className="input"
            value={pickedSku}
            onChange={(e) => addSkuBySelect(e.target.value)}
            disabled={!isManual || isFull}
            title={
              !isManual
                ? "Chuyển sang MANUAL để chọn"
                : isFull
                  ? "Đã đủ 3 món (xoá bớt để chọn tiếp)"
                  : "Chọn là thêm luôn"
            }
          >
            <option value="">
              {!ownerMenu
                ? "Đang tải menu..."
                : !isManual
                  ? "Đang AUTO (khóa chọn)"
                  : isFull
                    ? "Đã đủ 3 món"
                    : (availableOptions.length ? "Chọn 1 món..." : "Không còn option")}
            </option>

            {availableOptions.map((it) => (
              <option key={it.sku} value={it.sku}>
                {it.sku}
                {it.name ? ` — ${it.name}` : ""}
                {it.active ? "" : " (inactive)"}
              </option>
            ))}
          </select>

          <div className="muted" style={{ fontSize: 12, alignSelf: "center" }}>
            {selectedSkus.length}/3
          </div>
        </div>

        {/* Selected list */}
        <div style={{ marginTop: 10 }}>
          {selectedSkus.length === 0 ? (
            <div className="muted" style={{ fontSize: 12 }}>(Chưa chọn món nào)</div>
          ) : (
            <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
              {selectedSkus.map((sku) => (
                <div
                  key={sku}
                  className="row"
                  style={{
                    gap: 8,
                    alignItems: "center",
                    padding: "6px 10px",
                    border: "1px solid rgba(0,0,0,0.08)",
                    borderRadius: 10,
                  }}
                >
                  <div style={{ fontWeight: 700 }}>{sku}</div>
                  <button
                    className="btn"
                    onClick={() => removeSku(sku)}
                    disabled={!isManual}
                    title="Gỡ món này"
                    style={{ padding: "4px 8px" }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="row" style={{ marginTop: 12 }}>
          <button
            className="btn primary"
            onClick={onSaveManual}
            disabled={!canSave}
            title={!isManual ? "Chuyển sang MANUAL để lưu override" : "Lưu override (manual)"}
          >
            Save
          </button>
        </div>

        {!isManual && (
          <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
            AUTO đang bật → phần chọn manual bị khoá.
          </div>
        )}
      </div>
    </div>
  );
}
