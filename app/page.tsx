"use client"

import { useState, useRef, useCallback } from "react"

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
type AuthType   = "none" | "bearer" | "basic" | "api_key"
type ReqTab     = "params" | "headers" | "auth" | "body"
type ResTab     = "body" | "headers" | "info"
type AppTab     = "request" | "tests" | "history"

type KV = { id: string; key: string; value: string; enabled: boolean }

type AuthConfig = {
  type: AuthType
  token: string
  username: string
  password: string
  keyName: string
  keyValue: string
}

type RequestDef = {
  id: string
  name: string
  method: HttpMethod
  url: string
  params: KV[]
  headers: KV[]
  auth: AuthConfig
  body: string
  bodyEnabled: boolean
}

type LiveResponse = {
  status_code: number
  elapsed_ms: number
  headers: Record<string, string>
  content_type: string
  body_raw: string
  body_json: any
  ok: boolean
  url: string
  redirected: boolean
} | null

type TestDef = {
  id: string
  name: string
  method: HttpMethod
  url: string
  expected_status: number
  response_time_ms: number
  required_fields: string
  headers: KV[]
  auth: AuthConfig
  body: string
  tags: string
}

type TestReport = {
  passed: number; failed: number; errors: number
  total_tests: number; pass_rate: string; generated_at: string
  results: any[]; failures: any[]
}

