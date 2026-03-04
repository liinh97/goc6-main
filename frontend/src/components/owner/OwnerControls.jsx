import React from "react";

export default function OwnerControls({
  adminKey,
  compact,
  voiceOn,
  onReload,
  onCompactChange,
  onVoiceChange,
  onTestVoice,
}) {
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div className="row">
        <button className="btn" onClick={onReload}>Reload</button>

        <label className="row" style={{ gap: 6 }}>
          <input type="checkbox" checked={compact} onChange={(e) => onCompactChange(e.target.checked)} />
          <span>Compact</span>
        </label>

        <label className="row" style={{ gap: 6 }}>
          <input type="checkbox" checked={voiceOn} onChange={(e) => onVoiceChange(e.target.checked)} />
          <span>Voice</span>
        </label>

        {voiceOn && <button className="btn" onClick={onTestVoice}>Test voice</button>}
      </div>
    </div>
  );
}
