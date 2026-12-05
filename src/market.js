
/* ================= Prediction market (play money) ================= */
const MK_B = 200, MK_START = 1000, MK_MAX_TRADES = 1500, MK_KEY = "poly-padthai-drama-v2", MK_OPEN = Date.UTC(2026,11,5,0,0,0);
const MARKETS = [
  {id:"dr-apology",  cat:"Outcomes",   close:"30 days after airing", tags:["Apology","Statement"], q:"Will either side of the month's most-discussed โหนกระแส drama issue a public statement or apology within 30 days of the episode?", p0:.55},
  {id:"dr-settle",   cat:"Outcomes",   close:"30 days after airing", tags:["Reconcile"], q:"Will both sides of that drama publicly say it is settled or that they have reconciled within 30 days?", p0:.2},
  {id:"dr-respond",  cat:"Outcomes",   close:"7 days after airing",  tags:["Response"], q:"Will the other side publicly respond (on air, social media or a press statement) within 7 days?", p0:.6},
  {id:"dr-third",    cat:"Outcomes",   close:"14 days after airing", tags:["Public figures"], q:"Will a third public figure publicly comment on that drama within 14 days?", p0:.6},
  {id:"dr-legal",    cat:"Escalation", close:"14 days after airing", tags:["Police report","Lawsuit"], q:"Will either side announce a police report or lawsuit over that drama within 14 days?", p0:.3},
  {id:"dr-follow",   cat:"Escalation", close:"14 days after airing", tags:["Follow-up"], q:"Will the show air a follow-up episode on the same drama within 14 days?", p0:.5},
  {id:"dr-news",     cat:"Escalation", close:"14 days after airing", tags:["Media coverage"], q:"Will that drama still be in the headlines of major Thai news sites 14 days after the episode?", p0:.45},
  {id:"dr-x",        cat:"Buzz",       close:"Day after airing",     tags:["X","Trending"], q:"Will that drama trend #1 in Thailand on X the day after the episode airs?", p0:.4},
  {id:"dr-yt",       cat:"Buzz",       close:"7 days after airing",  tags:["YouTube"], q:"Will the episode's main clip on that drama pass 1 million YouTube views within 7 days?", p0:.5},
  {id:"dr-new",      cat:"Buzz",       close:"End of month",         tags:["New drama"], q:"Will a new, different drama go bigger on social media than that one before the month ends?", p0:.35}
];
const MKBYID = {}; MARKETS.forEach(m => MKBYID[m.id] = m);
const MK = {mode:"local", uid:"you", db:null, canWrite:true, canAdmin:false, docs:{}, res:{}, st:{}, users:{}, busy:false, note:"", warn:false};
const mkUI = {sel:MARKETS[0].id, cat:"All", q:"", range:"ALL", side:"y", kind:"buy", amount:50, pct:100, err:""};
const MK_RANGES = {"1H":36e5,"6H":216e5,"1D":864e5,"1W":6048e5,"1M":2592e6,"ALL":0};
const C_YES = "#3B5BF6", C_NO = "#F2873B";

function mkq0(m){ return {y: MK_B*Math.log(m.p0/(1-m.p0)), n:0}; }
function mkC(qy,qn){ const m=Math.max(qy,qn); return m + MK_B*Math.log(Math.exp((qy-m)/MK_B)+Math.exp((qn-m)/MK_B)); }
function mkPy(qy,qn){ return 1/(1+Math.exp((qn-qy)/MK_B)); }
const mk2 = x => Math.round(x*10000)/10000;
const coin = x => { const r = Math.round(x*100)/100; return (Math.abs(r)>=1000 ? Math.round(r).toLocaleString("en-US") : r.toFixed(2)) + " baht"; };
const cents = p => Math.round(p*100) + " satang";
const pctS = p => (p>0.995?">99":p<0.005?"<1":Math.round(p*100)) + "%";

