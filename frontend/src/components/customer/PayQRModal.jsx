import React, { useMemo } from "react";

export default function PayQRModal({ payQR, onClose }) {
  if (!payQR) return null;

  const qrSrc = useMemo(() => {
    // ưu tiên ảnh base64 từ BE
    if (payQR.qrDataURL) return payQR.qrDataURL;

    // fallback nếu BE chỉ trả text payload
    if (payQR.qrCodeText) {
      return `https://chart.googleapis.com/chart?cht=qr&chs=520x520&chl=${encodeURIComponent(payQR.qrCodeText)}`;
    }

    // legacy fallback (nếu bạn còn dùng qr_text)
    if (payQR.qr_text) {
      return `https://chart.googleapis.com/chart?cht=qr&chs=520x520&chl=${encodeURIComponent(payQR.qr_text)}`;
    }

    return "";
  }, [payQR]);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 14,
        zIndex: 80,
      }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="card"
        style={{
          width: 520,
          maxWidth: "100%",
          padding: 16,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* QR area */}
        <div
          style={{
            width: "100%",
            aspectRatio: "1 / 1",
            borderRadius: 16,
            border: "1px solid var(--border)",
            background: "rgba(255,255,255,.04)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          {qrSrc ? (
            <img
              src={qrSrc}
              alt="QR"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                display: "block",
              }}
            />
          ) : (
            <div className="muted" style={{ textAlign: "center", padding: 16 }}>
              Không có dữ liệu QR
            </div>
          )}
        </div>

        {/* Close button centered bottom */}
        <div style={{ display: "flex", justifyContent: "center" }}>
          <button className="btn" onClick={onClose} style={{ minWidth: 140 }}>
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
