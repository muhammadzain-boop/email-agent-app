"""
MailMind — AI Email Agent (Python / Streamlit + Google Gemini)
Run: streamlit run mailmind.py
Get a free API key at: https://aistudio.google.com/apikey
"""
import json
import re
import streamlit as st
import google.generativeai as genai
from datetime import datetime, timedelta

# ── Model ─────────────────────────────────────────────────────────────────────
GEMINI_MODEL = "gemini-2.0-flash"

# ── Prompts ───────────────────────────────────────────────────────────────────
SYSTEM_PROMPT = """You are MailMind, an intelligent email analysis assistant.
Given a list of emails, analyse each one and return structured data.
Return ONLY valid JSON — no markdown, no explanation, just the JSON object."""

INBOX_PROMPT = """Analyse these sample emails and return ONLY this JSON structure:
{"emails":[{"id":"","threadId":"","from":"name <email>","fromEmail":"","fromName":"","subject":"",
"priority":"High|Medium|Low","category":"Urgent|Important|FYI|Spam","receivedAt":"",
"summary":"2-3 sentence summary","actionRequired":false,"action":null,
"suggestedReply":null,"hasEvent":false}],
"stats":{"total":0,"urgent":0,"important":0,"fyi":0,"spam":0}}"""

DIGEST_PROMPT = """Analyse this week's email activity and return ONLY this JSON:
{"period":"","totalEmails":0,"topSenders":[{"name":"","count":0}],"urgentCount":0,
"actionItemsDone":0,"actionItemsPending":0,"topTopics":[""],
"highlights":[{"subject":"","from":"","importance":"high|medium"}],
"weekSummary":"2-3 sentence narrative"}"""

# ── Gemini helper ─────────────────────────────────────────────────────────────
def call_gemini(prompt: str, system: str = None, max_tokens: int = 1000) -> str:
    genai.configure(api_key=st.session_state.api_key)
    model = genai.GenerativeModel(
        model_name=GEMINI_MODEL,
        system_instruction=system or "You are a helpful AI assistant. Return only what is asked."
    )
    resp = model.generate_content(
        prompt,
        generation_config=genai.types.GenerationConfig(max_output_tokens=max_tokens)
    )
    return resp.text

def parse_json(text: str):
    try:
        m = re.search(r"\{[\s\S]*\}", text)
        return json.loads(m.group(0)) if m else None
    except Exception:
        return None

# ── Mock data (Demo Mode) ─────────────────────────────────────────────────────
def mock_data():
    return {
        "emails": [
            {"id":"1","threadId":"t1","from":"Sarah Chen <sarah@acme.com>","fromEmail":"sarah@acme.com",
             "fromName":"Sarah Chen","subject":"Q4 Budget Review — Approval Needed","priority":"High",
             "category":"Urgent","receivedAt":"2 hours ago",
             "summary":"Sarah needs your sign-off on the Q4 budget before Friday's board meeting. The $45K marketing allocation requires your confirmation.",
             "actionRequired":True,"action":"Reply with approval by Friday EOD.",
             "suggestedReply":"Hi Sarah,\n\nI've reviewed the Q4 projections. The $45K marketing allocation looks appropriate — consider this my formal approval.\n\nBest regards","hasEvent":False},
            {"id":"2","threadId":"t2","from":"Marcus Williams <m.williams@partner.io>","fromEmail":"m.williams@partner.io",
             "fromName":"Marcus Williams","subject":"Partnership Proposal — Integration Opportunity","priority":"Medium",
             "category":"Important","receivedAt":"4 hours ago",
             "summary":"Marcus is proposing an API integration partnership with a revenue-sharing model and requesting a 30-minute call next week.",
             "actionRequired":True,"action":"Schedule a 30-minute call with Marcus.",
             "suggestedReply":"Hi Marcus,\n\nThank you — this sounds worth exploring. I'm available Tuesday or Thursday afternoon.\n\nBest regards","hasEvent":True},
            {"id":"3","threadId":"t3","from":"Dev Team <devteam@internal.co>","fromEmail":"devteam@internal.co",
             "fromName":"Dev Team","subject":"Weekly Deployment Summary — All Clear","priority":"Low",
             "category":"FYI","receivedAt":"6 hours ago",
             "summary":"All three deployments completed successfully with zero downtime. No action required.",
             "actionRequired":False,"action":None,"suggestedReply":None,"hasEvent":False},
            {"id":"4","threadId":"t4","from":"noreply@promos.xyz","fromEmail":"noreply@promos.xyz",
             "fromName":"Promotions","subject":"FLASH SALE — 80% OFF Today!","priority":"Low",
             "category":"Spam","receivedAt":"8 hours ago",
             "summary":"Unsolicited promotional email. Flagged as spam.",
             "actionRequired":False,"action":None,"suggestedReply":None,"hasEvent":False},
            {"id":"5","threadId":"t5","from":"Priya Patel <priya@design.studio>","fromEmail":"priya@design.studio",
             "fromName":"Priya Patel","subject":"Brand Refresh — Final Mockups Ready","priority":"Medium",
             "category":"Important","receivedAt":"9 hours ago",
             "summary":"Priya submitted three final brand mockups and needs your direction by end of week.",
             "actionRequired":True,"action":"Review mockups and confirm direction by Thursday.",
             "suggestedReply":"Hi Priya,\n\nEverything looks polished! I'll review and send my preferred direction by Thursday.\n\nBest regards","hasEvent":False},
        ],
        "stats": {"total":5,"urgent":1,"important":2,"fyi":1,"spam":1}
    }

