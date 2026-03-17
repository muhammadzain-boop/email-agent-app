# MailMind — AI Email Agent

## What this is
A Python/Streamlit web app that uses the Google Gemini API to:
- Fetch and summarize emails (priority, category, action needed)
- Generate AI replies in 4 tones (Formal / Friendly / Brief / Assertive)
- Detect calendar events and add them to Google Calendar
- Analyse follow-up needs and set reminders
- Load contact insights from email history
- Apply Gmail labels
- Natural language email search
- Generate a 7-day weekly digest

## File Map
```
mailmind.py          ← entire app (Streamlit, ~350 lines)
requirements.txt     ← google-generativeai, streamlit, python-dotenv
email-agent.jsx      ← original React source (reference only, not used)
CLAUDE.md            ← this file
```

## How to Run
```bash
pip install -r requirements.txt
streamlit run mailmind.py
```
Opens at http://localhost:8501. Enter your Google Gemini API key on first load.
Get a free key at https://aistudio.google.com/apikey (format: `AIza...`)

## Architecture (mailmind.py)
- `call_gemini(prompt, system, max_tokens)` — wraps `google.generativeai.GenerativeModel.generate_content()`
- `mock_data()` — 5 sample emails used for Demo Mode (no live Gmail connection)
- All UI state lives in `st.session_state` (no classes, no globals except constants)
- Layout: `st.columns([1, 2.5])` → sidebar (email list) + main (7-tab detail panel)

## API
- **Model:** `gemini-2.0-flash` (all calls)
- **SDK:** `google-generativeai` (NOT anthropic)
- **Key format:** `AIza...` (free at aistudio.google.com/apikey)
- No MCP servers — Gmail/Calendar features show as disabled with explanatory note

## Key Prompts (constants at top of mailmind.py)
| Constant | Purpose |
|----------|---------|
| `SYSTEM_PROMPT` | Fetch + categorize inbox → JSON |
| `DIGEST_PROMPT` | 7-day weekly summary → JSON |
| `SEARCH_PROMPT` | Natural language → Gmail query syntax |

## Tabs (per email)
Summary · Reply · Thread · Follow-up · Calendar · Contact · Labels

## Notes for future agents
- Do NOT use npm/Node/package.json — pure Python only
- Do NOT use the `anthropic` package — this project uses `google-generativeai`
- The `email-agent.jsx` file is a reference artifact for Claude.ai, not the active codebase
- Session state keys are all initialized in the `DEFAULTS` dict near the top of `mailmind.py`
- Add new features by extending the relevant tab section in `mailmind.py`
- Gmail/Calendar MCP not available — all live email features are disabled; `mock_data()` used
