// CATTAIL | Phase 8C–8D: shared two-hour schedule and round announcements.
// Save as event-timer.js. Load as a module on Waters, Shell, Bae Watch,
// and as a host module on Event Control Center (data-cattail-timer-host).
// Only administrator writes are permitted, by the separate Firebase rules.
const CONFIG = {
    apiKey: "AIzaSyBsfVPK6wPIPY4EgS47JtBcXTREZmsULrA",
    authDomain: "cattail-events-by-7-of-summers.firebaseapp.com",
    databaseURL: "https://cattail-events-by-7-of-summers-default-rtdb.firebaseio.com",
    projectId: "cattail-events-by-7-of-summers",
    storageBucket: "cattail-events-by-7-of-summers.firebasestorage.app",
    messagingSenderId: "429798304094",
    appId: "1:429798304094:web:3b4774cf4eb99643bc87cf",
    measurementId: "G-0YBBVS0RGG"
};
const ADMIN = "P7fL7YRtZZccVfXiQRvzKtNfso23";
const PATH = "eventTimer/current";
const SDK = "https://www.gstatic.com/firebasejs/11.10.0/";
const ROUND_MS = 10 * 60 * 1000;
const TOTAL_MS = ROUND_MS * 12;
const ROUNDS = [
    "Roam Round", "Hurricane Round", "Large Group Round",
    "Small Group Round", "One-on-One Round", "Hurricane Round",
    "Roam Round", "Large Group Round", "Small Group Round",
    "One-on-One Round", "Hurricane Round", "Roam Round"
];
const isId = value => typeof value === "string" && /^[a-f0-9]{32}$/.test(value);
const whole = (n,min,max) => Number.isInteger(n) && n>=min && n<=max;
const clamp = n => Math.max(0,Math.min(TOTAL_MS,Math.floor(n)));
function valid(state) {
    if (state === null) return true;
    return !!state && typeof state === "object" && isId(state.eventId) &&
        whole(state.revision,1,1e12) && ["running","paused","ended"].includes(state.mode) &&
        whole(state.elapsedMs,0,TOTAL_MS) && whole(state.changedAt,0,Number.MAX_SAFE_INTEGER) &&
        (state.mode==="ended" || state.elapsedMs<TOTAL_MS);
}
function elapsedAt(state, now) {
    if (!state) return 0;
    return clamp(state.elapsedMs + (state.mode==="running" ? Math.max(0,now-state.changedAt):0));
}
function frame(state, now) {
    if (!state) return {status:"idle",round:0,elapsed:0,remaining:ROUND_MS,total:TOTAL_MS};
    const elapsed=elapsedAt(state,now);
    if(state.mode==="ended" || elapsed>=TOTAL_MS)
        return {status:"ended",round:0,elapsed,remaining:0,total:TOTAL_MS-elapsed};
    const round=Math.floor(elapsed/ROUND_MS)+1;
    return {status:state.mode,round,elapsed,remaining:round*ROUND_MS-elapsed,total:TOTAL_MS-elapsed};
}
function same(a,b) {
    return a===null && b===null || !!a && !!b && a.eventId===b.eventId && a.revision===b.revision;
}
function transition(state,action,now,timestamp,id) {
    const f=frame(state,now);
    const save=(mode,elapsedMs,eventId=state?.eventId)=>({
        eventId,revision:(state?.revision||0)+1,mode,elapsedMs,changedAt:timestamp
    });
    if(action==="start" && (f.status==="idle"||f.status==="ended") && isId(id))
        return save("running",0,id);
    if(f.status==="idle"||f.status==="ended")return undefined;
    if(action==="pause"&&f.status==="running")return save("paused",f.elapsed);
    if(action==="resume"&&f.status==="paused")return save("running",f.elapsed);
    if(action==="next") {
        const next=f.round*ROUND_MS;
        return save(next>=TOTAL_MS?"ended":state.mode,next);
    }
    if(action==="end")return save("ended",f.elapsed);
    return undefined;
}
const timeText = ms => {
    const s=Math.ceil(ms/1000),h=Math.floor(s/3600),m=Math.floor(s/60)%60,r=s%60;
    return (h?String(h).padStart(2,"0")+":":"")+String(h?m:Math.floor(s/60)).padStart(2,"0")+":"+String(r).padStart(2,"0");
};
const promptFor = name => name==="Roam Round"
    ? "Dance, explore and chat freely."
    : name==="Hurricane Round" ? "Get ready for a hosted conversation with a random partner."
    : name==="Large Group Round" ? "Get ready for a hosted large-group conversation."
    : name==="Small Group Round" ? "Get ready for a hosted small-group conversation."
    : "Get ready for a hosted one-on-one conversation.";

