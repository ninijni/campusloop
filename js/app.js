/* CampusLoop frontend: all persistent data is read from/written to the Flask REST API. */
const API_BASE = (window.CAMPUSLOOP_API_URL || "").replace(/\/$/, "");
const eventTypes = ["Workshop", "Seminar", "Technical Event"];
let cachedEvents = [];
let cachedReports = [];

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const payload = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    const details = payload.details ? Object.values(payload.details).join(" ") : "";
    throw new Error(details || payload.error || `Request failed (${response.status})`);
  }
  return payload;
}
const getEvents = () => api("/api/events");
const getReports = () => api("/api/reports");
const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const parseDate = date => new Date(`${date}T00:00:00`);
const formatDate = (date, options = {month:"short",day:"numeric",year:"numeric"}) => date ? parseDate(date).toLocaleDateString(undefined, options) : "—";
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
const categoryClass = type => String(type || "other").toLowerCase().replace(/[^a-z]/g,"");
const categoryBadge = type => `<span class="category-tag ${categoryClass(type)}">${escapeHtml(type || "Other")}</span>`;
const showError = (element, error) => { if (element) element.textContent = error.message || String(error); };

function setupNavigation() {
  const toggle = document.querySelector(".menu-toggle"), nav = document.querySelector(".main-nav");
  if (toggle && nav) toggle.addEventListener("click", () => {
    const open = nav.classList.toggle("open"); toggle.setAttribute("aria-expanded", String(open));
  });
  document.querySelectorAll("[data-close-dialog]").forEach(button => button.addEventListener("click", () => button.closest("dialog").close()));
}

async function renderDashboard() {
  const container = document.querySelector("#dashboard-events");
  try {
    const [events, reports] = await Promise.all([getEvents(), getReports()]);
    cachedEvents = events; cachedReports = reports;
    const upcoming = events.filter(e => e.date >= today()).sort((a,b) => a.date.localeCompare(b.date)).slice(0,4);
    const counts = Object.fromEntries(eventTypes.map(t => [t, events.filter(e => e.type === t).length]));
    document.querySelector("#today-stamp").innerHTML = `<strong>${formatDate(today(),{weekday:"long",month:"long",day:"numeric"})}</strong>Campus overview`;
    document.querySelector("#stat-workshops").textContent = counts.Workshop;
    document.querySelector("#stat-seminars").textContent = counts.Seminar;
    document.querySelector("#stat-technical").textContent = counts["Technical Event"];
    document.querySelector("#stat-reports").textContent = reports.length;
    container.innerHTML = upcoming.length ? upcoming.map(e => {
      const d = parseDate(e.date);
      return `<article class="event-row"><div class="date-block"><strong>${d.getDate()}</strong><span>${d.toLocaleDateString(undefined,{month:"short"})}</span></div><div><h3 class="event-row-title">${escapeHtml(e.title)}</h3><p class="event-row-meta">${escapeHtml(e.time)} · ${escapeHtml(e.venue)} · ${escapeHtml(e.department)}</p></div>${categoryBadge(e.type)}</article>`;
    }).join("") : '<p class="empty-state">No upcoming events yet. Add one to get started.</p>';
    const max = Math.max(1,...Object.values(counts));
    document.querySelector("#category-chart").innerHTML = eventTypes.map(t => `<div class="chart-row"><span class="chart-label">${escapeHtml(t)}</span><div class="chart-track"><div class="chart-fill" style="width:${Math.round(counts[t]/max*100)}%"></div></div><span class="chart-count">${counts[t]}</span></div>`).join("");
  } catch (error) { showError(container,error); }
}