# ── Colors ────────────────────────────────────────────────────────────────────
PRI_COLOR = {"High":"#dc3545","Medium":"#e07b2a","Low":"#1a9e5c"}
PRI_BG    = {"High":"#fff0f1","Medium":"#fff4e8","Low":"#edfaf4"}
CAT_DOT   = {"Urgent":"🔴","Important":"🟠","FYI":"🔵","Spam":"⚫"}
CAT_COLOR = {"Urgent":"#8b1a22","Important":"#8a4a10","FYI":"#0d3d8a","Spam":"#9aaabb"}
CAT_BG    = {"Urgent":"#fff0f1","Important":"#fff4e8","FYI":"#e8f0fe","Spam":"#f0f2f6"}

# ── Session state ─────────────────────────────────────────────────────────────
DEFAULTS = {
    "api_key":"","email_data":None,"selected_idx":0,"filter":"All",
    "status":"idle","log":[],"active_tab":"Summary",
    "tone_replies":{},"draft_status":"idle","editable_reply":"",
    "followup":None,"followup_status":"idle","reminders":[],
    "calendar_event":None,"calendar_status":"idle",
    "contact_info":None,"contact_status":"idle",
    "thread_status":"idle","thread_data":None,
    "digest_data":None,"digest_status":"idle","show_digest":False,
    "label_status":"idle","label_result":None,"selected_tone":"Formal",
    "search_query":"",
}
for k, v in DEFAULTS.items():
    if k not in st.session_state:
        st.session_state[k] = v

def add_log(msg, kind="info"):
    icon = {"info":"ℹ️","success":"✅","warn":"⚠️","error":"❌"}.get(kind,"ℹ️")
    st.session_state.log.append(f"{datetime.now().strftime('%H:%M:%S')} {icon} {msg}")

def select_email(idx):
    st.session_state.selected_idx   = idx
    st.session_state.active_tab     = "Summary"
    st.session_state.tone_replies   = {}
    st.session_state.draft_status   = "idle"
    st.session_state.followup       = None
    st.session_state.followup_status= "idle"
    st.session_state.calendar_event = None
    st.session_state.calendar_status= "idle"
    st.session_state.contact_info   = None
    st.session_state.contact_status = "idle"
    st.session_state.thread_data    = None
    st.session_state.thread_status  = "idle"
    st.session_state.label_status   = "idle"
    st.session_state.label_result   = None
    emails = st.session_state.email_data["emails"]
    st.session_state.editable_reply = emails[idx].get("suggestedReply") or ""

