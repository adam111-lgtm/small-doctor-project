
document.addEventListener('DOMContentLoaded', () => {
  const panic = document.getElementById('panicBtn');
  if (panic) {
    panic.addEventListener('click', () => {
      // عدل الرقم هنا لو عايز رقم آخر
      window.location.href = "tel:123";
    });
  }
});

(function(){
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const byId = (id) => document.getElementById(id);
  const storeKey = "reminders.v1";

  const Storage = {
    load() { try{ return JSON.parse(localStorage.getItem(storeKey) || "[]"); }catch{ return []; } },
    save(list){ localStorage.setItem(storeKey, JSON.stringify(list)); }
  };

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);

  const fmtDateTime = (d) => {
    const dt = new Date(d);
    const date = dt.toLocaleDateString("ar-EG", { weekday:"long", day:"numeric", month:"long" });
    const time = dt.toLocaleTimeString("ar-EG",{ hour:"2-digit", minute:"2-digit" });
    return `${date} • ${time}`;
  };

  const daysNames = ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
  const weeklyDaysEl = byId("weeklyDays");
  const selectedDays = new Set();
  function renderDays(){
    if(!weeklyDaysEl) return;
    weeklyDaysEl.innerHTML = "";
    for(let i=0;i<7;i++){
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip";
      chip.textContent = daysNames[i];
      chip.dataset.day = i;
      chip.onclick = () => {
        if(selectedDays.has(i)){ selectedDays.delete(i); chip.classList.remove("active"); }
        else { selectedDays.add(i); chip.classList.add("active"); }
      };
      weeklyDaysEl.appendChild(chip);
    }
  }
  renderDays();

  let reminders = Storage.load();
  const timers = new Map();

  function parseTimeToDate(baseDate, timeStr){
    const [h, m] = (timeStr||"00:00").split(":").map(Number);
    const d = new Date(baseDate);
    d.setHours(h, m||0, 0, 0);
    return d;
  }

  function nextDaily(timeStr, startDate){
    const now = new Date();
    const base = startDate ? new Date(startDate) : now;
    let target = parseTimeToDate(now, timeStr);
    if(target < now) target.setDate(target.getDate()+1);
    if(startDate){
      const earliest = parseTimeToDate(base, timeStr);
      if(target < earliest) {
        target = earliest;
        if(target < now) target.setDate(target.getDate()+1);
      }
    }
    return target;
  }

  function nextWeekly(timeStr, days, startDate){
    const now = new Date();
    const base = startDate ? new Date(startDate) : now;
    for(let add=0; add<14; add++){
      const d = new Date(now);
      d.setDate(d.getDate()+add);
      if(!days.includes(d.getDay())) continue;
      const candidate = parseTimeToDate(d, timeStr);
      if(candidate < now) continue;
      if(startDate && candidate < parseTimeToDate(base, timeStr)) continue;
      return candidate;
    }
    const d = new Date(now);
    d.setDate(d.getDate()+7);
    return parseTimeToDate(d, timeStr);
  }

  function nextEveryXHours(timeStr, xHours, startDate){
    const now = new Date();
    const start = startDate ? parseTimeToDate(new Date(startDate), timeStr) : parseTimeToDate(now, timeStr);
    let t = new Date(start);
    while(t < now) t = new Date(t.getTime() + xHours * 60 * 60 * 1000);
    return t;
  }

  function computeNext(rem){
    const { repeat, time, startDate, days, xHours } = rem;
    if(repeat === "daily") return nextDaily(time, startDate);
    if(repeat === "weekly") return nextWeekly(time, days || [], startDate);
    if(repeat === "everyXh") return nextEveryXHours(time, Number(xHours||6), startDate);
    return null;
  }

  function requestPermission(){
    if(!("Notification" in window)) return alert("هذا المتصفح لا يدعم الإشعارات.");
    if(Notification.permission === "denied") return alert("تم رفض الإذن مسبقاً من إعدادات المتصفح.");
    Notification.requestPermission().then(p => {
      if(p === "granted") notify("تم تفعيل الإشعارات", "سأذكّرك في المواعيد المحددة ✅");
    });
  }
  const askPermBtn = byId("askPerm");
  if(askPermBtn) askPermBtn.onclick = requestPermission;

  function notify(title, body){
    if("Notification" in window && Notification.permission === "granted"){
      const n = new Notification(title, { body, icon: undefined });
      setTimeout(()=> n.close(), 10000);
    } else {
      try{ if(body) alert(title + "\n\n" + body); else alert(title); }catch(e){}
    }
  }

  function clearTimer(id){
    if(timers.has(id)){ clearTimeout(timers.get(id)); timers.delete(id); }
  }

  function schedule(rem){
    clearTimer(rem.id);
    if(rem.paused) return;
    const next = computeNext(rem);
    if(!next) return;
    rem.nextAt = next.getTime();
    Storage.save(reminders);
    const ms = next.getTime() - Date.now();
    const wait = Math.min(ms, 0x7fffffff);
    const to = setTimeout(() => {
      const title = rem.title + (rem.type === "med" && rem.dose ? ` — ${rem.dose}` : "");
      notify(title, `حان وقت التذكير • ${new Date().toLocaleTimeString("ar-EG",{ hour:'2-digit', minute:'2-digit' })}`);
      if(byId("soundOn") && byId("soundOn").checked){
        try{ byId("ding").play().catch(()=>{});}catch(e){}
      }
      rem.lastFiredAt = Date.now();
      const next2 = computeNext(rem);
      if(next2){
        rem.nextAt = next2.getTime();
        Storage.save(reminders);
        schedule(rem);
      }
      renderList();
    }, wait);
    timers.set(rem.id, to);
  }

  function upsertReminder(data){
    if(data.id){
      const i = reminders.findIndex(r => r.id === data.id);
      reminders[i] = { ...reminders[i], ...data };
    } else {
      data.id = uid(); data.createdAt = Date.now(); data.paused = false; data.lastFiredAt = null; data.nextAt = null;
      reminders.push(data);
    }
    Storage.save(reminders);
    schedule(reminders.find(r => r.id === data.id));
    renderList();
  }

  function deleteReminder(id){
    clearTimer(id);
    reminders = reminders.filter(r => r.id !== id);
    Storage.save(reminders);
    renderList();
  }

  function togglePause(id, value){
    const r = reminders.find(x => x.id === id);
    if(!r) return;
    r.paused = value ?? !r.paused;
    Storage.save(reminders);
    schedule(r);
    renderList();
  }

  function markDone(id){
    const r = reminders.find(x => x.id === id);
    if(!r) return;
    r.lastDoneAt = Date.now();
    notify("تمّ تسجيل الإنجاز ✅", r.title);
    renderList();
  }

  const exportBtn = byId("exportBtn");
  if(exportBtn) exportBtn.onclick = () => {
    const blob = new Blob([JSON.stringify(reminders, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "reminders-export.json";
    a.click();
  };

  const importBtn = byId("importBtn");
  if(importBtn) importBtn.onclick = () => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = "application/json";
    inp.onchange = () => {
      const file = inp.files[0]; if(!file) return;
      const fr = new FileReader();
      fr.onload = () => {
        try{
          const data = JSON.parse(fr.result);
          if(!Array.isArray(data)) throw new Error();
          const map = new Map(reminders.map(r => [r.id, r]));
          data.forEach(r => { if(!r.id) r.id = uid(); map.set(r.id, r); });
          reminders = Array.from(map.values());
          Storage.save(reminders);
          reminders.forEach(schedule);
          renderList();
        }catch{
          alert("ملف غير صالح");
        }
      };
      fr.readAsText(file);
    };
    inp.click();
  };

  function fillForm(rem){
    byId("remId").value = rem?.id || "";
    byId("title").value = rem?.title || "";
    byId("type").value = rem?.type || "med";
    byId("dose").value = rem?.dose || "";
    byId("time").value = rem?.time || "";
    byId("startDate").value = rem?.startDate || "";
    byId("repeat").value = rem?.repeat || "daily";
    byId("xHours").value = rem?.xHours || 6;
    byId("perDay").value = rem?.perDay || "";
    byId("notes").value = rem?.notes || "";
    selectedDays.clear();
    $$("#weeklyDays .chip").forEach(ch => ch.classList.remove("active"));
    if(rem?.days?.length){
      rem.days.forEach(d => {
        selectedDays.add(d);
        const btn = $(`#weeklyDays .chip[data-day="${d}"]`);
        if(btn) btn.classList.add("active");
      });
    }
    updateRepeatVisibility();
  }
  const resetFormBtn = byId("resetForm");
  if(resetFormBtn) resetFormBtn.onclick = () => fillForm(null);

  function updateRepeatVisibility(){
    const v = byId("repeat").value;
    if(weeklyDaysEl) weeklyDaysEl.hidden = v !== "weekly";
    const everyX = byId("everyX");
    if(everyX) everyX.hidden = v !== "everyXh";
  }
  const repeatSel = byId("repeat");
  if(repeatSel) repeatSel.addEventListener("change", updateRepeatVisibility);

  function renderList(){
    const list = byId("list");
    if(!list) return;
    list.innerHTML = "";
    if(!reminders.length){ byId("empty").hidden = false; return; }
    byId("empty").hidden = true;
    const sorted = reminders.slice().sort((a,b)=> (a.nextAt||Infinity) - (b.nextAt||Infinity));
    sorted.forEach(rem => {
      const item = document.createElement("div"); item.className = "item";
      const left = document.createElement("div"); const right = document.createElement("div"); right.className = "controls";

      const h3 = document.createElement("h3");
      h3.textContent = rem.title + (rem.type === "med" && rem.dose ? ` — ${rem.dose}` : "");
      left.appendChild(h3);

      const meta = document.createElement("div"); meta.className = "meta";
      const nextTxt = rem.nextAt ? `الموعد التالي: ${fmtDateTime(rem.nextAt)}` : "— لم يحدد";
      meta.textContent = nextTxt; left.appendChild(meta);

      const badges = document.createElement("div"); badges.className = "badges";
      badges.innerHTML = `
        <span class="badge">${ rem.repeat === "daily" ? "يومي" : rem.repeat === "weekly" ? "أسبوعي" : `كل ${rem.xHours} س` }</span>
        ${ rem.type === "med" ? '<span class="badge">دواء</span>' : '<span class="badge">عادة</span>' }
        ${ rem.paused ? '<span class="badge" style="background:#3a1a1a;border-color:#7f1d1d">مُوقّف</span>' : '' }
        ${ rem.lastDoneAt ? '<span class="badge">آخر تحديد: ' + new Date(rem.lastDoneAt).toLocaleTimeString("ar-EG",{hour:'2-digit', minute:'2-digit'}) + '</span>' : '' }
      `;
      left.appendChild(badges);

      const pauseLbl = document.createElement("label"); pauseLbl.className = "row"; pauseLbl.style.gap = "6px";
      const toggle = document.createElement("input"); toggle.type = "checkbox"; toggle.className = "toggle"; toggle.checked = !rem.paused;
      toggle.onchange = () => togglePause(rem.id, !rem.paused);
      pauseLbl.appendChild(toggle); pauseLbl.appendChild(document.createTextNode("مفعّل")); right.appendChild(pauseLbl);

      const btnDone = document.createElement("button"); btnDone.className = "btn btn-ok"; btnDone.textContent = "تمّ"; btnDone.onclick = () => markDone(rem.id); right.appendChild(btnDone);

      const btnEdit = document.createElement("button"); btnEdit.className = "btn"; btnEdit.textContent = "تعديل"; btnEdit.onclick = () => fillForm(rem); right.appendChild(btnEdit);

      const btnDel = document.createElement("button"); btnDel.className = "btn btn-danger"; btnDel.textContent = "حذف";
      btnDel.onclick = () => { if(confirm("هل تريد حذف هذا التذكير؟")) deleteReminder(rem.id); };
      right.appendChild(btnDel);

      item.appendChild(left); item.appendChild(right); list.appendChild(item);
    });
  }

  const form = byId("reminderForm");
  if(form) form.addEventListener("submit", (e) => {
    e.preventDefault();
    const id = byId("remId").value || undefined;
    const data = {
      id,
      title: byId("title").value.trim(),
      type: byId("type").value,
      dose: byId("dose").value.trim(),
      time: byId("time").value,
      startDate: byId("startDate").value || null,
      repeat: byId("repeat").value,
      days: Array.from(selectedDays.values()).map(Number),
      xHours: Number(byId("xHours").value || 6),
      perDay: byId("perDay").value ? Number(byId("perDay").value) : null,
      notes: byId("notes").value.trim()
    };
    if(!data.title) return alert("الرجاء كتابة العنوان.");
    if(!data.time) return alert("اختر وقت التذكير.");
    if(data.repeat === "weekly" && (!data.days || !data.days.length)) return alert("اختر يومًا واحدًا على الأقل للأسبوعي.");
    if(data.repeat === "everyXh" && (!data.xHours || data.xHours < 1)) return alert("أدخل عدد الساعات (>=1).");
    upsertReminder(data);
    fillForm(null);
  });

  function boot(){
    updateRepeatVisibility();
    reminders.forEach(r => schedule(r));
    renderList();
  }
  boot();
})();

(function(){
  const questionEl = document.getElementById("question");
  const optionsEl = document.getElementById("options");
  const feedback = document.getElementById("feedback");
  const nextBtn = document.getElementById("nextBtn");

  let current = 0;
  let score = 0;

  const quizData = [
    {q:"كم لتر ماء يُفضل شربهم يوميًا للحفاظ على الصحة؟", choices:["1 لتر","2 لتر","5 لتر"], answer:"2 لتر"},
    {q:"ما هو المعدل الطبيعي لضغط الدم؟", choices:["120/80","160/100","90/60"], answer:"120/80"},
    {q:"كم عدد ساعات النوم الموصى بها للبالغين؟", choices:["4 ساعات","7-8 ساعات","10 ساعات"], answer:"7-8 ساعات"},
    {q:"أي نوع من الدهون صحي أكثر؟", choices:["دهون مشبعة","دهون غير مشبعة","دهون صناعية (ترانس)"], answer:"دهون غير مشبعة"},
    {q:"ما هو الفيتامين الأساسي من الشمس؟", choices:["فيتامين C","فيتامين D","فيتامين B12"], answer:"فيتامين D"},
    {q:"كم عدد الخطوات الموصى بها يوميًا للحفاظ على النشاط؟", choices:["2000 خطوة","5000 خطوة","10000 خطوة"], answer:"10000 خطوة"},
    {q:"أي الأطعمة غني بالألياف؟", choices:["الخضروات","الحلويات","اللحوم"], answer:"الخضروات"},
    {q:"ما هو أكبر عضو في جسم الإنسان؟", choices:["القلب","الكبد","الجلد"], answer:"الجلد"},
    {q:"أي تمرين مفيد لصحة القلب؟", choices:["اليوغا","المشي السريع","رفع الأثقال فقط"], answer:"المشي السريع"},
    {q:"مستوى السكر الطبيعي في الدم (صائم)؟", choices:["70-100 mg/dl","200 mg/dl","50 mg/dl"], answer:"70-100 mg/dl"},
    {q:"أيها أفضل لتقليل التوتر؟", choices:["التنفس العميق","الأكل الزائد","السهر"], answer:"التنفس العميق"},
    {q:"كم عدد وجبات الفاكهة الموصى بها يوميًا؟", choices:["1","2-3","6"], answer:"2-3"},
    {q:"الإفراط في الملح يؤدي إلى؟", choices:["ضغط دم مرتفع","فقدان الوزن","تحسين النوم"], answer:"ضغط دم مرتفع"},
    {q:"أين يُخزن الأنسولين في الجسم؟", choices:["البنكرياس","الكبد","الكلى"], answer:"البنكرياس"},
    {q:"ما أفضل وقت لممارسة الرياضة؟", choices:["بعد الأكل مباشرة","عندما يناسب وقتك","قبل النوم مباشرة"], answer:"عندما يناسب وقتك"},
    {q:"ما الفائدة الأساسية لشرب الماء؟", choices:["ترطيب الجسم","زيادة الوزن","رفع الضغط"], answer:"ترطيب الجسم"},
    {q:"ما نوع الغذاء الذي يقوي المناعة؟", choices:["الخضروات والفواكه","المقليات","المشروبات الغازية"], answer:"الخضروات والفواكه"},
    {q:"الإقلاع عن التدخين يقلل خطر؟", choices:["السرطان وأمراض القلب","زيادة الوزن","الزكام فقط"], answer:"السرطان وأمراض القلب"},
    {q:"كم نسبة الجسم من الماء تقريبًا؟", choices:["30%","60%","90%"], answer:"60%"},
    {q:"ما هي أداة الإسعاف الأولية لوقف نزيف؟", choices:["قطن/شاش نظيف","ماء فقط","أي شيء معدني"], answer:"قطن/شاش نظيف"}
  ];

  function showQuestion(){
    const q = quizData[current];
    if(!q) return;
    questionEl.textContent = `س ${current+1}: ${q.q}`;
    optionsEl.innerHTML = "";
    feedback.textContent = "";
    nextBtn.hidden = true;

    q.choices.forEach(choice => {
      const btn = document.createElement("button");
      btn.textContent = choice;
      btn.className = "optBtn";
      btn.onclick = () => checkAnswer(choice);
      optionsEl.appendChild(btn);
    });
  }

  function checkAnswer(selected){
    const q = quizData[current];
    if(selected === q.answer){
      feedback.textContent = "✔️ أحسنت! الإجابة صحيحة.";
      feedback.className = "ok";
      score++;
    } else {
      feedback.textContent = "❌ الإجابة خاطئة. الصحيحة: " + q.answer;
      feedback.className = "wrong";
    }
    nextBtn.hidden = false;
  }

  nextBtn.addEventListener("click", () => {
    current++;
    if(current < quizData.length) showQuestion();
    else {
      questionEl.textContent = "🎉 انتهى الاختبار!";
      optionsEl.innerHTML = "";
      feedback.textContent = `نتيجتك: ${score} من ${quizData.length} سؤال.`;
      nextBtn.hidden = true;
    }
  });


  showQuestion();
})();


(function(){
  const stage = document.getElementById("stage");
  const startBtn = document.getElementById("startBtn");
  const resetBtn = document.getElementById("resetBtn");
  const bestEl = document.getElementById("best");
  const avgEl = document.getElementById("avg");
  const countEl = document.getElementById("count");
  const historyEl = document.getElementById("history");

  let waitingTimer = null;
  let goTime = 0;
  let state = "idle"; 
  const LS_KEY = "reaction.times.v1";
  let times = (function(){ try{ const s = localStorage.getItem(LS_KEY); return s ? JSON.parse(s) : []; }catch{return [];} })();

  function rndDelay(min=1200, max=3000){ return Math.floor(Math.random() * (max-min)) + min; }

  function setStage(newState, text){
    stage.classList.remove('idle','wait','go');
    if(newState === 'idle'){ stage.classList.add('idle'); stage.textContent = text || 'اضغط ابدأ للبدء'; }
    if(newState === 'waiting'){ stage.classList.add('wait'); stage.textContent = text || 'تحضير… انتظر اللون الأخضر'; }
    if(newState === 'go'){ stage.classList.add('go'); stage.textContent = text || 'اضغط الآن!'; }
    state = newState;
  }

  function recordTime(ms){
    times.push(ms);
    saveTimes();
    renderStats();
  }

  function saveTimes(){ localStorage.setItem(LS_KEY, JSON.stringify(times)); }
  function resetAll(){ times = []; saveTimes(); renderStats(); renderHistory(); setStage('idle'); clearPending(); }

  function clearPending(){
    if(waitingTimer){ clearTimeout(waitingTimer); waitingTimer = null; }
    goTime = 0;
  }

  function renderStats(){
    if(times.length === 0){
      bestEl.textContent = '—'; avgEl.textContent = '—'; countEl.textContent = '0';
      historyEl.innerHTML = '<div class="muted">لا توجد نتائج بعد — ابدأ الاختبار.</div>';
      return;
    }
    const best = Math.min(...times);
    const avg = Math.round(times.reduce((a,b)=>a+b,0)/times.length);
    bestEl.textContent = best;
    avgEl.textContent = avg;
    countEl.textContent = times.length;
    renderHistory();
  }
  function renderHistory(){
    if(times.length === 0){ historyEl.innerHTML = '<div class="muted">لا توجد نتائج بعد — ابدأ الاختبار.</div>'; return; }
    historyEl.innerHTML = times.slice().reverse().map(t=>`<div>🔸 ${t} ملّي ثانية</div>`).join('');
  }

  function beginTest(){
    clearPending();
    setStage('waiting');
    waitingTimer = setTimeout(()=>{
      setStage('go');
      goTime = performance.now();
      try{ navigator.vibrate && navigator.vibrate(50); }catch(e){}
    }, rndDelay(1200,3000));
  }

  function respond(){
    if(state === 'waiting'){
      clearPending();
      setStage('idle', '🔴 ضغطت مبكّر! حاول مرة أخرى.');
      try{ navigator.vibrate && navigator.vibrate([60,40,60]); }catch(e){}
      return;
    }
    if(state === 'go'){
      const end = performance.now();
      const ms = Math.round(end - goTime);
      recordTime(ms);
      setStage('idle', `✅ زمن رد فعلك: ${ms} ملّي ثانية`);
      return;
    }
    if(state === 'idle'){
      beginTest();
    }
  }

  if(startBtn) startBtn.addEventListener('click', beginTest);
  if(resetBtn) resetBtn.addEventListener('click', ()=>{ if(confirm('هل متأكد أنك عايز تمسح كل النتائج؟')) resetAll(); });

  if(stage) stage.addEventListener('click', respond);
  window.addEventListener('keydown', (e)=>{
    if(e.code === 'Space' || e.code === 'Enter'){ e.preventDefault(); respond(); }
    if(e.key && e.key.toLowerCase() === 'r'){ if(confirm('مسح النتائج؟')) resetAll(); }
  });

  renderStats();
  window.addEventListener('beforeunload', ()=> saveTimes());
})();