async function renderEvents() {
  const tbody = document.querySelector("#events-body");
  const search = document.querySelector("#event-search"), type = document.querySelector("#event-type");
  const dept = document.querySelector("#event-department"), date = document.querySelector("#event-date");
  async function updateList() {
    try {
      const params = new URLSearchParams();
      if (search.value.trim()) params.set("q",search.value.trim());
      if (type.value !== "all") params.set("type",type.value);
      if (dept.value !== "all") params.set("department",dept.value);
      if (date.value) params.set("date",date.value);
      const events = await api(`/api/events?${params}`);
      cachedEvents = events;
      const departments = [...new Set(events.map(e=>e.department).filter(Boolean))].sort();
      const selected = dept.value;
      dept.innerHTML = '<option value="all">All departments</option>'+departments.map(d=>`<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("");
      if (departments.includes(selected)) dept.value = selected;
      tbody.innerHTML = events.length ? events.map(e=>`<tr><td>${escapeHtml(e.title)}<span class="cell-subtitle">${escapeHtml(e.description||"")}</span></td><td>${categoryBadge(e.type)}</td><td>${formatDate(e.date)}<span class="cell-subtitle">${escapeHtml(e.time)}</span></td><td>${escapeHtml(e.department)}</td><td>${escapeHtml(e.venue)}</td><td>${escapeHtml(e.coordinator)}</td><td><div class="table-actions"><button class="table-action" type="button" data-view-event="${e.id}">View</button><a class="table-action" href="add-event.html?id=${e.id}">Edit</a><button class="table-action delete" type="button" data-delete-event="${e.id}">Delete</button></div></td></tr>`).join("") : '<tr><td class="empty-state" colspan="7">No matching events. Try another filter or add an event.</td></tr>';
      document.querySelector("#event-count").textContent = `${events.length} ${events.length===1?"event":"events"}`;
    } catch(error) { tbody.innerHTML = `<tr><td colspan="7" class="empty-state">${escapeHtml(error.message)}</td></tr>`; }
  }
  [search,type,dept,date].forEach(el=>el.addEventListener("input",updateList));
  tbody.addEventListener("click",async ev=>{
    const view=ev.target.closest("[data-view-event]"), del=ev.target.closest("[data-delete-event]");
    if(view) {
      try {
        const e=await api(`/api/events/${view.dataset.viewEvent}`);
        document.querySelector("#event-dialog-title").textContent=e.title;
        document.querySelector("#event-dialog-content").innerHTML=`<dl class="detail-list"><dt>Type</dt><dd>${escapeHtml(e.type)}</dd><dt>Date and time</dt><dd>${formatDate(e.date)} · ${escapeHtml(e.time)}</dd><dt>Department</dt><dd>${escapeHtml(e.department)}</dd><dt>Venue</dt><dd>${escapeHtml(e.venue)}</dd><dt>Coordinator</dt><dd>${escapeHtml(e.coordinator)}</dd><dt>Speaker</dt><dd>${escapeHtml(e.speaker||"Not specified")}</dd><dt>Participants</dt><dd>${Number(e.participants).toLocaleString()}</dd><dt>Description</dt><dd>${escapeHtml(e.description||"No description")}</dd></dl>`;
        document.querySelector("#event-dialog").showModal();
      } catch(error) { alert(error.message); }
    }
    if(del && confirm("Delete this event and its linked report?")) {
      try { await api(`/api/events/${del.dataset.deleteEvent}`,{method:"DELETE"}); await updateList(); }
      catch(error) { alert(error.message); }
    }
  });
  await updateList();
}

async function setupEventForm() {
  const form=document.querySelector("#event-form"), message=document.querySelector("#event-message");
  const editId=new URLSearchParams(location.search).get("id");
  let existing=null;
  if(editId) {
    try {
      existing=await api(`/api/events/${editId}`);
      for(const key of ["title","type","department","date","time","venue","coordinator","speaker","participants","description"]) form.elements[key].value=existing[key]??"";
      document.querySelector("#event-form-title").innerHTML="Edit an <span>event</span>";
      document.querySelector("#event-submit").innerHTML='Update event <span aria-hidden="true">→</span>';
      document.title="Edit event | CampusLoop";
    } catch(error) { showError(message,error); }
  }
  form.addEventListener("submit",async ev=>{
    ev.preventDefault(); if(!form.reportValidity()) return;
    const data=Object.fromEntries(new FormData(form).entries()); data.participants=Number(data.participants);
    try {
      await api(editId?`/api/events/${editId}`:"/api/events",{method:editId?"PUT":"POST",body:JSON.stringify(data)});
      message.textContent=editId?"Event updated successfully.":"Event saved successfully.";
      if(!editId) form.reset();
    } catch(error) { showError(message,error); }
  });
}

async function renderReports() {
  let editingId=null, events=[], reports=[];
  const eventSelect=document.querySelector("#report-event"), tbody=document.querySelector("#reports-body");
  const form=document.querySelector("#report-form"), message=document.querySelector("#report-message");
  async function refresh() {
    [events,reports]=await Promise.all([getEvents(),getReports()]);
    cachedEvents=events; cachedReports=reports;
    eventSelect.innerHTML='<option value="">Choose an event</option>'+events.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(e=>`<option value="${e.id}">${escapeHtml(e.title)} · ${formatDate(e.date)}</option>`).join("");
    const month=today().slice(0,7);
    document.querySelector("#report-total").textContent=reports.length;
    document.querySelector("#report-covered").textContent=new Set(reports.map(r=>r.eventId)).size;
    document.querySelector("#report-month").textContent=reports.filter(r=>String(r.updatedAt||"").startsWith(month)).length;
    tbody.innerHTML=reports.length?reports.map(r=>`<tr><td>${escapeHtml(r.eventTitle)}<span class="cell-subtitle">${formatDate(r.date)}</span></td><td>${categoryBadge(r.eventType)}</td><td>${escapeHtml(r.objectives)}</td><td>${escapeHtml(r.summary)}</td><td><div class="table-actions"><button class="table-action" data-view-report="${r.id}">View</button><button class="table-action" data-edit-report="${r.id}">Edit</button><button class="table-action" data-print-report="${r.id}">Print</button><button class="table-action delete" data-delete-report="${r.id}">Delete</button></div></td></tr>`).join(""):'<tr><td class="empty-state" colspan="5">No reports found. Choose an event below to create a report.</td></tr>';
    document.querySelector("#report-count").textContent=`${reports.length} ${reports.length===1?"report":"reports"}`;
  }
  function resetForm() {
    form.reset(); editingId=null;
    document.querySelector("#report-form-heading").textContent="Log an activity report";
    document.querySelector("#report-submit").innerHTML='Save report <span aria-hidden="true">→</span>';
    document.querySelector("#cancel-report-edit").hidden=true;
    document.querySelector("#generate-draft").disabled=true;
  }
  function showReport(r) {
    document.querySelector("#report-dialog-title").textContent=r.eventTitle||"Activity report";
    document.querySelector("#report-dialog-content").innerHTML=`<dl class="detail-list"><dt>Type</dt><dd>${escapeHtml(r.eventType)}</dd><dt>Objectives</dt><dd>${escapeHtml(r.objectives)}</dd><dt>Summary</dt><dd>${escapeHtml(r.summary)}</dd><dt>Outcomes</dt><dd>${escapeHtml(r.outcomes)}</dd><dt>Feedback</dt><dd>${escapeHtml(r.feedback||"No feedback recorded")}</dd></dl>`;
    document.querySelector("#report-dialog").showModal();
  }
  function printReport(r) {
    document.querySelector("#print-report").innerHTML=`<h1>Activity Report</h1><h2>${escapeHtml(r.eventTitle)}</h2><p><strong>Type:</strong> ${escapeHtml(r.eventType)}</p><p><strong>Date:</strong> ${formatDate(r.date)}</p><h3>Objectives</h3><p>${escapeHtml(r.objectives)}</p><h3>Summary</h3><p>${escapeHtml(r.summary)}</p><h3>Outcomes</h3><p>${escapeHtml(r.outcomes)}</p><h3>Feedback</h3><p>${escapeHtml(r.feedback||"No feedback recorded")}</p>`;
    requestAnimationFrame(()=>print());
  }
  eventSelect.addEventListener("change",()=>{document.querySelector("#generate-draft").disabled=!eventSelect.value;});
  document.querySelector("#generate-draft").addEventListener("click",()=>{
    const e=events.find(x=>String(x.id)===eventSelect.value); if(!e)return;
    form.elements.objectives.value=`The ${e.department} department planned ${e.title} to build understanding and participation in ${e.type.toLowerCase()} activities.`;
    form.elements.summary.value=`${e.title} was scheduled for ${formatDate(e.date)} at ${e.time}, ${e.venue}. Coordinator: ${e.coordinator}. Expected participants: ${e.participants}. ${e.description||""}`;
    form.elements.outcomes.value=`Draft expected outcome: participants will gain practical knowledge related to ${e.title}. Replace this draft with actual results after the event.`;
    document.querySelector("#draft-message").textContent="Draft generated. Review and edit each field before saving.";
  });
  document.querySelector("#cancel-report-edit").addEventListener("click",resetForm);
  tbody.addEventListener("click",async ev=>{
    const v=ev.target.closest("[data-view-report]"), e=ev.target.closest("[data-edit-report]"), p=ev.target.closest("[data-print-report]"), d=ev.target.closest("[data-delete-report]");
    if(v){const r=reports.find(x=>String(x.id)===v.dataset.viewReport);if(r)showReport(r);}
    if(p){const r=reports.find(x=>String(x.id)===p.dataset.printReport);if(r)printReport(r);}
    if(e){
      const r=reports.find(x=>String(x.id)===e.dataset.editReport);if(!r)return;
      editingId=r.id; form.elements.eventId.value=r.eventId;
      ["objectives","summary","outcomes","feedback"].forEach(k=>form.elements[k].value=r[k]||"");
      document.querySelector("#report-form-heading").textContent="Edit activity report";
      document.querySelector("#report-submit").innerHTML='Update report <span aria-hidden="true">→</span>';
      document.querySelector("#cancel-report-edit").hidden=false;
      document.querySelector("#generate-draft").disabled=false;
      document.querySelector("#new-report").scrollIntoView({behavior:"smooth"});
    }
    if(d && confirm("Delete this activity report?")) {
      try{await api(`/api/reports/${d.dataset.deleteReport}`,{method:"DELETE"});await refresh();}
      catch(error){alert(error.message);}
    }
  });
  form.addEventListener("submit",async ev=>{
    ev.preventDefault();if(!form.reportValidity())return;
    const data=Object.fromEntries(new FormData(form).entries());
    try{
      await api(editingId?`/api/reports/${editingId}`:"/api/reports",{method:editingId?"PUT":"POST",body:JSON.stringify(data)});
      message.textContent=editingId?"Report updated successfully.":"Report saved successfully.";
      resetForm();await refresh();
    }catch(error){showError(message,error);}
  });
  try{await refresh();}catch(error){tbody.innerHTML=`<tr><td colspan="5" class="empty-state">${escapeHtml(error.message)}</td></tr>`;}
}

document.addEventListener("DOMContentLoaded",()=>{
  setupNavigation();
  const page=document.body.dataset.page;
  if(page==="dashboard")renderDashboard();
  if(page==="events")renderEvents();
  if(page==="add-event")setupEventForm();
  if(page==="reports")renderReports();
});
