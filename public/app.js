const $ = (selector, root = document) => root.querySelector(selector);
const loginView = $("#login-view");
const appView = $("#app-view");
const loginForm = $("#login-form");
const loginMessage = $("#login-message");
const staffFields = $("#staff-fields");
const adminFields = $("#admin-fields");
const pageContent = $("#page-content");
const navList = $("#nav-list");
const loginHeading = $("#login-heading");
const loginDescription = $("#login-description");
const isAdminPath = /^\/admin(?:\/|$)/i.test(location.pathname);
let loginMode = isAdminPath ? "admin" : "staff";
let currentUser = null;
let activeSection = "dashboard";
let cachedStudents = [];
let cachedBatches = [];
let attendanceCalendarMonth = new Date();
let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  const button = document.getElementById("pwa-install");
  if (button && !appView.hidden) button.hidden = false;
});
window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  const button = document.getElementById("pwa-install");
  if (button) button.hidden = true;
});

const menus = {
  admin: [["dashboard","Home — Overview"],["accounts","Login Accounts — Create / Reset"],["students","Student List"],["attendance","Daily Attendance"],["fees","Monthly Fees"],["payments","Payment Approval"],["events","Events — Programs"],["notices","Notices — Announcements"],["results","Tests & Results"],["reports","Reports"],["settings","Payment QR & Academy Settings"],["notifications","Notifications"]],
  coach: [["dashboard","Dashboard"],["students","Students"],["batches","Batches"],["attendance","Attendance"],["results","Tests & Results"],["notices","Notices"],["notifications","Notifications"]],
  student: [["dashboard","Dashboard"],["attendance","My Attendance"],["fees","Monthly Fees"],["notices","Notices"],["results","Event"],["notifications","Notifications"],["profile","My Profile"]],
  parent: [["dashboard","Dashboard"],["attendance","Child Attendance"],["fees","Monthly Fees"],["notices","Notices"],["results","Event"],["notifications","Notifications"],["profile","Child Profile"]]
};
const ATHLETIC_EVENTS = [
  {key:"50m",title:"50 Meter Sprint",metric:"time",unit:"sec",better:"lower"},
  {key:"100m",title:"100 Meter Sprint",metric:"time",unit:"sec",better:"lower"},
  {key:"200m",title:"200 Meter Sprint",metric:"time",unit:"sec",better:"lower"},
  {key:"400m",title:"400 Meter Run",metric:"time",unit:"sec",better:"lower"},
  {key:"800m",title:"800 Meter Run",metric:"time",unit:"sec",better:"lower"},
  {key:"1500m",title:"1500 Meter Run",metric:"time",unit:"sec",better:"lower"},
  {key:"1600m",title:"1600 Meter Run",metric:"time",unit:"sec",better:"lower"},
  {key:"3000m",title:"3000 Meter Run",metric:"time",unit:"sec",better:"lower"},
  {key:"5000m",title:"5000 Meter Run",metric:"time",unit:"sec",better:"lower"},
  {key:"4x100-relay",title:"4 × 100 Meter Relay",metric:"time",unit:"sec",better:"lower"},
  {key:"4x400-relay",title:"4 × 400 Meter Relay",metric:"time",unit:"sec",better:"lower"},
  {key:"long-jump",title:"Long Jump",metric:"distance",unit:"m",better:"higher"},
  {key:"high-jump",title:"High Jump",metric:"distance",unit:"m",better:"higher"},
  {key:"triple-jump",title:"Triple Jump",metric:"distance",unit:"m",better:"higher"},
  {key:"shot-put",title:"Shot Put",metric:"distance",unit:"m",better:"higher"},
  {key:"discus",title:"Discus Throw",metric:"distance",unit:"m",better:"higher"},
  {key:"javelin",title:"Javelin Throw",metric:"distance",unit:"m",better:"higher"},
  {key:"push-ups",title:"Push-ups",metric:"reps",unit:"reps",better:"higher"},
  {key:"sit-ups",title:"Sit-ups",metric:"reps",unit:"reps",better:"higher"},
  {key:"plank",title:"Plank Hold",metric:"time",unit:"sec",better:"higher"},
  {key:"shuttle-run",title:"Shuttle Run",metric:"time",unit:"sec",better:"lower"},
  {key:"custom",title:"Custom Event",metric:"score",unit:"points",better:"higher"}
];
const titles = {dashboard:"Academy Overview",accounts:"Create / Manage Login Accounts",students:"Student List",coaches:"Coaches",batches:"Batches",attendance:"Daily Attendance",fees:"Monthly Gym Fees",payments:"Payment Approval",events:"Academy Events & Programs",settings:"Payment QR & Academy Settings",notices:"Notices & Announcements",results:"Event",reports:"Reports & Analytics",notifications:"Notifications",profile:"My Profile"};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function money(value) { return "₹" + Number(value || 0).toLocaleString("en-IN"); }
function dateLabel(value) { return value ? new Date(value).toLocaleDateString("en-IN") : "—"; }
function performanceLabel(value, metricType, unit) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  if (metricType === "time" && unit === "sec") {
    const minutes = Math.floor(number / 60);
    const seconds = (number - minutes * 60).toFixed(2).padStart(5, "0");
    return minutes + ":" + seconds;
  }
  return number + " " + unit;
}
function token() { return ""; }
async function api(path, options = {}) {
  const headers = { ...(options.headers || {}), "X-Portal-Role": isAdminPath ? "admin" : "staff" };
  if (options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
  const response = await fetch("/api" + path, { ...options, headers, credentials: "same-origin" });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) { logout(); throw new Error("Session expired. Please sign in again."); }
  if (!response.ok) throw new Error(data.message || "Request failed");
  return data;
}
function showError(error) { const box = $(".flash", pageContent); if (box) { box.textContent = error.message; box.hidden = false; } else pageContent.insertAdjacentHTML("afterbegin", '<p class="flash">'+escapeHtml(error.message)+'</p>'); }
function setMode(mode) {
  loginMode = mode;
  const admin = mode === "admin";
  staffFields.hidden = admin;
  adminFields.hidden = !admin;
  // Hidden required controls still block native form submission in browsers.
  loginForm.username.required = !admin;
  loginForm.password.required = !admin;
  loginForm.phone.required = admin;
  loginForm.adminPassword.required = admin;
  loginForm.secretCode.required = admin;
  loginHeading.textContent = admin ? "Admin Login" : "Welcome back";
  loginDescription.textContent = admin ? "Authorized academy administrators only." : "Coach, student and parent sign in.";
  $("#submit-button").textContent = admin ? "Open Admin Dashboard" : "Sign in";
  loginMessage.textContent = "";
}
setMode(loginMode);
const adminEntryLink = $("#admin-entry-link");
const staffEntryLink = $("#staff-entry-link");
if (adminEntryLink) adminEntryLink.hidden = isAdminPath;
if (staffEntryLink) staffEntryLink.hidden = !isAdminPath;

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginMessage.textContent = "Signing in…";
  const endpoint = loginMode === "admin" ? "/auth/admin-login" : "/auth/login";
  const body = loginMode === "admin"
    ? { phone: loginForm.phone.value.trim(), password: loginForm.adminPassword.value, secretCode: loginForm.secretCode.value }
    : { username: loginForm.username.value.trim(), password: loginForm.password.value };
  try {
    const data = await fetch("/api" + endpoint, { method:"POST", credentials:"same-origin", headers:{"Content-Type":"application/json","X-Portal-Role":loginMode === "admin" ? "admin" : "staff"}, body:JSON.stringify(body) }).then(async r => { const d=await r.json(); if(!r.ok) throw new Error(d.message || "Login failed"); return d; });
    currentUser = data.user;
    await openPortal();
  } catch (error) { loginMessage.textContent = error.message; loginMessage.style.color = "#a33c31"; }
});

function logout() {
  fetch("/api/auth/logout",{method:"POST",credentials:"same-origin",headers:{"X-Portal-Role":isAdminPath ? "admin" : "staff"}}).catch(()=>{});
  currentUser = null;
  appView.hidden = true; loginView.hidden = false;
  pageContent.innerHTML = "";
}
$("#logout-button").addEventListener("click", logout);
$("#pwa-install")?.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  $("#pwa-install").hidden = true;
});
$("#menu-toggle").addEventListener("click", () => $("#sidebar").classList.toggle("open"));