# ── Page config ───────────────────────────────────────────────────────────────
st.set_page_config(page_title="MailMind — Email Agent", page_icon="✉", layout="wide")
st.markdown("""
<style>
  .main .block-container{padding-top:1rem;padding-bottom:1rem}
  .email-card{padding:10px 14px;border-radius:8px;border:1.5px solid #e2e6ed;margin-bottom:6px;background:#fff}
  .email-card.selected{border-color:#1a6ef5;background:#e8f0fe;border-left:4px solid #1a6ef5}
  .stat-box{background:#fff;border:1.5px solid #e2e6ed;border-radius:10px;padding:12px 16px;text-align:center}
  .log-box{background:#f8f9fa;border:1px solid #e2e6ed;border-radius:8px;padding:10px;
           font-size:11px;font-family:monospace;max-height:150px;overflow-y:auto}
</style>
""", unsafe_allow_html=True)

# ══════════════════════════════════════════════════════════════════════════════
# API KEY GATE
# ══════════════════════════════════════════════════════════════════════════════
# Auto-inject key from Streamlit Cloud secrets (skips manual entry when deployed)
if not st.session_state.api_key and "GEMINI_API_KEY" in st.secrets:
    st.session_state.api_key = st.secrets["GEMINI_API_KEY"]

if not st.session_state.api_key:
    st.markdown("<br><br>", unsafe_allow_html=True)
    _, c, _ = st.columns([1, 1.2, 1])
    with c:
        st.markdown("## ✉ MailMind")
        st.markdown("**Enter your Google Gemini API Key to get started.**")
        st.caption("Get a free key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey)")
        key_in = st.text_input("Gemini API Key", type="password", placeholder="AIzaSy...")
        if st.button("Save & Launch →", use_container_width=True, type="primary"):
            if key_in.strip():
                st.session_state.api_key = key_in.strip()
                st.rerun()
            else:
                st.error("Please enter a valid API key.")
        st.caption("Key is stored only in this browser session.")
    st.stop()

# ══════════════════════════════════════════════════════════════════════════════
# HEADER
# ══════════════════════════════════════════════════════════════════════════════
h1, h2, h3 = st.columns([2, 5, 3])
with h1:
    st.markdown("### ✉ **MailMind** <span style='font-size:10px;color:#9aaabb;letter-spacing:2px'>EMAIL AGENT</span>", unsafe_allow_html=True)
with h2:
    search_val = st.text_input("", placeholder='🔍  Ask Gemini… "summarise urgent emails" or "find invoices"',
                                key="search_box")
with h3:
    hc1, hc2, hc3 = st.columns(3)
    with hc1:
        if st.button("📊 Digest", use_container_width=True):
            st.session_state.show_digest  = True
            st.session_state.digest_status = "loading"
    with hc2:
        pending_rem = len([r for r in st.session_state.reminders if not r["done"]])
        st.markdown(f"<div style='text-align:center;padding-top:8px;font-size:12px;color:#9aaabb'>⏰ {pending_rem} rem</div>", unsafe_allow_html=True)
    with hc3:
        run_clicked = st.button("▶ Run Agent", type="primary", use_container_width=True,
                                 disabled=st.session_state.status == "loading")

st.divider()

# ── Handle search via Gemini ──────────────────────────────────────────────────
if search_val and search_val != st.session_state.search_query:
    st.session_state.search_query = search_val
    emails_ctx = json.dumps(st.session_state.email_data["emails"] if st.session_state.email_data else mock_data()["emails"])
    with st.spinner("Gemini is searching…"):
        try:
            answer = call_gemini(
                f"Emails JSON:\n{emails_ctx}\n\nUser query: {search_val}\n\nAnswer the query based on the emails above. Be concise.",
                system="You are an email search assistant. Answer questions about the provided emails.",
                max_tokens=500
            )
            st.info(f"**Gemini:** {answer}")
            add_log(f"Search: {search_val}", "success")
        except Exception as e:
            st.error(str(e))
            add_log(str(e), "error")

# ── Handle Run Agent ──────────────────────────────────────────────────────────
if run_clicked:
    st.session_state.status = "loading"
    st.session_state.log    = []
    add_log("Loading demo inbox…")
    data = mock_data()
    # Ask Gemini to enrich the mock data with better summaries
    try:
        add_log("Gemini analysing emails…")
        raw = json.dumps(data["emails"])
        result = call_gemini(
            f"Here are 5 emails:\n{raw}\n\nFor each email, improve the summary to be 2-3 sentences and generate a suggestedReply if actionRequired is true. Return the full emails array as JSON only: {{\"emails\":[...]}}",
            system=SYSTEM_PROMPT, max_tokens=3000
        )
        parsed = parse_json(result)
        if parsed and "emails" in parsed:
            data["emails"] = parsed["emails"]
            add_log("Gemini enriched summaries ✓", "success")
    except Exception as e:
        add_log(f"Gemini error: {e} — using default data", "warn")

    st.session_state.email_data   = data
    st.session_state.selected_idx = 0
    st.session_state.editable_reply = data["emails"][0].get("suggestedReply") or ""
    add_log(f"Loaded {len(data['emails'])} emails (Demo Mode)", "success")
    st.session_state.status = "done"