function mkValid(t){
  return t && typeof t==="object" && MKBYID[t.m] && (t.s==="y"||t.s==="n") && Number.isFinite(t.d) && Number.isFinite(t.c) && Number.isFinite(t.t) && Math.abs(t.d)<1e5 && Math.abs(t.c)<1e5;
}
/* value of a position = what you would receive selling every share now (no instant paper profit) */
function mkLiquid(id, y, n){
  const s = MK.st[id]; y = Math.max(0,y); n = Math.max(0,n);
  return mkC(s.qy,s.qn) - mkC(s.qy-y, s.qn-n);
}
function mkAccount(uid){
  const tr = MK.docs[uid] || []; let cash = MK_START, worth;
  const pos = {};
  for(const t of tr){ cash -= t.c; const p = pos[t.m] || (pos[t.m]={y:0,n:0}); p[t.s] += t.d; }
  worth = cash; let open = 0;
  for(const m of MARKETS){
    const p = pos[m.id]; if(!p) continue; const r = MK.res[m.id];
    if(r){ cash += p[r]; worth += p[r]; }
    else { const v = mkLiquid(m.id, p.y, p.n); worth += v; open += v; }
  }
  return {cash, worth, open, pos, trades: tr.length};
}
function mkRecompute(){
  const all = [];
  for(const uid in MK.docs) for(const t of MK.docs[uid]) all.push(t);
  all.sort((a,b) => a.t-b.t);
  MK.st = {};
  MARKETS.forEach(m => { const q = mkq0(m); MK.st[m.id] = {qy:q.y, qn:q.n, hist:[m.p0], ser:[{t:MK_OPEN,p:m.p0}], vol:0, n:0}; });
  for(const t of all){
    const s = MK.st[t.m]; if(t.s==="y") s.qy += t.d; else s.qn += t.d;
    s.vol += Math.abs(t.c); s.n++;
    const p = mkPy(s.qy,s.qn); s.hist.push(p); s.ser.push({t:Math.max(t.t,MK_OPEN),p});
  }
  MK.users = {};
  for(const uid in MK.docs) MK.users[uid] = mkAccount(uid);
  if(!MK.users[MK.uid]) MK.users[MK.uid] = mkAccount(MK.uid);
}
function mkQuote(m, side, kind, amount){
  const s = MK.st[m.id], acc = MK.users[MK.uid];
  const C0 = mkC(s.qy,s.qn);
  if(kind==="buy"){
    const X = amount; if(!(X>0)) return null;
    const qo = side==="y"?s.qn:s.qy, qs = side==="y"?s.qy:s.qn;
    const a = Math.exp((qo-C0)/MK_B);
    const d = MK_B*Math.log(Math.exp(X/MK_B)-a) + C0 - qs;
    const qy2 = s.qy + (side==="y"?d:0), qn2 = s.qn + (side==="n"?d:0);
    return {d:mk2(d), c:mk2(X), avg:X/d, after:mkPy(qy2,qn2)};
  }
  const hold = acc.pos[m.id] ? acc.pos[m.id][side] : 0;
  const D = Math.min(amount, hold); if(!(D>0)) return null;
  const qy2 = s.qy - (side==="y"?D:0), qn2 = s.qn - (side==="n"?D:0);
  const proceeds = C0 - mkC(qy2,qn2);
  return {d:-mk2(D), c:-mk2(proceeds), avg:proceeds/D, after:mkPy(qy2,qn2)};
}