async function init() {
    if(document.getElementById("cattail-event-timer"))return;
    const host=!!document.querySelector("script[data-cattail-timer-host]");
    const parent=host?document.getElementById("dashboard"):(document.querySelector("main")||document.body);
    if(!parent)return;
    const style=document.createElement("style");
    style.textContent=`
#cattail-event-timer,#cattail-round-notice{box-sizing:border-box;color:#fff;font:15px/1.5 Arial,Helvetica,sans-serif}
#cattail-event-timer *,#cattail-round-notice *{box-sizing:border-box}
#cattail-event-timer{background:#B83250;border:5px solid #92243E;border-radius:10px;padding:18px 22px;margin:0 auto 25px;max-width:100%;box-shadow:0 6px 12px rgba(80,16,32,.35);text-align:center}
#cattail-event-timer [hidden],#cattail-round-notice[hidden],#cattail-round-notice [hidden]{display:none!important}
#cattail-event-timer h2,#cattail-round-notice h2{margin:0;color:#FFB875;font-size:23px;line-height:1.25}
#cattail-event-timer p,#cattail-round-notice p{margin:6px 0;overflow-wrap:anywhere}
#cattail-event-timer .ct-clock{font-weight:bold;font-size:40px;font-variant-numeric:tabular-nums;line-height:1.15;margin:5px 0;color:#fff}
#cattail-event-timer .ct-round{font-size:13px;color:#FFB875;font-weight:bold}
#cattail-event-timer .ct-meta{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;font-size:13px}
#cattail-event-timer .ct-progress{height:9px;background:#92243E;border-radius:8px;overflow:hidden;margin:10px 0}
#cattail-event-timer .ct-fill{height:100%;width:0%;background:#FFB875;border-radius:8px}
#cattail-event-timer .ct-controls,#cattail-round-notice .ct-actions{display:flex;justify-content:center;align-items:center;gap:10px;flex-wrap:wrap;margin-top:14px}
#cattail-event-timer button,#cattail-round-notice button,#cattail-round-notice a{display:inline-flex;justify-content:center;align-items:center;padding:11px 15px;min-height:44px;text-decoration:none;border:2px solid #92243E;border-radius:6px;background:#92243E;color:#fff;font:bold 14px/1.4 Arial,sans-serif;cursor:pointer;transition:background-color .3s,color .3s,transform .3s}
#cattail-event-timer button:hover:not(:disabled),#cattail-round-notice button:hover,#cattail-round-notice a:hover{background:#FFB875;color:#92243E;transform:translateY(-3px)}
#cattail-event-timer button:disabled{opacity:.55;cursor:not-allowed}
#cattail-event-timer :focus-visible,#cattail-round-notice :focus-visible{outline:3px solid #FFB875;outline-offset:3px}
#cattail-event-timer .ct-message{font-size:13px}
#cattail-event-timer details{text-align:left;margin:14px 0 0;border-top:1px solid #92243E;padding-top:12px}
#cattail-event-timer summary{color:#FFB875;cursor:pointer;font-weight:bold}
#cattail-event-timer ol{padding-left:25px;margin:10px 0}
#cattail-event-timer li{padding:5px 8px}
#cattail-event-timer li[aria-current="step"]{background:#92243E;border-radius:5px;color:#FFB875;font-weight:bold}
#cattail-round-notice{position:fixed;right:16px;bottom:16px;z-index:9998;width:min(420px,calc(100% - 32px));background:#B83250;border:5px solid #92243E;border-radius:10px;padding:18px;box-shadow:0 9px 25px rgba(80,16,32,.5);text-align:center;max-height:calc(100dvh - 32px);overflow:auto}
#cattail-round-notice .ct-actions a{background:#FFB875;color:#92243E}
@media(max-width:650px){#cattail-event-timer{padding:16px 14px}#cattail-event-timer .ct-clock{font-size:36px}#cattail-event-timer .ct-controls button{flex:1 1 42%}#cattail-round-notice .ct-actions>*{flex:1 1 100%}}
@media(prefers-reduced-motion:reduce){#cattail-event-timer button,#cattail-round-notice button,#cattail-round-notice a{transition:none;transform:none!important}}
`;
    document.head.append(style);
    const panel=document.createElement("section");
    panel.id="cattail-event-timer";
    panel.setAttribute("aria-labelledby","ct-heading");
    panel.innerHTML=`
        <p class="ct-round" id="ct-round">Cattail event</p>
        <h2 id="ct-heading">Event countdown</h2>
        <div class="ct-clock" id="ct-clock">--:--</div>
        <div class="ct-progress" aria-hidden="true"><div class="ct-fill" id="ct-fill"></div></div>
        <div class="ct-meta"><span id="ct-total">Total event: 2 hours</span><span id="ct-next">Next: Roam Round</span></div>
        <p class="ct-message" id="ct-message" role="status">Connecting to event timer…</p>
        <div class="ct-controls" id="ct-controls" hidden>
            <button type="button" id="ct-start" disabled>Start Event ♒︎</button>
            <button type="button" id="ct-pause" disabled hidden>Pause</button>
            <button type="button" id="ct-next-btn" disabled hidden>Next Round</button>
            <button type="button" id="ct-end" disabled hidden>End Event</button>
        </div>
        <details id="ct-schedule" hidden><summary>View 12-round schedule</summary><ol id="ct-list"></ol></details>
    `;
    const anchor=host?parent.querySelector(".session"):parent.querySelector(":scope > header, :scope > .page-header");
    if(anchor)anchor.after(panel);else parent.prepend(panel);
    const $=id=>panel.querySelector("#"+id);
    const put=(id,text)=>{const el=$(id);if(el.textContent!==text)el.textContent=text;};
    if(host) {
        $("ct-controls").hidden=false;$("ct-schedule").hidden=false;
        ROUNDS.forEach((name,i)=>{
            const li=document.createElement("li");
            li.textContent=name+" · "+(i*10)+"–"+((i+1)*10)+" min";
            $("ct-list").append(li);
        });
    }

    let notice=null,lastAnnouncement="";
    if(!host) {
        notice=document.createElement("aside");notice.id="cattail-round-notice";notice.hidden=true;
        notice.setAttribute("aria-label","Round announcement");
        notice.innerHTML=`
            <h2 id="ct-notice-title"></h2>
            <p id="ct-notice-copy" role="status" aria-live="polite"></p>
            <div class="ct-actions">
                <a href="baewatch.html" id="ct-open-chat">Open The Bae Watch ♡</a>
                <button type="button" id="ct-dismiss">Dismiss</button>
            </div>`;
        document.body.append(notice);
        notice.querySelector("#ct-dismiss").addEventListener("click",()=>{notice.hidden=true;});
        notice.querySelector("#ct-open-chat").hidden=location.pathname.toLowerCase().endsWith("/baewatch.html");
    }
    function announce(state,f) {
        if(!notice||!state||f.status==="idle")return;
        const key=state.eventId+":"+(f.status==="ended"?"ended":f.round);
        let seen=lastAnnouncement;
        try{seen=sessionStorage.getItem("cattail.eventRoundNotice")||seen;}catch(_){}
        if(seen===key || lastAnnouncement===key)return;
        lastAnnouncement=key;
        try{sessionStorage.setItem("cattail.eventRoundNotice",key);}catch(_){}
        const ended=f.status==="ended",name=ended?"Event Complete ♡":ROUNDS[f.round-1];
        notice.querySelector("#ct-notice-title").textContent=name;
        notice.querySelector("#ct-notice-copy").textContent=ended?"Thank you for joining the waters!":
            "Round "+f.round+" of 12. "+promptFor(name)+(f.status==="paused"?" The timer is paused.":"");
        notice.querySelector("#ct-open-chat").hidden=ended||location.pathname.toLowerCase().endsWith("/baewatch.html");
        notice.hidden=false;
    }

    let state=null,loaded=false,connected=false,offset=null,admin=false,busy=false,readError=false,message="";
    let offState=null,gen=0,lastRound=null;
    const now=()=>Date.now()+(offset||0);
    function render() {
        const ready=loaded && offset!==null;
        const f=frame(ready?state:null,now());
        const active=ready && ["running","paused"].includes(f.status);
        if(!ready || readError) {
            put("ct-round","Cattail event");
            put("ct-heading",readError?"Timer unavailable":"Event countdown");
            put("ct-clock","--:--");put("ct-total","Total event: 2 hours");put("ct-next","Next: Roam Round");
            $("ct-fill").style.width="0%";
        } else if(f.status==="idle") {
            put("ct-round","12 rounds · 2 hours");put("ct-heading","Event not started");
            put("ct-clock","10:00");put("ct-total","Total remaining: 2:00:00");put("ct-next","First: Roam Round");
            $("ct-fill").style.width="0%";
        } else if(f.status==="ended") {
            put("ct-round","Cattail event");put("ct-heading","Event complete ♡");
            put("ct-clock","00:00");put("ct-total","Elapsed: "+timeText(f.elapsed));put("ct-next","No next round");
            $("ct-fill").style.width="100%";
        } else {
            put("ct-round","Round "+f.round+" of 12"+(f.status==="paused"?" · PAUSED":""));
            put("ct-heading",ROUNDS[f.round-1]);put("ct-clock",timeText(f.remaining));
            put("ct-total","Total remaining: "+timeText(f.total));
            put("ct-next",f.round<12?"Next: "+ROUNDS[f.round]:"Final round");
            $("ct-fill").style.width=String((1-f.remaining/ROUND_MS)*100)+"%";
        }
        put("ct-message",message||(readError?"Unable to read the timer. Check the published eventTimer rules.":!connected?"Offline · timer may be out of sync.":!ready?"Loading event timer…":active?"Synchronized event clock":f.status==="ended"?"This event has ended.":"Waiting for the host to start."));
        if(host) {
            const can=admin&&connected&&ready&&!readError&&!busy;
            $("ct-start").hidden=active;
            $("ct-start").disabled=!can;
            $("ct-start").textContent=f.status==="ended"?"Start New Event ♒︎":"Start Event ♒︎";
            for(const id of ["ct-pause","ct-next-btn","ct-end"]){$(id).hidden=!active;$(id).disabled=!can;}
            $("ct-pause").textContent=f.status==="paused"?"Resume":"Pause";
            if(lastRound!==f.round) {
                [...$("ct-list").children].forEach((li,i)=>{
                    if(i+1===f.round)li.setAttribute("aria-current","step");else li.removeAttribute("aria-current");
                });lastRound=f.round;
            }
        } else if(ready&&connected&&!readError) {
            announce(state,f);
        }
    }
    try {
        const [appSDK,dbSDK,authSDK]=await Promise.all([
            import(SDK+"firebase-app.js"),import(SDK+"firebase-database.js"),
            host?import(SDK+"firebase-auth.js"):Promise.resolve(null)
        ]);
        // Guest pages reuse their existing default Firebase app/connection. No new
        // guest identity is created. The timing path contains no private data.
        const appName=host?"cattail-bae-admin":"[DEFAULT]";
        const app=appSDK.getApps().find(a=>a.name===appName) ||
            (host?appSDK.initializeApp(CONFIG,appName):appSDK.initializeApp(CONFIG));
        const db=dbSDK.getDatabase(app);
        function stopRead() {
            gen++;if(offState)offState();offState=null;
            loaded=false;state=null;readError=false;render();
        }
        function startRead() {
            if(offState)return;
            const ticket=++gen;
            offState=dbSDK.onValue(dbSDK.ref(db,PATH),snap=>{
                if(ticket!==gen)return;
                const s=snap.val();readError=!valid(s);loaded=!readError;state=loaded?s:null;render();
            },()=>{if(ticket!==gen)return;loaded=false;readError=true;state=null;render();});
        }
        dbSDK.onValue(dbSDK.ref(db,".info/serverTimeOffset"),snap=>{
            const v=snap.val();offset=typeof v==="number"&&Number.isFinite(v)?v:null;render();
        });
        dbSDK.onValue(dbSDK.ref(db,".info/connected"),snap=>{
            connected=snap.val()===true;render();
        });
        if(host) {
            const auth=authSDK.getAuth(app);
            authSDK.onAuthStateChanged(auth,user=>{
                admin=user?.uid===ADMIN;
                if(admin)startRead();else stopRead();
                render();
            });
            async function act(action) {
                if(!admin||!connected||!loaded||offset===null||readError||busy)return;
                if(action==="next"&&!confirm("Skip the remaining time in this round and advance?"))return;
                if(action==="end"&&!confirm("End the event timer for everyone?"))return;
                busy=true;message="Saving event timer…";render();
                const expected=state,newId=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
                try {
                    const result=await dbSDK.runTransaction(dbSDK.ref(db,PATH),current=>{
                        if(!admin||!connected||!same(expected,current)||!valid(current))return undefined;
                        return transition(current,action,now(),dbSDK.serverTimestamp(),newId);
                    },{applyLocally:false});
                    message=result.committed?"":"The timer changed in another host tab. Use the current controls.";
                } catch(e) {
                    console.error("Event timer action:",e?.code||"write error");
                    message="Unable to save. Check the connection and eventTimer rules.";
                } finally {busy=false;render();}
            }
            $("ct-start").addEventListener("click",()=>act("start"));
            $("ct-pause").addEventListener("click",()=>act(frame(state,now()).status==="paused"?"resume":"pause"));
            $("ct-next-btn").addEventListener("click",()=>act("next"));
            $("ct-end").addEventListener("click",()=>act("end"));
        } else startRead();
        render();
        // The clock is derived locally; no database writes happen every second.
        setInterval(render,250);
        document.addEventListener("visibilitychange",render);
    } catch(e) {
        console.error("Event timer setup:",e?.code||"setup error");
        readError=true;message="Unable to connect the event timer. Refresh to retry.";render();
    }
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>void init(),{once:true});
else void init();
