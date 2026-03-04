import React, { useEffect } from "react";

export default function Toast({ message, onClose, ms = 2200 }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => onClose?.(), ms);
    return () => clearTimeout(t);
  }, [message, ms, onClose]);

  if (!message) return null;

  return (
    <div className="toastWrap" onMouseDown={onClose}>
      <div className="toastCard" onMouseDown={(e) => e.stopPropagation()}>
        <div className="toastText">{message}</div>
        <button className="toastClose" onClick={onClose} aria-label="Đóng">✕</button>
      </div>
    </div>
  );
}

