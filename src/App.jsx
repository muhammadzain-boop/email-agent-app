import { useState } from "react";
import EmailAgent from "../email-agent";

const LS_KEY = "anthropic_key";

export default function App() {
  const [apiKey, setApiKey] = useState(() => localStorage.getItem(LS_KEY) || "");
  const [input, setInput] = useState("");
  const [saved, setSaved] = useState(!!localStorage.getItem(LS_KEY));

  const saveKey = () => {
    const k = input.trim();
    if (!k) return;
    localStorage.setItem(LS_KEY, k);
    setApiKey(k);
    setSaved(true);
  };

  const resetKey = () => {
    localStorage.removeItem(LS_KEY);
    setApiKey("");
    setInput("");
    setSaved(false);
  };

  if (!saved) {
    return (
      <div style={{
        minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
        background: "#f5f6f8", fontFamily: "'Inter','Segoe UI',sans-serif"
      }}>
        <div style={{
          background: "#fff", borderRadius: 14, padding: "36px 40px", maxWidth: 420, width: "100%",
          boxShadow: "0 8px 40px #00000014", border: "1.5px solid #e2e6ed"
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 22 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 9, background: "#1a2b4a",
              display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17, color: "#fff"
            }}>✉</div>
            <div>
              <div style={{ fontFamily: "'Georgia',serif", fontWeight: 700, fontSize: 18, color: "#1a2b4a" }}>MailMind</div>
              <div style={{ fontSize: 9, color: "#9aaabb", letterSpacing: 2.5 }}>EMAIL AGENT</div>
            </div>
          </div>

          <div style={{ fontSize: 14, fontWeight: 600, color: "#1a2233", marginBottom: 6 }}>
            Enter your Anthropic API Key
          </div>
          <div style={{ fontSize: 12, color: "#5a6880", marginBottom: 16, lineHeight: 1.7 }}>
            Your key is stored only in your browser's localStorage and never sent anywhere except directly to the Anthropic API.
          </div>

          <input
            type="password"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === "Enter" && saveKey()}
            placeholder="sk-ant-..."
            style={{
              width: "100%", border: "1.5px solid #e2e6ed", borderRadius: 8,
              padding: "10px 13px", fontSize: 13, fontFamily: "inherit", outline: "none",
              color: "#1a2233", marginBottom: 12, boxSizing: "border-box"
            }}
            autoFocus
          />
          <button
            onClick={saveKey}
            disabled={!input.trim()}
            style={{
              width: "100%", background: "#1a2b4a", border: "none", color: "#fff",
              padding: "11px", fontWeight: 600, fontSize: 13, cursor: "pointer",
              borderRadius: 8, fontFamily: "inherit", opacity: !input.trim() ? 0.4 : 1
            }}
          >
            Save & Launch MailMind →
          </button>

          <div style={{ marginTop: 16, fontSize: 11, color: "#9aaabb", lineHeight: 1.8 }}>
            Get a key at{" "}
            <a href="https://console.anthropic.com" target="_blank" rel="noreferrer"
              style={{ color: "#1a6ef5" }}>console.anthropic.com</a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ position: "relative" }}>
      <EmailAgent apiKey={apiKey} />
      <button
        onClick={resetKey}
        title="Change API key"
        style={{
          position: "fixed", bottom: 14, right: 14, zIndex: 9999,
          background: "#f0f2f6", border: "1.5px solid #e2e6ed", borderRadius: 8,
          padding: "5px 11px", fontSize: 11, color: "#5a6880", cursor: "pointer",
          fontFamily: "'Inter','Segoe UI',sans-serif"
        }}
      >
        🔑 Change key
      </button>
    </div>
  );
}