/* ---- persistence ---- */
function mkLoadLocal(){
  try{ const raw = localStorage.getItem(MK_KEY); if(raw){ const x = JSON.parse(raw); if(Array.isArray(x)) return x.filter(mkValid); } }catch(e){}
  return [];
}
function mkSaveLocal(tr){ try{ localStorage.setItem(MK_KEY, JSON.stringify(tr)); }catch(e){} }
async function mkPersist(trade){
  const mine = (MK.docs[MK.uid] || []).concat([trade]);
  if(mine.length > MK_MAX_TRADES) throw {code:"limit"};
  if(MK.mode==="shared") await MK.db.doc("trades/"+MK.uid).set({trades: mine});
  else mkSaveLocal(mine);
  MK.docs[MK.uid] = mine; mkRecompute(); mkRender();
}
async function mkTrade(m, side, kind, amount){
  if(MK.busy) return; mkUI.err = "";
  const q = mkQuote(m, side, kind, amount);
  const acc = MK.users[MK.uid];
  if(!q){ mkUI.err = kind==="buy" ? "Enter an amount." : "You have no shares to sell."; return mkRender(); }
  if(kind==="buy" && q.c > acc.cash + 1e-6){ mkUI.err = "Not enough play money."; return mkRender(); }
  if(kind==="buy" && q.c < 1){ mkUI.err = "Minimum trade is 1 baht."; return mkRender(); }
  MK.busy = true; mkRender();
  try{ await mkPersist({m:m.id, s:side, d:q.d, c:q.c, t:Date.now()}); mkUI.err = ""; }
  catch(e){
    mkUI.err = e && e.code==="limit" ? "Trade limit reached for this account." : e && e.code==="quota_exceeded" ? "The market database is full." : "Couldn't save that trade. Please try again.";
  }
  MK.busy = false; mkRender();
}
async function mkResolve(m, outcome){
  if(!MK.db || !MK.canAdmin) return;
  try{ if(outcome) await MK.db.doc("resolutions/"+m.id).set({outcome}); else await MK.db.doc("resolutions/"+m.id).delete(); }
  catch(e){ mkUI.err = "Couldn't save the resolution."; mkRender(); }
}

