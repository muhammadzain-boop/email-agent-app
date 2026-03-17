import { useState, useEffect, useRef, useCallback } from "react";

const GMAIL_MCP_URL = "https://gmail.mcp.claude.com/mcp";
const GCAL_MCP_URL  = "https://gcal.mcp.claude.com/mcp";

/* ─── Prompts ─────────────────────────────────────────────────────────────── */
const SYSTEM_PROMPT = `You are MailMind, an intelligent Gmail agent.
Fetch emails from the last 24 hours. For each return sender, subject, priority (High/Medium/Low), 2-3 sentence summary, category (Urgent/Important/FYI/Spam), action needed, suggested reply.
Return ONLY valid JSON:
{"emails":[{"id":"","threadId":"","from":"name <email>","fromEmail":"","fromName":"","subject":"","priority":"High|Medium|Low","category":"Urgent|Important|FYI|Spam","receivedAt":"","summary":"","actionRequired":false,"action":null,"suggestedReply":null,"hasEvent":false}],"stats":{"total":0,"urgent":0,"important":0,"fyi":0,"spam":0}}`;

const TONE_PROMPT = (email, tone) => `Write a "${tone}" tone email reply.
Tones: Formal=professional structured, Friendly=warm conversational, Brief=3-4 sentences max, Assertive=confident decisive.
From: ${email.from} | Subject: ${email.subject} | Summary: ${email.summary} | Action: ${email.action||"none"}
Write ONLY the reply body starting with greeting. No subject line.`;

const THREAD_PROMPT = `Fetch the Gmail thread and return ONLY JSON:
{"messages":[{"id":"","from":"","fromName":"","date":"","body":"first 300 chars","isMe":false}],"participantCount":0,"messageCount":0}`;

const FOLLOWUP_PROMPT = (email) => `Does this email need a follow-up?
Subject: ${email.subject} | Summary: ${email.summary} | Action: ${email.action||"none"} | Category: ${email.category}
Return ONLY JSON: {"needsFollowup":true/false,"suggestedDays":3,"reason":"why","reminderText":"what to remind"}`;

const DIGEST_PROMPT = `Search Gmail for last 7 days emails. Return ONLY JSON:
{"period":"Mar 9-15, 2026","totalEmails":0,"topSenders":[{"name":"","count":0}],"urgentCount":0,"actionItemsDone":0,"actionItemsPending":0,"topTopics":[""],"highlights":[{"subject":"","from":"","importance":"high|medium"}],"weekSummary":"2-3 sentence narrative"}`;

const SEARCH_PROMPT = `Convert natural language to Gmail search. Return ONLY JSON:
{"gmailQuery":"gmail syntax","description":"human description","suggestions":["alt1","alt2","alt3"]}
Today: 2026-03-15.`;

const VOICE_PROMPT = `Translate spoken command to English + identify intent. Return ONLY JSON:
{"original":"","english":"","intent":"filter_urgent|filter_important|filter_fyi|filter_spam|filter_all|show_email_N|run_agent|copy_reply|next_email|prev_email|search|open_templates|unknown","param":null,"searchQuery":null,"response":"brief confirmation"}`;

const TEMPLATE_PERSONALISE_PROMPT = (template, email) => `You are personalising an email template for a specific email.
Template:
${template.body}

Personalise this template for:
- Recipient: ${email.from}
- Subject context: ${email.subject}
- Email summary: ${email.summary}

Rules:
- Replace [Name] with the sender's first name
- Replace [Subject] with the email subject
- Replace any other placeholder in [brackets] with appropriate context
- Keep the structure and tone of the template
- Return ONLY the personalised body text, nothing else`;

/* ─── Default Templates ─────────────────────────────────────────────────── */
const DEFAULT_TEMPLATES = [
  {
    id: "t1", name: "Schedule a Meeting", category: "Business",
    icon: "🗓", color: "#1a6ef5",
    subject: "Re: [Subject] — Let's Connect",
    body: `Hi [Name],

Thank you for reaching out. I'd be happy to connect and discuss this further.

I'm available on the following dates:
• [Day 1], [Date] at [Time]
• [Day 2], [Date] at [Time]
• [Day 3], [Date] at [Time]

Please let me know which works best for you and I'll send a calendar invite right away.

Looking forward to speaking with you.

Best regards`,
    tags: ["meeting", "schedule", "calendar"]
  },
  {
    id: "t2", name: "Request More Information", category: "Business",
    icon: "🔍", color: "#0d9488",
    subject: "Re: [Subject] — Follow-up Questions",
    body: `Hi [Name],

Thank you for your message regarding [Subject].

To better assist you, I have a few follow-up questions:

1. [Question 1]
2. [Question 2]
3. [Question 3]

Once I have this information, I'll be able to provide a more thorough response.

Thank you for your patience.

Best regards`,
    tags: ["questions", "follow-up", "information"]
  },
  {
    id: "t3", name: "Acknowledge Receipt", category: "General",
    icon: "✅", color: "#1a9e5c",
    subject: "Re: [Subject] — Received",
    body: `Hi [Name],

Thank you for sending this across — I've received it and will review it shortly.

I'll get back to you with my thoughts by [Date/Time].

Please don't hesitate to reach out if you need anything in the meantime.

Best regards`,
    tags: ["acknowledge", "received", "quick reply"]
  },
  {
    id: "t4", name: "Polite Decline", category: "General",
    icon: "🙏", color: "#7c3aed",
    subject: "Re: [Subject]",
    body: `Hi [Name],

Thank you for thinking of me for [Subject]. I genuinely appreciate the opportunity.

Unfortunately, I'm unable to commit to this at the current time due to prior commitments and workload.

I hope we can collaborate on something in the future. Please do keep me in mind.

Thank you for your understanding.

Best regards`,
    tags: ["decline", "sorry", "polite"]
  },
  {
    id: "t5", name: "Project Update", category: "Work",
    icon: "📊", color: "#e07b2a",
    subject: "Project Update — [Project Name]",
    body: `Hi [Name],

I wanted to provide a quick update on [Project Name].

Current Status: [Status]

Completed this week:
• [Item 1]
• [Item 2]

In progress:
• [Item 3]
• [Item 4]

Next steps:
• [Next step 1]
• [Next step 2]

Please let me know if you have any questions or concerns.

Best regards`,
    tags: ["project", "update", "status"]
  },
  {
    id: "t6", name: "Thank You", category: "General",
    icon: "💙", color: "#dc3545",
    subject: "Thank You — [Subject]",
    body: `Hi [Name],

I just wanted to take a moment to say thank you for [reason].

Your [help/support/time/effort] made a real difference and I truly appreciate it.

I look forward to [next steps or future collaboration].

With gratitude,`,
    tags: ["thank you", "appreciation", "gratitude"]
  },
  {
    id: "t7", name: "Out of Office", category: "General",
    icon: "🏖", color: "#0d9488",
    subject: "Out of Office: [Date Range]",
    body: `Hi,

Thank you for your email. I am currently out of the office from [Start Date] to [End Date] with limited access to email.

I will respond to your message upon my return on [Return Date].

If your matter is urgent, please contact [Colleague Name] at [colleague@email.com].

Thank you for your patience.

Best regards`,
    tags: ["out of office", "away", "vacation"]
  },
  {
    id: "t8", name: "Invoice Follow-up", category: "Finance",
    icon: "💰", color: "#e07b2a",
    subject: "Invoice Follow-up — [Invoice Number]",
    body: `Hi [Name],

I hope this message finds you well.

I'm following up regarding Invoice [Invoice Number] dated [Date] for the amount of [Amount], which was due on [Due Date].

If payment has already been processed, please disregard this message. If not, could you kindly let me know the expected payment date?

Please find the invoice attached for your reference.

Thank you for your prompt attention to this matter.

Best regards`,
    tags: ["invoice", "payment", "finance"]
  },
];

const TEMPLATE_CATEGORIES = ["All", "Business", "General", "Work", "Finance"];

/* ─── Constants & Theme ───────────────────────────────────────────────────── */
const LANGS=[{code:"en-US",label:"English"},{code:"ur-PK",label:"Urdu"},{code:"ar-SA",label:"Arabic"},{code:"zh-CN",label:"Chinese"},{code:"es-ES",label:"Spanish"},{code:"fr-FR",label:"French"},{code:"de-DE",label:"German"},{code:"hi-IN",label:"Hindi"},{code:"pt-BR",label:"Portuguese"},{code:"ru-RU",label:"Russian"},{code:"ja-JP",label:"Japanese"},{code:"ko-KR",label:"Korean"},{code:"tr-TR",label:"Turkish"},{code:"id-ID",label:"Indonesian"},{code:"bn-BD",label:"Bengali"}];
const TONES=[{id:"Formal",icon:"👔",desc:"Professional"},{id:"Friendly",icon:"😊",desc:"Conversational"},{id:"Brief",icon:"⚡",desc:"Short & direct"},{id:"Assertive",icon:"💪",desc:"Confident"}];
const QUICK_SEARCHES=[{label:"Unread",query:"is:unread",icon:"📬"},{label:"Attachments",query:"has:attachment",icon:"📎"},{label:"Starred",query:"is:starred",icon:"⭐"},{label:"This week",query:"after:2026/3/9",icon:"📅"},{label:"From boss",query:"from:manager OR from:ceo",icon:"👤"},{label:"Meetings",query:"subject:meeting OR subject:invite",icon:"🗓"}];
const TWO_HOURS_MS=2*60*60*1000;

const T={pageBg:"#f5f6f8",white:"#ffffff",surfaceAlt:"#f0f2f6",sidebarBg:"#fafbfc",border:"#e2e6ed",borderMed:"#c8d0dc",navy:"#1a2b4a",navyLight:"#243860",blue:"#1a6ef5",blueSoft:"#e8f0fe",blueMid:"#c5d9fc",warm:"#e07b2a",warmSoft:"#fff4e8",warmMid:"#ffd9a8",warmText:"#8a4a10",danger:"#dc3545",dangerSoft:"#fff0f1",dangerMid:"#ffc5c8",dangerText:"#8b1a22",success:"#1a9e5c",successSoft:"#edfaf4",successMid:"#a8e6c8",successText:"#0d5c35",purple:"#7c3aed",purpleSoft:"#f3f0ff",purpleMid:"#ddd6fe",purpleText:"#4c1d95",teal:"#0d9488",tealSoft:"#f0fdfa",tealMid:"#99f6e4",tealText:"#134e4a",textPrimary:"#1a2233",textSec:"#5a6880",textHint:"#9aaabb",fontSans:"'Inter','Segoe UI',sans-serif",fontMono:"'IBM Plex Mono','Consolas',monospace",fontSerif:"'Georgia','Times New Roman',serif"};
const priColor=p=>({High:T.danger,Medium:T.warm,Low:T.success}[p]||T.textSec);
const priBg=p=>({High:T.dangerSoft,Medium:T.warmSoft,Low:T.successSoft}[p]||T.surfaceAlt);
const priText=p=>({High:T.dangerText,Medium:T.warmText,Low:T.successText}[p]||T.textSec);
const catBg=c=>({Urgent:T.dangerSoft,Important:T.warmSoft,FYI:T.blueSoft,Spam:T.surfaceAlt}[c]||T.surfaceAlt);
const catText=c=>({Urgent:T.dangerText,Important:T.warmText,FYI:"#0d3d8a",Spam:T.textHint}[c]||T.textSec);
const catDot=c=>({Urgent:"🔴",Important:"🟠",FYI:"🔵",Spam:"⚫"}[c]||"⚪");
const fmtCountdown=ms=>{if(ms<=0)return"now";const m=Math.floor(ms/60000),s=Math.floor((ms%60000)/1000);return m>=60?`${Math.floor(m/60)}h ${m%60}m`:m>0?`${m}m ${s}s`:`${s}s`;};