# ══════════════════════════════════════════════════════════════════════════════
# MAIN LAYOUT
# ══════════════════════════════════════════════════════════════════════════════
sidebar_col, main_col = st.columns([1, 2.5])
emails = (st.session_state.email_data or {}).get("emails", [])
stats  = (st.session_state.email_data or {}).get("stats", {})

# ── SIDEBAR ───────────────────────────────────────────────────────────────────
with sidebar_col:
    if st.session_state.status == "loading":
        st.info("Analysing with Gemini…")

    if emails:
        # Stats strip
        sc = st.columns(5)
        for i, (lbl, val, col) in enumerate([
            ("Total", stats.get("total",0), "#1a2b4a"),
            ("Urgent", stats.get("urgent",0), "#dc3545"),
            ("Import.", stats.get("important",0), "#e07b2a"),
            ("FYI", stats.get("fyi",0), "#1a9e5c"),
            ("Spam", stats.get("spam",0), "#9aaabb"),
        ]):
            with sc[i]:
                st.markdown(f"<div class='stat-box'><div style='font-size:17px;font-weight:700;color:{col}'>{val}</div>"
                            f"<div style='font-size:9px;color:#9aaabb;letter-spacing:1px'>{lbl.upper()}</div></div>",
                            unsafe_allow_html=True)

        # Filter chips
        fc = st.columns(5)
        for i, f in enumerate(["All","Urgent","Important","FYI","Spam"]):
            with fc[i]:
                if st.button(f, key=f"flt_{f}",
                             type="primary" if st.session_state.filter==f else "secondary",
                             use_container_width=True):
                    st.session_state.filter = f

        # Email list
        display = [e for e in emails if st.session_state.filter=="All" or e["category"]==st.session_state.filter]
        for email in display:
            idx    = emails.index(email)
            is_sel = idx == st.session_state.selected_idx
            pri_c  = PRI_COLOR.get(email["priority"],"#5a6880")
            pri_bg = PRI_BG.get(email["priority"],"#f0f2f6")
            dot    = CAT_DOT.get(email["category"],"⚪")
            st.markdown(
                f"<div class='email-card {'selected' if is_sel else ''}'>"
                f"<div style='display:flex;justify-content:space-between;font-size:10px;margin-bottom:3px'>"
                f"<span>{dot} {email['category']}</span><span style='color:#9aaabb'>{email['receivedAt']}</span></div>"
                f"<div style='font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'>{email['subject']}</div>"
                f"<div style='font-size:11px;color:#5a6880;overflow:hidden;text-overflow:ellipsis'>{email['from']}</div>"
                f"<div style='margin-top:4px'>"
                f"<span style='background:{pri_bg};color:{pri_c};padding:2px 8px;border-radius:10px;font-size:10px;font-weight:500'>{email['priority']}</span>"
                + (f"<span style='background:#fff4e8;color:#8a4a10;padding:2px 7px;border-radius:10px;font-size:10px;margin-left:4px'>⚡ Action</span>" if email.get("actionRequired") else "")
                + "</div></div>", unsafe_allow_html=True
            )
            if st.button("Open", key=f"sel_{idx}"):
                select_email(idx)
                st.rerun()

        if st.session_state.status == "done":
            st.caption("📌 Demo Mode — real Gmail requires Claude.ai")
    else:
        st.markdown("<div style='text-align:center;padding:40px 0;color:#9aaabb'>Click ▶ Run Agent<br>to load demo emails</div>", unsafe_allow_html=True)

    # Log
    if st.session_state.log:
        with st.expander("📋 Activity Log"):
            st.markdown("<div class='log-box'>" + "<br>".join(st.session_state.log[-20:]) + "</div>", unsafe_allow_html=True)

    # Reminders
    rems = [r for r in st.session_state.reminders if not r["done"]]
    if rems:
        with st.expander(f"⏰ Reminders ({len(rems)})"):
            for r in st.session_state.reminders:
                c1, c2 = st.columns([4,1])
                with c1:
                    done = st.checkbox(r["reminderText"][:48], value=r["done"], key=f"rem_{r['id']}")
                    r["done"] = done
                    st.caption(f"{r['from']} · {r['dueDate']}")
                with c2:
                    if st.button("✕", key=f"del_{r['id']}"):
                        st.session_state.reminders = [x for x in st.session_state.reminders if x["id"]!=r["id"]]
                        st.rerun()