/* ---- tiny DOM helpers ---- */
function el(tag, props, ...kids){
  const e = document.createElement(tag);
  for(const k in (props||{})){
    const v = props[k];
    if(k==="class") e.className = v;
    else if(k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if(v!==false && v!=null) e.setAttribute(k, v);
  }
  for(const c of kids.flat()){ if(c==null||c===false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}
function sv(tag, attrs){ const e = document.createElementNS(NS,tag); for(const k in attrs) e.setAttribute(k,attrs[k]); return e; }
function mkSpark(hist){
  const W=120, H=36, n=hist.length, y = p => (H-3-p*(H-6)).toFixed(1);
  const pts = n===1 ? `0,${y(hist[0])} ${W},${y(hist[0])}` : hist.map((p,i) => `${(i/(n-1)*W).toFixed(1)},${y(p)}`).join(" ");
  const s = sv("svg",{viewBox:`0 0 ${W} ${H}`,class:"sp","aria-hidden":"true"});
  s.append(sv("polyline",{points:pts,fill:"none",stroke:C_YES,"stroke-width":2,"stroke-linejoin":"round"})); return s;
}
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const pad2 = n => String(n).padStart(2,"0");
function fmtT(t, span){ const d = new Date(t); return span<=1.6*864e5 ? pad2(d.getHours())+":"+pad2(d.getMinutes()) : MON[d.getMonth()]+" "+d.getDate(); }
function fmtFull(t){ const d = new Date(t); return MON[d.getMonth()]+" "+d.getDate()+", "+pad2(d.getHours())+":"+pad2(d.getMinutes()); }
function valueAt(ser,t){ let v = ser[0].p; for(const s of ser){ if(s.t<=t) v = s.p; else break; } return v; }

/* ---- chart: step lines, dotted grid, % axis on the right ---- */
function mkChart(m){
  const s = MK.st[m.id], res = MK.res[m.id];
  const W=900, H=300, X0=0, X1=820, YT=14, YB=262, yOf = p => YT + (1-p)*(YB-YT);
  const t1 = Math.max(Date.now(), MK_OPEN+36e5);
  const t0 = mkUI.range==="ALL" ? MK_OPEN : t1 - MK_RANGES[mkUI.range];
  const xOf = t => X0 + (t-t0)/(t1-t0)*(X1-X0);
  const wrap = el("div",{class:"pm-chart"});
  const svg = sv("svg",{viewBox:`0 0 ${W} ${H}`,role:"img","aria-label":`Price history for: ${m.q}. Yes is now ${pctS(res?(res==="y"?1:0):mkPy(s.qy,s.qn))}.`});
  [0,.25,.5,.75,1].forEach(v => {
    svg.append(sv("line",{x1:X0,x2:X1,y1:yOf(v),y2:yOf(v),stroke:"#C9CED6","stroke-dasharray":"1 5","stroke-linecap":"round","stroke-width":1.4}));
    const tx = sv("text",{x:X1+16,y:yOf(v)+5}); tx.textContent = Math.round(v*100)+"%"; svg.append(tx);
  });
  for(let i=1;i<=5;i++){ const t = t0 + (t1-t0)*i/6; const tx = sv("text",{x:xOf(t),y:H-8,"text-anchor":"middle"}); tx.textContent = fmtT(t,t1-t0); svg.append(tx); }
  const pts = [{t:t0,p:valueAt(s.ser,t0)}].concat(s.ser.filter(q => q.t>t0 && q.t<=t1));
  const lastP = res ? (res==="y"?1:0) : pts[pts.length-1].p;
  pts.push({t:t1,p:lastP});
  const step = f => { let d = `M${xOf(pts[0].t).toFixed(1)} ${yOf(f(pts[0].p)).toFixed(1)}`; for(let i=1;i<pts.length;i++){ d += `H${xOf(pts[i].t).toFixed(1)}V${yOf(f(pts[i].p)).toFixed(1)}`; } return d; };
  svg.append(sv("path",{d:step(p=>1-p),fill:"none",stroke:C_NO,"stroke-width":2.2,"stroke-linejoin":"round"}));
  svg.append(sv("path",{d:step(p=>p),fill:"none",stroke:C_YES,"stroke-width":2.2,"stroke-linejoin":"round"}));
  svg.append(sv("circle",{cx:X1,cy:yOf(1-lastP),r:5.5,fill:C_NO}), sv("circle",{cx:X1,cy:yOf(lastP),r:5.5,fill:C_YES}));
  const cross = sv("line",{y1:YT,y2:YB,stroke:"#9AA1AC","stroke-width":1,visibility:"hidden"});
  const dY = sv("circle",{r:4.5,fill:C_YES,stroke:"#fff","stroke-width":2,visibility:"hidden"});
  const dN = sv("circle",{r:4.5,fill:C_NO,stroke:"#fff","stroke-width":2,visibility:"hidden"});
  const hit = sv("rect",{x:X0,y:0,width:X1-X0,height:YB+10,fill:"transparent"});
  svg.append(cross,dY,dN,hit);
  const tt = el("div",{class:"pm-tt"});
  const hide = () => { cross.setAttribute("visibility","hidden"); dY.setAttribute("visibility","hidden"); dN.setAttribute("visibility","hidden"); tt.style.display="none"; };
  hit.addEventListener("pointermove", e => {
    const r = svg.getBoundingClientRect(), x = (e.clientX-r.left)/r.width*W;
    const t = t0 + Math.min(1,Math.max(0,(x-X0)/(X1-X0)))*(t1-t0);
    const p = res && t>=t1-1 ? lastP : valueAt(s.ser,t), cx = xOf(t);
    cross.setAttribute("x1",cx); cross.setAttribute("x2",cx); cross.setAttribute("visibility","visible");
    dY.setAttribute("cx",cx); dY.setAttribute("cy",yOf(p)); dY.setAttribute("visibility","visible");
    dN.setAttribute("cx",cx); dN.setAttribute("cy",yOf(1-p)); dN.setAttribute("visibility","visible");
    tt.textContent = ""; tt.append(fmtFull(t)+" · ", el("b",{style:"color:"+C_YES},"Yes "+pctS(p)), "  ", el("b",{style:"color:#B9560F"},"No "+pctS(1-p)));
    tt.style.display = "block"; tt.style.left = Math.min(88,Math.max(12,cx/W*100))+"%";
  });
  hit.addEventListener("pointerleave", hide);
  wrap.append(svg, tt, el("div",{class:"pm-wm"},"Play-money traders · not real odds"));
  return wrap;
}

/* ---- render ---- */
function mkVisible(){
  const q = mkUI.q.trim().toLowerCase();
  let list = MARKETS.filter(m => (mkUI.cat==="All"||mkUI.cat==="Trending"||m.cat===mkUI.cat) &&
    (!q || m.q.toLowerCase().includes(q) || m.tags.some(t => t.toLowerCase().includes(q)) || m.cat.toLowerCase().includes(q)));
  if(mkUI.cat==="Trending") list = list.slice().sort((a,b) => MK.st[b.id].vol - MK.st[a.id].vol);
  return list;
}
function mkSelect(id, scroll){ mkUI.sel = id; mkUI.err = ""; mkRender(); if(scroll) $("mkMain").scrollIntoView({behavior:"smooth",block:"start"}); }
function mkRender(){
  const main = $("mkMain"); if(!main) return;
  const had = document.activeElement && document.activeElement.id==="mkAmt";
  const acc = MK.users[MK.uid] || mkAccount(MK.uid);
  const sum = $("mkSum"); sum.innerHTML = "";
  const pl = acc.worth - MK_START;
  [["Cash", coin(acc.cash), ""], ["Net worth", coin(acc.worth), ""], ["P/L", (pl>=-0.005?"+":"−")+coin(Math.abs(pl)), pl>0.005?"pos":pl<-0.005?"neg":""]]
    .forEach(([a,b,c]) => sum.append(el("div",null,el("small",null,a),el("b",{class:c},b))));
  const st = $("mkStatus"); st.className = "mk-status" + (MK.warn ? " warn" : ""); st.textContent = MK.note;
  const cats = $("mkCats"); cats.innerHTML = "";
  ["All","Trending","Outcomes","Escalation","Buzz"].forEach(c => cats.append(el("button",{type:"button","aria-pressed":String(mkUI.cat===c),onclick:()=>{mkUI.cat=c;mkRender()}},c)));
  const m = MKBYID[mkUI.sel] || MARKETS[0];
  mkRenderMain(m, main, acc);
  mkRenderTicket(m, $("mkTicket"), acc);
  // list
  const grid = $("mkGrid"); grid.innerHTML = "";
  const vis = mkVisible();
  if(!vis.length) grid.append(el("p",{class:"pm-empty"},"No markets match your search."));
  vis.forEach(x => grid.append(mkRow(x)));
  // board
  const bd = $("mkBoard"); bd.innerHTML = "";
  const rows = Object.keys(MK.users).filter(u => MK.users[u].trades>0).sort((a,b) => MK.users[b].worth - MK.users[a].worth).slice(0,5);
  if(!rows.length) bd.append(el("li",{class:"empty"},"No trades yet. Be the first."));
  rows.forEach(u => {
    const me = u===MK.uid;
    const label = me ? "You" : "Trader " + String(u).replace(/[^A-Za-z0-9]/g,"").slice(-4).toUpperCase();
    bd.append(el("li",{class:me?"me":""}, el("span",null,label), el("span",null,coin(MK.users[u].worth))));
  });
  if(had){ const i = $("mkAmt"); if(i){ i.focus(); try{ i.setSelectionRange(i.value.length,i.value.length) }catch(e){} } }
}
function mkRenderMain(m, root, acc){
  root.innerHTML = "";
  const s = MK.st[m.id], res = MK.res[m.id], p = mkPy(s.qy,s.qn), yes = res ? (res==="y"?1:0) : p;
  root.append(el("div",{class:"pm-head"},
    el("div",{class:"pm-icon","aria-hidden":"true"}, "TV"),
    el("div",null,
      el("div",{class:"pm-crumb"},"Controversy Thai Drama",el("i",null,"·"),m.cat),
      el("h3",{class:"pm-h1"},m.q),
      el("div",{class:"pm-provs"}, m.tags.map(t => el("span",null,t))))));
  root.append(el("div",{class:"pm-pills"},
    el("span",{class:"pm-pill g"}, res ? "Past" : "Open"),
    el("span",{class:"pm-pill d"}, res ? "Resolved: "+(res==="y"?"Yes":"No") : "Resolves: "+m.close)));
  root.append(el("div",{class:"pm-legend"},
    el("span",null,el("i",{style:"background:"+C_YES}),"Yes ",el("b",null,pctS(yes))),
    el("span",null,el("i",{style:"background:"+C_NO}),"No ",el("b",null,pctS(1-yes)))));
  root.append(mkChart(m));
  const rng = el("div",{class:"pm-range",role:"group","aria-label":"Chart time range"});
  Object.keys(MK_RANGES).forEach(r => rng.append(el("button",{type:"button","aria-pressed":String(mkUI.range===r),onclick:()=>{mkUI.range=r;mkRender()}},r)));
  root.append(el("div",{class:"pm-foot"},
    el("div",{class:"meta"},
      el("span",null,svgIcon("trophy"),el("b",null,coin(s.vol)+" Vol.")),
      el("span",null,svgIcon("clock"),"Window: "+m.close)),
    rng));
  const disabled = !!res || !MK.canWrite || MK.busy;
  const out = el("div",{class:"pm-out"}, el("div",null,el("h4",null,"Yes or No"),el("small",null,s.n+" trade"+(s.n===1?"":"s")+" · "+coin(s.vol)+" Vol.")));
  if(res){
    out.append(el("div",{class:"pm-result"}, res==="y"?"Yes":"No", el("i",{class:res==="y"?"ok":"no","aria-hidden":"true"}, res==="y"?"✓":"✕")));
  } else {
    out.append(el("div",{class:"acts"},
      el("span",{class:"pct"},pctS(p)),
      el("button",{type:"button",class:"pm-buy y",disabled:disabled?"":null,"aria-pressed":String(mkUI.side==="y"),onclick:()=>{mkUI.side="y";mkUI.kind="buy";mkUI.err="";mkRender();focusTrade()}},"Yes "+cents(p)),
      el("button",{type:"button",class:"pm-buy n",disabled:disabled?"":null,"aria-pressed":String(mkUI.side==="n"),onclick:()=>{mkUI.side="n";mkUI.kind="buy";mkUI.err="";mkRender();focusTrade()}},"No "+cents(1-p))));
  }
  root.append(out);
  if(MK.canAdmin){
    root.append(el("div",{class:"mk-admin"},"Editor:",
      el("button",{type:"button",onclick:()=>mkResolve(m,"y")},"Resolve YES"),
      el("button",{type:"button",onclick:()=>mkResolve(m,"n")},"Resolve NO"),
      res ? el("button",{type:"button",onclick:()=>mkResolve(m,null)},"Reopen") : null));
  }
}
function focusTrade(){ if(window.matchMedia("(max-width:1060px)").matches){ const t=$("mkTicket"); if(t) t.scrollIntoView({behavior:"smooth",block:"center"}); } }
function svgIcon(kind){
  const s = sv("svg",{width:22,height:22,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":1.8,"stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true"});
  if(kind==="trophy"){ s.append(sv("path",{d:"M8 4h8v5a4 4 0 0 1-8 0Z"}),sv("path",{d:"M8 6H4v1a3 3 0 0 0 4 3M16 6h4v1a3 3 0 0 1-4 3M12 13v4M8 20h8M10 17h4"})); }
  else { s.append(sv("circle",{cx:12,cy:12,r:8}),sv("path",{d:"M12 7v5l3 2"})); }
  return s;
}
function mkRow(m){
  const s = MK.st[m.id], res = MK.res[m.id], p = mkPy(s.qy,s.qn);
  const row = el("div",{class:"pm-row"+(m.id===mkUI.sel?" cur":"")});
  row.append(el("div",null,
    el("button",{type:"button",class:"q",onclick:()=>mkSelect(m.id,true)},m.q),
    el("span",{class:"sub"},m.cat+" · "+m.tags.join(", ")+" · "+coin(s.vol)+" Vol.")));
  row.append(mkSpark(s.hist));
  row.append(el("div",{class:"pct"}, res ? (res==="y"?"Yes ✓":"No ✕") : pctS(p)));
  const dis = !!res || !MK.canWrite || MK.busy;
  row.append(el("div",{class:"acts"},
    el("button",{type:"button",class:"pm-buy y",disabled:dis?"":null,onclick:()=>{mkUI.sel=m.id;mkUI.side="y";mkUI.kind="buy";mkUI.err="";mkRender();$("mkMain").scrollIntoView({behavior:"smooth",block:"start"})}},"Yes "+cents(p)),
    el("button",{type:"button",class:"pm-buy n",disabled:dis?"":null,onclick:()=>{mkUI.sel=m.id;mkUI.side="n";mkUI.kind="buy";mkUI.err="";mkRender();$("mkMain").scrollIntoView({behavior:"smooth",block:"start"})}},"No "+cents(1-p))));
  return row;
}
function mkRenderTicket(m, root, acc){
  root.innerHTML = "";
  const s = MK.st[m.id], res = MK.res[m.id], p = mkPy(s.qy,s.qn);
  const pos = acc.pos[m.id] || {y:0,n:0};
  const box = el("div",{class:"pm-card pm-trade"});
  box.append(el("p",{class:"tq"},m.q));
  if(res){
    box.append(el("p",{class:"mk-pos"},"This market has resolved ",el("b",null,res==="y"?"Yes":"No"),". Each winning share paid 1 baht."));
    if(pos.y>0.0001||pos.n>0.0001) box.append(el("p",{class:"mk-pos"},"Your shares: ",el("b",null,pos.y.toFixed(1)+" Yes"),", ",el("b",null,pos.n.toFixed(1)+" No")));
    root.append(box); return;
  }
  const side = mkUI.side, kind = mkUI.kind, sideName = side==="y"?"Yes":"No";
  box.append(el("div",{class:"pm-tabs",role:"group","aria-label":"Buy or sell"},
    el("button",{type:"button","aria-pressed":String(kind==="buy"),onclick:()=>{mkUI.kind="buy";mkUI.err="";mkRender()}},"Buy"),
    el("button",{type:"button","aria-pressed":String(kind==="sell"),onclick:()=>{mkUI.kind="sell";mkUI.err="";mkRender()}},"Sell")));
  box.append(el("div",{class:"pm-sides",role:"group","aria-label":"Choose outcome"},
    el("button",{type:"button",class:"y","aria-pressed":String(side==="y"),onclick:()=>{mkUI.side="y";mkUI.err="";mkRender()}},"Yes "+cents(p)),
    el("button",{type:"button",class:"n","aria-pressed":String(side==="n"),onclick:()=>{mkUI.side="n";mkUI.err="";mkRender()}},"No "+cents(1-p))));
  let q;
  if(kind==="buy"){
    box.append(el("div",{class:"pm-amt"},el("label",{for:"mkAmt"},"Amount (baht)"),
      el("input",{id:"mkAmt",type:"number",inputmode:"decimal",min:"1",step:"1",value:String(mkUI.amount),oninput:e=>{mkUI.amount=parseFloat(e.target.value)||0;mkUI.err="";mkUpdateQuote(m)}})));
    const quick = el("div",{class:"pm-quick"});
    [10,50,100].forEach(v => quick.append(el("button",{type:"button",onclick:()=>{mkUI.amount=v;mkRender()}},"+"+v)));
    quick.append(el("button",{type:"button",onclick:()=>{mkUI.amount=Math.floor(acc.cash);mkRender()}},"Max"));
    box.append(quick);
    q = mkQuote(m, side, "buy", Math.min(mkUI.amount, 1e6));
  } else {
    const hold = pos[side];
    const quick = el("div",{class:"pm-quick",role:"group","aria-label":"Share of position to sell"});
    [25,50,100].forEach(v => quick.append(el("button",{type:"button","aria-pressed":String(mkUI.pct===v),onclick:()=>{mkUI.pct=v;mkRender()}},v+"%")));
    box.append(el("p",{class:"tq"},"Sell part of your "+sideName+" position ("+hold.toFixed(2)+" shares)."), quick);
    q = hold>0.0001 ? mkQuote(m, side, "sell", hold*mkUI.pct/100) : null;
    if(!q) box.append(el("p",{class:"mk-pos"},"You don't hold any "+sideName+" shares in this market."));
  }
  const qb = el("div",{class:"pm-quote",id:"mkQuote"}); mkFillQuote(qb, q, kind, side); box.append(qb);
  const can = !!q && !MK.busy && MK.canWrite;
  box.append(el("button",{type:"button",class:"pm-go "+side,disabled:can?null:"",onclick:()=>{
    if(kind==="buy") mkTrade(m, side, "buy", mkUI.amount);
    else mkTrade(m, side, "sell", pos[side]*mkUI.pct/100);
  }}, MK.busy ? "Saving…" : (kind==="buy" ? "Buy "+sideName : "Sell "+sideName)));
  box.append(el("p",{class:"mk-err",role:"alert"},mkUI.err));
  if(pos.y>0.0001||pos.n>0.0001) box.append(el("p",{class:"mk-pos"},"Your position: ",el("b",null,pos.y.toFixed(1)+" Yes"),", ",el("b",null,pos.n.toFixed(1)+" No")," (sells for ",el("b",null,coin(mkLiquid(m.id,pos.y,pos.n))),")"));
  if(!MK.canWrite) box.append(el("p",{class:"mk-pos"},"View-only access: you can watch but not trade."));
  root.append(box);
}
function mkFillQuote(box, q, kind, side){
  box.innerHTML = "";
  if(!q){ box.append(el("div",null,el("span",null,"Quote"),el("b",null,"—"))); return; }
  const n = Math.abs(q.d);
  box.append(
    el("div",null,el("span",null,kind==="buy"?"Shares you get":"Shares you sell"),el("b",null,n.toFixed(2))),
    el("div",null,el("span",null,"Average price"),el("b",null,cents(q.avg))),
    el("div",null,el("span",null,kind==="buy"?"To win ("+(side==="y"?"Yes":"No")+")":"You receive"),el("b",null,kind==="buy"?coin(n):coin(-q.c))),
    el("div",null,el("span",null,"Yes chance after"),el("b",null,Math.round(q.after*100)+"%")));
}
function mkUpdateQuote(m){
  const box = $("mkQuote"); if(!box) return;
  mkFillQuote(box, mkQuote(m, mkUI.side, "buy", Math.min(mkUI.amount,1e6)), "buy", mkUI.side);
}
$("mkSearch").addEventListener("input", e => { mkUI.q = e.target.value; mkRender(); });

/* ---- init: shared database when available, else practice mode in this browser ---- */
async function mkInit(){
  mkRecompute(); mkRender();
  let db = null, user = null, uid = null;
  try{ if(window.claude && claude.use){ db = await claude.use("db"); user = await claude.use("user"); } }catch(e){}
  try{ uid = user && user.id ? await user.id() : null; }catch(e){}
  if(db && uid){
    MK.mode = "shared"; MK.db = db; MK.uid = String(uid);
    try{ const w = user.can ? await user.can("data.write") : null; MK.canWrite = w!==false; }catch(e){}
    try{ MK.canAdmin = !!(user.canEdit && await user.canEdit()); }catch(e){}
    MK.note = "Loading the shared market…"; MK.warn = false; mkRender();
    const timer = setTimeout(() => { MK.note = "The shared market can't be reached yet. Prices may be out of date."; MK.warn = true; mkRender(); }, 10000);
    const ready = () => { clearTimeout(timer); MK.note = MK.canWrite ? "Live shared market: everyone with the link trades the same prices." : "You can watch this market but not trade (view-only access)."; MK.warn = !MK.canWrite; };
    db.collection("trades").onSnapshot(snap => {
      const docs = {};
      snap.docs.forEach(d => { const x = d.data(); if(x && Array.isArray(x.trades)) docs[d.id] = x.trades.filter(mkValid); });
      MK.docs = docs; mkRecompute(); if(!snap.metadata.fromCache) ready(); mkRender();
    }, err => { clearTimeout(timer); MK.note = "The shared market stopped updating. Reload the page to reconnect."; MK.warn = true; mkRender(); });
    db.collection("resolutions").onSnapshot(snap => {
      const r = {}; snap.docs.forEach(d => { const x = d.data(); if(x && (x.outcome==="y"||x.outcome==="n") && MKBYID[d.id]) r[d.id] = x.outcome; });
      MK.res = r; mkRecompute(); mkRender();
    }, () => {});
  } else {
    MK.mode = "local"; MK.uid = "you"; MK.docs = {you: mkLoadLocal()};
    MK.note = "Practice mode: trades are saved only in this browser. Open the shared link while signed in to trade with others."; MK.warn = false;
    mkRecompute(); mkRender();
  }
}
mkInit();