async function openPortal() {
  const profile = await api("/academy/me");
  currentUser = profile.user;
  loginView.hidden = true; appView.hidden = false;
  $("#user-name").textContent = currentUser.name || "Academy User";
  if (deferredInstallPrompt && $("#pwa-install")) $("#pwa-install").hidden = false;
  navList.innerHTML = (menus[currentUser.role] || menus.student).map(([key,label]) => `<button type="button" class="nav-link" data-section="${key}"><span class="nav-mark"></span>${label}</button>`).join("");
  renderMobileDock();
  await loadSection("dashboard");
  if (qrCode && ["student", "parent"].includes(currentUser.role)) {
    try {
      let studentId;
      if (currentUser.role === "parent") {
        const profile = await api("/academy/me");
        const children = profile.children || [];
        if (!children.length) throw new Error("No linked student account was found for this parent login.");
        if (children.length === 1) {
          studentId = children[0]._id;
        } else {
          const choice = prompt("Choose the child for attendance:\n" + children.map((child, index) => `${index + 1}. ${child.name} (${child.studentId || "Student"})`).join("\n") + "\n\nEnter the number:");
          const selected = children[Number(choice) - 1];
          if (!selected || !Number.isInteger(Number(choice))) throw new Error("Attendance check-in cancelled. Choose a valid child.");
          studentId = selected._id;
        }
      }
      const payload = { code: qrCode, ...(studentId ? { studentId } : {}) };
      const checkin = await api("/academy/attendance/qr-checkin", { method: "POST", body: JSON.stringify(payload) });
      history.replaceState({}, "", "/");
      alert(checkin.message || "Attendance recorded successfully.");
      await loadSection("attendance");
    } catch (error) {
      history.replaceState({}, "", "/");
      alert(error.message);
    }
  }
}
navList.addEventListener("click", event => {
  const button = event.target.closest("[data-section]");
  if (button) loadSection(button.dataset.section);
});
function renderMobileDock() {
  const dock = document.getElementById('mobile-dock');
  const submenu = document.getElementById('mobile-submenu');
  if (!dock || !submenu) return;
  const role = currentUser?.role || 'student';
  dock.dataset.role = role;
  const groups = role === 'admin' ? [
    {key:'home',label:'Home',icon:'⌂',section:'dashboard'},
    {key:'academy',label:'Academy',icon:'♜',items:[['accounts','Login Accounts'],['students','Students'],['attendance','Attendance'],['events','Events'],['notices','Notices'],['results','Tests & Results']]},
    {key:'payments',label:'Payments',icon:'₹',items:[['fees','Monthly Fees'],['payments','Payment Approval'],['settings','Payment QR & Settings']]},
    {key:'more',label:'More',icon:'•••',items:[['reports','Reports'],['notifications','Notifications']]}
  ] : role === 'coach' ? [
    {key:'home',label:'Home',icon:'⌂',section:'dashboard'},
    {key:'academy',label:'Academy',icon:'♜',items:[['students','Students'],['batches','Batches'],['attendance','Attendance'],['results','Tests & Results'],['notices','Notices']]},
    {key:'payments',label:'Payments',icon:'₹',items:[['fees','Fees']]},
    {key:'more',label:'More',icon:'•••',items:[['notifications','Notifications']]}
  ] : [
    {key:'home',label:'Home',icon:'⌂',section:'dashboard'},
    {key:'event',label:'Event',icon:'🏃',section:'results'},
    {key:'attendance',label:'Attendance',icon:'▦',section:'attendance'},
    {key:'payments',label:'Payments',icon:'₹',section:'fees'},
    {key:'options',label:'Options',icon:'BSA',items:[['notices','Notices'],['notifications','Notifications'],['profile','My Profile']]}
  ];
  dock.hidden = false;
  dock.innerHTML = groups.map(g => '<button type="button" class="dock-item" data-dock="'+g.key+'"><span class="dock-icon">'+g.icon+'</span><span>'+g.label+'</span></button>').join('');
  dock.onclick = event => {
    const button = event.target.closest('[data-dock]'); if (!button) return;
    const group = groups.find(g => g.key === button.dataset.dock); if (!group) return;
    dock.querySelectorAll('.dock-item').forEach(b => b.classList.toggle('active', b === button));
    if (group.section) { submenu.hidden = true; loadSection(group.section); return; }
    submenu.innerHTML = '<div class="submenu-head"><strong>'+group.label+'</strong><button type="button" class="submenu-close">×</button></div><div class="submenu-grid">'+group.items.map(item => '<button type="button" class="submenu-link" data-section="'+item[0]+'">'+item[1]+'<span>›</span></button>').join('')+'</div>';
    submenu.hidden = false;
    submenu.querySelector('.submenu-close').onclick = () => submenu.hidden = true;
    submenu.querySelectorAll('[data-section]').forEach(item => item.onclick = () => { submenu.hidden = true; loadSection(item.dataset.section); });
  };
}
function navActive(section) {
  navList.querySelectorAll(".nav-link").forEach(el => el.classList.toggle("selected", el.dataset.section === section));
}
async function loadSection(section) {
  activeSection = section; navActive(section);
  $("#page-title").textContent = titles[section] || "Academy";
  $("#sidebar").classList.remove("open");
  if ($("#mobile-submenu")) $("#mobile-submenu").hidden = true;
  pageContent.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const renderers = {dashboard:renderDashboard,accounts:renderAccounts,students:renderStudents,attendance:renderAttendance,fees:renderFees,payments:renderPayments,events:renderEvents,settings:renderSettings,notices:renderNotices,results:renderResults,reports:renderReports,notifications:renderNotifications,profile:renderProfile};
    await (renderers[section] || renderDashboard)();
  } catch(error) { showError(error); }
}
function statCard(label,value,sub="") { return `<article class="stat-card"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(sub)}</small></article>`; }
function table(headers, rows, empty="No records found") {
  const body = Array.isArray(rows) ? rows.join("") : typeof rows === "string" ? rows : "";
  if (!body.trim()) return `<div class="empty">${escapeHtml(empty)}</div>`;
  return `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}
async function renderDashboard() {
  const d = await api("/academy/dashboard");
  if (d.role === "admin") {
    const s=d.stats;
    pageContent.innerHTML = `<div class="welcome"><div><p class="eyebrow">ACADEMY OVERVIEW</p><h2>Welcome, ${escapeHtml(currentUser.name)}</h2><p>Manage your academy from one place.</p></div><span class="role-pill">ADMIN</span></div>
      <div class="stats-grid">${statCard("Active Students",s.students)}${statCard("Present Today",s.presentToday)}${statCard("Fees Collected",money(s.feesCollected),"Current month")}${statCard("Pending Payments",s.pendingPayments)}${statCard("Unpaid Fees",s.unpaidFees)}</div>
      <div class="quick-grid"><button data-go="attendance">Take Attendance</button><button data-go="fees">Create Monthly Fees</button><button data-go="payments">Approve Payments</button><button data-go="accounts">Create Login Account</button><button data-go="events">Add Academy Event</button></div><div class="panel"><h3>What each section does</h3><p class="muted"><b>Login Accounts:</b> create student, coach or parent login and reset passwords. <b>Student List:</b> view student details. <b>Daily Attendance:</b> mark attendance and create QR. <b>Monthly Fees:</b> create monthly fee records. <b>Payment Approval:</b> check UTR and approve/reject payments. <b>Events:</b> publish academy programs and competitions. <b>Notices:</b> send announcements. <b>Tests & Results:</b> enter scores and publish results. <b>Reports:</b> view attendance and fee summaries. <b>Payment QR & Settings:</b> update UPI QR and academy fee settings.</p></div>`;
  } else if (d.role === "coach") {
    pageContent.innerHTML = `<div class="welcome"><div><p class="eyebrow">COACH PORTAL</p><h2>Hello, ${escapeHtml(currentUser.name)}</h2><p>Track your students and daily attendance.</p></div><span class="role-pill">COACH</span></div><div class="stats-grid">${statCard("Active Students",d.stats.students)}${statCard("Your Batches",d.stats.batches)}</div><div class="quick-grid"><button data-go="attendance">Take Attendance</button><button data-go="results">Add Test Result</button></div>`;
  } else {
    const fees=d.fees||[], paid=fees.filter(f=>f.status==="paid").length, unpaid=fees.filter(f=>["unpaid","pending"].includes(f.status)).length;
    pageContent.innerHTML = `<div class="welcome"><div><p class="eyebrow">${d.role==="parent"?"PARENT PORTAL":"STUDENT PORTAL"}</p><h2>Welcome, ${escapeHtml(currentUser.name)}</h2><p>Here is your latest academy information.</p></div><span class="role-pill">${escapeHtml(d.role.toUpperCase())}</span></div><div class="stats-grid">${statCard("Attendance Records",d.attendance.length)}${statCard("Fees Paid",paid)}${statCard("Fees Due / Pending",unpaid)}</div><div class="panel"><h3>Recent attendance</h3>${table(["Date","Status"],d.attendance.slice(0,6).map(a=>`<tr><td>${escapeHtml(a.date)}</td><td><span class="status ${escapeHtml(a.status)}">${escapeHtml(a.status)}</span></td></tr>`))}</div><div class="panel"><h3>Latest notices</h3>${(d.notices||[]).map(n=>`<article class="notice"><strong>${escapeHtml(n.title)}</strong><p>${escapeHtml(n.body)}</p></article>`).join("")||'<div class="empty">No new notices</div>'}</div>`;
  }
}
pageContent.addEventListener("click", async event => {
  const go=event.target.closest("[data-go]"); if(go) return loadSection(go.dataset.go);
  const calendarNav=event.target.closest("[data-calendar-nav]"); if(calendarNav){attendanceCalendarMonth.setMonth(attendanceCalendarMonth.getMonth()+Number(calendarNav.dataset.calendarNav));return renderAttendance();}
  const action=event.target.closest("[data-action]");
  if(!action) return;
  try {
    if(action.dataset.action==="choose-student-event") {
      const url = new URL(location.href); url.searchParams.set("event", action.dataset.id); history.pushState({}, "", url); await renderResults();
    } else if(action.dataset.action==="back-student-events") {
      const url = new URL(location.href); url.searchParams.delete("event"); history.pushState({}, "", url); await renderResults();
    } else if(action.dataset.action==="scroll-event-top") {
      document.getElementById("event-top10")?.scrollIntoView({behavior:"smooth",block:"start"});
    } else if(action.dataset.action==="download-backup") {
      const backup=await api("/academy/backup/export");
      const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"});
      const url=URL.createObjectURL(blob);
      const link=document.createElement("a"); link.href=url; link.download="bolpur-academy-backup.json"; link.click(); URL.revokeObjectURL(url);
    } else if(action.dataset.action==="reset-password") {
      const password=prompt("Enter a new password (at least 10 characters):");
      if(!password)return;
      await api("/people/"+action.dataset.id+"/password",{method:"PATCH",body:JSON.stringify({password})});
      alert("Password reset successfully.");
    } else if(action.dataset.action==="review-payment") {
      const status=action.dataset.status;
      await api("/academy/payments/"+action.dataset.id+"/review",{method:"PATCH",body:JSON.stringify({status})});
      await renderPayments();
    } else if(action.dataset.action==="approve-result") {
      await api("/academy/results/"+action.dataset.id+"/approve",{method:"PATCH",body:"{}"});
      await renderResults();
    } else if(action.dataset.action==="delete-event") {
      if (!confirm("Delete only this selected academy event?")) return;
      await api("/academy/events/"+action.dataset.id,{method:"DELETE"});
      await renderEvents();
    } else if(action.dataset.action==="delete-assessment") {
      if (!confirm("Remove only this selected test from active events? Saved student performance history will remain.")) return;
      await api("/academy/assessments/"+action.dataset.id,{method:"DELETE"});
      await renderResults();
    } else if(action.dataset.action==="read-notice") {
      await api("/academy/notifications/"+action.dataset.id+"/read",{method:"POST",body:"{}"});
      await renderNotifications();
    } else if(action.dataset.action==="print-report") {
      window.print();
    } else if(action.dataset.action==="qr-session") {
      const data=await api("/academy/attendance/qr-session",{method:"POST",body:JSON.stringify({batch:$("#attendance-batch")?.value||null})});
      $("#qr-output").innerHTML=`<img class="qr-image" alt="Attendance QR code" src="${data.qrDataUrl}"><p>Valid until ${dateLabel(data.expiresAt)} • 10 minutes</p><code>${escapeHtml(data.code)}</code></div>`;
    }
  } catch(error){showError(error);}
});

pageContent.addEventListener("submit", async event => {
  const form=event.target.closest("form[data-form]");
  if(!form) return;
  event.preventDefault();
  const action=form.dataset.form;
  const values=Object.fromEntries(new FormData(form).entries());
  const button=form.querySelector('button[type="submit"]'); if(button){button.disabled=true;button.textContent="Saving…";}
  try {
    if(action==="report-filter") {
      await renderReports(values.from, values.to);
    } else if(action==="account") {
      values.parentStudentIds=String(values.parentStudentIds||"").split(",").map(x=>x.trim()).filter(Boolean);
      const created=await api("/people",{method:"POST",body:JSON.stringify(values)});
      form.reset();
      if(created.user?.role==="student") alert("Student account created successfully.\nStudent ID / Login: "+created.user.studentId+"\nPlease save this ID.");
      else alert("Account created successfully.");
      await renderAccounts();
    } else if(action==="batch") {
      await api("/academy/batches",{method:"POST",body:JSON.stringify(values)}); form.reset(); await renderBatches();
    } else if(action==="attendance") {
      const saved=await api("/academy/attendance",{method:"POST",body:JSON.stringify(values)});
      const alertStatus=saved.guardianAlert?.status;
      alert("Attendance saved."+(values.status==="absent"?(alertStatus==="sent"?" Guardian WhatsApp alert sent.":alertStatus==="not_configured"?" Guardian WhatsApp alert not sent: WhatsApp API is not configured yet.":alertStatus==="failed"?" Attendance saved, but WhatsApp sending failed.":""):""));
      await renderAttendance();
    } else if(action==="fee-generate") {
      await api("/academy/fees/generate-month",{method:"POST",body:JSON.stringify(values)}); alert("Monthly fee generated for active students."); await renderFees();
    } else if(action==="payment") {
      await api("/academy/payments",{method:"POST",body:JSON.stringify(values)}); alert("Payment submitted for admin verification."); await renderFees();
    } else if(action==="settings") {
      await api("/academy/settings",{method:"PUT",body:JSON.stringify(values)}); alert("Settings saved."); await renderSettings();
    } else if(action==="event") {
      await api("/academy/events",{method:"POST",body:JSON.stringify(values)}); form.reset(); alert("Event published."); await renderEvents();
    } else if(action==="notice") {
      await api("/academy/notices",{method:"POST",body:JSON.stringify(values)}); form.reset(); await renderNotices();
    } else if(action==="assessment") {
      const selected = form.elements.eventKey.selectedOptions[0];
      const custom = values.eventKey === "custom";
      values.title = custom ? String(values.customEvent || "").trim() : selected.dataset.title;
      if (!values.title) throw new Error("Enter a name for the custom event.");
      if (custom) { values.eventKey = values.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); values.metricType = values.customMetricType || "score"; values.unit = String(values.customUnit || "points").trim(); values.better = values.customBetter || "higher"; }
      values.sport = "Athletics";
      delete values.customEvent; delete values.customMetricType; delete values.customUnit; delete values.customBetter;
      await api("/academy/assessments",{method:"POST",body:JSON.stringify(values)}); form.reset(); await renderResults();
    } else if(action==="result") {
      await api("/academy/results",{method:"POST",body:JSON.stringify(values)}); form.reset(); alert("Result saved."); await renderResults();
    } else if(action==="student-result") {
      const selected = form.elements.assessmentId.selectedOptions?.[0] || form.elements.assessmentId;
      let raw = String(values.metricValue || "").trim();
      if (selected?.dataset.metric === "time" && selected?.dataset.unit === "sec" && raw.includes(":")) {
        const parts = raw.split(":");
        if (parts.length !== 2 || !/^\d+(?:\.\d+)?$/.test(parts[0]) || !/^\d{1,2}(?:\.\d+)?$/.test(parts[1]) || Number(parts[1]) >= 60) throw new Error("Enter time as minutes:seconds, for example 6:25.");
        values.metricValue = Number(parts[0]) * 60 + Number(parts[1]);
      } else {
        values.metricValue = Number(raw);
      }
      if (!Number.isFinite(values.metricValue) || values.metricValue < 0) throw new Error("Enter a valid performance value.");
      await api("/academy/results/self",{method:"POST",body:JSON.stringify({assessmentId:values.assessmentId,metricValue:values.metricValue})});
      form.reset(); alert("Your performance has been submitted and the leaderboard is updated. You cannot submit again for this event."); await renderResults();
    }
  } catch(error){showError(error);}
  finally {if(button){button.disabled=false;button.textContent="Save";}}
});

async function getStudents() { const d=await api("/academy/students"); cachedStudents=d.students||[]; return cachedStudents; }
async function getBatches() { const d=await api("/academy/batches"); cachedBatches=d.batches||[]; return cachedBatches; }
function studentOptions(students) { return students.map(s=>`<option value="${s._id}">${escapeHtml(s.name)} ${s.studentId?"("+escapeHtml(s.studentId)+")":""}</option>`).join(""); }
function batchOptions(batches) { return batches.map(b=>`<option value="${b._id}">${escapeHtml(b.name)}</option>`).join(""); }
async function renderAccounts() {
  const [people,students]=await Promise.all([api("/people"),getStudents()]);
  const rows=people.users.map(u=>`<tr><td>${escapeHtml(u.name)}</td><td>${escapeHtml(u.role==="student"?(u.studentId||u.username):u.username)}</td><td>${escapeHtml(u.role)}</td><td>${escapeHtml(u.phone||"—")}</td><td>${u.active?"Active":"Inactive"}</td><td><button class="tiny-btn" data-action="reset-password" data-id="${u._id}">Reset password</button></td></tr>`);
  pageContent.innerHTML=`<div class="panel"><h3>Create login account</h3><form data-form="account" class="form-grid">
    <label>Full name<input name="name" required></label>
    <label>Account type<select name="role" id="account-role"><option value="student">Student</option><option value="coach">Coach</option><option value="parent">Parent / Guardian</option></select></label>
    <label id="account-username-field" hidden>Username (coach/parent)<input name="username" placeholder="Enter login username"></label>
    <label>Temporary password (10+ characters)<input name="password" type="password" minlength="10" required></label>
    <label>Student mobile number<input name="phone" type="tel" placeholder="Optional"></label>
    <div class="wide" id="student-details-fields"><p class="subheading">Student & parent / guardian details</p>
      <div class="form-grid">
        <label>Father's name<input name="fatherName" maxlength="100"></label>
        <label>Mother's name<input name="motherName" maxlength="100"></label>
        <label>Guardian WhatsApp number<input name="guardianWhatsApp" type="tel" placeholder="91XXXXXXXXXX"></label>
        <label>Date of birth<input name="dateOfBirth" type="date"></label>
        <label>Gender<select name="gender"><option value="">Select gender</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select></label>
        <label>Batch / Group<input name="batch" placeholder="e.g. U-14 Football"></label>
        <label class="wide">Full home address<textarea name="address" rows="2" maxlength="500"></textarea></label>
      </div>
      <p class="hint">Father or mother name, guardian WhatsApp number, date of birth, gender and address are required for student registration. Absence alert will be sent to this WhatsApp number when WhatsApp API is configured.</p>
    </div>
    <label class="wide" id="account-parent-links" hidden>Linked Student ID / username (parent only)<input name="parentStudentIds" placeholder="Paste student ID"></label>
    <p class="hint wide" id="student-id-help">Student ID will be generated automatically after saving, in the format BSA-X7K-0041.</p>
    <button type="submit" class="primary wide">Save</button></form></div><div class="panel"><h3>All accounts (${people.users.length})</h3>${table(["Name","Login ID","Role","Mobile","Status",""],rows)}</div>`;
  const roleSelect=document.getElementById("account-role");
  const usernameField=document.getElementById("account-username-field");
  const parentLinks=document.getElementById("account-parent-links");
  const studentHelp=document.getElementById("student-id-help");
  const studentDetails=document.getElementById("student-details-fields");
  const updateAccountFields=()=>{
    const role=roleSelect.value;
    usernameField.hidden=role==="student";
    usernameField.querySelector("input").required=role!=="student";
    parentLinks.hidden=role!=="parent";
    parentLinks.querySelector("input").required=role==="parent";
    studentHelp.hidden=role!=="student";
    studentDetails.hidden=role!=="student";
    studentDetails.querySelectorAll("input,select,textarea").forEach(field=>{field.required=role==="student" && ["guardianWhatsApp","dateOfBirth","gender","address"].includes(field.name);});
  };
  roleSelect.addEventListener("change",updateAccountFields);
  updateAccountFields();
}
async function renderStudents() {
  const students=await getStudents();
  const rows=students.map(s=>{const wa=s.guardianWhatsApp?`<a class="text-link" target="_blank" rel="noopener" href="https://wa.me/${String(s.phone).replace(/\D/g,"")}?text=${encodeURIComponent("Bolpur Sports Academy: Please check your monthly fee status.")}">WhatsApp reminder</a>`:"—";return `<tr><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.studentId||s.username)}</td><td>${escapeHtml(s.guardianName||s.fatherName||s.motherName||"—")}</td><td>${escapeHtml(s.guardianWhatsApp||"—")}</td><td>${escapeHtml(s.batch||"—")}</td><td>${wa}</td></tr>`;});
  pageContent.innerHTML=`<div class="panel"><h3>Student directory</h3><p class="muted">Guardian contact and WhatsApp details for attendance alerts.</p>${table(["Student","Student ID","Parent / Guardian","Guardian WhatsApp","Batch","Reminder"],rows)}</div>`;
}
async function renderCoaches() {
  const d=await api("/academy/coaches");
  pageContent.innerHTML=`<div class="panel"><h3>Coaches (${d.coaches.length})</h3>${table(["Name","Username","Mobile"],d.coaches.map(c=>`<tr><td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.username)}</td><td>${escapeHtml(c.phone||"—")}</td></tr>`))}</div><div class="hint">Create a coach account from Account Management.</div>`;
}
async function renderBatches() {
  const batches=await getBatches();
  const coaches=currentUser.role==="admin"?(await api("/academy/coaches")).coaches:[];
  const form=currentUser.role==="admin"?`<div class="panel"><h3>Create batch</h3><form data-form="batch" class="form-grid"><label>Batch name<input name="name" required></label><label>Sport / Activity<input name="sport" placeholder="Football, Gym, Karate…"></label><label>Coach<select name="coach"><option value="">Not assigned</option>${coaches.map(c=>`<option value="${c._id}">${escapeHtml(c.name)}</option>`).join("")}</select></label><label>Schedule<input name="schedule" placeholder="Mon-Wed-Fri, 5 PM"></label><button class="primary wide" type="submit">Save</button></form></div>`:"";
  pageContent.innerHTML=form+`<div class="panel"><h3>Active batches</h3>${table(["Batch","Sport","Coach","Schedule"],batches.map(b=>`<tr><td>${escapeHtml(b.name)}</td><td>${escapeHtml(b.sport||"—")}</td><td>${escapeHtml(b.coach?.name||"—")}</td><td>${escapeHtml(b.schedule||"—")}</td></tr>`))}</div>`;
}
function attendanceCalendarHtml(records) {
  const month = new Date(attendanceCalendarMonth.getFullYear(), attendanceCalendarMonth.getMonth(), 1);
  const year = month.getFullYear(), monthIndex = month.getMonth();
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const byDate = new Map(records.map(record => [record.date, record]));
  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push('<span class="calendar-empty"></span>');
  for (let day = 1; day <= daysInMonth; day++) {
    const date = year + "-" + String(monthIndex + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
    const record = byDate.get(date);
    const status = record?.status || "";
    const label = status ? status[0].toUpperCase() + status.slice(1) : "Not marked";
    cells.push(`<span class="calendar-day ${status ? "is-" + escapeHtml(status) : ""}" title="${date} • ${label}">${day}</span>`);
  }
  return `<div class="attendance-calendar">
    <div class="calendar-head"><button type="button" class="tiny-btn" data-calendar-nav="-1" aria-label="Previous month">‹</button><strong>${month.toLocaleDateString("en-IN", {month:"long", year:"numeric"})}</strong><button type="button" class="tiny-btn" data-calendar-nav="1" aria-label="Next month">›</button></div>
    <div class="calendar-grid calendar-weekdays">${["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(day => `<span>${day}</span>`).join("")}</div>
    <div class="calendar-grid">${cells.join("")}</div>
    <div class="calendar-legend"><span><i class="legend-present"></i>Present</span><span><i class="legend-absent"></i>Absent</span><span><i class="legend-late"></i>Late</span><span><i class="legend-excused"></i>Excused</span></div>
  </div>`;
}
function attendanceStreak(records) {
  let streak = 0;
  for (const record of [...records].sort((a,b) => a.date.localeCompare(b.date))) {
    if (record.status === "absent") streak = 0;
    else if (record.status === "present" || record.status === "late") streak++;
  }
  return streak;
}
async function renderAttendance() {
  if(currentUser.role==="student"||currentUser.role==="parent"){
    const d=await api("/academy/attendance/history");
    const records=d.attendance||[];
    if(currentUser.role==="student"){
      pageContent.innerHTML=`<div class="panel"><h3>My Attendance Calendar</h3><p class="muted">Green = Present • Red = Absent. Your attendance streak resets after an absent day.</p>${attendanceCalendarHtml(records)}<div class="stats-grid attendance-stats">${statCard("Current Streak",attendanceStreak(records),"Consecutive attended sessions")}${statCard("Present",records.filter(a=>a.status==="present").length,"Total present days")}${statCard("Absent",records.filter(a=>a.status==="absent").length,"Total absent days")}</div></div><div class="panel"><h3>Attendance history</h3>${table(["Date","Status","Method"],records.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(a=>`<tr><td>${escapeHtml(a.date)}</td><td><span class="status ${escapeHtml(a.status)}">${escapeHtml(a.status)}</span></td><td>${escapeHtml(a.method||"manual")}</td></tr>`))}</div>`;
    } else {
      pageContent.innerHTML=`<div class="panel"><h3>Child attendance history</h3>${table(["Student","Date","Status","Method"],records.map(a=>`<tr><td>${escapeHtml(a.student?.name||"Child")}</td><td>${escapeHtml(a.date)}</td><td><span class="status ${escapeHtml(a.status)}">${escapeHtml(a.status)}</span></td><td>${escapeHtml(a.method||"manual")}</td></tr>`))}</div>`;
    }
    return;
  }
  const [students,batches,attendance]=await Promise.all([getStudents(),getBatches(),api("/academy/attendance?date="+new Date().toISOString().slice(0,10))]);
  const rows=attendance.attendance.map(a=>`<tr><td>${escapeHtml(a.student?.name||"—")}</td><td><span class="status ${escapeHtml(a.status)}">${escapeHtml(a.status)}</span></td><td>${escapeHtml(a.method)}</td></tr>`);
  pageContent.innerHTML=`<div class="panel"><h3>Mark attendance</h3><form data-form="attendance" class="form-grid"><label>Student<select name="studentId" required>${studentOptions(students)}</select></label><label>Date<input name="date" type="date" value="${new Date().toISOString().slice(0,10)}" required></label><label>Status<select name="status"><option value="present">Present</option><option value="absent">Absent</option><option value="late">Late</option><option value="excused">Excused</option></select></label><label>Batch<select id="attendance-batch" name="batch"><option value="">Not selected</option>${batchOptions(batches)}</select></label><label class="wide">Note<input name="note"></label><button class="primary wide" type="submit">Save</button></form><button class="secondary" type="button" data-action="qr-session">Generate 10-minute QR attendance code</button><div id="qr-output" class="qr-output"></div></div><div class="panel"><h3>Today's register</h3>${table(["Student","Status","Method"],rows)}</div>`;
}
async function renderFees() {
  const [d,settings]=await Promise.all([api("/academy/fees"),api("/academy/settings")]);
  const admin=currentUser.role==="admin";
  const feeRows=d.fees.map(f=>`<tr><td>${escapeHtml(f.student?.name||"My account")}</td><td>${String(f.month).padStart(2,"0")}/${f.year}</td><td>${money(f.amount)}</td><td><span class="status ${escapeHtml(f.status)}">${escapeHtml(f.status)}</span></td><td>${f.status==="unpaid"?(admin?"Unpaid":"<button class=\"tiny-btn\" data-pay=\"${f._id}\">Submit payment</button>"):f.status==="pending"?"Awaiting verification":"Paid"}</td></tr>`);
  const generate=admin?`<div class="panel"><h3>Generate monthly fee for all students</h3><form data-form="fee-generate" class="form-grid"><label>Month<input name="month" type="number" min="1" max="12" value="${new Date().getMonth()+1}" required></label><label>Year<input name="year" type="number" value="${new Date().getFullYear()}" required></label><label>Fee amount (₹)<input name="amount" type="number" min="0" step="1" value="${settings.settings.monthlyGymFee||0}" required></label><label>Due date<input name="dueDate" type="date"></label><button class="primary wide" type="submit">Generate fees</button></form></div>`:"";
  const qr=settings.settings.paymentQrUrl?`<div class="pay-qr"><img src="${escapeHtml(settings.settings.paymentQrUrl)}" alt="Academy payment QR"><div><strong>Academy payment QR</strong><p>${escapeHtml(settings.settings.upiId||"Scan to pay")}</p><small>After payment, submit your UTR/reference number for verification.</small></div></div>`:"<div class='hint'>Payment QR has not been added by the academy yet.</div>";
  pageContent.innerHTML=generate+`<div class="panel"><h3>Monthly fee status</h3>${qr}${table(["Student","Month","Amount","Status","Action"],feeRows)}</div>`;
}
pageContent.addEventListener("click",async event=>{
  const pay=event.target.closest("[data-pay]"); if(!pay)return;
  const feeId=pay.dataset.pay;
  const utr=prompt("Enter UTR / transaction reference number:");
  if(!utr)return;
  const receiptUrl=prompt("Optional receipt screenshot URL (leave blank if none):")||"";
  try{await api("/academy/payments",{method:"POST",body:JSON.stringify({feeId,utr,receiptUrl})});alert("Payment sent for verification.");await renderFees();}catch(e){showError(e);}
});
async function renderEvents() {
  const d = await api("/academy/events");
  const isAdmin = currentUser.role === "admin";
  const form = isAdmin ? `<div class="panel"><h3>Add new event / program</h3><p class="muted">Add tournaments, sports days, competitions, academy functions and other events.</p><form data-form="event" class="form-grid">
    <label>Event name<input name="title" required maxlength="160" placeholder="Annual Sports Day"></label>
    <label>Event date<input name="date" type="date" required></label>
    <label>Start time<input name="time" type="time"></label>
    <label>Place / venue<input name="location" maxlength="160" placeholder="Academy ground"></label>
    <label class="wide">Details<textarea name="description" rows="3" maxlength="2000" placeholder="Event details and who can participate"></textarea></label>
    <button class="primary wide" type="submit">Add Event</button></form></div>` : "";
  const events = (d.events || []).map(e => `<article class="event-card"><div class="event-card-head"><div><strong>${escapeHtml(e.title)}</strong><small>${dateLabel(e.date)}</small></div>${isAdmin ? `<button class="tiny-btn danger" data-action="delete-event" data-id="${e._id}">Delete</button>` : ""}</div><p><b>${escapeHtml(e.time || "Time to be announced")}</b> • ${escapeHtml(e.location || "Venue to be announced")}</p><p>${escapeHtml(e.description || "No extra details.")}</p></article>`).join("") || '<div class="empty">No events have been published yet.</div>';
  pageContent.innerHTML = form + `<div class="panel"><h3>All Academy Events (${(d.events || []).length})</h3><div class="event-card-list">${events}</div></div>`;
}
async function renderPayments() {
  const d=await api("/academy/payments");
  const rows=d.payments.map(p=>`<tr><td>${escapeHtml(p.student?.name||"—")}</td><td>${p.fee?String(p.fee.month).padStart(2,"0")+"/"+p.fee.year:"—"}</td><td>${money(p.amount)}</td><td>${escapeHtml(p.utr)}</td><td><span class="status ${escapeHtml(p.status)}">${escapeHtml(p.status)}</span></td><td>${p.status==="pending"?`<button class="tiny-btn" data-action="review-payment" data-id="${p._id}" data-status="approved">Approve</button> <button class="tiny-btn danger" data-action="review-payment" data-id="${p._id}" data-status="rejected">Reject</button>`:"Reviewed"}</td></tr>`);
  pageContent.innerHTML=`<div class="panel"><h3>Payment verification queue</h3><p class="muted">Check UTR/reference and receipt before approving. Approval marks the student's fee as PAID.</p>${table(["Student","Month","Amount","UTR","Status","Review"],rows)}</div>`;
}
async function renderSettings() {
  const {settings:s}=await api("/academy/settings");
  pageContent.innerHTML=`<div class="panel"><h3>Academy settings</h3><form data-form="settings" class="form-grid"><label>Academy name<input name="academyName" value="${escapeHtml(s.academyName)}"></label><label>UPI ID<input name="upiId" value="${escapeHtml(s.upiId)}" placeholder="academy@upi"></label><label>Monthly gym fee (₹)<input name="monthlyGymFee" type="number" min="0" value="${s.monthlyGymFee}"></label><label>Fee due day<input name="feeDueDay" type="number" min="1" max="28" value="${s.feeDueDay}"></label><label>QR attendance<select name="attendanceQrEnabled"><option value="true" ${s.attendanceQrEnabled?"selected":""}>Enabled</option><option value="false" ${!s.attendanceQrEnabled?"selected":""}>Disabled</option></select></label><label class="wide">Payment QR image secure URL<input name="paymentQrUrl" type="url" value="${escapeHtml(s.paymentQrUrl)}" placeholder="https://…"></label><button class="primary wide" type="submit">Save settings</button></form></div><div class="panel"><h3>Academy backup</h3><p class="muted">Download a private JSON backup of academy records. Password hashes are excluded.</p><button type="button" class="secondary" data-action="download-backup">Download backup</button></div><div class="panel"><h3>Upload payment QR image</h3><form id="qr-upload-form"><label>Select QR image (PNG/JPG/WEBP, max 5 MB)<input type="file" name="image" accept="image/png,image/jpeg,image/webp" required></label><button class="primary" type="submit">Upload QR image</button><p class="muted">Cloudinary must be configured in private hosting settings for image upload.</p></form>${s.paymentQrUrl?`<img class="qr-image" src="${escapeHtml(s.paymentQrUrl)}" alt="Current academy payment QR">`:""}</div>`;
  $("#qr-upload-form").addEventListener("submit",async e=>{e.preventDefault();const fd=new FormData(e.target);try{await api("/academy/settings/payment-qr",{method:"POST",body:fd});alert("Payment QR uploaded.");await renderSettings();}catch(error){showError(error);}});
}
async function renderNotices() {
  const d = await api('/academy/notices');
  const form = currentUser.role === 'admin' ? `<div class="panel"><h3>Publish notice</h3><form data-form="notice" class="form-grid"><label>Title<input name="title" required></label><label>Audience<select name="audience"><option value="all">Everyone</option><option value="student">Students</option><option value="parent">Parents</option><option value="coach">Coaches</option></select></label><label class="wide">Message<textarea name="body" rows="4" required></textarea></label><button class="primary wide" type="submit">Publish notice</button></form></div>` : '';
  const cards = d.notices.map(n => `<article class="notice-card"><div class="notice-card-top"><span class="notice-symbol">!</span><small>${dateLabel(n.createdAt)}</small></div><strong>${escapeHtml(n.title)}</strong><p>${escapeHtml(n.body)}</p><span class="notice-card-foot">ACADEMY UPDATE <b>›</b></span></article>`).join('') || '<div class="empty">No notices published</div>';
  pageContent.innerHTML = form + `<div class="panel"><h3>Academy notices</h3><div class="notice-card-list">${cards}</div></div>`;
}

async function renderStudentEvents(published, rankings, results = []) {
  const selectedId = new URLSearchParams(location.search).get("event");
  const selected = published.find(a => a._id === selectedId) || null;
  const submissionFor = assessmentId => results.find(r => String(r.assessment?._id || r.assessment) === String(assessmentId));
  const mySubmission = selected ? submissionFor(selected._id) : null;
  const eventCards = published.map(a => { const submitted = submissionFor(a._id); return `<button type="button" class="event-card student-event-choice" data-action="choose-student-event" data-id="${a._id}"><div class="event-card-head"><strong>${escapeHtml(a.title)}</strong><span>${submitted ? "✓ Submitted" : "›"}</span></div><small>${dateLabel(a.date)} • ${escapeHtml(a.metricType || "score")} • ${escapeHtml(a.unit || "points")}</small><span class="event-choice-cta">${submitted ? "View Your Result &amp; Leaderboard" : "Open Event &amp; Submit Result"}</span></button>`; }).join("") || '<div class="empty">এখনও Admin কোনো Event চালু করেননি। চালু হলে এখানে দেখা যাবে।</div>';
  const ranking = selected ? rankings.find(g => g.eventKey === (selected.eventKey || selected.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")) || g.title === selected.title) : null;
  const leaderboardRows = ranking?.leaderboard?.map(row => `<tr><td>#${row.rank}</td><td>${escapeHtml(row.name)}</td><td><b>${escapeHtml(performanceLabel(row.value, ranking.metricType, ranking.unit))}</b></td></tr>`).join("") || "";
  const eventForm = selected ? `<div class="panel" id="selected-event-panel"><button type="button" class="tiny-btn" data-action="back-student-events">← All Events</button><h3>${escapeHtml(selected.title)}</h3><p class="muted">${mySubmission ? "এই Event-এ তুমি ইতিমধ্যে একবার Submit করেছ।" : "নিজের পারফরম্যান্স একবারই জমা দিতে পারবে। Submit করলেই Leaderboard আপডেট হবে।"}</p>${mySubmission ? `<div class="notice"><strong>তোমার জমা দেওয়া ফল:</strong> ${escapeHtml(performanceLabel(Number(mySubmission.metricValue ?? mySubmission.score), selected.metricType || "score", selected.unit || "points"))}</div>` : `<form data-form="student-result" class="form-grid">
    <input type="hidden" name="assessmentId" value="${selected._id}" data-metric="${escapeHtml(selected.metricType || "score")}" data-unit="${escapeHtml(selected.unit || "points")}">
    <label class="wide" id="student-performance-label">Your performance (${escapeHtml(selected.unit || "points")})<input name="metricValue" id="student-performance-value" type="text" inputmode="decimal" required placeholder="${selected.metricType === "time" && selected.unit === "sec" ? "যেমন 6:25" : "নিজের ফল লিখুন"}"><small class="muted" id="student-performance-hint">${selected.metricType === "time" && selected.unit === "sec" ? "সময় মিনিট:সেকেন্ড হিসেবে লিখুন, যেমন 6:25।" : "নিজের পারফরম্যান্সের মান লিখুন।"}</small></label>
    <button class="primary wide" type="submit">Submit Result</button></form>`}</div>
    <div class="panel" id="event-top10"><div class="ranking-card-head"><strong>${escapeHtml(selected.title)} — Top 10</strong><span>BSA 🏆</span></div>${table(["Rank","Student","Best Performance"], leaderboardRows, "এই Event-এর Top 10 এখনো তৈরি হয়নি। Admin অনুমোদিত ফল যোগ হলে এখানে দেখা যাবে।")}</div>` : "";
  pageContent.innerHTML = `<div class="panel"><div class="side-brand"><div class="crest">BSA</div><div><strong>Bolpur Sports Academy</strong><small>EVENTS &amp; PERFORMANCE</small></div></div><h3>আমার Event</h3><p class="muted">Admin যে Event চালু করবেন, শুধু সেই Event-গুলো এখানে দেখাবে। Event-এ ক্লিক করে নিজের Result জমা দাও এবং সেই Event-এর Top 10 দেখো।</p><div class="event-card-list">${eventCards}</div></div>${eventForm}${selected ? '<div class="event-footer"><span class="crest">BSA</span><strong>Bolpur Sports Academy</strong><button type="button" class="tiny-btn" data-action="scroll-event-top">🏆 Top 10</button></div>' : ""}`;
}

async function renderResults() {
  const isStaff = currentUser.role === "admin" || currentUser.role === "coach";
  const isAdmin = currentUser.role === "admin";
  const [assessments, results, students, rankings] = await Promise.all([
    api("/academy/assessments"), api("/academy/results"),
    isStaff ? getStudents() : Promise.resolve([]), api("/academy/event-rankings")
  ]);
  if (currentUser.role === "student") { return renderStudentEvents(assessments.assessments || [], rankings.rankings || [], results.results || []); }
  const eventOptions = ATHLETIC_EVENTS.filter(e => e.key !== "custom").map(e => `<option value="${e.key}" data-title="${e.title}" data-metric="${e.metric}" data-unit="${e.unit}" data-better="${e.better}">${e.title}</option>`).join("");
  let form = "";
  if (isAdmin) {
    form += `<div class="panel"><h3>Add athletics / fitness event</h3><p class="muted">Create a new dated test. Every test date is kept separately so student performance history is preserved.</p><form data-form="assessment" class="form-grid">
      <label class="wide">Select event<select name="eventKey" id="assessment-event">${eventOptions}<option value="custom" data-title="Custom Event" data-metric="score" data-unit="points" data-better="higher">+ Custom Event</option></select></label>
      <label id="custom-event-label" hidden>Custom event name<input name="customEvent" maxlength="100" placeholder="Enter event name"></label>
      <div id="custom-event-measure" class="form-grid wide" hidden><label>Measurement type<select name="customMetricType"><option value="time">Time</option><option value="distance">Distance</option><option value="reps">Repetitions</option><option value="score">Points / Score</option></select></label><label>Unit<input name="customUnit" value="points" maxlength="20"></label><label>Ranking rule<select name="customBetter"><option value="lower">Lower is better (fastest)</option><option value="higher">Higher is better</option></select></label></div>
      <label>Test date<input name="date" type="date" required></label>
      <label class="wide">Notes<input name="description" maxlength="2000" placeholder="Round, location or instructions"></label>
      <input type="hidden" name="metricType" value="time"><input type="hidden" name="unit" value="sec"><input type="hidden" name="better" value="lower">
      <button class="primary wide" type="submit">Add Event / Test</button></form></div>`;

  } else if (currentUser.role === "student" && assessments.assessments.length) {
    form += `<div class="panel"><h3>Submit Your Event Performance</h3><p class="muted">Choose an event published by the academy and enter your own result. Time events accept seconds or minutes:seconds (example: 6:25).</p><form data-form="student-result" class="form-grid">
      <label class="wide">Available event<select name="assessmentId" id="student-assessment">${assessments.assessments.map(a => `<option value="${a._id}" data-metric="${escapeHtml(a.metricType || "score")}" data-unit="${escapeHtml(a.unit || "points")}" data-title="${escapeHtml(a.title)}">${escapeHtml(a.title)} • ${dateLabel(a.date)}</option>`).join("")}</select></label>
      <label class="wide" id="student-performance-label">Your performance<input name="metricValue" id="student-performance-value" type="text" inputmode="decimal" required placeholder="Enter your result"><small class="muted" id="student-performance-hint">Enter your own result accurately.</small></label>
      <button class="primary wide" type="submit">Submit My Performance</button></form><p class="hint">Your result will appear in your history immediately. Admin approval is required before it changes the public Top 10 ranking.</p></div>`;
  }
  const ordered = (results.results || []).filter(r => isStaff || r.approved).slice().sort((a,b) => String(a.assessment?.date || a.createdAt || "").localeCompare(String(b.assessment?.date || b.createdAt || "")));
  const lastByEvent = new Map();
  const progressGroups = new Map();
  const resultRows = ordered.map(r => {
    const assessment = r.assessment || {};
    const value = Number(r.metricValue ?? r.score);
    const metricType = assessment.metricType || "score";
    const better = assessment.better || (metricType === "time" ? "lower" : "higher");
    const unit = assessment.unit || (metricType === "time" ? "sec" : metricType === "distance" ? "m" : metricType === "reps" ? "reps" : "points");
    const studentKey = r.student?._id || r.student?.studentId || r.student?.name || "student";
    const key = studentKey + "|" + (assessment.eventKey || assessment.title || "event");
    const previous = lastByEvent.get(key);
    const progress = progressGroups.get(key) || {student:r.student?.name || "—",event:assessment.title || "—",first:value,latest:value,unit,better,metricType};
    progress.latest = value; progressGroups.set(key, progress);
    let improvement = "First record";
    if (previous) {
      const delta = better === "lower" ? previous.value - value : value - previous.value;
      const pct = previous.value > 0 ? Math.abs(delta / previous.value * 100) : 0;
      improvement = Math.abs(delta) < 0.000001 ? "No change" : (delta > 0 ? "Improved " : "Declined ") + Math.abs(delta).toFixed(2) + " " + unit + (pct ? " (" + pct.toFixed(1) + "%)" : "");
    }
    lastByEvent.set(key, {value, date:assessment.date});
    return `<tr><td>${escapeHtml(r.student?.name || "—")}</td><td>${escapeHtml(assessment.title || "—")}</td><td>${dateLabel(assessment.date)}</td><td><b>${escapeHtml(performanceLabel(value, metricType, unit))}</b></td><td>${escapeHtml(improvement)}</td><td>${r.approved ? "Published" : "Pending"}</td><td>${isAdmin && !r.approved ? `<button class="tiny-btn" data-action="approve-result" data-id="${r._id}">Approve</button>` : ""}</td></tr>`;
  });
  const progressRows = [...progressGroups.values()].map(p => {
    const delta = p.better === "lower" ? p.first - p.latest : p.latest - p.first;
    const pct = p.first > 0 ? Math.abs(delta / p.first * 100) : 0;
    const label = Math.abs(delta) < 0.000001 ? "No change" : (delta > 0 ? "Improved " : "Declined ") + Math.abs(delta).toFixed(2) + " " + p.unit + (pct ? " (" + pct.toFixed(1) + "%)" : "");
    return `<tr><td>${escapeHtml(p.student)}</td><td>${escapeHtml(p.event)}</td><td>${escapeHtml(performanceLabel(p.first, p.metricType, p.unit))}</td><td>${escapeHtml(performanceLabel(p.latest, p.metricType, p.unit))}</td><td class="${delta > 0 ? "progress-up" : delta < 0 ? "progress-down" : ""}">${escapeHtml(label)}</td></tr>`;
  }).join("");
  const tests = assessments.assessments.map(a => `<article class="event-card"><div class="event-card-head"><div><strong>${escapeHtml(a.title)}</strong><small>${escapeHtml(a.sport || "Athletics")} • ${dateLabel(a.date)} • ${escapeHtml(a.metricType || "score")} (${escapeHtml(a.unit || "points")})</small></div>${isAdmin ? `<button class="tiny-btn danger" data-action="delete-assessment" data-id="${a._id}">Delete</button>` : ""}</div><p>${escapeHtml(a.description || "Performance test")}</p></article>`).join("") || "<div class=empty>No active tests added</div>";
  const rankingCards = (rankings.rankings || []).map(group => {
    const rows = group.leaderboard.map(row => `<tr><td>#${row.rank}</td><td>${escapeHtml(row.name)}</td><td><b>${escapeHtml(performanceLabel(row.value, group.metricType, group.unit))}</b></td><td>${row.attempts}</td></tr>`).join("");
    return `<div class="ranking-card"><div class="ranking-card-head"><strong>${escapeHtml(group.title)}</strong><span>TOP 10</span></div>${table(["Rank","Student","Best performance","Tests"], rows)}</div>`;
  }).join("") || '<div class="empty">Top 10 rankings will appear after approved results are added.</div>';
  const catalogCards = ATHLETIC_EVENTS.filter(e => e.key !== "custom").map(e => `<div class="event-catalog-item"><strong>${escapeHtml(e.title)}</strong><small>${escapeHtml(e.metric === "time" ? (e.better === "lower" ? "Fastest time wins" : "Longest hold wins") : e.metric === "distance" ? "Longest distance wins" : "Most repetitions wins")} • ${escapeHtml(e.unit)}</small></div>`).join("");
  pageContent.innerHTML = form + `<div class="panel"><h3>All Sports & Fitness Events</h3><div class="event-catalog-grid">${catalogCards}<div class="event-catalog-item custom"><strong>+ Custom Event</strong><small>Create your own event with a measurement unit</small></div></div></div><div class="panel"><h3>All Events & Tests</h3><div class="event-card-list">${tests}</div></div>
    <div class="panel"><h3>Top 10 — Every Event</h3><p class="muted">Running events rank by fastest time. Jumps and fitness events rank by highest distance, repetitions or hold time.</p><div class="ranking-card-list">${rankingCards}</div></div>
    <div class="panel"><h3>Overall Improvement</h3><p class="muted">First recorded performance compared with the latest performance for each student and event.</p>${table(["Student","Event","First record","Latest record","Total improvement"], progressRows)}</div>
    <div class="panel"><h3>Student Performance History</h3><p class="muted">Every saved test date stays in history. Each row compares the new performance with the previous record for the same student and event.</p>${table(["Student","Event","Date","Performance","Change from previous","Status",""], resultRows)}</div>`;
  const eventSelect = $("#assessment-event");
  const updateCustom = () => {
    const option = eventSelect?.selectedOptions?.[0];
    const custom = option?.value === "custom";
    $("#custom-event-label")?.toggleAttribute("hidden", !custom);
    $("#custom-event-measure")?.toggleAttribute("hidden", !custom);
    const formEl = eventSelect?.closest("form");
    if (formEl && option) {
      formEl.elements.metricType.value = option.dataset.metric || "score";
      formEl.elements.unit.value = option.dataset.unit || "points";
      formEl.elements.better.value = option.dataset.better || "higher";
    }
  };
  eventSelect?.addEventListener("change", updateCustom);
  updateCustom();
  const studentEventSelect = $("#student-assessment");
  const updateStudentMetric = () => {
    const option = studentEventSelect?.selectedOptions?.[0];
    const metric = option?.dataset.metric || "score";
    const unit = option?.dataset.unit || "points";
    const title = option?.dataset.title || "event";
    const input = $("#student-performance-value");
    const label = $("#student-performance-label");
    const hint = $("#student-performance-hint");
    if (!input || !label || !hint) return;
    label.firstChild.textContent = "Your " + title + " performance";
    if (metric === "time" && unit === "sec") {
      input.placeholder = "e.g. 6:25 or 385";
      hint.textContent = "Enter minutes:seconds (6:25) or total seconds. Lower time is better.";
    } else {
      input.placeholder = "Enter value in " + unit;
      hint.textContent = "Enter your result in " + unit + ".";
    }
  };
  studentEventSelect?.addEventListener("change", updateStudentMetric);
  updateStudentMetric();
}
async function renderReports(from, to) {
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 8) + "01";
  const start = from || monthStart;
  const end = to || today;
  const d = await api("/academy/reports/summary?from=" + encodeURIComponent(start) + "&to=" + encodeURIComponent(end));
  const attendanceTotal = (d.attendance || []).reduce((sum, row) => sum + row.count, 0);
  const attended = (d.attendance || []).filter(row => ["present", "late"].includes(row._id)).reduce((sum, row) => sum + row.count, 0);
  const attendanceRate = attendanceTotal ? Math.round(attended / attendanceTotal * 100) + "%" : "—";
  const performanceRows = (d.performance || []).map(row => {
    const assessment = row.assessment || {};
    const value = Number(row.metricValue ?? row.score);
    return `<tr><td>${escapeHtml(row.student?.name || "—")}</td><td>${escapeHtml(row.student?.studentId || "—")}</td><td>${escapeHtml(assessment.title || "—")}</td><td>${dateLabel(assessment.date)}</td><td>${escapeHtml(performanceLabel(value, assessment.metricType || "score", assessment.unit || "points"))}</td><td>${row.approved ? "Published" : "Pending"}</td></tr>`;
  });
  pageContent.innerHTML = `<div class="panel report-print-area"><h3>Academy Reports & Analytics</h3><p class="muted">Bolpur Sports Academy • ${escapeHtml(d.from)} to ${escapeHtml(d.to)}</p>
    <form data-form="report-filter" class="form-grid report-controls"><label>From date<input name="from" type="date" value="${escapeHtml(d.from)}" required></label><label>To date<input name="to" type="date" value="${escapeHtml(d.to)}" required></label><button class="primary" type="submit">Apply dates</button><button class="secondary" type="button" data-action="print-report">Print / Save PDF</button></form>
    <div class="stats-grid">${statCard("Active Students",d.activeStudents)}${statCard("Attendance Entries",attendanceTotal)}${statCard("Attendance Rate",attendanceRate)}${statCard("Fee Records",(d.fees||[]).reduce((sum,row)=>sum+row.count,0))}${statCard("Payment Records",(d.payments||[]).reduce((sum,row)=>sum+row.count,0))}</div>
    <h4>Attendance breakdown</h4>${table(["Status","Count"],(d.attendance||[]).map(row=>`<tr><td>${escapeHtml(row._id)}</td><td>${row.count}</td></tr>`))}
    <h4>Fee collection & due</h4>${table(["Status","Amount","Records"],(d.fees||[]).map(row=>`<tr><td>${escapeHtml(row._id)}</td><td>${money(row.total)}</td><td>${row.count}</td></tr>`))}
    <h4>Payment verification</h4>${table(["Status","Amount","Records"],(d.payments||[]).map(row=>`<tr><td>${escapeHtml(row._id)}</td><td>${money(row.total)}</td><td>${row.count}</td></tr>`))}
    <h4>Student performance history</h4>${table(["Student","Student ID","Event","Date","Performance","Status"],performanceRows,"No performance records in this date range.")}</div>`;
}
async function renderNotifications() {
  const d = await api('/academy/notifications');
  const cards = d.notifications.map(n => {
    const read = n.readBy?.includes(currentUser.id);
    return `<article class="notice-card ${read ? 'read' : ''}"><div class="notice-card-top"><span class="notice-symbol">!</span><small>${dateLabel(n.createdAt)}</small></div><strong>${escapeHtml(n.title)}</strong><p>${escapeHtml(n.body)}</p><button class="notice-action" data-action="read-notice" data-id="${n._id}">${read ? 'Read' : 'Mark as read'} <span>›</span></button></article>`;
  }).join('') || '<div class="empty">No notifications yet</div>';
  pageContent.innerHTML = `<div class="panel"><h3>Notifications</h3><div class="notice-card-list">${cards}</div></div>`;
}
async function renderProfile() {
  const d=await api("/academy/me");
  pageContent.innerHTML=`<div class="panel profile-card"><div class="profile-avatar">${escapeHtml((d.user.name||"B").slice(0,1).toUpperCase())}</div><h2>${escapeHtml(d.user.name)}</h2><span class="role-pill">${escapeHtml(d.user.role.toUpperCase())}</span><div class="profile-lines"><p><b>Username:</b> ${escapeHtml(d.user.username)}</p><p><b>Mobile:</b> ${escapeHtml(d.user.phone||"—")}</p><p><b>Student ID:</b> ${escapeHtml(d.user.studentId||"—")}</p><p><b>Batch:</b> ${escapeHtml(d.user.batch||"—")}</p></div>${(d.children||[]).map(c=>`<div class="notice"><b>Child:</b> ${escapeHtml(c.name)} • ${escapeHtml(c.studentId||"")}</div>`).join("")}</div>`;
}

openPortal().catch(()=>logout());
const qrCode = new URLSearchParams(location.search).get("attendance");
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/service-worker.js").catch(()=>{});