type HistoryEntry = {
  id: string
  method: HttpMethod
  url: string
  status: number
  elapsed_ms: number
  ts: string
  response: LiveResponse
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

const uid   = () => Math.random().toString(36).slice(2, 9)
const newKV = (): KV => ({ id: uid(), key: "", value: "", enabled: true })

const blankAuth = (): AuthConfig => ({
  type: "none", token: "", username: "", password: "",
  keyName: "X-API-Key", keyValue: "",
})

const blankRequest = (): RequestDef => ({
  id: uid(), name: "New Request", method: "GET", url: "",
  params: [newKV()], headers: [newKV()],
  auth: blankAuth(), body: "", bodyEnabled: false,
})

const blankTest = (): TestDef => ({
  id: uid(), name: "", method: "GET", url: "",
  expected_status: 200, response_time_ms: 3000,
  required_fields: "", headers: [newKV()],
  auth: blankAuth(), body: "", tags: "",
})

const METHOD_CLR: Record<string, string> = {
  GET: "#10b981", POST: "#3b82f6", PUT: "#f59e0b",
  PATCH: "#8b5cf6", DELETE: "#f43f5e",
}

const STATUS_CLR = (s: number) =>
  s < 200 ? "#64748b" : s < 300 ? "#10b981" : s < 400 ? "#3b82f6" : s < 500 ? "#f59e0b" : "#f43f5e"

function syntaxHighlight(json: any): string {
  const str = JSON.stringify(json, null, 2)
  return str.replace(
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
    (match) => {
      let cls = "json-num"
      if (/^"/.test(match)) cls = /:$/.test(match) ? "json-key" : "json-str"
      else if (/true|false/.test(match)) cls = "json-bool"
      else if (/null/.test(match)) cls = "json-null"
      return `<span class="${cls}">${match}</span>`
    }
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────────────────────

function KVEditor({
  rows, onChange, placeholder = ["Key", "Value"]
}: {
  rows: KV[]
  onChange: (rows: KV[]) => void
  placeholder?: [string, string]
}) {
  const update = (id: string, field: keyof KV, val: any) =>
    onChange(rows.map(r => r.id === id ? { ...r, [field]: val } : r))

  const addRow = () => onChange([...rows, newKV()])
  const remove = (id: string) => onChange(rows.filter(r => r.id !== id))

  return (
    <div className="kv-editor">
      {rows.map(row => (
        <div key={row.id} className="kv-row">
          <input
            type="checkbox" checked={row.enabled}
            onChange={e => update(row.id, "enabled", e.target.checked)}
            className="kv-check"
          />
          <input
            className="kv-input kv-key" placeholder={placeholder[0]}
            value={row.key} onChange={e => update(row.id, "key", e.target.value)}
          />
          <input
            className="kv-input kv-val" placeholder={placeholder[1]}
            value={row.value} onChange={e => update(row.id, "value", e.target.value)}
          />
          <button className="kv-del" onClick={() => remove(row.id)}>✕</button>
        </div>
      ))}
      <button className="kv-add" onClick={addRow}>+ Add row</button>
    </div>
  )
}

function AuthEditor({ auth, onChange }: { auth: AuthConfig; onChange: (a: AuthConfig) => void }) {
  const set = (f: keyof AuthConfig, v: string) => onChange({ ...auth, [f]: v })
  return (
    <div className="auth-editor">
      <div className="auth-types">
        {(["none","bearer","basic","api_key"] as AuthType[]).map(t => (
          <button key={t}
            className={`auth-type-btn ${auth.type === t ? "auth-type-btn--active" : ""}`}
            onClick={() => set("type", t)}
          >
            {t === "none" ? "No Auth" : t === "bearer" ? "Bearer Token"
              : t === "basic" ? "Basic Auth" : "API Key"}
          </button>
        ))}
      </div>

      {auth.type === "bearer" && (
        <div className="auth-fields">
          <label className="field-label">Bearer Token</label>
          <input className="input" placeholder="eyJhbGciOiJIUzI1NiIs…"
            value={auth.token} onChange={e => set("token", e.target.value)} />
          <p className="auth-hint">Sent as: <code>Authorization: Bearer &lt;token&gt;</code></p>
        </div>
      )}

      {auth.type === "basic" && (
        <div className="auth-fields auth-fields--row">
          <div className="field-group field-group--grow">
            <label className="field-label">Username</label>
            <input className="input" placeholder="username"
              value={auth.username} onChange={e => set("username", e.target.value)} />
          </div>
          <div className="field-group field-group--grow">
            <label className="field-label">Password</label>
            <input className="input" type="password" placeholder="••••••••"
              value={auth.password} onChange={e => set("password", e.target.value)} />
          </div>
        </div>
      )}

      {auth.type === "api_key" && (
        <div className="auth-fields auth-fields--row">
          <div className="field-group" style={{ width: 200 }}>
            <label className="field-label">Header Name</label>
            <input className="input" placeholder="X-API-Key"
              value={auth.keyName} onChange={e => set("keyName", e.target.value)} />
          </div>
          <div className="field-group field-group--grow">
            <label className="field-label">Key Value</label>
            <input className="input" placeholder="your-api-key-here"
              value={auth.keyValue} onChange={e => set("keyValue", e.target.value)} />
          </div>
        </div>
      )}

      {auth.type === "none" && (
        <p className="auth-hint auth-hint--center">No authentication will be sent with this request.</p>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Main component
// ─────────────────────────────────────────────────────────────────────────────

export default function Home() {
  const [appTab, setAppTab]         = useState<AppTab>("request")
  const [req, setReq]               = useState<RequestDef>(blankRequest())
  const [reqTab, setReqTab]         = useState<ReqTab>("params")
  const [resTab, setResTab]         = useState<ResTab>("body")
  const [firing, setFiring]         = useState(false)
  const [liveRes, setLiveRes]       = useState<LiveResponse>(null)
  const [liveErr, setLiveErr]       = useState<string | null>(null)
  const [history, setHistory]       = useState<HistoryEntry[]>([])
  const [tests, setTests]           = useState<TestDef[]>([blankTest()])
  const [report, setReport]         = useState<TestReport | null>(null)
  const [running, setRunning]       = useState(false)
  const [testErr, setTestErr]       = useState<string | null>(null)
  const [expandedTests, setExpandedTests] = useState<Set<string>>(new Set())
  const [bodyFmt, setBodyFmt]       = useState<"pretty"|"raw">("pretty")
  const [showPwds, setShowPwds]     = useState(false)

  const urlRef = useRef<HTMLInputElement>(null)

  // ── request mutations ──
  const setField = (f: keyof RequestDef, v: any) => setReq(r => ({ ...r, [f]: v }))

  // ── build payload for /fire ──
  const buildFirePayload = (r: RequestDef) => ({
    method: r.method,
    url: r.url.trim(),
    params: Object.fromEntries(
      r.params.filter(p => p.enabled && p.key).map(p => [p.key, p.value])
    ),
    headers: Object.fromEntries(
      r.headers.filter(h => h.enabled && h.key).map(h => [h.key, h.value])
    ),
    body: r.bodyEnabled && r.body
      ? (() => { try { return JSON.parse(r.body) } catch { return r.body } })()
      : null,
    auth_type:      r.auth.type,
    auth_token:     r.auth.token,
    auth_username:  r.auth.username,
    auth_password:  r.auth.password,
    auth_key_name:  r.auth.keyName,
    auth_key_value: r.auth.keyValue,
  })

  const fire = async () => {
    if (!req.url.trim()) { urlRef.current?.focus(); return }
    setFiring(true); setLiveRes(null); setLiveErr(null)
    try {
      const res = await fetch("http://127.0.0.1:8000/fire", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildFirePayload(req)),
      })
      if (!res.ok) { const e = await res.json(); throw new Error(e.detail) }
      const data: LiveResponse = await res.json()
      setLiveRes(data)
      setResTab("body")
      setHistory(prev => [{
        id: uid(), method: req.method, url: req.url,
        status: data!.status_code, elapsed_ms: data!.elapsed_ms,
        ts: new Date().toLocaleTimeString(), response: data,
      }, ...prev.slice(0, 49)])
    } catch (e: any) { setLiveErr(e.message) }
    setFiring(false)
  }

  const runTests = async () => {
    const invalid = tests.filter(t => !t.name.trim() || !t.url.trim())
    if (invalid.length) { setTestErr("Every test needs a name and URL."); return }
    setRunning(true); setTestErr(null); setReport(null)
    try {
      const payload = tests.map(t => ({
        name: t.name.trim(), method: t.method, url: t.url.trim(),
        expected_status: t.expected_status, response_time_ms: t.response_time_ms,
        required_fields: t.required_fields.split(",").map(s => s.trim()).filter(Boolean),
        headers: Object.fromEntries(t.headers.filter(h => h.enabled && h.key).map(h => [h.key, h.value])),
        body: t.body ? (() => { try { return JSON.parse(t.body) } catch { return null } })() : null,
        tags: t.tags.split(",").map(s => s.trim()).filter(Boolean),
        auth_type: t.auth.type, auth_token: t.auth.token,
        auth_username: t.auth.username, auth_password: t.auth.password,
        auth_key_name: t.auth.keyName, auth_key_value: t.auth.keyValue,
      }))
      const res = await fetch("http://127.0.0.1:8000/run-tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      if (!res.ok) { const e = await res.json(); throw new Error(e.detail) }
      setReport(await res.json())
    } catch (e: any) { setTestErr(e.message) }
    setRunning(false)
  }

  const toggleTestRow = (name: string) =>
    setExpandedTests(prev => { const n = new Set(prev); n.has(name) ? n.delete(name) : n.add(name); return n })

  const addTest    = () => setTests(p => [...p, blankTest()])
  const removeTest = (id: string) => setTests(p => p.length > 1 ? p.filter(t => t.id !== id) : p)
  const updateTest = (id: string, f: keyof TestDef, v: any) =>
    setTests(p => p.map(t => t.id === id ? { ...t, [f]: v } : t))

  const passRate = report ? Math.round(report.passed / Math.max(report.total_tests, 1) * 100) : 0

  // ── active param count badges ──
  const activeParams  = req.params.filter(p => p.enabled && p.key).length
  const activeHeaders = req.headers.filter(h => h.enabled && h.key).length
  const hasAuth       = req.auth.type !== "none"

  return (
    <div className="app">

      {/* ══ HEADER ══ */}
      <header className="hdr">
        <div className="hdr-left">
          <div className="logo">
            <span className="logo-dot" />
            <span className="logo-word">APIForge</span>
          </div>
          <nav className="nav">
            {(["request","tests","history"] as AppTab[]).map(t => (
              <button key={t}
                className={`nav-btn ${appTab === t ? "nav-btn--on" : ""}`}
                onClick={() => setAppTab(t)}
              >
                {t === "request" ? "⚡ Live Request"
                  : t === "tests"   ? `🧪 Test Suite${report ? ` (${report.passed}/${report.total_tests})` : ""}`
                  : `🕘 History${history.length ? ` (${history.length})` : ""}`}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <div className="body">

        {/* ════════════════ LIVE REQUEST ════════════════ */}
        {appTab === "request" && (
          <div className="pane-wrap">

            {/* LEFT — request builder */}
            <div className="left-pane">

              {/* request name */}
              <input className="req-name-input"
                value={req.name}
                onChange={e => setField("name", e.target.value)}
                placeholder="Request name…"
              />

              {/* method + url bar */}
              <div className="url-bar">
                <select className="method-sel"
                  value={req.method}
                  style={{ color: METHOD_CLR[req.method] }}
                  onChange={e => setField("method", e.target.value as HttpMethod)}
                >
                  {["GET","POST","PUT","PATCH","DELETE"].map(m => (
                    <option key={m} style={{ color: METHOD_CLR[m] }}>{m}</option>
                  ))}
                </select>
                <input ref={urlRef}
                  className="url-input" placeholder="https://api.example.com/endpoint"
                  value={req.url} onChange={e => setField("url", e.target.value)}
                  onKeyDown={e => e.key === "Enter" && fire()}
                />
                <button className={`send-btn ${firing ? "send-btn--loading" : ""}`}
                  onClick={fire} disabled={firing}>
                  {firing ? <><span className="spin" /> Sending</> : "Send ▶"}
                </button>
              </div>

              {/* request tabs */}
              <div className="rtabs">
                {(["params","headers","auth","body"] as ReqTab[]).map(t => (
                  <button key={t}
                    className={`rtab ${reqTab === t ? "rtab--on" : ""}`}
                    onClick={() => setReqTab(t)}
                  >
                    {t === "params"  ? `Params${activeParams  ? ` (${activeParams})`  : ""}` : ""}
                    {t === "headers" ? `Headers${activeHeaders ? ` (${activeHeaders})` : ""}` : ""}
                    {t === "auth"    ? `Auth${hasAuth ? " ●" : ""}` : ""}
                    {t === "body"    ? `Body${req.bodyEnabled ? " ●" : ""}` : ""}
                  </button>
                ))}
              </div>

              <div className="rtab-content">
                {reqTab === "params" && (
                  <KVEditor rows={req.params} onChange={v => setField("params", v)} />
                )}
                {reqTab === "headers" && (
                  <KVEditor rows={req.headers} onChange={v => setField("headers", v)}
                    placeholder={["Header name", "Header value"]} />
                )}
                {reqTab === "auth" && (
                  <AuthEditor auth={req.auth} onChange={v => setField("auth", v)} />
                )}
                {reqTab === "body" && (
                  <div className="body-tab">
                    <div className="body-tab-top">
                      <label className="toggle-label">
                        <input type="checkbox" checked={req.bodyEnabled}
                          onChange={e => setField("bodyEnabled", e.target.checked)} />
                        Send body
                      </label>
                      <span className="body-hint">JSON only</span>
                    </div>
                    <textarea
                      className={`body-editor ${!req.bodyEnabled ? "body-editor--dim" : ""}`}
                      disabled={!req.bodyEnabled}
                      value={req.body}
                      onChange={e => setField("body", e.target.value)}
                      placeholder={'{\n  "key": "value"\n}'}
                      rows={10}
                      spellCheck={false}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT — response pane */}
            <div className="right-pane">
              <div className="res-header">
                <span className="res-title">Response</span>
                {liveRes && (
                  <div className="res-meta">
                    <span className="res-status" style={{ color: STATUS_CLR(liveRes.status_code) }}>
                      {liveRes.status_code}
                    </span>
                    <span className="res-time">{liveRes.elapsed_ms} ms</span>
                    {liveRes.redirected && <span className="res-badge">redirected</span>}
                  </div>
                )}
              </div>

              {liveErr && (
                <div className="res-error">
                  <span className="res-error-icon">⚠</span>
                  <div>
                    <div className="res-error-title">Request failed</div>
                    <div className="res-error-msg">{liveErr}</div>
                  </div>
                </div>
              )}

              {!liveRes && !liveErr && !firing && (
                <div className="res-empty">
                  <div className="res-empty-icon">◎</div>
                  <p>Enter a URL and click <strong>Send</strong></p>
                </div>
              )}

              {firing && (
                <div className="res-empty">
                  <div className="loading-ring" />
                  <p>Sending request…</p>
                </div>
              )}

              {liveRes && (
                <>
                  <div className="rtabs">
                    {(["body","headers","info"] as ResTab[]).map(t => (
                      <button key={t}
                        className={`rtab ${resTab === t ? "rtab--on" : ""}`}
                        onClick={() => setResTab(t)}
                      >
                        {t === "body"    ? "Body" : ""}
                        {t === "headers" ? `Headers (${Object.keys(liveRes.headers).length})` : ""}
                        {t === "info"    ? "Info" : ""}
                      </button>
                    ))}
                    {resTab === "body" && liveRes.body_json && (
                      <div className="body-fmt-toggle">
                        <button className={bodyFmt === "pretty" ? "fmt-on" : ""} onClick={() => setBodyFmt("pretty")}>Pretty</button>
                        <button className={bodyFmt === "raw"    ? "fmt-on" : ""} onClick={() => setBodyFmt("raw")}>Raw</button>
                      </div>
                    )}
                  </div>

                  <div className="res-body-wrap">
                    {resTab === "body" && (
                      liveRes.body_json && bodyFmt === "pretty"
                        ? <pre className="json-viewer"
                            dangerouslySetInnerHTML={{ __html: syntaxHighlight(liveRes.body_json) }} />
                        : <pre className="raw-viewer">{liveRes.body_raw || "(empty body)"}</pre>
                    )}

                    {resTab === "headers" && (
                      <table className="hdr-table">
                        <thead><tr><th>Header</th><th>Value</th></tr></thead>
                        <tbody>
                          {Object.entries(liveRes.headers).map(([k, v]) => (
                            <tr key={k}>
                              <td className="hdr-key">{k}</td>
                              <td className="hdr-val">{v}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}

                    {resTab === "info" && (
                      <div className="info-table">
                        {[
                          ["Status Code",    liveRes.status_code],
                          ["Response Time",  `${liveRes.elapsed_ms} ms`],
                          ["Content-Type",   liveRes.content_type],
                          ["Final URL",      liveRes.url],
                          ["Redirected",     liveRes.redirected ? "Yes" : "No"],
                          ["Response OK",    liveRes.ok ? "Yes" : "No"],
                        ].map(([k, v]) => (
                          <div key={String(k)} className="info-row">
                            <span className="info-key">{k}</span>
                            <span className="info-val">{v}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ════════════════ TEST SUITE ════════════════ */}
        {appTab === "tests" && (
          <div className="tests-pane">

            <div className="tests-top">
              <div>
                <h2 className="section-h">Test Suite</h2>
                <p className="section-sub">Define tests with assertions — auth, headers, required fields</p>
              </div>
              <div style={{ display:"flex", gap:10 }}>
                <button className="btn-sec" onClick={addTest}>+ Add Test</button>
                <button className={`btn-run-all ${running?"btn-run-all--busy":""}`}
                  onClick={runTests} disabled={running}>
                  {running ? <><span className="spin"/>Running…</> : `▶ Run ${tests.length} Test${tests.length!==1?"s":""}`}
                </button>
              </div>
            </div>

            {testErr && (
              <div className="error-bar">
                <span>⚠ {testErr}</span>
                <button onClick={() => setTestErr(null)}>✕</button>
              </div>
            )}

            {/* test cards */}
            <div className="test-cards">
              {tests.map((t, i) => (
                <TestCard key={t.id} test={t} idx={i}
                  onChange={(f, v) => updateTest(t.id, f, v)}
                  onRemove={() => removeTest(t.id)}
                />
              ))}
            </div>

            {/* report */}
            {report && (
              <div className="report">
                <div className="report-top">
                  <h3 className="section-h">Results</h3>
                  <span className="report-meta">{report.generated_at.replace("T"," ").slice(0,19)} UTC</span>
                </div>

                <div className="stat-grid">
                  {[
                    { label:"Total",    val: report.total_tests, cls:"blue" },
                    { label:"Passed",   val: report.passed,      cls:"green" },
                    { label:"Failed",   val: report.failed,      cls:"red" },
                    { label:"Errors",   val: report.errors,      cls:"amber" },
                    { label:"Pass Rate",val: report.pass_rate,   cls: passRate >= 80 ? "green" : "red" },
                  ].map(s => (
                    <div key={s.label} className={`stat-card stat-${s.cls}`}>
                      <div className="stat-lbl">{s.label}</div>
                      <div className="stat-num">{s.val}</div>
                    </div>
                  ))}
                </div>

                <div className="prog-wrap">
                  <div className="prog-track">
                    <div className={`prog-fill prog-${passRate>=80?"green":"red"}`} style={{width:`${passRate}%`}}/>
                  </div>
                </div>

                <div className="res-table">
                  <div className="res-table-hdr">
                    <span>Status</span><span>Test</span><span>Method</span>
                    <span>Code</span><span>Time</span><span>Tags</span>
                  </div>
                  {report.results.map((r: any, i: number) => {
                    const cls = r.status==="PASSED"?"pass":r.status==="FAILED"?"fail":"err"
                    const exp = expandedTests.has(r.test)
                    const hasDet = r.failures?.length || r.error
                    return (
                      <div key={i} className={`rrow rrow--${cls} ${hasDet?"rrow--click":""}`}
                        onClick={() => hasDet && toggleTestRow(r.test)}>
                        <div className="rrow-main">
                          <span className={`rbadge rbadge--${cls}`}>
                            {r.status==="PASSED"?"PASS":r.status==="FAILED"?"FAIL":"ERR"}
                          </span>
                          <span className="rname">{r.test}</span>
                          <span className="mchip" style={{color:METHOD_CLR[r.method]||"#888"}}>{r.method}</span>
                          <span className="rmono">{r.http_status??"—"}</span>
                          <span className="rmono">{r.response_time_ms!=null?`${Math.round(r.response_time_ms)} ms`:"—"}</span>
                          <span className="tags-cell">
                            {(r.tags||[]).map((t:string)=><span key={t} className="tag-chip">{t}</span>)}
                            {hasDet && <span className="exp-icon">{exp?"▲":"▼"}</span>}
                          </span>
                        </div>
                        {exp && hasDet && (
                          <div className="rdetail">
                            {r.failures?.map((f:any,fi:number)=>(
                              <div key={fi} className="rfail">
                                <span className="rfail-check">{f.check}</span>
                                <span className="rfail-msg">{f.message}</span>
                              </div>
                            ))}
                            {r.error&&<div className="rfail rfail--err">
                              <span className="rfail-check">error</span>
                              <span className="rfail-msg">{r.error}</span>
                            </div>}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ════════════════ HISTORY ════════════════ */}
        {appTab === "history" && (
          <div className="history-pane">
            <div className="tests-top">
              <h2 className="section-h">Request History</h2>
              {history.length > 0 && (
                <button className="btn-sec" onClick={() => setHistory([])}>Clear</button>
              )}
            </div>
            {history.length === 0 && (
              <div className="empty-state">
                <div className="empty-icon">◎</div>
                <p>No requests yet — send some from Live Request</p>
              </div>
            )}
            {history.map(h => (
              <div key={h.id} className="hist-row"
                onClick={() => {
                  setLiveRes(h.response)
                  setReq(r => ({ ...r, method: h.method, url: h.url }))
                  setAppTab("request")
                }}
              >
                <span className="mchip" style={{color:METHOD_CLR[h.method]}}>{h.method}</span>
                <span className="hist-url">{h.url}</span>
                <span className="res-status" style={{color:STATUS_CLR(h.status)}}>{h.status}</span>
                <span className="hist-time-ms">{h.elapsed_ms} ms</span>
                <span className="hist-ts">{h.ts}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <style jsx global>{`
        @import url('https://fonts.googleapis.com/css2?family=Syne:wght@700;800&family=JetBrains+Mono:wght@400;500&family=DM+Sans:wght@300;400;500;600&display=swap');

        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
        :root{
          --bg:#07090e;--s1:#0c0f17;--s2:#121720;--s3:#1a2030;
          --b1:#1e2638;--b2:#2a3550;--b3:#384460;
          --tx:#dde3ef;--m1:#7a8aaa;--m2:#4a5870;
          --acc:#10b981;--acc2:rgba(16,185,129,.12);
          --red:#f43f5e;--red2:rgba(244,63,94,.1);
          --amb:#f59e0b;--amb2:rgba(245,158,11,.1);
          --blu:#3b82f6;--blu2:rgba(59,130,246,.1);
          --pur:#8b5cf6;
          --font:'DM Sans',sans-serif;
          --mono:'JetBrains Mono',monospace;
        }
        html,body{height:100%;background:var(--bg);color:var(--tx);font-family:var(--font)}
        .app{display:flex;flex-direction:column;height:100vh;overflow:hidden}

        /* header */
        .hdr{background:var(--s1);border-bottom:1px solid var(--b1);height:52px;display:flex;align-items:center;padding:0 1.5rem;flex-shrink:0;gap:2rem}
        .hdr-left{display:flex;align-items:center;gap:2rem;width:100%}
        .logo{display:flex;align-items:center;gap:8px;flex-shrink:0}
        .logo-dot{width:7px;height:7px;border-radius:50%;background:var(--acc);box-shadow:0 0 0 3px rgba(16,185,129,.2);animation:pulse 2s ease-in-out infinite}
        @keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.5;transform:scale(.75)}}
        .logo-word{font-family:'Syne',sans-serif;font-weight:800;font-size:1rem;letter-spacing:-.03em}
        .nav{display:flex;gap:2px}
        .nav-btn{font-family:var(--font);font-size:.78rem;font-weight:500;padding:.35rem .9rem;background:none;border:none;color:var(--m1);cursor:pointer;border-radius:6px;transition:all .15s;white-space:nowrap}
        .nav-btn:hover{color:var(--tx);background:var(--s2)}
        .nav-btn--on{color:var(--tx);background:var(--s3)}

        /* body */
        .body{flex:1;overflow:hidden;display:flex;flex-direction:column}

        /* ── live request ── */
        .pane-wrap{display:grid;grid-template-columns:1fr 1fr;height:100%;overflow:hidden}
        @media(max-width:900px){.pane-wrap{grid-template-columns:1fr;grid-template-rows:auto 1fr}}
        .left-pane{display:flex;flex-direction:column;padding:1.25rem;gap:.85rem;overflow-y:auto;border-right:1px solid var(--b1)}
        .right-pane{display:flex;flex-direction:column;overflow:hidden}

        .req-name-input{font-family:var(--font);font-size:.82rem;font-weight:500;padding:.4rem .75rem;background:transparent;border:none;border-bottom:1px solid var(--b1);color:var(--m1);outline:none;transition:border-color .15s}
        .req-name-input:focus{border-color:var(--b3);color:var(--tx)}

        .url-bar{display:flex;gap:8px;align-items:center}
        .method-sel{font-family:var(--mono);font-size:.78rem;font-weight:500;padding:.55rem .75rem;background:var(--s2);border:1px solid var(--b2);border-radius:8px;outline:none;cursor:pointer;min-width:96px;appearance:none;text-align:center;transition:border-color .15s}
        .method-sel:focus{border-color:var(--b3)}
        .url-input{flex:1;font-family:var(--mono);font-size:.82rem;padding:.55rem .9rem;background:var(--s2);border:1px solid var(--b2);border-radius:8px;color:var(--tx);outline:none;transition:border-color .15s}
        .url-input:focus{border-color:var(--acc)}
        .url-input::placeholder{color:var(--m2)}
        .send-btn{font-family:'Syne',sans-serif;font-weight:700;font-size:.78rem;letter-spacing:.04em;padding:.55rem 1.2rem;background:var(--acc);color:#fff;border:none;border-radius:8px;cursor:pointer;display:flex;align-items:center;gap:6px;transition:opacity .15s,transform .1s;white-space:nowrap;flex-shrink:0}
        .send-btn:hover:not(:disabled){opacity:.85;transform:translateY(-1px)}
        .send-btn:disabled{opacity:.45;cursor:not-allowed}
        .spin{width:12px;height:12px;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:sp .7s linear infinite;flex-shrink:0}
        @keyframes sp{to{transform:rotate(360deg)}}

        /* request tabs */
        .rtabs{display:flex;gap:2px;padding:.5rem .9rem 0;border-bottom:1px solid var(--b1);flex-shrink:0;align-items:flex-end}
        .rtab{font-family:var(--font);font-size:.78rem;font-weight:500;padding:.4rem .75rem;background:none;border:none;border-bottom:2px solid transparent;color:var(--m1);cursor:pointer;margin-bottom:-1px;transition:color .15s,border-color .15s;white-space:nowrap}
        .rtab:hover{color:var(--tx)}
        .rtab--on{color:var(--tx);border-bottom-color:var(--acc)}
        .rtab-content{flex:1;overflow-y:auto;padding:.85rem .9rem}

        /* kv editor */
        .kv-editor{display:flex;flex-direction:column;gap:6px}
        .kv-row{display:flex;align-items:center;gap:6px}
        .kv-check{width:14px;height:14px;cursor:pointer;accent-color:var(--acc);flex-shrink:0}
        .kv-input{font-family:var(--mono);font-size:.78rem;padding:.42rem .7rem;background:var(--s2);border:1px solid var(--b1);border-radius:6px;color:var(--tx);outline:none;transition:border-color .15s}
        .kv-input:focus{border-color:var(--b3)}
        .kv-input::placeholder{color:var(--m2)}
        .kv-key{flex:1}
        .kv-val{flex:2}
        .kv-del{font-size:.75rem;padding:4px 7px;background:none;border:1px solid var(--b1);border-radius:5px;color:var(--m2);cursor:pointer;transition:all .15s;flex-shrink:0}
        .kv-del:hover{color:var(--red);border-color:rgba(244,63,94,.4)}
        .kv-add{font-family:var(--font);font-size:.75rem;color:var(--m1);background:none;border:1px dashed var(--b2);border-radius:6px;padding:.35rem .75rem;cursor:pointer;text-align:left;transition:all .15s;margin-top:2px}
        .kv-add:hover{color:var(--tx);border-color:var(--b3)}

        /* auth editor */
        .auth-editor{display:flex;flex-direction:column;gap:1rem}
        .auth-types{display:flex;gap:6px;flex-wrap:wrap}
        .auth-type-btn{font-family:var(--font);font-size:.75rem;font-weight:500;padding:.4rem .85rem;background:var(--s2);border:1px solid var(--b1);border-radius:999px;color:var(--m1);cursor:pointer;transition:all .15s}
        .auth-type-btn:hover{border-color:var(--b3);color:var(--tx)}
        .auth-type-btn--active{background:var(--acc2);border-color:rgba(16,185,129,.5);color:var(--acc)}
        .auth-fields{display:flex;flex-direction:column;gap:.65rem}
        .auth-fields--row{flex-direction:row;gap:12px}
        .auth-hint{font-size:.75rem;color:var(--m1);margin-top:2px}
        .auth-hint code{font-family:var(--mono);font-size:.72rem;background:var(--s3);padding:1px 5px;border-radius:4px}
        .auth-hint--center{text-align:center;padding:1.5rem 0;opacity:.7}

        /* body tab */
        .body-tab{display:flex;flex-direction:column;gap:.65rem}
        .body-tab-top{display:flex;align-items:center;justify-content:space-between}
        .toggle-label{display:flex;align-items:center;gap:7px;font-size:.8rem;color:var(--m1);cursor:pointer;user-select:none}
        .toggle-label input{accent-color:var(--acc)}
        .body-hint{font-size:.72rem;color:var(--m2)}
        .body-editor{font-family:var(--mono);font-size:.78rem;padding:.75rem;background:var(--s2);border:1px solid var(--b1);border-radius:8px;color:var(--tx);outline:none;resize:vertical;transition:border-color .15s;line-height:1.6;width:100%}
        .body-editor:focus{border-color:var(--b3)}
        .body-editor--dim{opacity:.4}
        .body-editor::placeholder{color:var(--m2)}

        /* ── response pane ── */
        .res-header{display:flex;align-items:center;justify-content:space-between;padding:.85rem 1.1rem;border-bottom:1px solid var(--b1);flex-shrink:0}
        .res-title{font-family:'Syne',sans-serif;font-weight:700;font-size:.85rem;color:var(--m1)}
        .res-meta{display:flex;align-items:center;gap:12px}
        .res-status{font-family:var(--mono);font-size:1rem;font-weight:500}
        .res-time{font-family:var(--mono);font-size:.78rem;color:var(--m1)}
        .res-badge{font-size:.65rem;padding:2px 7px;border-radius:999px;background:var(--amb2);color:var(--amb)}

        .res-error{display:flex;align-items:flex-start;gap:12px;margin:1rem;padding:1rem;background:var(--red2);border:1px solid rgba(244,63,94,.3);border-radius:10px}
        .res-error-icon{font-size:1.2rem;color:var(--red)}
        .res-error-title{font-weight:500;font-size:.85rem;color:var(--red);margin-bottom:3px}
        .res-error-msg{font-family:var(--mono);font-size:.75rem;color:var(--m1)}

        .res-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;color:var(--m2);font-size:.85rem;gap:.75rem;text-align:center;padding:2rem}
        .res-empty-icon{font-size:2rem;opacity:.2}
        .res-empty strong{color:var(--m1)}
        .loading-ring{width:36px;height:36px;border:3px solid var(--acc2);border-top-color:var(--acc);border-radius:50%;animation:sp .8s linear infinite}

        .res-body-wrap{flex:1;overflow-y:auto;padding:.85rem 1.1rem}
        .body-fmt-toggle{margin-left:auto;display:flex;gap:2px}
        .body-fmt-toggle button{font-size:.7rem;padding:2px 8px;background:var(--s2);border:1px solid var(--b1);color:var(--m1);cursor:pointer;border-radius:4px;transition:all .15s}
        .body-fmt-toggle .fmt-on{background:var(--s3);color:var(--tx);border-color:var(--b3)}

        .json-viewer{font-family:var(--mono);font-size:.78rem;line-height:1.65;color:var(--tx);white-space:pre-wrap;word-break:break-all}
        .json-key{color:#79c0ff}.json-str{color:#a5d6ff}.json-num{color:#ff9a8b}.json-bool{color:#ffa657}.json-null{color:#768390}
        .raw-viewer{font-family:var(--mono);font-size:.75rem;line-height:1.65;color:var(--m1);white-space:pre-wrap;word-break:break-all}

        .hdr-table{width:100%;border-collapse:collapse;font-size:.78rem}
        .hdr-table th{text-align:left;padding:.4rem .6rem;font-size:.68rem;text-transform:uppercase;letter-spacing:.07em;color:var(--m2);border-bottom:1px solid var(--b1)}
        .hdr-table tr:hover td{background:var(--s2)}
        .hdr-key{font-family:var(--mono);color:var(--acc);padding:.4rem .6rem;width:40%;vertical-align:top}
        .hdr-val{font-family:var(--mono);color:var(--m1);padding:.4rem .6rem;word-break:break-all}

        .info-table{display:flex;flex-direction:column;gap:1px}
        .info-row{display:flex;padding:.55rem .25rem;border-bottom:1px solid var(--b1)}
        .info-key{font-size:.78rem;color:var(--m1);min-width:160px}
        .info-val{font-family:var(--mono);font-size:.78rem;color:var(--tx)}

        /* ── test suite ── */
        .tests-pane{padding:1.25rem 1.5rem;overflow-y:auto;height:100%}
        .tests-top{display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:1.25rem;gap:10px;flex-wrap:wrap}
        .section-h{font-family:'Syne',sans-serif;font-weight:700;font-size:1rem;color:var(--tx)}
        .section-sub{font-size:.75rem;color:var(--m1);margin-top:2px}

        .btn-sec{font-family:var(--font);font-size:.8rem;font-weight:500;padding:.45rem 1rem;background:var(--s2);border:1px solid var(--b2);border-radius:8px;color:var(--tx);cursor:pointer;transition:all .15s}
        .btn-sec:hover{background:var(--s3);border-color:var(--b3)}
        .btn-run-all{font-family:'Syne',sans-serif;font-weight:700;font-size:.8rem;letter-spacing:.04em;padding:.45rem 1.25rem;background:var(--acc);color:#fff;border:none;border-radius:8px;cursor:pointer;display:flex;align-items:center;gap:7px;transition:opacity .15s,transform .1s}
        .btn-run-all:hover:not(:disabled){opacity:.85;transform:translateY(-1px)}
        .btn-run-all:disabled{opacity:.4;cursor:not-allowed}
        .btn-run-all--busy{opacity:.75}

        .error-bar{display:flex;align-items:center;justify-content:space-between;padding:.65rem 1rem;background:var(--red2);border:1px solid rgba(244,63,94,.3);border-radius:8px;color:var(--red);font-size:.82rem;margin-bottom:1rem}
        .error-bar button{background:none;border:none;color:var(--red);cursor:pointer;opacity:.7}

        /* test cards */
        .test-cards{display:flex;flex-direction:column;gap:.85rem;margin-bottom:2rem}
        .tc{background:var(--s1);border:1px solid var(--b1);border-radius:12px;padding:1.1rem 1.25rem;transition:border-color .2s}
        .tc:hover{border-color:var(--b2)}
        .tc-hdr{display:flex;align-items:center;gap:10px;margin-bottom:.9rem}
        .tc-num{font-family:var(--mono);font-size:.68rem;color:var(--m2);min-width:22px}
        .tc-actions{margin-left:auto}
        .tc-del{font-size:.75rem;padding:3px 8px;background:none;border:1px solid var(--b1);border-radius:5px;color:var(--m2);cursor:pointer;transition:all .15s}
        .tc-del:hover{color:var(--red);border-color:rgba(244,63,94,.4)}
        .tc-row{display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap;margin-bottom:.7rem}
        .tc-row:last-child{margin-bottom:0}

        /* shared input styles */
        .input{font-family:var(--font);font-size:.82rem;padding:.5rem .8rem;background:var(--s2);border:1px solid var(--b1);border-radius:7px;color:var(--tx);outline:none;transition:border-color .15s;width:100%}
        .input:focus{border-color:var(--acc)}
        .input::placeholder{color:var(--m2)}
        .select{font-family:var(--mono);font-size:.75rem;font-weight:500;padding:.5rem .7rem;background:var(--s2);border:1px solid var(--b1);border-radius:7px;outline:none;cursor:pointer;appearance:none;transition:border-color .15s}
        .select:focus{border-color:var(--acc)}
        .field-group{display:flex;flex-direction:column;gap:5px}
        .field-group--grow{flex:1;min-width:150px}
        .field-label{font-size:.68rem;font-weight:500;color:var(--m1);letter-spacing:.04em;text-transform:uppercase}
        .textarea{font-family:var(--mono);font-size:.75rem;padding:.6rem .8rem;background:var(--s2);border:1px solid var(--b1);border-radius:7px;color:var(--tx);outline:none;resize:vertical;width:100%;transition:border-color .15s;line-height:1.5}
        .textarea:focus{border-color:var(--acc)}

        /* report */
        .report{border-top:1px solid var(--b1);padding-top:1.5rem;margin-top:.5rem}
        .report-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:1rem}
        .report-meta{font-family:var(--mono);font-size:.72rem;color:var(--m2)}
        .stat-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-bottom:1rem}
        @media(max-width:700px){.stat-grid{grid-template-columns:repeat(2,1fr)}}
        .stat-card{padding:.9rem 1.1rem;border-radius:10px;border:1px solid var(--b1);background:var(--s1)}
        .stat-green{border-color:rgba(16,185,129,.3);background:rgba(16,185,129,.06)}
        .stat-red{border-color:rgba(244,63,94,.3);background:rgba(244,63,94,.06)}
        .stat-amber{border-color:rgba(245,158,11,.3);background:rgba(245,158,11,.06)}
        .stat-blue{border-color:rgba(59,130,246,.3);background:rgba(59,130,246,.06)}
        .stat-lbl{font-size:.65rem;text-transform:uppercase;letter-spacing:.08em;color:var(--m1);margin-bottom:5px}
        .stat-num{font-family:'Syne',sans-serif;font-size:1.8rem;font-weight:800;color:var(--tx)}
        .stat-green .stat-num{color:var(--acc)}.stat-red .stat-num{color:var(--red)}
        .stat-amber .stat-num{color:var(--amb)}.stat-blue .stat-num{color:var(--blu)}
        .prog-wrap{margin-bottom:1.1rem}
        .prog-track{height:4px;background:var(--s3);border-radius:999px;overflow:hidden}
        .prog-fill{height:100%;border-radius:999px;transition:width 1s cubic-bezier(.4,0,.2,1)}
        .prog-green{background:var(--acc)}.prog-red{background:var(--red)}

        .res-table{background:var(--s1);border:1px solid var(--b1);border-radius:10px;overflow:hidden}
        .res-table-hdr{display:grid;grid-template-columns:68px 1fr 80px 68px 90px 110px;gap:8px;padding:.6rem 1.1rem;font-size:.65rem;text-transform:uppercase;letter-spacing:.08em;color:var(--m2);border-bottom:1px solid var(--b1);background:var(--s2)}
        @media(max-width:700px){.res-table-hdr{display:none}}
        .rrow{border-bottom:1px solid var(--b1);transition:background .15s}
        .rrow:last-child{border-bottom:none}
        .rrow--click{cursor:pointer}
        .rrow--pass{border-left:2px solid var(--acc)}.rrow--fail{border-left:2px solid var(--red)}.rrow--err{border-left:2px solid var(--amb)}
        .rrow--pass:hover{background:rgba(16,185,129,.03)}.rrow--fail:hover{background:rgba(244,63,94,.03)}.rrow--err:hover{background:rgba(245,158,11,.03)}
        .rrow-main{display:grid;grid-template-columns:68px 1fr 80px 68px 90px 110px;gap:8px;padding:.8rem 1.1rem;align-items:center}
        @media(max-width:700px){.rrow-main{grid-template-columns:56px 1fr}.rrow-main>*:nth-child(n+3){display:none}}
        .rbadge{font-family:var(--mono);font-size:.63rem;padding:.2rem .6rem;border-radius:999px;text-align:center}
        .rbadge--pass{background:rgba(16,185,129,.12);color:var(--acc)}
        .rbadge--fail{background:rgba(244,63,94,.12);color:var(--red)}
        .rbadge--err{background:rgba(245,158,11,.12);color:var(--amb)}
        .rname{font-size:.84rem;font-weight:500;color:var(--tx)}
        .rmono{font-family:var(--mono);font-size:.78rem;color:var(--m1)}
        .mchip{font-family:var(--mono);font-size:.68rem;font-weight:500}
        .tags-cell{display:flex;flex-wrap:wrap;gap:3px;align-items:center}
        .tag-chip{font-size:.62rem;padding:.12rem .42rem;border-radius:3px;background:var(--s3);color:var(--m1)}
        .exp-icon{font-size:.58rem;color:var(--m2);margin-left:3px}
        .rdetail{padding:.6rem 1.1rem .8rem calc(68px + 1.1rem + 8px);background:var(--s2);border-top:1px solid var(--b1)}
        .rfail{display:flex;gap:10px;font-size:.78rem;padding:.18rem 0}
        .rfail-check{font-family:var(--mono);font-size:.68rem;color:var(--m2);min-width:110px}
        .rfail-msg{color:var(--red)}
        .rfail--err .rfail-msg{color:var(--amb)}

        /* history */
        .history-pane{padding:1.25rem 1.5rem;overflow-y:auto;height:100%}
        .hist-row{display:flex;align-items:center;gap:14px;padding:.75rem 1rem;background:var(--s1);border:1px solid var(--b1);border-radius:8px;margin-bottom:6px;cursor:pointer;transition:border-color .15s,background .15s;font-size:.82rem}
        .hist-row:hover{background:var(--s2);border-color:var(--b2)}
        .hist-url{flex:1;font-family:var(--mono);font-size:.75rem;color:var(--m1);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .hist-time-ms{font-family:var(--mono);font-size:.72rem;color:var(--m2);white-space:nowrap}
        .hist-ts{font-family:var(--mono);font-size:.7rem;color:var(--m2);white-space:nowrap}

        /* empty state */
        .empty-state{text-align:center;padding:4rem 2rem;color:var(--m2)}
        .empty-icon{font-size:2rem;margin-bottom:.75rem;opacity:.2}
        .empty-state p{font-size:.85rem}
      `}</style>
    </div>
  )
}

// ── TestCard component ────────────────────────────────────────────────────────

function TestCard({ test, idx, onChange, onRemove }: {
  test: TestDef
  idx: number
  onChange: (f: keyof TestDef, v: any) => void
  onRemove: () => void
}) {
  const [tab, setTab] = useState<"basic"|"headers"|"auth"|"body">("basic")
  return (
    <div className="tc">
      <div className="tc-hdr">
        <span className="tc-num">#{idx+1}</span>
        <input className="input" style={{flex:1}} placeholder="Test name…"
          value={test.name} onChange={e => onChange("name", e.target.value)} />
        <div className="tc-actions">
          <button className="tc-del" onClick={onRemove}>✕</button>
        </div>
      </div>

      <div className="rtabs" style={{paddingLeft:0,paddingRight:0}}>
        {(["basic","headers","auth","body"] as const).map(t => (
          <button key={t} className={`rtab ${tab===t?"rtab--on":""}`} onClick={() => setTab(t)}>
            {t.charAt(0).toUpperCase()+t.slice(1)}
          </button>
        ))}
      </div>

      <div style={{paddingTop:".75rem"}}>
        {tab === "basic" && (
          <>
            <div className="tc-row">
              <select className="select" value={test.method}
                style={{color:({GET:"#10b981",POST:"#3b82f6",PUT:"#f59e0b",PATCH:"#8b5cf6",DELETE:"#f43f5e"} as any)[test.method]||"inherit"}}
                onChange={e => onChange("method", e.target.value)}>
                {["GET","POST","PUT","PATCH","DELETE"].map(m=><option key={m}>{m}</option>)}
              </select>
              <input className="input" style={{flex:1}} placeholder="https://api.example.com/path"
                value={test.url} onChange={e => onChange("url", e.target.value)} />
            </div>
            <div className="tc-row">
              <div className="field-group field-group--grow">
                <label className="field-label">Expected Status</label>
                <input type="number" className="input"
                  value={test.expected_status} onChange={e => onChange("expected_status", Number(e.target.value))} />
              </div>
              <div className="field-group field-group--grow">
                <label className="field-label">Max Time (ms)</label>
                <input type="number" className="input"
                  value={test.response_time_ms} onChange={e => onChange("response_time_ms", Number(e.target.value))} />
              </div>
              <div className="field-group field-group--grow">
                <label className="field-label">Required Fields</label>
                <input className="input" placeholder="id, name, email"
                  value={test.required_fields} onChange={e => onChange("required_fields", e.target.value)} />
              </div>
              <div className="field-group field-group--grow">
                <label className="field-label">Tags</label>
                <input className="input" placeholder="smoke, regression"
                  value={test.tags} onChange={e => onChange("tags", e.target.value)} />
              </div>
            </div>
          </>
        )}
        {tab === "headers" && (
          <KVEditor rows={test.headers} onChange={v => onChange("headers", v)}
            placeholder={["Header name","Header value"]} />
        )}
        {tab === "auth" && (
          <AuthEditor auth={test.auth} onChange={v => onChange("auth", v)} />
        )}
        {tab === "body" && (
          <textarea className="textarea" rows={5}
            placeholder={'{\n  "key": "value"\n}'}
            value={test.body} onChange={e => onChange("body", e.target.value)} />
        )}
      </div>
    </div>
  )
}