# ── MAIN PANEL ────────────────────────────────────────────────────────────────
with main_col:
    if not emails or st.session_state.selected_idx >= len(emails):
        st.markdown("<div style='text-align:center;padding:80px 0;color:#9aaabb;font-size:14px'>Select an email to view details</div>", unsafe_allow_html=True)
    else:
        email  = emails[st.session_state.selected_idx]
        pri_c  = PRI_COLOR.get(email["priority"],"#5a6880")
        pri_bg = PRI_BG.get(email["priority"],"#f0f2f6")

        # Header
        hh1, hh2 = st.columns([5,1])
        with hh1:
            st.markdown(f"### {email['subject']}")
            st.markdown(
                f"From **{email['from']}** · {email['receivedAt']} &nbsp;"
                f"<span style='background:{CAT_BG.get(email['category'],'#f0f2f6')};color:{CAT_COLOR.get(email['category'],'#5a6880')};padding:2px 9px;border-radius:10px;font-size:11px'>"
                f"{CAT_DOT.get(email['category'],'')} {email['category']}</span>",
                unsafe_allow_html=True
            )
        with hh2:
            st.markdown(f"<div style='background:{pri_bg};color:{pri_c};border:1px solid {pri_c}44;padding:6px 12px;border-radius:12px;text-align:center;font-size:12px;font-weight:600;margin-top:8px'>{email['priority']} Priority</div>", unsafe_allow_html=True)

        st.divider()
        tabs = st.tabs(["📋 Summary","✉ Reply","💬 Thread","⏰ Follow-up","🗓 Calendar","👤 Contact","🏷 Labels"])

        # ── SUMMARY ──────────────────────────────────────────────────────────
        with tabs[0]:
            st.markdown(f"""
<div style='background:#e8f0fe;border:1.5px solid #c5d9fc;border-left:3px solid #1a6ef5;border-radius:10px;padding:14px 16px;margin-bottom:12px'>
<div style='font-size:10px;font-weight:700;color:#1a6ef5;letter-spacing:2px;margin-bottom:6px'>✨ GEMINI SUMMARY</div>
<p style='margin:0;font-size:13px;color:#1a2233;line-height:1.8'>{email.get('summary','No summary available.')}</p>
</div>""", unsafe_allow_html=True)
            if email.get("actionRequired") and email.get("action"):
                st.warning(f"⚡ **Action Required:** {email['action']}")
            ac = st.columns(4)
            for i, (label, tab) in enumerate([("✉ Reply","Reply"),("💬 Thread","Thread"),("⏰ Follow-up","Follow-up"),("🗓 Calendar","Calendar")]):
                with ac[i]:
                    if st.button(label, key=f"sum_btn_{i}", use_container_width=True):
                        st.session_state.active_tab = tab

        # ── REPLY ─────────────────────────────────────────────────────────────
        with tabs[1]:
            st.markdown("**Choose tone — Gemini generates the reply:**")
            tone_cols = st.columns(4)
            for i, (tone, icon, desc) in enumerate([("Formal","👔","Professional"),("Friendly","😊","Warm"),("Brief","⚡","Short"),("Assertive","💪","Confident")]):
                with tone_cols[i]:
                    active = st.session_state.selected_tone == tone
                    if st.button(f"{icon} {tone}", key=f"tone_{tone}",
                                  type="primary" if active else "secondary",
                                  use_container_width=True):
                        st.session_state.selected_tone = tone
                        if tone not in st.session_state.tone_replies:
                            with st.spinner(f"Gemini writing {tone} reply…"):
                                try:
                                    text = call_gemini(
                                        f'Write a "{tone}" tone email reply.\nTone guide: Formal=professional structured, Friendly=warm conversational, Brief=3-4 sentences max, Assertive=confident decisive.\nFrom: {email["from"]} | Subject: {email["subject"]} | Context: {email["summary"]}\nWrite ONLY the reply body starting with greeting. No subject line.',
                                        max_tokens=500
                                    )
                                    st.session_state.tone_replies[tone] = text.strip()
                                    add_log(f"{tone} reply generated ✓", "success")
                                except Exception as e:
                                    add_log(str(e), "error")
                                    st.error(str(e))
                        if tone in st.session_state.tone_replies:
                            st.session_state.editable_reply = st.session_state.tone_replies[tone]
                        st.rerun()

            reply = st.text_area("Reply draft", value=st.session_state.editable_reply,
                                  height=200)
            st.session_state.editable_reply = reply
            rc1, rc2 = st.columns(2)
            with rc1:
                if st.button("📋 Copy", use_container_width=True):
                    st.code(reply, language=None)
                    st.success("Select all text above to copy")
            with rc2:
                st.button("💾 Save Draft (requires Gmail)", use_container_width=True, disabled=True,
                          help="Gmail integration requires Claude.ai MCP")

        # ── THREAD ────────────────────────────────────────────────────────────
        with tabs[2]:
            st.info("📌 Real thread loading requires Gmail MCP (Claude.ai). Showing simulated thread.")
            with st.chat_message("assistant"):
                st.markdown(f"**{email['fromName']}** · {email['receivedAt']}")
                st.write(email["summary"])
            if st.session_state.editable_reply:
                with st.chat_message("user"):
                    st.markdown("**You** (draft)")
                    st.write(st.session_state.editable_reply)

        # ── FOLLOW-UP ─────────────────────────────────────────────────────────
        with tabs[3]:
            if st.session_state.followup_status == "idle":
                if st.button("✨ Gemini: Analyse Follow-up Need", type="primary"):
                    st.session_state.followup_status = "loading"
                    st.rerun()
            elif st.session_state.followup_status == "loading":
                with st.spinner("Gemini analysing…"):
                    try:
                        text = call_gemini(
                            f'Does this email need a follow-up?\nSubject: {email["subject"]}\nSummary: {email["summary"]}\nCategory: {email["category"]}\nReturn ONLY JSON: {{"needsFollowup":true,"suggestedDays":3,"reason":"brief reason","reminderText":"short reminder text"}}',
                            max_tokens=300
                        )
                        fu = parse_json(text)
                        st.session_state.followup        = fu or {"needsFollowup":True,"suggestedDays":3,"reason":"Action item detected","reminderText":f"Follow up: {email['subject']}"}
                        st.session_state.followup_status = "done"
                    except Exception as e:
                        st.session_state.followup_status = "error"
                        add_log(str(e), "error")
                st.rerun()
            elif st.session_state.followup_status == "done" and st.session_state.followup:
                fu = st.session_state.followup
                if fu.get("needsFollowup"):
                    st.warning(f"⏰ **Follow-up recommended** — {fu.get('reason','')}")
                    if fu.get("reminderText"):
                        st.info(f'📝 "{fu["reminderText"]}"')
                    st.markdown("**Set reminder:**")
                    rc = st.columns(5)
                    for i, (days, lbl) in enumerate([(1,"Tomorrow"),(2,"2 days"),(3,"3 days"),(5,"5 days"),(7,"1 week")]):
                        with rc[i]:
                            if st.button(f"⏰ {lbl}", key=f"rb_{days}", use_container_width=True):
                                due = datetime.now() + timedelta(days=days)
                                st.session_state.reminders.insert(0, {
                                    "id": str(datetime.now().timestamp()),
                                    "emailId": email["id"],
                                    "subject": email["subject"],
                                    "from": email["from"],
                                    "dueDate": due.strftime("%a, %b %d"),
                                    "dueDateRaw": due.isoformat(),
                                    "done": False,
                                    "reminderText": fu.get("reminderText") or f"Follow up: {email['subject']}"
                                })
                                add_log(f"Reminder set for {lbl}", "success")
                                st.success(f"⏰ Reminder set for {lbl}")
                else:
                    st.success(f"✅ **No follow-up needed** — {fu.get('reason','')}")

        # ── CALENDAR ──────────────────────────────────────────────────────────
        with tabs[4]:
            if st.session_state.calendar_status == "idle":
                if st.button("✨ Gemini: Detect Calendar Event", type="primary"):
                    st.session_state.calendar_status = "detecting"
                    st.rerun()
            elif st.session_state.calendar_status == "detecting":
                with st.spinner("Scanning for event details…"):
                    try:
                        text = call_gemini(
                            f'Detect any meeting/event in this email:\nSubject: {email["subject"]}\nSummary: {email["summary"]}\nReturn ONLY JSON: {{"hasEvent":true,"title":"","date":"YYYY-MM-DD or null","time":"HH:MM or null","endTime":"HH:MM or null","location":"or null"}}',
                            max_tokens=250
                        )
                        ev = parse_json(text)
                        if ev and ev.get("hasEvent"):
                            st.session_state.calendar_event  = ev
                            st.session_state.calendar_status = "detected"
                        else:
                            st.session_state.calendar_status = "no-event"
                    except Exception as e:
                        st.session_state.calendar_status = "error"
                        add_log(str(e), "error")
                st.rerun()
            elif st.session_state.calendar_status == "detected" and st.session_state.calendar_event:
                ev = st.session_state.calendar_event
                st.success("📅 Event detected by Gemini!")
                for k, v in [("Title",ev.get("title")),("Date",ev.get("date")),("Time",ev.get("time")),("Location",ev.get("location"))]:
                    if v:
                        st.markdown(f"**{k}:** {v}")
                st.button("➕ Add to Google Calendar (requires Gmail MCP)", disabled=True,
                          help="Google Calendar integration requires Claude.ai")
            elif st.session_state.calendar_status == "no-event":
                st.info("No calendar event detected in this email.")
                if st.button("🔄 Retry"):
                    st.session_state.calendar_status = "idle"; st.rerun()

        # ── CONTACT ───────────────────────────────────────────────────────────
        with tabs[5]:
            if st.session_state.contact_status == "idle":
                if st.button(f"✨ Gemini: Analyse {email.get('fromName','sender')}", type="primary"):
                    st.session_state.contact_status = "loading"; st.rerun()
            elif st.session_state.contact_status == "loading":
                with st.spinner("Gemini inferring contact context…"):
                    try:
                        text = call_gemini(
                            f'Based on this single email, infer what you can about the sender.\nFrom: {email["from"]}\nSubject: {email["subject"]}\nSummary: {email["summary"]}\nReturn ONLY JSON: {{"name":"","email":"","inferredRole":"","relationship":"colleague|client|vendor|unknown","sentiment":"Positive|Neutral|Urgent","topics":[],"notes":"brief observation"}}',
                            max_tokens=400
                        )
                        ci = parse_json(text) or {"name":email.get("fromName","?"),"email":email["fromEmail"],"inferredRole":"Unknown","relationship":"unknown","sentiment":"Neutral","topics":[],"notes":"Limited data from single email."}
                        st.session_state.contact_info   = ci
                        st.session_state.contact_status = "done"
                        add_log("Contact analysis done", "success")
                    except Exception as e:
                        st.session_state.contact_status = "error"
                        add_log(str(e), "error")
                st.rerun()
            elif st.session_state.contact_status == "done" and st.session_state.contact_info:
                ci = st.session_state.contact_info
                cc1, cc2 = st.columns(2)
                with cc1:
                    st.markdown(f"### {ci.get('name','?')}")
                    st.caption(ci.get("email",""))
                    st.markdown(f"`{ci.get('relationship','?')}` · `{ci.get('sentiment','?')}`")
                    if ci.get("inferredRole"):
                        st.markdown(f"**Role:** {ci['inferredRole']}")
                with cc2:
                    if ci.get("topics"):
                        st.markdown("**Topics:**")
                        for t in ci["topics"]:
                            st.markdown(f"- {t}")
                if ci.get("notes"):
                    st.info(f"💡 {ci['notes']}")
                st.caption("⚠️ Inferred from single email — full history requires Gmail MCP")

        # ── LABELS ────────────────────────────────────────────────────────────
        with tabs[6]:
            label = f"MailMind/{email['category']}"
            st.markdown(f"**Suggested label:** `{label}`")
            for cat, col, bg in [("Urgent","#dc3545","#fff0f1"),("Important","#e07b2a","#fff4e8"),("FYI","#1a6ef5","#e8f0fe"),("Spam","#9aaabb","#f0f2f6")]:
                is_this = email["category"] == cat
                st.markdown(
                    f"<div style='background:{bg};border:1.5px solid {col}33;border-radius:8px;padding:8px 12px;"
                    f"margin-bottom:6px;opacity:{'1' if is_this else '0.4'}'>"
                    f"<span style='color:{col};font-weight:600;font-size:12px'>{cat}</span>"
                    f"<span style='font-size:10px;color:#9aaabb;font-family:monospace;margin-left:8px'>MailMind/{cat}</span>"
                    + (f"<span style='background:{col};color:#fff;padding:1px 8px;border-radius:9px;font-size:10px;font-weight:600;margin-left:8px'>THIS EMAIL</span>" if is_this else "")
                    + "</div>", unsafe_allow_html=True
                )
            st.button("🏷 Apply in Gmail (requires Gmail MCP)", disabled=True,
                      help="Gmail label sync requires Claude.ai MCP integration")

