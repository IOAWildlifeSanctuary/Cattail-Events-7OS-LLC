// CATTAIL | Phase 8E — cross-page presence and private group assignments.
// Save as event-groups.js. Load alongside, NOT instead of, event-timer.js.
// Host: data-cattail-groups-host. Guest pages: no host attribute.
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
const SDK = "https://www.gstatic.com/firebasejs/11.10.0/";
const ROOT = "eventGroups";
const ROUND_MS = 600000;
const TOTAL_MS = 7200000;
const WINDOW_MS = 180000; // Expire presence if a disconnect cleanup never arrives.
const BEAT_MS = 45000;
const GRACE_MS = 5000;
const MAX_GUESTS = 500;
const ROUNDS = [
    "Roam Round", "Hurricane Round", "Large Group Round", "Small Group Round",
    "One-on-One Round", "Hurricane Round", "Roam Round", "Large Group Round",
    "Small Group Round", "One-on-One Round", "Hurricane Round", "Roam Round"
];
const ID = /^[a-f0-9]{32}$/;
const PAGES = ["waters","shell","baewatch"];
const isObject = value => !!value && typeof value === "object" && !Array.isArray(value);
const isInteger = (value,min,max) => Number.isInteger(value)&&value>=min&&value<=max;
const controlled = round => [2,3,4,5,6,8,9,10,11].includes(round);
function currentRound(timer, now) {
    if(!isObject(timer) || !ID.test(timer.eventId||"") || !["running","paused"].includes(timer.mode) ||
       !isInteger(timer.elapsedMs,0,TOTAL_MS) || !Number.isFinite(timer.changedAt))return null;
    const elapsed=timer.elapsedMs+(timer.mode==="running"?Math.max(0,now-timer.changedAt):0);
    if(elapsed>=TOTAL_MS)return null;
    return {eventId:timer.eventId,round:Math.floor(elapsed/ROUND_MS)+1};
}
function sameRound(a,b) {
    return !!a&&!!b&&a.eventId===b.eventId&&a.round===b.round;
}
function eligibleUid(uid,access,banned) {
    if(!uid || uid===ADMIN || banned?.[uid]===true)return false;
    const status=access?.status;
    if(status?.enabled===undefined||status?.enabled===false)return true;
    return status.enabled===true&&ID.test(status.version||"")&&
        typeof access?.private?.digest==="string"&&/^[a-f0-9]{64}$/.test(access.private.digest)&&
        access.grants?.[uid]?.version===status.version&&
        access.grants?.[uid]?.proof===access.private.digest&&
        access.revoked?.[uid]!==status.version;
}
function attendance(presence,access,banned,now) {
    const uids=[],pageSets=Object.fromEntries(PAGES.map(p=>[p,new Set()]));
    if(!isObject(presence))return {uids,byPage:PAGES.map(()=>0)};
    for(const [uid,tabs] of Object.entries(presence)) {
        if(!eligibleUid(uid,access,banned)||!isObject(tabs))continue;
        let active=false;
        for(const entry of Object.values(tabs)) {
            if(!isObject(entry)||!PAGES.includes(entry.page)||!Number.isFinite(entry.seenAt)||
               entry.seenAt<now-WINDOW_MS||entry.seenAt>now+10000)continue;
            pageSets[entry.page].add(uid);active=true;
        }
        if(active)uids.push(uid);
    }
    return {uids,byPage:PAGES.map(p=>pageSets[p].size)};
}
function randomIndex(max) {
    // Unbiased Fisher–Yates draw using the browser's existing cryptographic RNG.
    const buffer=new Uint32Array(1);
    const limit=Math.floor(4294967296/max)*max;
    do{crypto.getRandomValues(buffer);}while(buffer[0]>=limit);
    return buffer[0]%max;
}
function groupPlan(uids,round,choose=randomIndex) {
    const shuffled=[...new Set(uids)];
    const n=shuffled.length;
    if(n<2||n>MAX_GUESTS||!controlled(round))return [];
    for(let i=n-1;i>0;i--) {
        const j=choose(i+1);[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];
    }
    // Max six in large groups, max three in small groups.
    // Pairing rounds get one trio when attendance is odd, never a solo guest.
    const count=[3,8].includes(round)?Math.ceil(n/6):
        [4,9].includes(round)?Math.ceil(n/3):Math.floor(n/2);
    const base=Math.floor(n/count),extra=n%count,groups=[];
    let start=0;
    for(let i=0;i<count;i++) {
        const size=base+(i<extra?1:0);
        groups.push(shuffled.slice(start,start+size));start+=size;
    }
    return groups;
}
function assignmentFor(round,groups,timestamp) {
    const members=Object.create(null);
    groups.forEach((group,index)=>group.forEach(uid=>{
        members[uid]={eventId:round.eventId,round:round.round,group:index+1,size:group.length};
    }));
    return {info:{eventId:round.eventId,round:round.round,groupCount:groups.length,
        participantCount:Object.keys(members).length,createdAt:timestamp},members:{...members}};
}
function validInfo(info) {
    return isObject(info)&&typeof info.eventId==="string"&&ID.test(info.eventId)&&controlled(info.round)&&
        isInteger(info.participantCount,2,MAX_GUESTS)&&isInteger(info.groupCount,1,Math.floor(info.participantCount/2))&&
        Number.isFinite(info.createdAt);
}
function validMember(member,info) {
    return validInfo(info)&&sameRound(member,info)&&isInteger(member.group,1,info.groupCount)&&
        isInteger(member.size,2,[3,8].includes(info.round)?6:3);
}
async function init() {
    if(document.getElementById("cattail-event-groups"))return;
    const host=!!document.querySelector("script[data-cattail-groups-host]");
    const filename=location.pathname.toLowerCase().split("/").pop().replace(/\.html$/,"");
    const inGroupRoom=filename==="baewatch-group";
    const page=inGroupRoom?"baewatch":filename;
    if(!host&&!PAGES.includes(page))return;
    const parent=host?document.getElementById("dashboard"):document.querySelector("main");
    if(!parent)return;
    const style=document.createElement("style");
    style.textContent=`
#cattail-event-groups,#cattail-group-notice{box-sizing:border-box;color:#fff;font:15px/1.5 Arial,Helvetica,sans-serif;background:#B83250;border:5px solid #92243E;border-radius:10px;padding:16px 20px;box-shadow:0 6px 12px rgba(80,16,32,.35);text-align:center}
#cattail-event-groups{margin:0 auto 25px;max-width:100%;width:100%}
#cattail-event-groups *,#cattail-group-notice *{box-sizing:border-box}
#cattail-event-groups[hidden],#cattail-group-notice[hidden],#cattail-event-groups [hidden],#cattail-group-notice [hidden]{display:none!important}
#cattail-event-groups h2,#cattail-group-notice h2{font-size:22px;color:#FFB875;line-height:1.3;margin:0 0 5px}
#cattail-event-groups p,#cattail-group-notice p{margin:5px 0;overflow-wrap:anywhere}
#cattail-event-groups .cg-count{font-size:30px;font-weight:bold;line-height:1.25;font-variant-numeric:tabular-nums}
#cattail-event-groups .cg-small{font-size:13px}
#cattail-event-groups .cg-pages{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;color:#FFB875;font-size:13px;margin:8px 0 12px}
#cattail-event-groups .cg-assign{border-top:1px solid #92243E;margin-top:12px;padding-top:10px}
#cattail-event-groups button,#cattail-group-notice button{display:inline-flex;justify-content:center;align-items:center;min-height:44px;padding:10px 16px;margin:10px 0 0;background:#92243E;color:#fff;border:2px solid #92243E;border-radius:6px;cursor:pointer;font:bold 14px Arial,sans-serif;transition:background-color .3s,color .3s,transform .3s}
#cattail-event-groups button:hover:not(:disabled),#cattail-group-notice button:hover{background:#FFB875;color:#92243E;transform:translateY(-3px)}
#cattail-event-groups .cg-room-link,#cattail-group-notice .cg-room-link{display:inline-flex;align-items:center;justify-content:center;min-height:44px;margin:10px 8px 0 0;padding:10px 16px;background:#FFB875;color:#92243E;border:2px solid #92243E;border-radius:6px;font:bold 14px Arial,sans-serif;text-decoration:none;transition:transform .3s,background-color .3s}
#cattail-event-groups .cg-room-link:hover,#cattail-group-notice .cg-room-link:hover{background:#fff;transform:translateY(-3px)}
#cattail-event-groups .cg-room-link:focus-visible,#cattail-group-notice .cg-room-link:focus-visible{outline:3px solid #FFB875;outline-offset:3px}
#cattail-event-groups button:disabled{opacity:.55;cursor:not-allowed}
#cattail-event-groups button:focus-visible,#cattail-group-notice button:focus-visible{outline:3px solid #FFB875;outline-offset:3px}
#cattail-group-notice{position:fixed;bottom:16px;right:16px;width:min(420px,calc(100% - 32px));z-index:9999;margin:0;max-height:calc(100dvh - 32px);overflow:auto}
body:has(#cattail-group-notice:not([hidden])) #cattail-round-notice{display:none!important}
@media(max-width:650px){#cattail-event-groups,#cattail-group-notice{padding:14px} #cattail-group-notice button{width:100%}}
@media(prefers-reduced-motion:reduce){#cattail-event-groups button,#cattail-group-notice button{transition:none;transform:none!important}}
`;
    document.head.append(style);
    const panel=document.createElement("section");
    panel.id="cattail-event-groups";
    if(inGroupRoom)panel.hidden=true; // The dedicated room has its own heading.
    panel.setAttribute("aria-labelledby","cg-title");
    panel.innerHTML=host?`
        <h2 id="cg-title">Event Groups ♒︎</h2>
        <p class="cg-count" id="cg-count">—</p>
        <p class="cg-small">Unique eligible participants online</p>
        <div class="cg-pages"><span id="cg-waters">Waters: —</span><span id="cg-shell">Shell: —</span><span id="cg-baewatch">Bae Watch: —</span></div>
        <p class="cg-small">A guest on multiple pages may appear in several page totals, but counts only once overall.</p>
        <div class="cg-assign">
            <p id="cg-round">Waiting for event timer…</p>
            <p id="cg-message" role="status">Connecting to attendance…</p>
            <button id="cg-assign" type="button" disabled hidden>Assign Groups Now ♡</button>
        </div>
    `:`
        <h2 id="cg-title">Event Groups ♒︎</h2>
        <p id="cg-round">Waiting for event timer…</p>
        <p class="cg-count" id="cg-group" hidden></p>
        <p id="cg-message" role="status">Checking event access…</p>
        <a id="cg-enter" class="cg-room-link" href="baewatch-group.html" hidden>Enter Your Group ♡</a>
    `;
    const timerPanel=document.getElementById("cattail-event-timer");
    if(timerPanel&&parent.contains(timerPanel))timerPanel.after(panel);
    else if(host&&parent.querySelector(".grid"))parent.querySelector(".grid").before(panel);
    else if(parent.querySelector(":scope > header, :scope > .page-header"))parent.querySelector(":scope > header, :scope > .page-header").after(panel);
    else parent.prepend(panel);
    const $=id=>panel.querySelector("#"+id);
    const put=(id,value)=>{const e=$(id);if(e&&e.textContent!==value)e.textContent=value;};
    let notice=null,lastNotice="";
    if(!host) {
        notice=document.createElement("aside");notice.id="cattail-group-notice";notice.hidden=true;
        notice.setAttribute("aria-label","Your group assignment");
        notice.innerHTML=`
            <h2 id="cg-notice-title">Your group is ready ♡</h2>
            <p id="cg-notice-round"></p>
            <p id="cg-notice-group" role="status" aria-live="polite"></p>
            <p>Join your assigned conversation room.</p>
            <a class="cg-room-link" href="baewatch-group.html">Enter Your Group ♡</a>
            <button id="cg-dismiss" type="button">Got it ♡</button>
        `;
        // Keep guest notifications inside the existing pass-protected main element.
        parent.append(notice);
        notice.querySelector("#cg-dismiss").addEventListener("click",()=>{notice.hidden=true;});
    }
    function announce(uid,member,info) {
        if(inGroupRoom)return;
        const key=[uid,info.eventId,info.round].join(":");
        let seen=lastNotice;
        try{seen=sessionStorage.getItem("cattail.eventGroupNotice")||seen;}catch(_){}
        if(seen===key||lastNotice===key)return;
        lastNotice=key;
        try{sessionStorage.setItem("cattail.eventGroupNotice",key);}catch(_){}
        notice.querySelector("#cg-notice-round").textContent="Round "+info.round+" · "+ROUNDS[info.round-1];
        notice.querySelector("#cg-notice-group").textContent="Group "+member.group+" · "+member.size+" guests";
        const prior=document.getElementById("cattail-round-notice");
        if(prior)prior.hidden=true;
        notice.hidden=false;
    }
    try {
        const [appSDK,dbSDK,authSDK]=await Promise.all([
            import(SDK+"firebase-app.js"),import(SDK+"firebase-database.js"),import(SDK+"firebase-auth.js")
        ]);
        // Same Firebase app/database and user as the existing Cattail modules.
        // Do not create a separate guest account or sign-in session.
        const appName=host?"cattail-bae-admin":"[DEFAULT]";
        const app=appSDK.getApps().find(a=>a.name===appName)||
            (host?appSDK.initializeApp(CONFIG,appName):appSDK.initializeApp(CONFIG));
        const db=dbSDK.getDatabase(app),auth=authSDK.getAuth(app);
        const ref=path=>dbSDK.ref(db,path);
        let connected=false,offset=null,timer=null,timerLoaded=false,timerError=false;
        const now=()=>Date.now()+(offset||0);
        const round=()=>timerLoaded&&!timerError&&offset!==null?currentRound(timer,now()):null;
        const listen=(path,fn,fail)=>dbSDK.onValue(ref(path),snap=>fn(snap.val()),fail);
        let onTick=()=>{},onConnection=()=>{};
        listen(".info/serverTimeOffset",value=>{offset=Number.isFinite(value)?value:null;onTick();});
        listen(".info/connected",value=>{
            const previous=connected;connected=value===true;
            if(previous!==connected)onConnection();onTick();
        });
        listen("eventTimer/current",value=>{timer=value;timerLoaded=true;timerError=false;onTick();},
            ()=>{timerLoaded=false;timerError=true;onTick();});
        if(host) {
            let admin=false,gen=0,offs=[],loaded=[false,false,false,false],failed=false;
            let presence=null,access=null,banned=null,assigned=null,busy=false,attemptAfter=0;
            let seenKey="",seenAt=0,reconnectedAt=0,errorMessage="";
            function ready() {return admin&&connected&&offset!==null&&timerLoaded&&!timerError&&loaded.every(Boolean)&&!failed;}
            function hostAttendance() {return attendance(presence,access,banned,now());}
            function state() {
                const r=round(),roster=hostAttendance();
                const waiting=r&&controlled(r.round)&&!sameRound(assigned?.info,r);
                return {r,roster,waiting};
            }
            function render() {
                const {r,roster,waiting}=state(),can=ready();
                put("cg-count",can?String(roster.uids.length):"—");
                PAGES.forEach((p,i)=>put("cg-"+p,["Waters","Shell","Bae Watch"][i]+": "+(can?roster.byPage[i]:"—")));
                put("cg-round",r?"Round "+r.round+" · "+ROUNDS[r.round-1]:timerLoaded?"Waiting for the next event":"Waiting for event timer…");
                $("cg-assign").hidden=!waiting;
                $("cg-assign").disabled=!can||busy||roster.uids.length<2||roster.uids.length>MAX_GUESTS;
                let msg=!admin?"Sign in as administrator.":!connected?"Offline · assignments paused.":failed||timerError?
                    "Unable to read grouping data. Check the published rules.":!can?"Loading attendance…":
                    !r?"Attendance is ready. Start the event using the timer.":!controlled(r.round)?
                    "Free roam · no group assignments.":!waiting?
                    assigned.info.participantCount+" guests assigned to "+assigned.info.groupCount+" groups. These assignments stay fixed this round.":
                    roster.uids.length<2?"Waiting for at least two eligible guests.":roster.uids.length>MAX_GUESTS?
                    "Attendance exceeds the "+MAX_GUESTS+"-guest assignment limit.":busy?"Saving group assignments…":
                    errorMessage||"Groups will be assigned automatically in a few seconds.";
                put("cg-message",msg);
            }
            async function assign(manual=false) {
                const {r,roster,waiting}=state();
                if(!ready()||!waiting||busy||roster.uids.length<2||roster.uids.length>MAX_GUESTS)return;
                if(!manual&&(now()<attemptAfter||now()-seenAt<GRACE_MS||now()-reconnectedAt<GRACE_MS))return;
                const plan=groupPlan(roster.uids,r.round);
                if(!plan.length)return;
                // One immutable assignment per event and controlled round. Multiple
                // host tabs may race, but only the first transaction can commit.
                const record=assignmentFor(r,plan,dbSDK.serverTimestamp()),g=gen;
                busy=true;errorMessage="";render();
                try {
                    const result=await dbSDK.runTransaction(ref(ROOT+"/current"),existing=>{
                        if(g!==gen||!ready()||!sameRound(round(),r)||sameRound(existing?.info,r))return undefined;
                        return record;
                    },{applyLocally:false});
                    if(g!==gen)return;
                    if(result.committed)assigned=result.snapshot.val();
                    attemptAfter=now()+GRACE_MS;
                } catch(e) {
                    if(g!==gen)return;
                    console.error("Event grouping:",e?.code,e?.name,e?.message);
                    errorMessage="Unable to publish this round's groups. Retrying shortly; check the connection and eventGroups rules.";
                    attemptAfter=now()+GRACE_MS;
                } finally {
                    if(g===gen){busy=false;render();}
                }
            }
            function tick() {
                const r=round(),key=r?r.eventId+":"+r.round:"";
                if(key!==seenKey){seenKey=key;seenAt=now();attemptAfter=0;errorMessage="";}
                render();void assign();
            }
            onTick=tick;
            onConnection=()=>{reconnectedAt=now();};
            $("cg-assign").addEventListener("click",()=>void assign(true));
            authSDK.onAuthStateChanged(auth,user=>{
                const g=++gen;
                offs.splice(0).forEach(off=>off());admin=user?.uid===ADMIN;
                loaded=[false,false,false,false];failed=false;presence=access=banned=assigned=null;busy=false;
                seenKey="";errorMessage="";reconnectedAt=now();attemptAfter=0;
                if(admin) {
                    const paths=[ROOT+"/presence","eventAccess","baewatch/bannedUsers",ROOT+"/current"];
                    paths.forEach((path,i)=>offs.push(listen(path,value=>{
                        if(g!==gen)return;
                        if(i===0)presence=value;else if(i===1)access=value;else if(i===2)banned=value;else assigned=value;
                        loaded[i]=true;tick();
                    },()=>{if(g===gen){failed=true;render();}})));
                }
                tick();
            });
        } else {
            let user=null,gen=0,sessionOff=[],banOff=null,assignmentOff=[];
            let gate=[null,null,null],gateLoaded=[false,false,false],gateError=false;
            let banLoaded=false,banned=false,banError=false,info=null,member=null,infoLoaded=false,memberLoaded=false,assignmentError=false;
            let presenceRef=null,registration=0,presenceBusy=false,lastBeat=0,retryAt=0,presenceError=false;
            function passAllowed() {
                if(!user||user.uid===ADMIN||!gateLoaded.every(Boolean)||gateError)return false;
                const [status,grant,revoked]=gate;
                if(status?.enabled===undefined||status?.enabled===false)return true;
                return status.enabled===true&&ID.test(status.version||"")&&grant===status.version&&revoked!==status.version;
            }
            function eligible() {return connected&&passAllowed()&&banLoaded&&!banError&&!banned;}
            function stopAssignments() {
                assignmentOff.splice(0).forEach(off=>off());info=member=null;
                infoLoaded=memberLoaded=assignmentError=false;
                notice.hidden=true;
            }
            function dropPresence(remove=false) {
                const old=presenceRef;registration++;presenceRef=null;presenceBusy=false;lastBeat=0;retryAt=0;
                if(remove&&old&&connected)void dbSDK.remove(old).catch(()=>{});
            }
            function stopBan() {
                if(banOff)banOff();banOff=null;banLoaded=banned=banError=false;stopAssignments();dropPresence(true);
            }
            function beginAssignments() {
                if(assignmentOff.length||assignmentError)return;
                const g=gen,uid=user.uid;
                const paths=[ROOT+"/current/info",ROOT+"/current/members/"+uid];
                paths.forEach((path,i)=>assignmentOff.push(listen(path,value=>{
                    if(g!==gen||!eligible())return;
                    if(i===0){info=value;infoLoaded=true;}else{member=value;memberLoaded=true;}
                    render();
                },()=>{if(g===gen){stopAssignments();assignmentError=true;render();}})));
            }
            function syncGate() {
                if(!passAllowed()) {stopBan();render();return;}
                if(!connected||banOff)return;
                const g=gen,uid=user.uid;
                banOff=listen("baewatch/bannedUsers/"+uid,value=>{
                    if(g!==gen||!passAllowed())return;
                    banned=value===true;banLoaded=true;banError=false;
                    if(banned){stopAssignments();dropPresence(true);}
                    else tick();
                    render();
                },()=>{if(g===gen){banLoaded=false;banError=true;stopAssignments();dropPresence(true);render();}});
            }
            async function register() {
                if(!eligible()||presenceBusy||now()<retryAt)return;
                if(presenceRef&&now()-lastBeat<BEAT_MS)return;
                const g=gen,uid=user.uid,token=registration;
                presenceBusy=true;
                const existing=presenceRef;
                const connection=existing||dbSDK.push(ref(ROOT+"/presence/"+uid));
                const stillValid=()=>g===gen&&token===registration&&user?.uid===uid&&eligible();
                try {
                    if(!existing)await dbSDK.onDisconnect(connection).remove();
                    if(!stillValid())return;
                    await dbSDK.set(connection,{page,seenAt:dbSDK.serverTimestamp()});
                    if(!stillValid()) {
                        if(connected&&user?.uid===uid)void dbSDK.remove(connection).catch(()=>{});
                        return;
                    }
                    presenceRef=connection;lastBeat=now();presenceError=false;
                    beginAssignments();
                } catch(e) {
                    if(stillValid()){
                        console.error("Event attendance:",e?.code||e?.name||"write error");
                        presenceError=true;retryAt=now()+GRACE_MS;
                    }
                } finally {
                    if(g===gen&&token===registration){presenceBusy=false;render();}
                }
            }
            function render() {
                const r=round(),active=r&&controlled(r.round);
                put("cg-round",r?"Round "+r.round+" · "+ROUNDS[r.round-1]:timerLoaded?"Waiting for the next event":"Waiting for event timer…");
                const matched=eligible()&&!!presenceRef&&active&&infoLoaded&&memberLoaded&&
                    validInfo(info)&&sameRound(info,r)&&validMember(member,info);
                $("cg-group").hidden=!matched;
                $("cg-enter").hidden=!matched||inGroupRoom;
                put("cg-group",matched?"Group "+member.group+" · "+member.size+" guests":"");
                let msg=!connected?"Offline · reconnecting…":timerError?"Unable to read the event timer.":
                    gateError||banError?"Unable to verify event access. Refresh or contact the host.":
                    !passAllowed()?"Waiting for an eligible guest session or valid guest pass.":banned?"Group access restricted.":
                    !banLoaded?"Checking event eligibility…":presenceError?"Attendance could not be registered. Retrying…":
                    !presenceRef?"Checking you into the event…":assignmentError?"Unable to read your assignment. Refresh to retry.":
                    !r?"You're checked in for the next event.":!active?"You're checked in · enjoy free roam.":matched?
                    "Your group is assigned. Enter your private group conversation.":
                    !infoLoaded||!memberLoaded||!sameRound(info,r)?"Waiting for the host to assign groups…":
                    "You arrived after groups were assigned. You're checked in for the next group round.";
                put("cg-message",msg);
                if(matched)announce(user.uid,member,info);
                else notice.hidden=true;
            }
            function tick() {
                if(eligible()) {beginAssignments();void register();}
                render();
            }
            onTick=tick;
            onConnection=()=>{
                if(!connected) {dropPresence();stopAssignments();}
                else {
                    if(banError){if(banOff)banOff();banOff=null;banError=false;banLoaded=false;}
                    syncGate();
                }
            };
            authSDK.onAuthStateChanged(auth,next=>{
                // Old connection deletion is best effort; server disconnect + expiry
                // handle a tab whose authenticated account has changed.
                gen++;sessionOff.splice(0).forEach(off=>off());stopBan();
                user=next;gate=[null,null,null];gateLoaded=[false,false,false];gateError=false;
                presenceError=false;lastNotice="";
                if(user&&user.uid!==ADMIN) {
                    const uid=user.uid,g=gen;
                    ["eventAccess/status","eventAccess/grants/"+uid+"/version","eventAccess/revoked/"+uid].forEach((path,i)=>{
                        sessionOff.push(listen(path,value=>{
                            if(g!==gen)return;
                            gate[i]=value;gateLoaded[i]=true;syncGate();tick();
                        },()=>{if(g===gen){gateError=true;stopBan();render();}}));
                    });
                }
                render();
            });
        }
        // Keep timer boundaries and lease expiry current without per-second DB writes.
        setInterval(()=>onTick(),1000);
        document.addEventListener("visibilitychange",()=>onTick());
        onTick();
    } catch(e) {
        console.error("Event Groups setup:",e?.code||e?.name||"setup error");
        put("cg-message","Unable to initialize event grouping. Refresh to retry.");
    }
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>void init(),{once:true});
else void init();