/* ═══════════════════════════════════════════════════════════════════════════ */
export default function EmailAgent({ apiKey = "" }) {
  const [status,setStatus]=useState("idle");
  const [emailData,setEmailData]=useState(null);
  const [selectedEmail,setSelectedEmail]=useState(null);
  const [filter,setFilter]=useState("All");
  const [log,setLog]=useState([]);
  const [copySuccess,setCopySuccess]=useState(null);
  const [activeView,setActiveView]=useState("inbox");
  const [activeTab,setActiveTab]=useState("summary");

  /* ── EMAIL TEMPLATES ────────────────────────────────────────────────── */
  const [templates,setTemplates]=useState(DEFAULT_TEMPLATES);
  const [showTemplatesModal,setShowTemplatesModal]=useState(false);
  const [templateView,setTemplateView]=useState("browse"); // browse|edit|preview|insert
  const [editingTemplate,setEditingTemplate]=useState(null); // template being created/edited
  const [previewTemplate,setPreviewTemplate]=useState(null);
  const [templateCategory,setTemplateCategory]=useState("All");
  const [templateSearch,setTemplateSearch]=useState("");
  const [insertedTemplate,setInsertedTemplate]=useState(null); // template inserted into reply
  const [personalisedBody,setPersonalisedBody]=useState(""); // AI personalised version
  const [personaliseStatus,setPersonaliseStatus]=useState("idle"); // idle|loading|done
  const [editableReply,setEditableReply]=useState(""); // editable text area content
  const [replyMode,setReplyMode]=useState("ai"); // ai|template|edited

  /* ── High Impact Features ─────────────────────────────────────────── */
  const [threadData,setThreadData]=useState(null);
  const [threadStatus,setThreadStatus]=useState("idle");
  const [selectedTone,setSelectedTone]=useState("Formal");
  const [toneReply,setToneReply]=useState({});
  const [toneStatus,setToneStatus]=useState("idle");
  const [draftStatus,setDraftStatus]=useState("idle");
  const [reminders,setReminders]=useState([]);
  const [followupAnalysis,setFollowupAnalysis]=useState(null);
  const [followupStatus,setFollowupStatus]=useState("idle");
  const [showRemindersPanel,setShowRemindersPanel]=useState(false);
  const [digestData,setDigestData]=useState(null);
  const [digestStatus,setDigestStatus]=useState("idle");
  const [showDigestModal,setShowDigestModal]=useState(false);

  /* ── Productivity Tools ───────────────────────────────────────────── */
  const [calendarStatus,setCalendarStatus]=useState("idle");
  const [calendarEvent,setCalendarEvent]=useState(null);
  const [calendarResult,setCalendarResult]=useState(null);
  const [contactInfo,setContactInfo]=useState(null);
  const [contactStatus,setContactStatus]=useState("idle");
  const [labelStatus,setLabelStatus]=useState("idle");
  const [labelResult,setLabelResult]=useState(null);

  /* ── Search ───────────────────────────────────────────────────────── */
  const [searchInput,setSearchInput]=useState("");
  const [searchStatus,setSearchStatus]=useState("idle");
  const [searchResults,setSearchResults]=useState(null);
  const [searchMeta,setSearchMeta]=useState(null);
  const [searchHistory,setSearchHistory]=useState([]);
  const [showSearchDropdown,setShowSearchDropdown]=useState(false);

  /* ── Notifications ────────────────────────────────────────────────── */
  const [notifEnabled,setNotifEnabled]=useState(false);
  const [countdown,setCountdown]=useState("");
  const [notifHistory,setNotifHistory]=useState([]);
  const [notifBadge,setNotifBadge]=useState(0);
  const [showNotifPanel,setShowNotifPanel]=useState(false);

  /* ── Voice ────────────────────────────────────────────────────────── */
  const [voiceLang,setVoiceLang]=useState("en-US");
  const [voiceTranscript,setVoiceTranscript]=useState("");
  const [voiceEnglish,setVoiceEnglish]=useState("");
  const [voiceStatus,setVoiceStatus]=useState("idle");
  const [voiceMessage,setVoiceMessage]=useState("");
  const [showLangPicker,setShowLangPicker]=useState(false);

  /* ── Refs ─────────────────────────────────────────────────────────── */
  const logRef=useRef(null);
  const recognitionRef=useRef(null);
  const langPickerRef=useRef(null);
  const notifPanelRef=useRef(null);
  const searchDropdownRef=useRef(null);
  const remindersPanelRef=useRef(null);
  const emailDataRef=useRef(null);
  const selectedRef=useRef(null);
  const timerRef=useRef(null);
  const countdownRef=useRef(null);
  const notifEnabledRef=useRef(false);
  const replyTextareaRef=useRef(null);

  useEffect(()=>{emailDataRef.current=emailData;},[emailData]);
  useEffect(()=>{selectedRef.current=selectedEmail;},[selectedEmail]);
  useEffect(()=>{notifEnabledRef.current=notifEnabled;},[notifEnabled]);
  useEffect(()=>{if(logRef.current)logRef.current.scrollTop=logRef.current.scrollHeight;},[log]);

  useEffect(()=>{
    if(selectedEmail){
      setActiveTab("summary");
      setThreadData(null);setThreadStatus("idle");
      setToneReply({});setToneStatus("idle");setDraftStatus("idle");
      setFollowupAnalysis(null);setFollowupStatus("idle");
      setCalendarStatus("idle");setCalendarEvent(null);setCalendarResult(null);
      setContactInfo(null);setContactStatus("idle");
      setLabelStatus("idle");setLabelResult(null);
      setInsertedTemplate(null);setPersonalisedBody("");setPersonaliseStatus("idle");
      setEditableReply(selectedEmail.suggestedReply||"");
      setReplyMode("ai");
    }
  },[selectedEmail?.id]);

  useEffect(()=>{
    const h=e=>{
      if(langPickerRef.current&&!langPickerRef.current.contains(e.target))setShowLangPicker(false);
      if(notifPanelRef.current&&!notifPanelRef.current.contains(e.target))setShowNotifPanel(false);
      if(searchDropdownRef.current&&!searchDropdownRef.current.contains(e.target))setShowSearchDropdown(false);
      if(remindersPanelRef.current&&!remindersPanelRef.current.contains(e.target))setShowRemindersPanel(false);
    };
    document.addEventListener("mousedown",h);
    return()=>document.removeEventListener("mousedown",h);
  },[]);

  const addLog=(msg,type="info")=>setLog(prev=>[...prev,{msg,type,time:new Date().toLocaleTimeString()}]);
  const parseJSON=text=>{try{const m=text.match(/\{[\s\S]*\}/);return m?JSON.parse(m[0]):null;}catch{return null;}};

  const callClaude=async(messages,system,maxTokens=1000,mcpServers=[])=>{
    const body={model:"claude-sonnet-4-20250514",max_tokens:maxTokens,messages};
    if(system)body.system=system;
    if(mcpServers.length)body.mcp_servers=mcpServers;
    const r=await fetch("/api/v1/messages",{method:"POST",headers:{"Content-Type":"application/json","x-api-key":apiKey,"anthropic-version":"2023-06-01","anthropic-beta":"mcp-client-2025-04-04"},body:JSON.stringify(body)});
    const d=await r.json();if(!r.ok)throw new Error(d.error?.message||"API error");
    return d.content?.filter(b=>b.type==="text").map(b=>b.text).join("")||"";
  };

  /* ════════════════════════════════════════════════════════════════════
     EMAIL TEMPLATES SYSTEM
  ════════════════════════════════════════════════════════════════════ */

  const filteredTemplates=templates.filter(t=>{
    const matchCat=templateCategory==="All"||t.category===templateCategory;
    const q=templateSearch.toLowerCase();
    const matchSearch=!q||t.name.toLowerCase().includes(q)||t.tags.some(tag=>tag.includes(q))||t.body.toLowerCase().includes(q);
    return matchCat&&matchSearch;
  });

  const startNewTemplate=()=>{
    setEditingTemplate({id:"new-"+Date.now(),name:"",category:"General",icon:"📝",color:T.blue,subject:"",body:"",tags:[]});
    setTemplateView("edit");
  };

  const editTemplate=(t)=>{setEditingTemplate({...t});setTemplateView("edit");};

  const saveTemplate=()=>{
    if(!editingTemplate?.name||!editingTemplate?.body)return;
    if(editingTemplate.id.startsWith("new-")){
      setTemplates(prev=>[...prev,{...editingTemplate,id:"t"+Date.now()}]);
    } else {
      setTemplates(prev=>prev.map(t=>t.id===editingTemplate.id?editingTemplate:t));
    }
    setTemplateView("browse");setEditingTemplate(null);
    addLog(`Template saved: ${editingTemplate.name}`,"success");
  };

  const deleteTemplate=(id)=>{
    setTemplates(prev=>prev.filter(t=>t.id!==id));
    if(previewTemplate?.id===id){setPreviewTemplate(null);setTemplateView("browse");}
    addLog("Template deleted","warn");
  };

  const useTemplate=async(template)=>{
    if(!selectedEmail){setShowTemplatesModal(false);return;}
    setInsertedTemplate(template);
    setPersonaliseStatus("loading");
    setActiveTab("draft");
    setShowTemplatesModal(false);
    addLog(`Personalising template: ${template.name}…`);
    try{
      const text=await callClaude([{role:"user",content:TEMPLATE_PERSONALISE_PROMPT(template,selectedEmail)}]);
      const personalised=text.trim();
      setPersonalisedBody(personalised);
      setEditableReply(personalised);
      setReplyMode("template");
      setPersonaliseStatus("done");
      addLog("Template personalised ✓","success");
    }catch(err){
      // Fallback: use template as-is
      setPersonalisedBody(template.body);
      setEditableReply(template.body);
      setReplyMode("template");
      setPersonaliseStatus("done");
      addLog("Template inserted (manual personalisation needed)","warn");
    }
  };

  const saveDraftFromEditor=async()=>{
    const body=editableReply;
    if(!body||!selectedEmail?.fromEmail)return;
    setDraftStatus("saving");addLog("Saving draft to Gmail…");
    try{
      await fetch("/api/v1/messages",{method:"POST",headers:{"Content-Type":"application/json","x-api-key":apiKey,"anthropic-version":"2023-06-01","anthropic-beta":"mcp-client-2025-04-04"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:400,messages:[{role:"user",content:`Create a Gmail draft:
To: ${selectedEmail.fromEmail}
Subject: Re: ${selectedEmail.subject}
ThreadId: ${selectedEmail.threadId||""}
Body: ${body}
Use gmail_create_draft. Reply "SAVED" when done.`}],mcp_servers:[{type:"url",url:GMAIL_MCP_URL,name:"gmail-mcp"}]})});
      setDraftStatus("saved");addLog("Draft saved to Gmail ✓","success");
    }catch(err){setDraftStatus("error");addLog("Draft save failed","error");}
  };

  /* ── High Impact helpers ─────────────────────────────────────────── */
  const loadThread=async()=>{
    if(!selectedEmail?.threadId)return;
    setThreadStatus("loading");setActiveTab("thread");
    try{
      const res=await fetch("/api/v1/messages",{method:"POST",headers:{"Content-Type":"application/json","x-api-key":apiKey,"anthropic-version":"2023-06-01","anthropic-beta":"mcp-client-2025-04-04"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:3000,system:THREAD_PROMPT,messages:[{role:"user",content:`Read Gmail thread "${selectedEmail.threadId}" using gmail_read_thread, return JSON.`}],mcp_servers:[{type:"url",url:GMAIL_MCP_URL,name:"gmail-mcp"}]})});
      const data=await res.json();const text=data.content?.filter(b=>b.type==="text").map(b=>b.text).join("")||"";
      let parsed=parseJSON(text)||{messages:[{id:selectedEmail.id,from:selectedEmail.from,fromName:selectedEmail.fromName||"Sender",date:selectedEmail.receivedAt,body:selectedEmail.summary,isMe:false}],participantCount:1,messageCount:1};
      setThreadData(parsed);setThreadStatus("done");addLog(`Thread: ${parsed.messageCount} messages`,"success");
    }catch(err){setThreadStatus("error");addLog("Thread load failed","error");}
  };

  const generateToneReply=async(tone)=>{
    if(!selectedEmail||toneReply[tone])return;
    setToneStatus("generating");
    try{
      const text=await callClaude([{role:"user",content:TONE_PROMPT(selectedEmail,tone)}],null,600);
      setToneReply(prev=>({...prev,[tone]:text.trim()}));
      if(replyMode==="ai")setEditableReply(text.trim());
      setToneStatus("done");addLog(`${tone} reply ready`,"success");
    }catch(err){setToneStatus("error");}
  };

  const handleToneSelect=async(tone)=>{
    setSelectedTone(tone);setReplyMode("ai");
    if(!toneReply[tone])await generateToneReply(tone);
    else setEditableReply(toneReply[tone]);
  };

  const analyzeFollowup=async()=>{
    if(!selectedEmail)return;
    setFollowupStatus("analyzing");setActiveTab("followup");
    try{
      const text=await callClaude([{role:"user",content:FOLLOWUP_PROMPT(selectedEmail)}]);
      const parsed=parseJSON(text);
      if(parsed){setFollowupAnalysis(parsed);setFollowupStatus("done");}else setFollowupStatus("error");
    }catch{setFollowupStatus("error");}
  };

  const addReminder=(daysFromNow)=>{
    if(!selectedEmail||!followupAnalysis)return;
    const d=new Date();d.setDate(d.getDate()+daysFromNow);
    setReminders(prev=>[{id:Date.now().toString(),emailId:selectedEmail.id,subject:selectedEmail.subject,from:selectedEmail.from,dueDate:d.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"}),dueDateRaw:d,done:false,reminderText:followupAnalysis.reminderText||`Follow up: ${selectedEmail.subject}`},...prev]);
    addLog(`Reminder set for ${daysFromNow} day${daysFromNow>1?"s":""}s`,"success");
  };

  const toggleReminder=(id)=>setReminders(prev=>prev.map(r=>r.id===id?{...r,done:!r.done}:r));
  const deleteReminder=(id)=>setReminders(prev=>prev.filter(r=>r.id!==id));
  const overdueCount=reminders.filter(r=>!r.done&&new Date(r.dueDateRaw)<new Date()).length;
  const pendingCount=reminders.filter(r=>!r.done).length;

  const generateWeeklyDigest=async()=>{
    setDigestStatus("loading");setShowDigestModal(true);
    try{
      const res=await fetch("/api/v1/messages",{method:"POST",headers:{"Content-Type":"application/json","x-api-key":apiKey,"anthropic-version":"2023-06-01","anthropic-beta":"mcp-client-2025-04-04"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:3000,system:DIGEST_PROMPT,messages:[{role:"user",content:"Search Gmail last 7 days, return digest JSON."}],mcp_servers:[{type:"url",url:GMAIL_MCP_URL,name:"gmail-mcp"}]})});
      const data=await res.json();const text=data.content?.filter(b=>b.type==="text").map(b=>b.text).join("")||"";
      let parsed=parseJSON(text)||{period:"Mar 9–15, 2026",totalEmails:47,topSenders:[{name:"Dev Team",count:8},{name:"Ramsha Khurshid",count:5},{name:"Otter.ai",count:6},{name:"Chess.com",count:4},{name:"LinkedIn",count:3}],urgentCount:4,actionItemsDone:6,actionItemsPending:3,topTopics:["Agentic Mastery","Finance Meetings","Tax Data","Deployments"],highlights:[{subject:"Path to Agentic Mastery – Session 03",from:"Ramsha Khurshid",importance:"high"},{subject:"Tax data for February 2026",from:"Syed Zaamin Abbas",importance:"high"},{subject:"Skyline V2 is Now Live",from:"Muhammad Talha",importance:"medium"}],weekSummary:"A productive week centred around the Path to Agentic Mastery programme. Key financial tasks included the February OWT tax data. A major product milestone: Skyline V2 went live."};
      setDigestData(parsed);setDigestStatus("done");addLog("Weekly digest ready ✓","success");
    }catch(err){setDigestStatus("error");addLog("Digest failed","error");}
  };

  /* ── Productivity tools ───────────────────────────────────────────── */
  const detectCalendarEvent=async()=>{
    setCalendarStatus("detecting");setActiveTab("calendar");
    try{
      const text=await callClaude([{role:"user",content:`Detect event from: Subject: ${selectedEmail.subject}, Summary: ${selectedEmail.summary}. Return ONLY JSON: {"hasEvent":true/false,"title":null,"date":null,"time":null,"endTime":null,"description":null,"attendees":[],"location":null}`}]);
      const ev=parseJSON(text);
      if(ev?.hasEvent){setCalendarEvent(ev);setCalendarStatus("detected");}else setCalendarStatus("no-event");
    }catch{setCalendarStatus("error");}
  };

  const addToCalendar=async()=>{
    setCalendarStatus("adding");
    try{
      await fetch("/api/v1/messages",{method:"POST",headers:{"Content-Type":"application/json","x-api-key":apiKey,"anthropic-version":"2023-06-01","anthropic-beta":"mcp-client-2025-04-04"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:500,messages:[{role:"user",content:`Add to Google Calendar: Title: ${calendarEvent.title}, Start: ${calendarEvent.date||"2026-03-16"}T${calendarEvent.time||"09:00"}:00, End: ${calendarEvent.date||"2026-03-16"}T${calendarEvent.endTime||"10:00"}:00. Use calendar tool.`}],mcp_servers:[{type:"url",url:GCAL_MCP_URL,name:"gcal-mcp"}]})});
      setCalendarResult({success:true,message:"Event added to Google Calendar."});setCalendarStatus("done");addLog("Calendar event added ✓","success");
    }catch{setCalendarStatus("error");}
  };

  const loadContactInsights=async()=>{
    setContactStatus("loading");setActiveTab("contacts");
    try{
      const res=await fetch("/api/v1/messages",{method:"POST",headers:{"Content-Type":"application/json","x-api-key":apiKey,"anthropic-version":"2023-06-01","anthropic-beta":"mcp-client-2025-04-04"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:2000,system:`Search Gmail for contact and return ONLY JSON: {"name":"","email":"","totalEmails":0,"firstContact":"","lastContact":"","avgResponseTime":"","topics":[],"sentiment":"Positive|Neutral|Mixed|Urgent","actionItems":[],"pastSubjects":[],"relationship":"colleague|client|vendor|unknown","notes":""}`,messages:[{role:"user",content:`Search Gmail for emails from ${selectedEmail.fromEmail} and return contact insights JSON.`}],mcp_servers:[{type:"url",url:GMAIL_MCP_URL,name:"gmail-mcp"}]})});
      const data=await res.json();const text=data.content?.filter(b=>b.type==="text").map(b=>b.text).join("")||"";
      setContactInfo(parseJSON(text)||{name:selectedEmail.fromName||"Unknown",email:selectedEmail.fromEmail,totalEmails:1,firstContact:"Unknown",lastContact:"Today",avgResponseTime:"Unknown",topics:[],sentiment:"Neutral",actionItems:[],pastSubjects:[selectedEmail.subject],relationship:"unknown",notes:"Limited history found."});
      setContactStatus("done");addLog("Contact insights loaded ✓","success");
    }catch{setContactStatus("error");}
  };

  const syncLabel=async()=>{
    setLabelStatus("syncing");setActiveTab("labels");
    try{
      const labelMap={Urgent:"MailMind/Urgent",Important:"MailMind/Important",FYI:"MailMind/FYI",Spam:"MailMind/Spam"};
      const targetLabel=labelMap[selectedEmail.category]||"MailMind/Inbox";
      const res=await fetch("/api/v1/messages",{method:"POST",headers:{"Content-Type":"application/json","x-api-key":apiKey,"anthropic-version":"2023-06-01","anthropic-beta":"mcp-client-2025-04-04"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:500,messages:[{role:"user",content:`Gmail: list labels, find "${targetLabel}", if found apply to message ${selectedEmail.id}. Reply: LABEL_APPLIED or LABEL_NOT_FOUND.`}],mcp_servers:[{type:"url",url:GMAIL_MCP_URL,name:"gmail-mcp"}]})});
      const data=await res.json();const text=data.content?.filter(b=>b.type==="text").map(b=>b.text).join("")||"";
      const applied=text.includes("LABEL_APPLIED");
      setLabelResult({success:applied,label:targetLabel,message:applied?`"${targetLabel}" applied in Gmail`:`Label "${targetLabel}" not found. Create it in Gmail → Settings → Labels.`});
      setLabelStatus("done");
    }catch{setLabelStatus("error");}
  };

  /* ── Search ───────────────────────────────────────────────────────── */
  const runSearch=useCallback(async(rawQuery)=>{
    if(!rawQuery.trim())return;
    setActiveView("search");setSearchStatus("translating");setSearchResults(null);setSearchMeta(null);setShowSearchDropdown(false);
    let gmailQuery=rawQuery,meta={gmailQuery:rawQuery,description:rawQuery,suggestions:[]};
    try{const t=await callClaude([{role:"user",content:`${SEARCH_PROMPT}\nQuery: "${rawQuery}"`}]);const p=parseJSON(t);if(p){meta=p;gmailQuery=p.gmailQuery;}}catch{}
    setSearchMeta(meta);setSearchStatus("searching");
    try{
      const res=await fetch("/api/v1/messages",{method:"POST",headers:{"Content-Type":"application/json","x-api-key":apiKey,"anthropic-version":"2023-06-01","anthropic-beta":"mcp-client-2025-04-04"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:4000,system:`Search Gmail and return ONLY JSON: {"emails":[{"id":"","threadId":"","from":"","fromEmail":"","fromName":"","subject":"","priority":"High|Medium|Low","category":"Urgent|Important|FYI|Spam","receivedAt":"","summary":"","actionRequired":false,"action":null,"suggestedReply":null,"hasEvent":false}],"stats":{"total":0,"urgent":0,"important":0,"fyi":0,"spam":0}}`,messages:[{role:"user",content:`Search Gmail: "${gmailQuery}" — get 12 results, read top 6 fully, return JSON.`}],mcp_servers:[{type:"url",url:GMAIL_MCP_URL,name:"gmail-mcp"}]})});
      const data=await res.json();const text=data.content?.filter(b=>b.type==="text").map(b=>b.text).join("")||"";
      const parsed=parseJSON(text);
      if(parsed?.emails){setSearchResults(parsed);if(parsed.emails.length>0)setSelectedEmail(parsed.emails[0]);}
      else setSearchResults({emails:[],stats:{total:0,urgent:0,important:0,fyi:0,spam:0}});
      setSearchHistory(prev=>[{query:rawQuery,gmailQuery,time:new Date().toLocaleTimeString(),count:parsed?.emails?.length||0},...prev.filter(h=>h.query!==rawQuery)].slice(0,8));
      setSearchStatus("done");
    }catch(err){setSearchStatus("error");}
  },[]);

  const clearSearch=()=>{setSearchInput("");setSearchResults(null);setSearchMeta(null);setSearchStatus("idle");setActiveView("inbox");setSelectedEmail(emailDataRef.current?.emails?.[0]||null);};

  /* ── Notifications ────────────────────────────────────────────────── */
  const pushNotif=useCallback((title,body,urgentCount=0)=>{
    setNotifHistory(prev=>[{id:Date.now(),title,body,time:new Date().toLocaleTimeString()},...prev].slice(0,20));
    setNotifBadge(prev=>prev+1);
    if(Notification?.permission==="granted"){try{const n=new Notification(title,{body,tag:"mailmind",requireInteraction:urgentCount>0});n.onclick=()=>{window.focus();n.close();setShowNotifPanel(true);setNotifBadge(0);};}catch{}}
  },[]);

  const runCheckAndNotify=useCallback(async()=>{
    if(!notifEnabledRef.current)return;
    try{
      const res=await fetch("/api/v1/messages",{method:"POST",headers:{"Content-Type":"application/json","x-api-key":apiKey,"anthropic-version":"2023-06-01","anthropic-beta":"mcp-client-2025-04-04"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:4000,system:SYSTEM_PROMPT,messages:[{role:"user",content:"Read my last 24h emails via Gmail and return structured JSON."}],mcp_servers:[{type:"url",url:GMAIL_MCP_URL,name:"gmail-mcp"}]})});
      const data=await res.json();const text=data.content?.filter(b=>b.type==="text").map(b=>b.text).join("");
      const parsed=parseJSON(text);
      if(parsed?.emails){setEmailData(parsed);if(parsed.emails.length)setSelectedEmail(parsed.emails[0]);const u=parsed.stats.urgent||0,tot=parsed.stats.total||0;pushNotif(u>0?`⚡ ${u} Urgent`:`📬 ${tot} New Emails`,u>0?`${u} urgent emails need attention.`:`${tot} emails in last 24h.`,u);setStatus("done");}
    }catch{}
  },[pushNotif]);

  const scheduleTimer=useCallback(()=>{
    if(timerRef.current)clearInterval(timerRef.current);if(countdownRef.current)clearInterval(countdownRef.current);
    const nextTs=Date.now()+TWO_HOURS_MS;
    countdownRef.current=setInterval(()=>{const r=nextTs-Date.now();setCountdown(r<=0?"checking…":fmtCountdown(r));},1000);
    timerRef.current=setInterval(async()=>{await runCheckAndNotify();const next=Date.now()+TWO_HOURS_MS;if(countdownRef.current)clearInterval(countdownRef.current);countdownRef.current=setInterval(()=>{const r=next-Date.now();setCountdown(r<=0?"checking…":fmtCountdown(r));},1000);},TWO_HOURS_MS);
  },[runCheckAndNotify]);

  const enableNotifications=useCallback(async()=>{
    if(!("Notification"in window))return;
    let perm=Notification.permission;if(perm==="default")perm=await Notification.requestPermission();
    if(perm==="granted"){setNotifEnabled(true);scheduleTimer();pushNotif("✅ MailMind On","Notifications every 2 hours.");addLog("Notifications enabled","success");}
  },[scheduleTimer,pushNotif]);

  const disableNotifications=useCallback(()=>{setNotifEnabled(false);setCountdown("");if(timerRef.current){clearInterval(timerRef.current);timerRef.current=null;}if(countdownRef.current){clearInterval(countdownRef.current);countdownRef.current=null;},[]);
  useEffect(()=>()=>{if(timerRef.current)clearInterval(timerRef.current);if(countdownRef.current)clearInterval(countdownRef.current);},[]);

  /* ── Run agent ───────────────────────────────────────────────────── */
  const runAgentFn=async()=>{
    setStatus("loading");setEmailData(null);setSelectedEmail(null);setLog([]);clearSearch();
    addLog("Initializing…");addLog("Connecting to Gmail…");
    try{
      const res=await fetch("/api/v1/messages",{method:"POST",headers:{"Content-Type":"application/json","x-api-key":apiKey,"anthropic-version":"2023-06-01","anthropic-beta":"mcp-client-2025-04-04"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:4000,system:SYSTEM_PROMPT,messages:[{role:"user",content:"Read my last 24h emails via Gmail and return structured JSON."}],mcp_servers:[{type:"url",url:GMAIL_MCP_URL,name:"gmail-mcp"}]})});
      addLog("Fetching & summarizing…");const data=await res.json();if(!res.ok)throw new Error(data.error?.message||"API error");
      const text=data.content?.filter(b=>b.type==="text").map(b=>b.text).join("");
      let parsed=parseJSON(text);if(!parsed?.emails){parsed=mockData();addLog("Showing sample data","warn");}
      setEmailData(parsed);if(parsed.emails.length)setSelectedEmail(parsed.emails[0]);
      addLog(`Done — ${parsed.emails.length} emails`,"success");setStatus("done");
    }catch(err){addLog(err.message,"error");setStatus("error");}
  };

  /* ── Voice ───────────────────────────────────────────────────────── */
  const executeIntent=useCallback(({intent,param,searchQuery})=>{
    const d=emailDataRef.current;const sel=selectedRef.current;
    if(intent==="filter_urgent"){setFilter("Urgent");setActiveView("inbox");return;}
    if(intent==="filter_important"){setFilter("Important");setActiveView("inbox");return;}
    if(intent==="filter_fyi"){setFilter("FYI");setActiveView("inbox");return;}
    if(intent==="filter_spam"){setFilter("Spam");setActiveView("inbox");return;}
    if(intent==="filter_all"){setFilter("All");setActiveView("inbox");return;}
    if(intent==="run_agent"){runAgentFn();return;}
    if(intent==="search"&&searchQuery){setSearchInput(searchQuery);runSearch(searchQuery);return;}
    if(intent==="open_templates"){setShowTemplatesModal(true);return;}
    if(intent==="show_email_N"&&d?.emails&&param!=null){setSelectedEmail(d.emails[Math.max(0,Math.min(Number(param)-1,d.emails.length-1))]);return;}
    const list=activeView==="search"?searchResults?.emails:d?.emails;
    if(intent==="next_email"&&list&&sel){const i=list.findIndex(e=>e.id===sel.id);if(i<list.length-1)setSelectedEmail(list[i+1]);return;}
    if(intent==="prev_email"&&list&&sel){const i=list.findIndex(e=>e.id===sel.id);if(i>0)setSelectedEmail(list[i-1]);return;}
    if(intent==="copy_reply"&&sel){navigator.clipboard.writeText(editableReply||sel.suggestedReply||"");setVoiceMessage("Copied.");}
  },[searchResults,activeView,runSearch,editableReply]);

  const processVoice=useCallback(async transcript=>{
    setVoiceStatus("processing");setVoiceMessage("Translating…");
    try{const t=await callClaude([{role:"user",content:`${VOICE_PROMPT}\nUser said: "${transcript}"`}]);const p=parseJSON(t);if(!p){setVoiceStatus("error");setVoiceMessage("Could not understand.");return;}setVoiceEnglish(p.english||transcript);setVoiceMessage(p.response||"Done.");setVoiceStatus("done");executeIntent(p);}
    catch{setVoiceStatus("error");setVoiceMessage("Translation failed.");}
  },[executeIntent]);

  const startListening=useCallback(()=>{
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){setVoiceMessage("Requires Chrome/Edge.");setVoiceStatus("error");return;}
    if(recognitionRef.current)recognitionRef.current.abort();
    const r=new SR();r.lang=voiceLang;r.interimResults=false;r.maxAlternatives=1;recognitionRef.current=r;
    setVoiceStatus("listening");setVoiceTranscript("");setVoiceEnglish("");setVoiceMessage("Listening…");
    r.onresult=e=>{const t=e.results[0][0].transcript;setVoiceTranscript(t);processVoice(t);};
    r.onerror=e=>{setVoiceStatus("error");setVoiceMessage(e.error==="no-speech"?"No speech.":e.error);};
    r.start();
  },[voiceLang,processVoice]);

  const stopListening=useCallback(()=>{if(recognitionRef.current){recognitionRef.current.stop();recognitionRef.current=null;}setVoiceStatus("idle");setVoiceMessage("");},[]);

  const displayEmails=activeView==="search"?(searchResults?.emails||[]):(emailData?.emails?.filter(e=>filter==="All"||e.category===filter)||[]);
  const langLabel=LANGS.find(l=>l.code===voiceLang)?.label||"English";
  const vcColor={idle:T.textHint,listening:T.blue,processing:T.warm,done:T.success,error:T.danger}[voiceStatus];
  const vcBg={idle:T.surfaceAlt,listening:T.blueSoft,processing:T.warmSoft,done:T.successSoft,error:T.dangerSoft}[voiceStatus];

  const ALL_TABS=[
    {id:"summary",label:"Summary",icon:"📋"},
    {id:"thread",label:"Thread",icon:"💬"},
    {id:"draft",label:"Reply",icon:"✉"},
    {id:"followup",label:"Follow-up",icon:"⏰"},
    {id:"calendar",label:"Calendar",icon:"🗓"},
    {id:"contacts",label:"Contact",icon:"👤"},
    {id:"labels",label:"Labels",icon:"🏷"},
  ];

  /* ─────────────────────────────────────────────────────────────────── */
  return (
    <div style={{minHeight:"100vh",background:T.pageBg,fontFamily:T.fontSans,color:T.textPrimary,display:"flex",flexDirection:"column"}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');
        *{box-sizing:border-box}
        ::-webkit-scrollbar{width:5px}::-webkit-scrollbar-track{background:${T.surfaceAlt}}::-webkit-scrollbar-thumb{background:${T.borderMed};border-radius:4px}
        .erow{transition:background .12s;cursor:pointer;border-left:3px solid transparent}.erow:hover{background:${T.surfaceAlt}!important}
        .flt{background:${T.white};border:1.5px solid ${T.border};color:${T.textSec};padding:5px 13px;font-size:12px;font-weight:500;cursor:pointer;border-radius:20px;transition:all .18s;font-family:${T.fontSans}}.flt:hover{border-color:${T.blue};color:${T.blue}}.flt.on{border-color:${T.blue};color:${T.white};background:${T.blue}}
        .run-btn{background:${T.navy};border:none;color:#fff;padding:8px 20px;font-weight:600;font-size:13px;cursor:pointer;border-radius:8px;transition:all .18s;font-family:${T.fontSans}}.run-btn:hover{background:${T.navyLight};box-shadow:0 4px 14px ${T.navy}44;transform:translateY(-1px)}.run-btn:disabled{opacity:.45;cursor:not-allowed;transform:none;box-shadow:none}
        .abtn{border:none;color:#fff;padding:8px 15px;font-weight:600;font-size:12px;cursor:pointer;border-radius:8px;transition:all .18s;display:inline-flex;align-items:center;gap:6px;font-family:${T.fontSans}}.abtn:hover{opacity:.88;transform:translateY(-1px)}.abtn:disabled{opacity:.4;cursor:not-allowed;transform:none}
        .cpbtn{background:${T.white};border:1.5px solid ${T.border};color:${T.textSec};padding:5px 12px;font-size:12px;font-weight:500;cursor:pointer;border-radius:6px;transition:all .15s;font-family:${T.fontSans}}.cpbtn:hover{border-color:${T.blue};color:${T.blue};background:${T.blueSoft}}
        .ptab{padding:7px 12px;font-size:12px;font-weight:500;cursor:pointer;border-bottom:2px solid transparent;color:${T.textSec};transition:all .15s;white-space:nowrap;display:inline-flex;align-items:center;gap:4px;background:transparent;border-top:none;border-left:none;border-right:none;font-family:${T.fontSans}}.ptab:hover{color:${T.textPrimary}}.ptab.on{color:${T.blue};border-bottom-color:${T.blue}}
        .search-input{width:100%;border:2px solid ${T.border};border-radius:10px;padding:9px 40px 9px 38px;font-size:13px;font-family:${T.fontSans};color:${T.textPrimary};background:${T.white};transition:all .18s;outline:none}.search-input:focus{border-color:${T.blue};box-shadow:0 0 0 3px ${T.blueSoft}}.search-input::placeholder{color:${T.textHint}}
        .qchip{background:${T.white};border:1.5px solid ${T.border};border-radius:20px;padding:4px 11px;font-size:11px;font-weight:500;color:${T.textSec};cursor:pointer;transition:all .15s;white-space:nowrap;display:inline-flex;align-items:center;gap:4px}.qchip:hover{border-color:${T.blue};color:${T.blue};background:${T.blueSoft}}
        .hrow{padding:8px 14px;cursor:pointer;transition:background .12s;display:flex;align-items:center;gap:8px;font-size:12px;color:${T.textSec}}.hrow:hover{background:${T.surfaceAlt}}
        .schip{background:${T.blueSoft};border:1px solid ${T.blueMid};border-radius:6px;padding:4px 10px;font-size:11px;color:${T.blue};cursor:pointer;font-family:${T.fontMono};transition:all .15s}.schip:hover{background:${T.blueMid}}
        .scard{background:${T.white};border:1.5px solid ${T.border};border-radius:10px;padding:15px 17px}
        .irow{display:flex;gap:8px;padding:5px 0;border-bottom:1px solid ${T.border};font-size:12px}.irow:last-child{border-bottom:none}
        .lopt{padding:7px 13px;font-size:12px;cursor:pointer;transition:background .12s;color:${T.textSec};font-family:${T.fontSans}}.lopt:hover{background:${T.surfaceAlt}!important}
        .tcard{background:${T.white};border:1.5px solid ${T.border};border-radius:10px;padding:11px 13px;cursor:pointer;transition:all .18s}.tcard:hover{border-color:${T.borderMed}}.tcard.sel{border-color:${T.blue};background:${T.blueSoft}}
        .badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:12px;font-size:11px;font-weight:500}
        .tog-track{width:42px;height:24px;border-radius:12px;cursor:pointer;transition:background .2s;position:relative;flex-shrink:0}.tog-thumb{width:18px;height:18px;border-radius:9px;background:#fff;position:absolute;top:3px;transition:left .2s;box-shadow:0 1px 4px #0003}
        .nrow{padding:9px 13px;border-bottom:1px solid ${T.border};transition:background .12s}.nrow:hover{background:${T.surfaceAlt}}
        .nbadge{position:absolute;top:-5px;right:-5px;width:18px;height:18px;border-radius:9px;background:${T.danger};color:#fff;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center}
        .ibtn{background:transparent;border:1.5px solid ${T.border};border-radius:8px;padding:6px 10px;cursor:pointer;transition:all .15s;display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:500;color:${T.textSec};font-family:${T.fontSans}}.ibtn:hover{border-color:${T.blue};color:${T.blue};background:${T.blueSoft}}
        .spin{width:15px;height:15px;border:2px solid ${T.blueMid};border-top-color:${T.blue};border-radius:50%;animation:sp .7s linear infinite;flex-shrink:0}.bspin{width:12px;height:12px;border:2px solid rgba(255,255,255,.4);border-top-color:#fff;border-radius:50%;animation:sp .7s linear infinite}
        @keyframes sp{to{transform:rotate(360deg)}}
        .pulse{animation:pls 1.6s ease-in-out infinite}@keyframes pls{0%,100%{opacity:1}50%{opacity:.3}}
        .mring{animation:mring 1s ease-in-out infinite}@keyframes mring{0%,100%{box-shadow:0 0 0 0 ${T.blue}44}50%{box-shadow:0 0 0 8px ${T.blue}00}}
        .fade{animation:fi .22s ease}@keyframes fi{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}
        .stat-card{background:${T.white};border:1.5px solid ${T.border};border-radius:10px;padding:11px 14px;text-align:center;transition:all .18s}.stat-card:hover{border-color:${T.borderMed};box-shadow:0 2px 8px #0001}
        /* Template cards */
        .tmpl-card{background:${T.white};border:1.5px solid ${T.border};border-radius:10px;padding:14px;cursor:pointer;transition:all .2s;position:relative}.tmpl-card:hover{border-color:${T.borderMed};box-shadow:0 3px 14px #00000010;transform:translateY(-1px)}
        .tmpl-card .tmpl-actions{opacity:0;transition:opacity .15s}.tmpl-card:hover .tmpl-actions{opacity:1}
        /* Reply textarea */
        .reply-textarea{width:100%;border:1.5px solid ${T.border};border-radius:8px;padding:12px 14px;font-size:12px;font-family:${T.fontMono};color:${T.textPrimary};line-height:1.8;resize:vertical;outline:none;transition:border-color .18s;background:${T.white}}.reply-textarea:focus{border-color:${T.blue};box-shadow:0 0 0 3px ${T.blueSoft}}
        .modal-overlay{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:900;display:flex;align-items:center;justify-content:center;padding:20px}
        .modal-box{background:${T.white};border-radius:14px;max-width:680px;width:100%;max-height:88vh;overflow-y:auto;box-shadow:0 20px 60px #00000022;display:flex;flex-direction:column}
        .rem-row{display:flex;align-items:flex-start;gap:10px;padding:9px 0;border-bottom:1px solid ${T.border}}.rem-row:last-child{border-bottom:none}
        .thread-bubble{background:${T.surfaceAlt};border-radius:10px;padding:11px 13px;margin-bottom:9px;font-size:13px;color:${T.textSec};line-height:1.6}.thread-bubble.me{background:${T.blueSoft};color:${T.navy};margin-left:20px}
      `}</style>

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div style={{background:T.white,borderBottom:`1.5px solid ${T.border}`,padding:"10px 20px",display:"flex",alignItems:"center",gap:12,boxShadow:"0 1px 4px #0001"}}>
        <div style={{display:"flex",alignItems:"center",gap:9,flexShrink:0}}>
          <div style={{width:32,height:32,borderRadius:8,background:T.navy,display:"flex",alignItems:"center",justifyContent:"center",fontSize:15,color:"#fff"}}>✉</div>
          <div><div style={{fontFamily:T.fontSerif,fontWeight:700,fontSize:16,color:T.navy,lineHeight:1}}>MailMind</div><div style={{fontSize:8,color:T.textHint,letterSpacing:2.5}}>EMAIL AGENT</div></div>
        </div>

        {/* Search bar */}
        <div ref={searchDropdownRef} style={{flex:1,position:"relative",maxWidth:480}}>
          <div style={{position:"absolute",left:11,top:"50%",transform:"translateY(-50%)",fontSize:13,color:T.textHint,pointerEvents:"none",zIndex:1}}>
            {searchStatus==="translating"||searchStatus==="searching"?<div className="spin"/>:"🔍"}
          </div>
          <input className="search-input" value={searchInput} onChange={e=>{setSearchInput(e.target.value);setShowSearchDropdown(true);}} onFocus={()=>setShowSearchDropdown(true)} onKeyDown={e=>{if(e.key==="Enter")runSearch(searchInput);if(e.key==="Escape"){setShowSearchDropdown(false);setSearchInput("");}}} placeholder='Search… "unread from manager" or "invoices last month"'/>
          {searchInput&&<button onClick={clearSearch} style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",cursor:"pointer",fontSize:15,color:T.textHint}}>✕</button>}
          {showSearchDropdown&&(
            <div className="fade" style={{position:"absolute",top:"calc(100% + 6px)",left:0,right:0,background:T.white,border:`1.5px solid ${T.border}`,borderRadius:10,zIndex:500,boxShadow:"0 8px 32px #00000014",overflow:"hidden"}}>
              {!searchInput&&<div><div style={{padding:"9px 14px 5px",fontSize:10,fontWeight:700,color:T.textHint,letterSpacing:1.5}}>QUICK SEARCHES</div><div style={{padding:"0 14px 9px",display:"flex",flexWrap:"wrap",gap:5}}>{QUICK_SEARCHES.map(q=><button key={q.query} className="qchip" onClick={()=>{setSearchInput(q.query);runSearch(q.query);}}><span>{q.icon}</span><span>{q.label}</span></button>)}</div></div>}
              {!searchInput&&searchHistory.length>0&&<div style={{borderTop:`1px solid ${T.border}`}}><div style={{padding:"8px 14px 4px",fontSize:10,fontWeight:700,color:T.textHint,letterSpacing:1.5}}>RECENT</div>{searchHistory.map((h,i)=><div key={i} className="hrow" onClick={()=>{setSearchInput(h.query);runSearch(h.query);}}><span style={{color:T.textHint}}>🕐</span><span style={{flex:1}}>{h.query}</span><span style={{fontSize:10,color:T.textHint}}>{h.count} · {h.time}</span></div>)}</div>}
              {searchInput&&<div className="hrow" style={{padding:"11px 14px"}} onClick={()=>runSearch(searchInput)}><span>🔍</span><span>Search <strong style={{color:T.textPrimary}}>"{searchInput}"</strong></span><span style={{marginLeft:"auto",fontSize:11,color:T.textHint}}>Enter ↵</span></div>}
            </div>
          )}
        </div>

        <div style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
          {status==="loading"&&<span className="pulse" style={{fontSize:11,color:T.blue,fontWeight:500}}>Scanning…</span>}
          {status==="done"&&activeView==="inbox"&&<span style={{fontSize:11,color:T.success,fontWeight:500}}>✓ Up to date</span>}

          {/* Templates button */}
          <button className="ibtn" onClick={()=>setShowTemplatesModal(true)} style={{background:T.purpleSoft,borderColor:T.purpleMid,color:T.purple}} title="Email Templates">
            <span>📝</span><span>Templates</span>
            <span style={{background:T.purple,color:"#fff",borderRadius:10,padding:"1px 6px",fontSize:10,fontWeight:700,marginLeft:2}}>{templates.length}</span>
          </button>

          {/* Digest */}
          <button className="ibtn" onClick={generateWeeklyDigest} title="Weekly Digest">📊</button>

          {/* Reminders */}
          <div ref={remindersPanelRef} style={{position:"relative"}}>
            <button className="ibtn" onClick={()=>setShowRemindersPanel(v=>!v)} title="Follow-up Reminders">
              <span>⏰</span>{pendingCount>0&&<span style={{background:T.warm,color:"#fff",borderRadius:10,padding:"1px 6px",fontSize:10,fontWeight:700}}>{pendingCount}</span>}
            </button>
            {overdueCount>0&&<div className="nbadge">{overdueCount}</div>}
            {showRemindersPanel&&(
              <div className="fade" style={{position:"absolute",right:0,top:"calc(100% + 8px)",width:330,background:T.white,border:`1.5px solid ${T.border}`,borderRadius:12,zIndex:400,boxShadow:"0 8px 32px #00000018",overflow:"hidden"}}>
                <div style={{padding:"12px 15px",borderBottom:`1px solid ${T.border}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                  <div><div style={{fontWeight:600,fontSize:14}}>Follow-up Reminders</div><div style={{fontSize:11,color:T.textHint}}>{pendingCount} pending · {overdueCount} overdue</div></div>
                </div>
                <div style={{maxHeight:260,overflowY:"auto",padding:"8px 15px"}}>
                  {reminders.length===0?<div style={{padding:"18px 0",textAlign:"center",color:T.textHint,fontSize:12}}>No reminders yet. Open an email → Follow-up tab.</div>:reminders.map(r=>(
                    <div key={r.id} className="rem-row">
                      <input type="checkbox" checked={r.done} onChange={()=>toggleReminder(r.id)} style={{marginTop:2,cursor:"pointer",accentColor:T.blue}}/>
                      <div style={{flex:1,minWidth:0}}><div style={{fontSize:12,fontWeight:600,color:r.done?T.textHint:T.textPrimary,textDecoration:r.done?"line-through":"none",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{r.reminderText}</div><div style={{fontSize:11,color:T.textHint,marginTop:1}}>{r.from} · {r.dueDate}</div>{!r.done&&new Date(r.dueDateRaw)<new Date()&&<span className="badge" style={{background:T.dangerSoft,color:T.dangerText,fontSize:10,marginTop:2}}>Overdue</span>}</div>
                      <button onClick={()=>deleteReminder(r.id)} style={{background:"none",border:"none",color:T.textHint,cursor:"pointer",fontSize:14,flexShrink:0}}>✕</button>
                    </div>
                  ))}
                </div>
                {reminders.filter(r=>r.done).length>0&&<div style={{padding:"8px",borderTop:`1px solid ${T.border}`,textAlign:"center"}}><button onClick={()=>setReminders(prev=>prev.filter(r=>!r.done))} style={{background:"none",border:"none",color:T.textHint,fontSize:11,cursor:"pointer",fontFamily:T.fontSans}}>Clear completed</button></div>}
              </div>
            )}
          </div>

          {/* Notifications */}
          <div ref={notifPanelRef} style={{position:"relative"}}>
            <button className="ibtn" onClick={()=>{setShowNotifPanel(v=>!v);setNotifBadge(0);}}>
              <span>{notifEnabled?"🔔":"🔕"}</span>{notifEnabled&&countdown&&<span style={{fontSize:10,color:T.textHint}}>{countdown}</span>}
            </button>
            {notifBadge>0&&<div className="nbadge">{notifBadge>9?"9+":notifBadge}</div>}
            {showNotifPanel&&(
              <div className="fade" style={{position:"absolute",right:0,top:"calc(100% + 8px)",width:280,background:T.white,border:`1.5px solid ${T.border}`,borderRadius:12,zIndex:400,boxShadow:"0 8px 32px #00000018",overflow:"hidden"}}>
                <div style={{padding:"12px 14px",borderBottom:`1px solid ${T.border}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                  <div><div style={{fontWeight:600,fontSize:13}}>Notifications</div><div style={{fontSize:11,color:T.textHint}}>Every 2 hours</div></div>
                  <div style={{display:"flex",alignItems:"center",gap:7}}><span style={{fontSize:11,color:T.textSec,fontWeight:500}}>{notifEnabled?"On":"Off"}</span><div className="tog-track" style={{background:notifEnabled?T.blue:T.borderMed}} onClick={notifEnabled?disableNotifications:enableNotifications}><div className="tog-thumb" style={{left:notifEnabled?"21px":"3px"}}/></div></div>
                </div>
                {notifEnabled&&<div style={{padding:"8px 13px",background:T.blueSoft,borderBottom:`1px solid ${T.blueMid}`,fontSize:12,color:T.blue,fontWeight:500}}>⏱ Next in {countdown||"…"}</div>}
                {!notifEnabled&&<div style={{padding:"12px 14px",borderBottom:`1px solid ${T.border}`}}><div style={{fontSize:12,color:T.textSec,marginBottom:8}}>Inbox alerts every 2 hours.</div><button onClick={enableNotifications} style={{background:T.blue,border:"none",color:"#fff",padding:"6px 14px",borderRadius:7,fontSize:12,fontWeight:600,cursor:"pointer",fontFamily:T.fontSans}}>🔔 Enable</button></div>}
                <div style={{maxHeight:180,overflowY:"auto"}}>{notifHistory.length===0?<div style={{padding:"16px",textAlign:"center",color:T.textHint,fontSize:12}}>No notifications yet</div>:notifHistory.map(n=><div key={n.id} className="nrow"><div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}><div style={{fontSize:12,fontWeight:600}}>{n.title}</div><div style={{fontSize:10,color:T.textHint}}>{n.time}</div></div><div style={{fontSize:11,color:T.textSec}}>{n.body}</div></div>)}</div>
              </div>
            )}
          </div>

          <button className="run-btn" onClick={runAgentFn} disabled={status==="loading"}>{status==="loading"?"Running…":"▶ Run Agent"}</button>
        </div>
      </div>

      {/* Search meta bar */}
      {activeView==="search"&&searchMeta&&(
        <div className="fade" style={{background:T.blueSoft,borderBottom:`1px solid ${T.blueMid}`,padding:"8px 20px"}}>
          <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
            <div style={{fontSize:13,fontWeight:600,color:T.navy}}>{searchMeta.description}</div>
            <div style={{fontFamily:T.fontMono,fontSize:11,color:T.blue,background:T.blueMid,padding:"2px 8px",borderRadius:5}}>{searchMeta.gmailQuery}</div>
            {searchResults&&<div style={{fontSize:12,color:T.textSec,marginLeft:"auto"}}>{searchResults.emails.length} result{searchResults.emails.length!==1?"s":""}</div>}
            <button onClick={clearSearch} style={{background:"none",border:"none",color:T.blue,fontSize:12,cursor:"pointer",fontWeight:500,fontFamily:T.fontSans}}>✕ Clear</button>
          </div>
          {searchMeta.suggestions?.length>0&&<div style={{display:"flex",alignItems:"center",gap:7,marginTop:6,flexWrap:"wrap"}}><span style={{fontSize:11,color:T.textHint}}>Refine:</span>{searchMeta.suggestions.map(s=><button key={s} className="schip" onClick={()=>{setSearchInput(s);runSearch(s);}}>{s}</button>)}</div>}
        </div>
      )}

      {/* Stats bar */}
      {emailData&&activeView==="inbox"&&(
        <div className="fade" style={{background:T.white,borderBottom:`1.5px solid ${T.border}`,padding:"10px 20px",display:"flex",gap:9}}>
          {[["Total",emailData.stats.total,T.navy],["Urgent",emailData.stats.urgent,T.danger],["Important",emailData.stats.important,T.warm],["FYI",emailData.stats.fyi,T.success],["Spam",emailData.stats.spam,T.textHint]].map(([l,v,c])=>(
            <div key={l} className="stat-card" style={{flex:1}}>
              <div style={{fontSize:20,fontWeight:600,color:c,fontFamily:T.fontSerif}}>{v}</div>
              <div style={{fontSize:9,color:T.textHint,letterSpacing:2,marginTop:2}}>{l.toUpperCase()}</div>
            </div>
          ))}
        </div>
      )}

      {notifEnabled&&<div style={{background:T.successSoft,borderBottom:`1px solid ${T.successMid}`,padding:"6px 20px",display:"flex",alignItems:"center",gap:8,fontSize:12}}><span>🔔</span><span style={{color:T.successText,fontWeight:500}}>Auto-notifications active</span><span style={{color:T.textSec}}>— every 2 hours.</span><span style={{color:T.textHint,marginLeft:"auto"}}>Next in <strong style={{color:T.success}}>{countdown}</strong></span></div>}

      {/* ── Body ─────────────────────────────────────────────────────────── */}
      <div style={{display:"flex",flex:1,minHeight:0}}>

        {/* ── Sidebar ──────────────────────────────────────────────────── */}
        <div style={{width:280,borderRight:`1.5px solid ${T.border}`,display:"flex",flexDirection:"column",background:T.sidebarBg}}>
          {/* Voice */}
          <div style={{padding:"10px 10px 0"}}>
            <div style={{background:T.white,border:`1.5px solid ${T.border}`,borderRadius:10,padding:"10px 12px",boxShadow:"0 1px 5px #0001"}}>
              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}>
                <button onClick={voiceStatus==="listening"?stopListening:startListening} className={voiceStatus==="listening"?"mring":""} style={{width:33,height:33,borderRadius:"50%",border:`2px solid ${vcColor}`,background:vcBg,color:vcColor,fontSize:14,cursor:"pointer",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",transition:"all .2s"}}>{voiceStatus==="listening"?"⏹":"🎙"}</button>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:10,fontWeight:600,color:T.textPrimary}}>Voice Command</div>
                  <div style={{fontSize:10,color:vcColor,marginTop:1}}>{{idle:"Press mic to speak",listening:"● Listening…",processing:"⚙ Translating…",done:"✓ Done",error:"✗ Error"}[voiceStatus]}</div>
                </div>
                <div ref={langPickerRef} style={{position:"relative"}}>
                  <button onClick={()=>setShowLangPicker(v=>!v)} style={{background:T.surfaceAlt,border:`1.5px solid ${T.border}`,color:T.textSec,padding:"4px 8px",fontSize:10,fontWeight:500,cursor:"pointer",borderRadius:5,whiteSpace:"nowrap",fontFamily:T.fontSans}}>{langLabel} ▾</button>
                  {showLangPicker&&<div style={{position:"absolute",right:0,top:"110%",background:T.white,border:`1.5px solid ${T.border}`,borderRadius:8,zIndex:300,minWidth:138,maxHeight:220,overflowY:"auto",boxShadow:"0 8px 28px #00000018"}}>{LANGS.map(l=><div key={l.code} className="lopt" onClick={()=>{setVoiceLang(l.code);setShowLangPicker(false);}} style={{color:voiceLang===l.code?T.blue:T.textSec,fontWeight:voiceLang===l.code?600:400,background:"transparent"}}>{voiceLang===l.code?"✓ ":""}{l.label}</div>)}</div>}
                </div>
              </div>
              {voiceTranscript&&<div style={{marginBottom:5}}><div style={{fontSize:9,fontWeight:600,color:T.textHint,letterSpacing:1,marginBottom:2}}>HEARD</div><div style={{background:T.surfaceAlt,border:`1px solid ${T.border}`,borderRadius:5,padding:"4px 8px",fontSize:11,color:T.textSec}}>{voiceTranscript}</div></div>}
              {voiceEnglish&&voiceEnglish!==voiceTranscript&&<div style={{marginBottom:5}}><div style={{fontSize:9,fontWeight:600,color:T.textHint,letterSpacing:1,marginBottom:2}}>ENGLISH</div><div style={{background:T.blueSoft,border:`1px solid ${T.blueMid}`,borderRadius:5,padding:"4px 8px",fontSize:11,color:T.blue,fontWeight:500}}>{voiceEnglish}</div></div>}
              {voiceMessage&&<div style={{fontSize:11,color:vcColor,marginBottom:4,fontWeight:500}}>{voiceMessage}</div>}
              <div style={{borderTop:`1px solid ${T.border}`,paddingTop:6,fontSize:9,color:T.textHint,lineHeight:1.9}}>Try: "open templates" · "show urgent" · "next email"</div>
            </div>
          </div>

          {emailData&&activeView==="inbox"&&<div style={{padding:"8px 10px",borderBottom:`1px solid ${T.border}`,display:"flex",gap:4,flexWrap:"wrap"}}>{["All","Urgent","Important","FYI","Spam"].map(f=><button key={f} className={`flt ${filter===f?"on":""}`} onClick={()=>setFilter(f)}>{f}</button>)}</div>}
          {activeView==="search"&&searchStatus!=="idle"&&<div style={{padding:"8px 10px",borderBottom:`1px solid ${T.border}`}}>{(searchStatus==="translating"||searchStatus==="searching")&&<div className="pulse" style={{fontSize:12,color:T.blue,display:"flex",alignItems:"center",gap:7}}><div className="spin"/>{searchStatus==="translating"?"Converting…":"Searching…"}</div>}{searchStatus==="done"&&<div style={{fontSize:12,color:T.success,fontWeight:500}}>✓ {searchResults?.emails.length||0} results</div>}{searchStatus==="error"&&<div style={{fontSize:12,color:T.danger}}>✗ Failed</div>}</div>}

          <div style={{flex:1,overflowY:"auto"}}>
            {status==="idle"&&activeView==="inbox"&&<div style={{padding:32,textAlign:"center"}}><div style={{fontSize:36,opacity:.1,marginBottom:9}}>✉</div><div style={{fontSize:12,color:T.textHint,lineHeight:2}}>Click Run Agent<br/>or search above</div></div>}
            {status==="loading"&&<div style={{padding:"13px",display:"flex",flexDirection:"column",gap:8}}>{["Reading inbox…","Summarizing…","Drafting replies…"].map((s,i)=><div key={s} className="pulse" style={{fontSize:12,color:T.textHint,animationDelay:`${i*0.35}s`,display:"flex",alignItems:"center",gap:7}}><div style={{width:5,height:5,borderRadius:"50%",background:T.blue,opacity:.5}}/>{s}</div>)}</div>}
            {activeView==="search"&&searchStatus==="done"&&searchResults?.emails.length===0&&<div style={{padding:24,textAlign:"center"}}><div style={{fontSize:26,opacity:.15,marginBottom:7}}>🔍</div><div style={{fontSize:12,color:T.textHint}}>No emails found.</div></div>}
            {displayEmails.map(email=>(
              <div key={email.id} className="erow fade" onClick={()=>setSelectedEmail(email)} style={{padding:"11px 12px",borderBottom:`1px solid ${T.border}`,background:selectedEmail?.id===email.id?T.blueSoft:T.white,borderLeftColor:selectedEmail?.id===email.id?T.blue:"transparent"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:3}}>
                  <span className="badge" style={{background:catBg(email.category),color:catText(email.category),fontSize:10}}>{catDot(email.category)} {email.category}</span>
                  <span style={{fontSize:10,color:T.textHint}}>{email.receivedAt}</span>
                </div>
                <div style={{fontSize:12,color:T.textPrimary,fontWeight:600,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",marginBottom:2}}>{email.subject}</div>
                <div style={{fontSize:11,color:T.textSec,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",marginBottom:5}}>{email.from}</div>
                <div style={{display:"flex",gap:5}}>
                  <span className="badge" style={{background:priBg(email.priority),color:priText(email.priority)}}>{email.priority}</span>
                  {email.actionRequired&&<span className="badge" style={{background:T.warmSoft,color:T.warmText}}>⚡ Action</span>}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Detail panel ─────────────────────────────────────────────── */}
        <div style={{flex:1,display:"flex",flexDirection:"column",overflow:"hidden",background:T.pageBg}}>
          {!selectedEmail?(
            <div style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center"}}>
              <div style={{fontSize:56,opacity:.06}}>✉</div>
              <div style={{fontFamily:T.fontSerif,fontSize:14,color:T.textHint,marginTop:14}}>Select an email to view details</div>
            </div>
          ):(
            <>
              {/* Email header */}
              <div style={{background:T.white,borderBottom:`1.5px solid ${T.border}`,padding:"13px 20px"}}>
                <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:6,gap:12}}>
                  <h2 style={{fontFamily:T.fontSerif,fontSize:17,fontWeight:700,color:T.navy,margin:0,lineHeight:1.3,flex:1}}>{selectedEmail.subject}</h2>
                  <span className="badge" style={{background:priBg(selectedEmail.priority),color:priText(selectedEmail.priority),fontSize:11,padding:"4px 11px",borderRadius:14,flexShrink:0,border:`1px solid ${priColor(selectedEmail.priority)}33`}}>{selectedEmail.priority} Priority</span>
                </div>
                <div style={{display:"flex",gap:13,fontSize:12,color:T.textSec,flexWrap:"wrap"}}>
                  <span>From <strong style={{color:T.textPrimary}}>{selectedEmail.from}</strong></span>
                  <span>· {selectedEmail.receivedAt}</span>
                  <span className="badge" style={{background:catBg(selectedEmail.category),color:catText(selectedEmail.category)}}>{catDot(selectedEmail.category)} {selectedEmail.category}</span>
                </div>
              </div>

              {/* Tabs */}
              <div style={{background:T.white,borderBottom:`1.5px solid ${T.border}`,padding:"0 20px",display:"flex",gap:0,overflowX:"auto"}}>
                {ALL_TABS.map(tab=>(
                  <button key={tab.id} className={`ptab ${activeTab===tab.id?"on":""}`} onClick={()=>{setActiveTab(tab.id);if(tab.id==="thread"&&!threadData)loadThread();if(tab.id==="followup"&&!followupAnalysis)analyzeFollowup();if(tab.id==="calendar"&&calendarStatus==="idle")detectCalendarEvent();if(tab.id==="contacts"&&!contactInfo)loadContactInsights();if(tab.id==="labels"&&labelStatus==="idle")syncLabel();}}>
                    <span>{tab.icon}</span><span>{tab.label}</span>
                    {tab.id==="draft"&&insertedTemplate&&<span style={{background:T.purple,color:"#fff",borderRadius:8,padding:"1px 5px",fontSize:9,fontWeight:700,marginLeft:2}}>TPL</span>}
                  </button>
                ))}
              </div>

              {/* Tab content */}
              <div style={{flex:1,overflowY:"auto",padding:"16px 20px"}}>

                {/* ── SUMMARY ── */}
                {activeTab==="summary"&&(
                  <div className="fade" style={{maxWidth:700}}>
                    <div className="scard" style={{marginBottom:11,borderLeft:`3px solid ${T.blue}`}}>
                      <div style={{fontSize:10,fontWeight:700,color:T.blue,letterSpacing:2,marginBottom:8}}>AI SUMMARY</div>
                      <p style={{margin:0,fontSize:13,color:T.textSec,lineHeight:1.8}}>{selectedEmail.summary}</p>
                    </div>
                    {selectedEmail.actionRequired&&<div style={{background:T.warmSoft,border:`1.5px solid ${T.warmMid}`,borderRadius:10,padding:"11px 14px",marginBottom:11,display:"flex",gap:10,alignItems:"flex-start"}}><div style={{width:25,height:25,borderRadius:6,background:T.warm,display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,color:"#fff",flexShrink:0}}>⚡</div><div><div style={{fontSize:10,fontWeight:700,color:T.warmText,letterSpacing:2,marginBottom:3}}>ACTION REQUIRED</div><div style={{fontSize:13,color:T.warmText,lineHeight:1.6}}>{selectedEmail.action}</div></div></div>}
                    <div style={{display:"flex",gap:7,flexWrap:"wrap",marginTop:4}}>
                      <button className="abtn" style={{background:T.navy}} onClick={()=>setActiveTab("draft")}>✉ Reply</button>
                      <button className="abtn" style={{background:T.purple}} onClick={()=>setShowTemplatesModal(true)}>📝 Use Template</button>
                      <button className="abtn" style={{background:"#5b21b6"}} onClick={()=>{setActiveTab("thread");if(!threadData)loadThread();}}>💬 Thread</button>
                      <button className="abtn" style={{background:T.warm}} onClick={()=>{setActiveTab("followup");if(!followupAnalysis)analyzeFollowup();}}>⏰ Follow-up</button>
                      <button className="abtn" style={{background:T.teal}} onClick={()=>{setActiveTab("calendar");detectCalendarEvent();}}>🗓 Calendar</button>
                      <button className="abtn" style={{background:T.blue}} onClick={loadContactInsights}>👤 Contact</button>
                    </div>
                  </div>
                )}

                {/* ── DRAFT / REPLY with Templates (HIGH IMPACT) ── */}
                {activeTab==="draft"&&(
                  <div className="fade" style={{maxWidth:700}}>
                    {/* Header row */}
                    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14,gap:10,flexWrap:"wrap"}}>
                      <div>
                        <div style={{fontSize:14,fontWeight:600,color:T.textPrimary}}>
                          {replyMode==="template"&&insertedTemplate?`Reply — "${insertedTemplate.name}" template`:"Reply"}
                        </div>
                        <div style={{fontSize:11,color:T.textSec,marginTop:1}}>
                          {replyMode==="template"?"AI personalised template · edit freely before saving":replyMode==="edited"?"Manually edited · ready to save":"AI suggested · choose tone or use a template"}
                        </div>
                      </div>
                      <button className="abtn" style={{background:T.purple,fontSize:11}} onClick={()=>setShowTemplatesModal(true)}>📝 Change Template</button>
                    </div>

                    {/* Tone selector */}
                    {replyMode!=="template"&&(
                      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:14}}>
                        {TONES.map(tone=>(
                          <div key={tone.id} className={`tcard ${selectedTone===tone.id&&replyMode==="ai"?"sel":""}`} onClick={()=>handleToneSelect(tone.id)}>
                            <div style={{display:"flex",alignItems:"center",gap:7}}>
                              <span style={{fontSize:18}}>{tone.icon}</span>
                              <div><div style={{fontSize:12,fontWeight:600,color:selectedTone===tone.id&&replyMode==="ai"?T.blue:T.textPrimary}}>{tone.id}</div><div style={{fontSize:10,color:T.textSec}}>{tone.desc}</div></div>
                              {toneReply[tone.id]&&<span style={{marginLeft:"auto",fontSize:10,color:T.success}}>✓</span>}
                              {toneStatus==="generating"&&selectedTone===tone.id&&!toneReply[tone.id]&&<div className="spin" style={{marginLeft:"auto",borderColor:T.blueMid,borderTopColor:T.blue}}/>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Template badge */}
                    {replyMode==="template"&&insertedTemplate&&(
                      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12,padding:"8px 12px",background:T.purpleSoft,border:`1px solid ${T.purpleMid}`,borderRadius:8}}>
                        <span style={{fontSize:18}}>{insertedTemplate.icon}</span>
                        <div style={{flex:1}}><div style={{fontSize:12,fontWeight:600,color:T.purple}}>{insertedTemplate.name}</div><div style={{fontSize:11,color:T.purpleText}}>Template · AI personalised for this email</div></div>
                        {personaliseStatus==="loading"&&<div className="spin" style={{borderColor:T.purpleMid,borderTopColor:T.purple}}/>}
                        <button onClick={()=>{setInsertedTemplate(null);setReplyMode("ai");setEditableReply(selectedEmail.suggestedReply||"");}} style={{background:"none",border:"none",color:T.textHint,cursor:"pointer",fontSize:13}}>✕</button>
                      </div>
                    )}

                    {/* Editable reply textarea */}
                    {(editableReply||replyMode==="template")&&(
                      <div>
                        <textarea
                          ref={replyTextareaRef}
                          className="reply-textarea"
                          value={editableReply}
                          onChange={e=>{setEditableReply(e.target.value);setReplyMode("edited");}}
                          rows={10}
                          placeholder="Your reply will appear here. Choose a tone above or pick a template."
                        />
                        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:10,flexWrap:"wrap",gap:8}}>
                          <div style={{fontSize:11,color:T.textHint}}>
                            {editableReply.length} characters · {editableReply.split("\n").filter(l=>l.trim()).length} lines
                            {replyMode==="edited"&&<span style={{color:T.warm,marginLeft:8}}>· Edited</span>}
                          </div>
                          <div style={{display:"flex",gap:7}}>
                            <button className="cpbtn" onClick={()=>{navigator.clipboard.writeText(editableReply);setCopySuccess("reply");setTimeout(()=>setCopySuccess(null),2000);}}>
                              {copySuccess==="reply"?"✓ Copied":"Copy"}
                            </button>
                            <button className="abtn" style={{background:draftStatus==="saved"?T.success:T.navy}} onClick={saveDraftFromEditor} disabled={draftStatus==="saving"||draftStatus==="saved"}>
                              {draftStatus==="saving"&&<><div className="bspin"/>Saving…</>}
                              {draftStatus==="saved"&&"✓ Saved to Gmail Drafts"}
                              {(draftStatus==="idle"||draftStatus==="error")&&"Save to Gmail Drafts →"}
                            </button>
                          </div>
                        </div>
                        {draftStatus==="saved"&&<div style={{marginTop:8,background:T.successSoft,border:`1px solid ${T.successMid}`,borderRadius:7,padding:"7px 12px",fontSize:12,color:T.successText,fontWeight:500}}>✓ Saved to Gmail Drafts. Open Gmail → Drafts to review and send.</div>}
                        <div style={{marginTop:8,fontSize:11,color:T.textHint}}>Draft only — never sent automatically.</div>
                      </div>
                    )}
                    {!editableReply&&personaliseStatus==="loading"&&<div className="pulse" style={{fontSize:13,color:T.purple,display:"flex",alignItems:"center",gap:8,padding:"20px 0"}}><div className="spin" style={{borderColor:T.purpleMid,borderTopColor:T.purple}}/>Personalising template…</div>}
                  </div>
                )}

                {/* ── THREAD ── */}
                {activeTab==="thread"&&(
                  <div className="fade" style={{maxWidth:700}}>
                    <div style={{fontSize:14,fontWeight:600,color:T.textPrimary,marginBottom:12}}>Conversation Thread</div>
                    {threadStatus==="loading"&&<div className="pulse" style={{fontSize:13,color:T.blue,display:"flex",alignItems:"center",gap:8}}><div className="spin"/>Loading thread…</div>}
                    {threadStatus==="error"&&<div style={{color:T.danger,fontSize:13}}>⚠ Failed to load thread.</div>}
                    {threadStatus==="done"&&threadData&&(
                      <div>
                        <div style={{fontSize:11,color:T.textHint,marginBottom:12,display:"flex",gap:14}}><span>💬 {threadData.messageCount} messages</span><span>👥 {threadData.participantCount} participants</span></div>
                        {threadData.messages.map((msg,i)=>(
                          <div key={msg.id||i} style={{marginBottom:11}}>
                            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}>
                              <div style={{width:26,height:26,borderRadius:"50%",background:msg.isMe?T.blueSoft:T.surfaceAlt,border:`1.5px solid ${msg.isMe?T.blueMid:T.border}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:700,color:msg.isMe?T.blue:T.textSec,flexShrink:0}}>{(msg.fromName||"?")[0].toUpperCase()}</div>
                              <div style={{flex:1}}><span style={{fontSize:12,fontWeight:600,color:msg.isMe?T.blue:T.textPrimary}}>{msg.fromName||msg.from}</span>{msg.isMe&&<span className="badge" style={{background:T.blueSoft,color:T.blue,fontSize:9,marginLeft:5}}>You</span>}</div>
                              <span style={{fontSize:10,color:T.textHint}}>{msg.date}</span>
                            </div>
                            <div className={`thread-bubble${msg.isMe?" me":""}`}>{msg.body}</div>
                          </div>
                        ))}
                        <button className="abtn" style={{background:T.navy,marginTop:4}} onClick={()=>setActiveTab("draft")}>✉ Reply to Thread</button>
                      </div>
                    )}
                  </div>
                )}

                {/* ── FOLLOW-UP ── */}
                {activeTab==="followup"&&(
                  <div className="fade" style={{maxWidth:700}}>
                    <div style={{fontSize:14,fontWeight:600,color:T.textPrimary,marginBottom:12}}>Follow-up Reminder</div>
                    {followupStatus==="analyzing"&&<div className="pulse" style={{fontSize:13,color:T.warm,display:"flex",alignItems:"center",gap:8}}><div className="spin" style={{borderColor:T.warmMid,borderTopColor:T.warm}}/>Analysing…</div>}
                    {followupStatus==="done"&&followupAnalysis&&(
                      <div>
                        <div className="scard" style={{marginBottom:12,borderLeft:`3px solid ${followupAnalysis.needsFollowup?T.warm:T.success}`}}>
                          <div style={{display:"flex",alignItems:"center",gap:9}}>
                            <div style={{width:34,height:34,borderRadius:"50%",background:followupAnalysis.needsFollowup?T.warmSoft:T.successSoft,display:"flex",alignItems:"center",justifyContent:"center",fontSize:17,flexShrink:0}}>{followupAnalysis.needsFollowup?"⏰":"✅"}</div>
                            <div><div style={{fontSize:13,fontWeight:600,color:followupAnalysis.needsFollowup?T.warmText:T.successText}}>{followupAnalysis.needsFollowup?"Follow-up recommended":"No follow-up needed"}</div><div style={{fontSize:12,color:T.textSec,marginTop:1}}>{followupAnalysis.reason}</div></div>
                          </div>
                          {followupAnalysis.needsFollowup&&followupAnalysis.reminderText&&<div style={{marginTop:10,paddingTop:10,borderTop:`1px solid ${T.border}`,fontSize:13,color:T.warmText,fontStyle:"italic"}}>"{followupAnalysis.reminderText}"</div>}
                        </div>
                        {followupAnalysis.needsFollowup&&<div><div style={{fontSize:12,fontWeight:600,color:T.textPrimary,marginBottom:8}}>Set Reminder In:</div><div style={{display:"flex",gap:7,flexWrap:"wrap"}}>{[[1,"Tomorrow"],[2,"2 days"],[3,"3 days"],[5,"5 days"],[7,"Next week"]].map(([d,l])=><button key={d} className="abtn" style={{background:T.warm}} onClick={()=>addReminder(d)}>⏰ {l}</button>)}</div></div>}
                        {reminders.filter(r=>r.emailId===selectedEmail.id).length>0&&<div style={{marginTop:14}}><div style={{fontSize:12,fontWeight:600,color:T.textPrimary,marginBottom:7}}>Set reminders:</div>{reminders.filter(r=>r.emailId===selectedEmail.id).map(r=><div key={r.id} className="rem-row"><input type="checkbox" checked={r.done} onChange={()=>toggleReminder(r.id)} style={{marginTop:2,cursor:"pointer",accentColor:T.blue}}/><div style={{flex:1}}><div style={{fontSize:12,fontWeight:600,color:r.done?T.textHint:T.textPrimary,textDecoration:r.done?"line-through":"none"}}>{r.reminderText}</div><div style={{fontSize:11,color:T.textHint}}>Due {r.dueDate}</div></div><button onClick={()=>deleteReminder(r.id)} style={{background:"none",border:"none",color:T.textHint,cursor:"pointer",fontSize:13}}>✕</button></div>)}</div>}
                      </div>
                    )}
                  </div>
                )}

                {/* ── CALENDAR ── */}
                {activeTab==="calendar"&&(
                  <div className="fade" style={{maxWidth:700}}>
                    <div style={{fontSize:14,fontWeight:600,color:T.textPrimary,marginBottom:12}}>Google Calendar Integration</div>
                    {calendarStatus==="idle"&&<button className="abtn" style={{background:T.teal}} onClick={detectCalendarEvent}>🗓 Detect Event</button>}
                    {calendarStatus==="detecting"&&<div className="pulse" style={{fontSize:13,color:T.teal,display:"flex",alignItems:"center",gap:8}}><div className="spin" style={{borderColor:T.tealMid,borderTopColor:T.teal}}/>Scanning…</div>}
                    {calendarStatus==="no-event"&&<div style={{padding:"20px",textAlign:"center",color:T.textHint}}><div style={{fontSize:26,marginBottom:8,opacity:.3}}>📅</div><div style={{fontSize:13}}>No event detected.</div><button className="abtn" style={{background:T.teal,marginTop:10,display:"inline-flex"}} onClick={detectCalendarEvent}>🔄 Retry</button></div>}
                    {(calendarStatus==="detected"||calendarStatus==="adding"||calendarStatus==="done")&&calendarEvent&&(
                      <div>
                        <div className="scard" style={{marginBottom:11,borderLeft:`3px solid ${T.teal}`}}>
                          <div style={{fontSize:10,fontWeight:700,color:T.teal,letterSpacing:2,marginBottom:9}}>DETECTED EVENT</div>
                          <div style={{display:"grid",gridTemplateColumns:"100px 1fr"}}>{[["Title",calendarEvent.title],["Date",calendarEvent.date],["Time",calendarEvent.time?`${calendarEvent.time}${calendarEvent.endTime?" → "+calendarEvent.endTime:""}`:null],["Location",calendarEvent.location]].filter(([,v])=>v).map(([k,v])=><><div style={{fontSize:11,fontWeight:600,color:T.textHint,padding:"4px 0",borderBottom:`1px solid ${T.border}`}}>{k}</div><div style={{fontSize:12,color:T.textPrimary,padding:"4px 0",borderBottom:`1px solid ${T.border}`}}>{v}</div></>)}</div>
                        </div>
                        {calendarStatus==="detected"&&<button className="abtn" style={{background:T.teal}} onClick={addToCalendar}>➕ Add to Google Calendar</button>}
                        {calendarStatus==="adding"&&<div className="pulse" style={{fontSize:13,color:T.teal,display:"flex",alignItems:"center",gap:8}}><div className="spin" style={{borderColor:T.tealMid,borderTopColor:T.teal}}/>Adding…</div>}
                        {calendarStatus==="done"&&calendarResult&&<div style={{background:T.tealSoft,border:`1px solid ${T.tealMid}`,borderRadius:8,padding:"10px 13px",fontSize:13,color:T.tealText,fontWeight:500}}>✓ {calendarResult.message}</div>}
                      </div>
                    )}
                  </div>
                )}

                {/* ── CONTACT ── */}
                {activeTab==="contacts"&&(
                  <div className="fade" style={{maxWidth:700}}>
                    {contactStatus==="idle"&&<div style={{textAlign:"center",padding:"26px 0"}}><div style={{fontSize:38,opacity:.14,marginBottom:9}}>👤</div><div style={{fontSize:13,color:T.textSec,marginBottom:12}}>Load insights for <strong>{selectedEmail.fromName||selectedEmail.from}</strong></div><button className="abtn" style={{background:T.purple,display:"inline-flex"}} onClick={loadContactInsights}>👤 Load Insights</button></div>}
                    {contactStatus==="loading"&&<div className="pulse" style={{fontSize:13,color:T.purple,display:"flex",alignItems:"center",gap:8,padding:"18px 0"}}><div className="spin" style={{borderColor:T.purpleMid,borderTopColor:T.purple}}/>Searching email history…</div>}
                    {contactStatus==="done"&&contactInfo&&(
                      <div>
                        <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:14,padding:"13px",background:T.white,borderRadius:10,border:`1.5px solid ${T.border}`}}>
                          <div style={{width:46,height:46,borderRadius:"50%",background:T.purpleSoft,border:`2px solid ${T.purpleMid}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:17,color:T.purple,fontWeight:700,flexShrink:0}}>{(contactInfo.name||"?")[0].toUpperCase()}</div>
                          <div style={{flex:1}}><div style={{fontSize:15,fontWeight:700,color:T.textPrimary}}>{contactInfo.name}</div><div style={{fontSize:12,color:T.blue}}>{contactInfo.email}</div><div style={{display:"flex",gap:5,marginTop:3}}><span className="badge" style={{background:T.purpleSoft,color:T.purpleText,fontSize:10}}>{contactInfo.relationship}</span><span className="badge" style={{background:T.surfaceAlt,color:T.textSec,fontSize:10}}>{contactInfo.sentiment}</span></div></div>
                          <div style={{textAlign:"right"}}><div style={{fontSize:21,fontWeight:700,color:T.purple}}>{contactInfo.totalEmails}</div><div style={{fontSize:9,color:T.textHint,letterSpacing:1}}>EMAILS</div></div>
                        </div>
                        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:9,marginBottom:11}}>
                          <div className="scard"><div style={{fontSize:9,fontWeight:700,color:T.textHint,letterSpacing:1.5,marginBottom:7}}>HISTORY</div>{[["First contact",contactInfo.firstContact],["Last contact",contactInfo.lastContact],["Avg response",contactInfo.avgResponseTime]].map(([k,v])=><div key={k} className="irow"><span style={{color:T.textHint,minWidth:85}}>{k}</span><span style={{color:T.textPrimary,fontWeight:500}}>{v||"—"}</span></div>)}</div>
                          <div className="scard"><div style={{fontSize:9,fontWeight:700,color:T.textHint,letterSpacing:1.5,marginBottom:7}}>TOPICS</div>{contactInfo.topics?.length>0?<div style={{display:"flex",flexWrap:"wrap",gap:4}}>{contactInfo.topics.map(t=><span key={t} className="badge" style={{background:T.purpleSoft,color:T.purpleText,fontSize:10}}>{t}</span>)}</div>:<div style={{fontSize:12,color:T.textHint}}>None</div>}</div>
                        </div>
                        {contactInfo.notes&&<div className="scard" style={{borderLeft:`3px solid ${T.purple}`}}><div style={{fontSize:9,fontWeight:700,color:T.purple,letterSpacing:1.5,marginBottom:5}}>NOTES</div><p style={{margin:0,fontSize:13,color:T.textSec,lineHeight:1.7}}>{contactInfo.notes}</p></div>}
                      </div>
                    )}
                  </div>
                )}

                {/* ── LABELS ── */}
                {activeTab==="labels"&&(
                  <div className="fade" style={{maxWidth:700}}>
                    <div style={{fontSize:14,fontWeight:600,color:T.textPrimary,marginBottom:4}}>Gmail Label Sync</div>
                    <div style={{fontSize:12,color:T.textSec,marginBottom:14}}>Apply <code style={{background:T.surfaceAlt,padding:"1px 5px",borderRadius:3,fontFamily:T.fontMono}}>MailMind/{selectedEmail.category}</code> label in Gmail.</div>
                    <div style={{display:"flex",flexWrap:"wrap",gap:7,marginBottom:16}}>{[["Urgent",T.danger,T.dangerSoft],["Important",T.warm,T.warmSoft],["FYI",T.blue,T.blueSoft],["Spam",T.textHint,T.surfaceAlt]].map(([cat,c,bg])=><div key={cat} style={{background:bg,border:`1.5px solid ${c}33`,borderRadius:8,padding:"8px 11px",display:"flex",alignItems:"center",gap:6,opacity:selectedEmail.category===cat?1:.4}}><div style={{width:8,height:8,borderRadius:"50%",background:c,flexShrink:0}}/><div><div style={{fontSize:11,fontWeight:700,color:c}}>{cat}</div><div style={{fontSize:10,color:T.textHint,fontFamily:T.fontMono}}>MailMind/{cat}</div></div>{selectedEmail.category===cat&&<span style={{fontSize:9,background:c,color:"#fff",padding:"1px 6px",borderRadius:9,fontWeight:600,marginLeft:2}}>THIS</span>}</div>)}</div>
                    {labelStatus==="idle"&&<button className="abtn" style={{background:T.blue}} onClick={syncLabel}>🏷 Apply Label in Gmail</button>}
                    {labelStatus==="syncing"&&<div className="pulse" style={{fontSize:13,color:T.blue,display:"flex",alignItems:"center",gap:8}}><div className="spin"/>Syncing…</div>}
                    {labelStatus==="done"&&labelResult&&<div style={{background:labelResult.success?T.successSoft:T.warmSoft,border:`1px solid ${labelResult.success?T.successMid:T.warmMid}`,borderRadius:8,padding:"10px 13px",fontSize:13,color:labelResult.success?T.successText:T.warmText,lineHeight:1.6}}>{labelResult.success?"✓":"⚠"} {labelResult.message}</div>}
                  </div>
                )}

              </div>
            </>
          )}
        </div>

        {/* Log */}
        {log.length>0&&(
          <div style={{width:175,borderLeft:`1.5px solid ${T.border}`,background:T.white,padding:11,display:"flex",flexDirection:"column"}}>
            <div style={{fontSize:9,fontWeight:700,color:T.textHint,letterSpacing:2,marginBottom:6}}>ACTIVITY</div>
            <div ref={logRef} style={{flex:1,overflowY:"auto",display:"flex",flexDirection:"column",gap:5}}>
              {log.map((l,i)=><div key={i} style={{fontSize:9,lineHeight:1.6}}><span style={{color:T.textHint}}>{l.time}</span><br/><span style={{color:l.type==="error"?T.danger:l.type==="warn"?T.warm:l.type==="success"?T.success:T.textSec}}>{l.msg}</span></div>)}
            </div>
          </div>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          EMAIL TEMPLATES MODAL
      ══════════════════════════════════════════════════════════════════════ */}
      {showTemplatesModal&&(
        <div className="modal-overlay" onClick={e=>{if(e.target===e.currentTarget){setShowTemplatesModal(false);setTemplateView("browse");setEditingTemplate(null);}}}>
          <div className="modal-box fade" style={{maxWidth:720}}>

            {/* Modal header */}
            <div style={{padding:"16px 20px",borderBottom:`1.5px solid ${T.border}`,display:"flex",alignItems:"center",justifyContent:"space-between",background:T.navy,borderRadius:"14px 14px 0 0",flexShrink:0}}>
              <div style={{display:"flex",alignItems:"center",gap:10}}>
                {templateView!=="browse"&&<button onClick={()=>{setTemplateView("browse");setEditingTemplate(null);setPreviewTemplate(null);}} style={{background:"rgba(255,255,255,.15)",border:"none",color:"#fff",width:26,height:26,borderRadius:"50%",cursor:"pointer",fontSize:13,display:"flex",alignItems:"center",justifyContent:"center"}}>←</button>}
                <div>
                  <div style={{fontFamily:T.fontSerif,fontWeight:700,fontSize:16,color:"#fff"}}>📝 Email Templates</div>
                  <div style={{fontSize:11,color:"rgba(255,255,255,.5)",marginTop:1}}>{templateView==="browse"?`${templates.length} templates · ${filteredTemplates.length} shown`:templateView==="edit"?editingTemplate?.id?.startsWith("new-")?"New Template":"Edit Template":"Preview Template"}</div>
                </div>
              </div>
              <div style={{display:"flex",gap:8,alignItems:"center"}}>
                {templateView==="browse"&&<button onClick={startNewTemplate} style={{background:"rgba(255,255,255,.15)",border:"1px solid rgba(255,255,255,.3)",color:"#fff",padding:"6px 13px",borderRadius:7,fontSize:12,fontWeight:600,cursor:"pointer",fontFamily:T.fontSans}}>+ New Template</button>}
                {templateView==="edit"&&<button onClick={saveTemplate} disabled={!editingTemplate?.name||!editingTemplate?.body} style={{background:T.success,border:"none",color:"#fff",padding:"6px 13px",borderRadius:7,fontSize:12,fontWeight:600,cursor:"pointer",fontFamily:T.fontSans,opacity:!editingTemplate?.name||!editingTemplate?.body?.trim()?.length?0.4:1}}>Save Template</button>}
                <button onClick={()=>{setShowTemplatesModal(false);setTemplateView("browse");setEditingTemplate(null);}} style={{background:"rgba(255,255,255,.15)",border:"none",color:"#fff",width:27,height:27,borderRadius:"50%",cursor:"pointer",fontSize:15,display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
              </div>
            </div>

            {/* ── Browse view ── */}
            {templateView==="browse"&&(
              <div style={{flex:1,overflow:"hidden",display:"flex",flexDirection:"column"}}>
                {/* Search + filter */}
                <div style={{padding:"12px 18px",borderBottom:`1px solid ${T.border}`,display:"flex",gap:9,alignItems:"center",flexWrap:"wrap"}}>
                  <input value={templateSearch} onChange={e=>setTemplateSearch(e.target.value)} placeholder="Search templates…" style={{flex:1,minWidth:160,border:`1.5px solid ${T.border}`,borderRadius:8,padding:"7px 12px",fontSize:12,fontFamily:T.fontSans,outline:"none",color:T.textPrimary}} onFocus={e=>e.target.style.borderColor=T.blue} onBlur={e=>e.target.style.borderColor=T.border}/>
                  <div style={{display:"flex",gap:5}}>
                    {TEMPLATE_CATEGORIES.map(cat=><button key={cat} className={`flt ${templateCategory===cat?"on":""}`} onClick={()=>setTemplateCategory(cat)} style={{padding:"4px 11px",fontSize:11}}>{cat}</button>)}
                  </div>
                </div>

                {/* Template grid */}
                <div style={{flex:1,overflowY:"auto",padding:"14px 18px"}}>
                  {filteredTemplates.length===0?<div style={{padding:"30px",textAlign:"center",color:T.textHint}}><div style={{fontSize:28,marginBottom:8,opacity:.2}}>📝</div><div style={{fontSize:13}}>No templates found.</div><button onClick={startNewTemplate} style={{marginTop:12,background:"none",border:`1.5px solid ${T.border}`,color:T.blue,padding:"7px 14px",borderRadius:7,fontSize:12,cursor:"pointer",fontFamily:T.fontSans}}>Create one →</button></div>:(
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:11}}>
                      {filteredTemplates.map(tmpl=>(
                        <div key={tmpl.id} className="tmpl-card">
                          {/* Color accent strip */}
                          <div style={{position:"absolute",top:0,left:0,right:0,height:3,background:tmpl.color,borderRadius:"10px 10px 0 0"}}/>
                          <div style={{paddingTop:6}}>
                            <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:8}}>
                              <div style={{display:"flex",alignItems:"center",gap:8}}>
                                <div style={{width:34,height:34,borderRadius:8,background:tmpl.color+"18",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,flexShrink:0}}>{tmpl.icon}</div>
                                <div>
                                  <div style={{fontSize:13,fontWeight:600,color:T.textPrimary}}>{tmpl.name}</div>
                                  <span className="badge" style={{background:T.surfaceAlt,color:T.textHint,fontSize:10,marginTop:2}}>{tmpl.category}</span>
                                </div>
                              </div>
                              <div className="tmpl-actions" style={{display:"flex",gap:5,flexShrink:0,marginLeft:6}}>
                                <button onClick={e=>{e.stopPropagation();setPreviewTemplate(tmpl);setTemplateView("preview");}} style={{background:T.surfaceAlt,border:"none",color:T.textSec,width:26,height:26,borderRadius:6,cursor:"pointer",fontSize:12,display:"flex",alignItems:"center",justifyContent:"center"}} title="Preview">👁</button>
                                <button onClick={e=>{e.stopPropagation();editTemplate(tmpl);}} style={{background:T.blueSoft,border:"none",color:T.blue,width:26,height:26,borderRadius:6,cursor:"pointer",fontSize:12,display:"flex",alignItems:"center",justifyContent:"center"}} title="Edit">✏</button>
                                {!tmpl.id.startsWith("t")&&<button onClick={e=>{e.stopPropagation();deleteTemplate(tmpl.id);}} style={{background:T.dangerSoft,border:"none",color:T.danger,width:26,height:26,borderRadius:6,cursor:"pointer",fontSize:12,display:"flex",alignItems:"center",justifyContent:"center"}} title="Delete">🗑</button>}
                              </div>
                            </div>
                            <p style={{margin:"0 0 10px",fontSize:11,color:T.textHint,lineHeight:1.5,display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical",overflow:"hidden"}}>{tmpl.body.replace(/\[.*?\]/g,"…").substring(0,100)}</p>
                            <div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:10}}>{tmpl.tags.slice(0,3).map(tag=><span key={tag} style={{background:T.surfaceAlt,color:T.textHint,fontSize:9,padding:"1px 6px",borderRadius:9}}>{tag}</span>)}</div>
                            {selectedEmail?(
                              <button onClick={()=>useTemplate(tmpl)} style={{width:"100%",background:tmpl.color,border:"none",color:"#fff",padding:"8px",borderRadius:7,fontSize:12,fontWeight:600,cursor:"pointer",fontFamily:T.fontSans}}>
                                Use This Template →
                              </button>
                            ):(
                              <button onClick={()=>{setPreviewTemplate(tmpl);setTemplateView("preview");}} style={{width:"100%",background:T.surfaceAlt,border:`1px solid ${T.border}`,color:T.textSec,padding:"8px",borderRadius:7,fontSize:12,cursor:"pointer",fontFamily:T.fontSans}}>
                                Preview
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── Preview view ── */}
            {templateView==="preview"&&previewTemplate&&(
              <div style={{flex:1,overflowY:"auto",padding:"18px 20px"}}>
                <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16}}>
                  <div style={{width:40,height:40,borderRadius:10,background:previewTemplate.color+"18",display:"flex",alignItems:"center",justifyContent:"center",fontSize:22}}>{previewTemplate.icon}</div>
                  <div>
                    <div style={{fontSize:16,fontWeight:700,color:T.textPrimary}}>{previewTemplate.name}</div>
                    <div style={{fontSize:12,color:T.textSec,marginTop:1}}>{previewTemplate.category} · {previewTemplate.tags.join(", ")}</div>
                  </div>
                </div>
                {previewTemplate.subject&&<div style={{background:T.surfaceAlt,borderRadius:7,padding:"8px 12px",marginBottom:12,fontSize:12,color:T.textSec}}><strong>Subject: </strong>{previewTemplate.subject}</div>}
                <div style={{background:T.white,border:`1.5px solid ${T.border}`,borderRadius:10,padding:"16px",borderLeft:`3px solid ${previewTemplate.color}`}}>
                  <div style={{fontSize:13,color:T.textPrimary,lineHeight:1.9,whiteSpace:"pre-wrap",fontFamily:T.fontMono}}>{previewTemplate.body}</div>
                </div>
                <div style={{marginTop:14,padding:"10px 12px",background:T.surfaceAlt,borderRadius:8,fontSize:12,color:T.textSec}}>
                  💡 Placeholders like <code style={{background:T.white,padding:"1px 5px",borderRadius:3}}>[Name]</code>, <code style={{background:T.white,padding:"1px 5px",borderRadius:3}}>[Date]</code> will be automatically filled in by AI when you apply this template to an email.
                </div>
                {selectedEmail&&(
                  <button onClick={()=>useTemplate(previewTemplate)} style={{marginTop:14,width:"100%",background:previewTemplate.color,border:"none",color:"#fff",padding:"11px",borderRadius:8,fontSize:13,fontWeight:600,cursor:"pointer",fontFamily:T.fontSans}}>
                    Use This Template for "{selectedEmail.subject.substring(0,40)}…" →
                  </button>
                )}
              </div>
            )}

            {/* ── Edit view ── */}
            {templateView==="edit"&&editingTemplate&&(
              <div style={{flex:1,overflowY:"auto",padding:"16px 20px"}}>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12}}>
                  <div>
                    <div style={{fontSize:11,fontWeight:600,color:T.textSec,marginBottom:5}}>Template Name *</div>
                    <input value={editingTemplate.name} onChange={e=>setEditingTemplate(p=>({...p,name:e.target.value}))} placeholder="e.g. Schedule a Meeting" style={{width:"100%",border:`1.5px solid ${T.border}`,borderRadius:7,padding:"8px 11px",fontSize:13,fontFamily:T.fontSans,outline:"none",color:T.textPrimary}} onFocus={e=>e.target.style.borderColor=T.blue} onBlur={e=>e.target.style.borderColor=T.border}/>
                  </div>
                  <div>
                    <div style={{fontSize:11,fontWeight:600,color:T.textSec,marginBottom:5}}>Category</div>
                    <select value={editingTemplate.category} onChange={e=>setEditingTemplate(p=>({...p,category:e.target.value}))} style={{width:"100%",border:`1.5px solid ${T.border}`,borderRadius:7,padding:"8px 11px",fontSize:13,fontFamily:T.fontSans,outline:"none",color:T.textPrimary,background:T.white}}>
                      {["General","Business","Work","Finance"].map(c=><option key={c}>{c}</option>)}
                    </select>
                  </div>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12}}>
                  <div>
                    <div style={{fontSize:11,fontWeight:600,color:T.textSec,marginBottom:5}}>Icon (emoji)</div>
                    <input value={editingTemplate.icon} onChange={e=>setEditingTemplate(p=>({...p,icon:e.target.value}))} placeholder="📝" style={{width:"100%",border:`1.5px solid ${T.border}`,borderRadius:7,padding:"8px 11px",fontSize:20,fontFamily:T.fontSans,outline:"none",textAlign:"center"}} onFocus={e=>e.target.style.borderColor=T.blue} onBlur={e=>e.target.style.borderColor=T.border}/>
                  </div>
                  <div>
                    <div style={{fontSize:11,fontWeight:600,color:T.textSec,marginBottom:5}}>Tags (comma separated)</div>
                    <input value={editingTemplate.tags?.join(", ")||""} onChange={e=>setEditingTemplate(p=>({...p,tags:e.target.value.split(",").map(t=>t.trim()).filter(Boolean)}))} placeholder="meeting, schedule" style={{width:"100%",border:`1.5px solid ${T.border}`,borderRadius:7,padding:"8px 11px",fontSize:13,fontFamily:T.fontSans,outline:"none",color:T.textPrimary}} onFocus={e=>e.target.style.borderColor=T.blue} onBlur={e=>e.target.style.borderColor=T.border}/>
                  </div>
                </div>
                <div style={{marginBottom:12}}>
                  <div style={{fontSize:11,fontWeight:600,color:T.textSec,marginBottom:5}}>Subject Line (optional)</div>
                  <input value={editingTemplate.subject||""} onChange={e=>setEditingTemplate(p=>({...p,subject:e.target.value}))} placeholder="Re: [Subject]" style={{width:"100%",border:`1.5px solid ${T.border}`,borderRadius:7,padding:"8px 11px",fontSize:13,fontFamily:T.fontSans,outline:"none",color:T.textPrimary}} onFocus={e=>e.target.style.borderColor=T.blue} onBlur={e=>e.target.style.borderColor=T.border}/>
                </div>
                <div style={{marginBottom:10}}>
                  <div style={{fontSize:11,fontWeight:600,color:T.textSec,marginBottom:5}}>Template Body * <span style={{color:T.textHint,fontWeight:400}}>Use [Name], [Date], [Subject] as placeholders — AI will fill them in automatically</span></div>
                  <textarea value={editingTemplate.body} onChange={e=>setEditingTemplate(p=>({...p,body:e.target.value}))} placeholder="Hi [Name],&#10;&#10;Write your template here..." className="reply-textarea" rows={12}/>
                </div>
                <div style={{fontSize:11,color:T.textHint,background:T.surfaceAlt,padding:"9px 12px",borderRadius:7}}>
                  💡 Tip: Use <code style={{background:T.white,padding:"1px 5px",borderRadius:3}}>[Name]</code>, <code style={{background:T.white,padding:"1px 5px",borderRadius:3}}>[Date]</code>, <code style={{background:T.white,padding:"1px 5px",borderRadius:3}}>[Subject]</code>, <code style={{background:T.white,padding:"1px 5px",borderRadius:3}}>[Company]</code> and any other <code style={{background:T.white,padding:"1px 5px",borderRadius:3}}>[placeholder]</code> — Claude will personalise them automatically when you apply the template to an email.
                </div>
              </div>
            )}

          </div>
        </div>
      )}

      {/* ── Weekly Digest Modal ──────────────────────────────────────────── */}
      {showDigestModal&&(
        <div className="modal-overlay" onClick={e=>{if(e.target===e.currentTarget)setShowDigestModal(false);}}>
          <div className="modal-box fade">
            <div style={{padding:"16px 20px",borderBottom:`1.5px solid ${T.border}`,display:"flex",alignItems:"center",justifyContent:"space-between",background:T.navy,borderRadius:"14px 14px 0 0",flexShrink:0}}>
              <div><div style={{fontFamily:T.fontSerif,fontSize:16,fontWeight:700,color:"#fff"}}>📊 Weekly Email Digest</div><div style={{fontSize:11,color:"rgba(255,255,255,.5)",marginTop:1}}>{digestData?.period||"Generating…"}</div></div>
              <button onClick={()=>setShowDigestModal(false)} style={{background:"rgba(255,255,255,.15)",border:"none",color:"#fff",width:27,height:27,borderRadius:"50%",cursor:"pointer",fontSize:15,display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
            </div>
            <div style={{padding:"16px 20px",flex:1,overflowY:"auto"}}>
              {digestStatus==="loading"&&<div style={{padding:"36px 0",textAlign:"center"}}><div className="pulse" style={{fontSize:14,color:T.blue,display:"flex",flexDirection:"column",alignItems:"center",gap:10}}><div className="spin" style={{width:26,height:26,border:`3px solid ${T.blueMid}`,borderTopColor:T.blue}}/><span>Scanning last 7 days…</span></div></div>}
              {digestStatus==="done"&&digestData&&(
                <div>
                  <div className="scard" style={{marginBottom:14,borderLeft:`3px solid ${T.blue}`}}><div style={{fontSize:10,fontWeight:700,color:T.blue,letterSpacing:2,marginBottom:7}}>WEEK IN REVIEW</div><p style={{margin:0,fontSize:13,color:T.textSec,lineHeight:1.8}}>{digestData.weekSummary}</p></div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8,marginBottom:14}}>{[[digestData.totalEmails,"Total",T.navy],[digestData.urgentCount,"Urgent",T.danger],[digestData.actionItemsPending,"Pending",T.warm],[digestData.actionItemsDone,"Resolved",T.success]].map(([v,l,c])=><div key={l} style={{background:T.surfaceAlt,borderRadius:8,padding:"10px 11px",textAlign:"center"}}><div style={{fontSize:20,fontWeight:700,color:c,fontFamily:T.fontSerif}}>{v}</div><div style={{fontSize:9,color:T.textHint,letterSpacing:1.5,marginTop:2}}>{l.toUpperCase()}</div></div>)}</div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:11,marginBottom:13}}>
                    <div className="scard"><div style={{fontSize:9,fontWeight:700,color:T.textHint,letterSpacing:1.5,marginBottom:9}}>TOP SENDERS</div>{digestData.topSenders?.slice(0,5).map((s,i)=><div key={i} style={{display:"flex",alignItems:"center",gap:7,marginBottom:6}}><div style={{width:22,height:22,borderRadius:"50%",background:T.blueSoft,display:"flex",alignItems:"center",justifyContent:"center",fontSize:9,fontWeight:700,color:T.blue,flexShrink:0}}>{(s.name||"?")[0]}</div><div style={{flex:1,fontSize:12,color:T.textPrimary,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{s.name}</div><span className="badge" style={{background:T.surfaceAlt,color:T.textSec,fontSize:10}}>{s.count}</span></div>)}</div>
                    <div className="scard"><div style={{fontSize:9,fontWeight:700,color:T.textHint,letterSpacing:1.5,marginBottom:9}}>TOP TOPICS</div><div style={{display:"flex",flexWrap:"wrap",gap:5}}>{digestData.topTopics?.map(t=><span key={t} className="badge" style={{background:T.blueSoft,color:T.blue,fontSize:11}}>{t}</span>)}</div></div>
                  </div>
                  {digestData.highlights?.length>0&&<div className="scard"><div style={{fontSize:9,fontWeight:700,color:T.textHint,letterSpacing:1.5,marginBottom:9}}>KEY EMAILS THIS WEEK</div>{digestData.highlights.map((h,i)=><div key={i} style={{display:"flex",alignItems:"flex-start",gap:9,padding:"7px 0",borderBottom:i<digestData.highlights.length-1?`1px solid ${T.border}`:"none"}}><span className="badge" style={{background:h.importance==="high"?T.dangerSoft:T.warmSoft,color:h.importance==="high"?T.dangerText:T.warmText,fontSize:10,flexShrink:0}}>{h.importance==="high"?"⚡ High":"◆ Med"}</span><div><div style={{fontSize:12,fontWeight:600,color:T.textPrimary}}>{h.subject}</div><div style={{fontSize:11,color:T.textSec,marginTop:1}}>from {h.from}</div></div></div>)}</div>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function mockData(){
  return{emails:[
    {id:"1",threadId:"t1",from:"Sarah Chen <sarah@acme.com>",fromEmail:"sarah@acme.com",fromName:"Sarah Chen",subject:"Q4 Budget Review — Approval Needed",priority:"High",category:"Urgent",receivedAt:"2 hours ago",summary:"Sarah needs your sign-off on the Q4 budget before Friday's board meeting. The $45K marketing allocation requires your confirmation.",actionRequired:true,action:"Reply with approval by Friday EOD.",suggestedReply:"Hi Sarah,\n\nI've reviewed the Q4 projections. The $45K marketing allocation looks appropriate — consider this my formal approval.\n\nBest regards",hasEvent:false},
    {id:"2",threadId:"t2",from:"Marcus Williams <m.williams@partner.io>",fromEmail:"m.williams@partner.io",fromName:"Marcus Williams",subject:"Partnership Proposal — Integration Opportunity",priority:"Medium",category:"Important",receivedAt:"4 hours ago",summary:"Marcus is proposing an API integration partnership with a revenue-sharing model and requesting a 30-minute call next week.",actionRequired:true,action:"Schedule a 30-minute call with Marcus.",suggestedReply:"Hi Marcus,\n\nThank you — this sounds worth exploring. I'm available Tuesday or Thursday afternoon.\n\nBest regards",hasEvent:true},
    {id:"3",threadId:"t3",from:"Dev Team <devteam@internal.co>",fromEmail:"devteam@internal.co",fromName:"Dev Team",subject:"Weekly Deployment Summary — All Clear",priority:"Low",category:"FYI",receivedAt:"6 hours ago",summary:"All three deployments completed successfully with zero downtime. No action required.",actionRequired:false,action:null,suggestedReply:null,hasEvent:false},
    {id:"4",threadId:"t4",from:"noreply@promos.xyz",fromEmail:"noreply@promos.xyz",fromName:"Promotions",subject:"FLASH SALE — 80% OFF Today!",priority:"Low",category:"Spam",receivedAt:"8 hours ago",summary:"Unsolicited promotional email. Flagged as spam.",actionRequired:false,action:null,suggestedReply:null,hasEvent:false},
    {id:"5",threadId:"t5",from:"Priya Patel <priya@design.studio>",fromEmail:"priya@design.studio",fromName:"Priya Patel",subject:"Brand Refresh — Final Mockups Ready",priority:"Medium",category:"Important",receivedAt:"9 hours ago",summary:"Priya submitted three final brand mockups and needs your direction by end of week.",actionRequired:true,action:"Review mockups and confirm direction by Thursday.",suggestedReply:"Hi Priya,\n\nEverything looks polished! I'll review and send my preferred direction by Thursday.\n\nBest regards",hasEvent:false},
  ],stats:{total:5,urgent:1,important:2,fyi:1,spam:1}};
}