# ══════════════════════════════════════════════════════════════════════════════
# WEEKLY DIGEST
# ══════════════════════════════════════════════════════════════════════════════
if st.session_state.show_digest:
    with st.expander("📊 Weekly Email Digest", expanded=True):
        if st.session_state.digest_status == "loading":
            with st.spinner("Gemini generating digest…"):
                try:
                    emails_ctx = json.dumps(emails or mock_data()["emails"])
                    text = call_gemini(
                        f"Based on these emails:\n{emails_ctx}\n\nGenerate a weekly email digest. Return ONLY JSON:\n{DIGEST_PROMPT}",
                        system="You are an email analytics assistant.",
                        max_tokens=1500
                    )
                    d = parse_json(text) or {
                        "period":"This week","totalEmails":5,"topSenders":[{"name":"Sarah Chen","count":1},{"name":"Dev Team","count":1}],
                        "urgentCount":1,"actionItemsDone":0,"actionItemsPending":2,
                        "topTopics":["Budget","Partnership","Deployments"],
                        "highlights":[{"subject":"Q4 Budget Review","from":"Sarah Chen","importance":"high"}],
                        "weekSummary":"A week with mixed priorities — one urgent budget approval, partnership opportunities, and routine ops updates."
                    }
                    st.session_state.digest_data   = d
                    st.session_state.digest_status = "done"
                    add_log("Digest ready ✓", "success")
                except Exception as e:
                    st.session_state.digest_status = "error"
                    add_log(str(e), "error")
            st.rerun()

        if st.session_state.digest_status == "done" and st.session_state.digest_data:
            d = st.session_state.digest_data
            st.markdown(f"**Period:** {d.get('period','')}")
            st.info(d.get("weekSummary",""))
            dc = st.columns(4)
            for i, (v,lbl) in enumerate([(d.get("totalEmails",0),"Total"),(d.get("urgentCount",0),"Urgent"),(d.get("actionItemsPending",0),"Pending"),(d.get("actionItemsDone",0),"Resolved")]):
                with dc[i]:
                    st.metric(lbl, v)
            if d.get("topSenders"):
                st.markdown("**Top Senders:**")
                for s in d["topSenders"][:5]:
                    st.markdown(f"- **{s.get('name','')}** — {s.get('count',0)}")
            if d.get("highlights"):
                st.markdown("**Key Emails:**")
                for h in d["highlights"]:
                    badge = "🔴 High" if h.get("importance")=="high" else "🟠 Med"
                    st.markdown(f"{badge} — **{h.get('subject','')}** from {h.get('from','')}")

        if st.button("✕ Close Digest"):
            st.session_state.show_digest = False; st.rerun()

# ── Footer ────────────────────────────────────────────────────────────────────
st.divider()
_, fc = st.columns([6,1])
with fc:
    if st.button("🔑 Change Key"):
        st.session_state.api_key = ""; st.rerun()
