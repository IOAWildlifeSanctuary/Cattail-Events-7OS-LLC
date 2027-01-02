// CATTAIL | Phase 9B.1 — round-boundary attendance continuity; retains Phase 8G.2 listener recovery.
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
// New-round assignment waits briefly for the attendance feed to settle. Recently
// verified attendees from the immediately preceding round retain a short
// navigation/reconnect reservation, so a split registration wave is not treated
// as a batch of genuinely new late guests. Existing live rooms are never regrouped.
const INITIAL_SETTLE_MS = 10000;
const INITIAL_STABLE_MS = 3000;
const INITIAL_MAX_WAIT_MS = 20000;
const BOUNDARY_RECENT_MS = 20000;
const BOUNDARY_RESERVE_MS = 30000;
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
        isInteger(info.participantCount,0,MAX_GUESTS)&&isInteger(info.groupCount,1,250)&&
        Number.isFinite(info.createdAt);
}
function validMember(member,info) {
    return validInfo(info)&&sameRound(member,info)&&isInteger(member.group,1,info.groupCount)&&
        isInteger(member.size,1,[3,8].includes(info.round)?6:3);
}
const OFFLINE_GRACE=90000;
const capFor=round=>[3,8].includes(round)?6:[4,9].includes(round)?3:2;
const isPairRound=round=>[2,5,6,10,11].includes(round);
const groupMap=members=>{
    const map=new Map();
    for(const [uid,m] of Object.entries(members||{})){
        if(!map.has(m.group))map.set(m.group,[]);
        map.get(m.group).push(uid);
    }
    return map;
};
const clone=value=>JSON.parse(JSON.stringify(value||{}));
function remember(history,record){
    const h=clone(history);
    if(!record?.info||!controlled(record.info.round))return h;
    const key="r"+record.info.round;
    for(const [group,uids] of groupMap(record.members)){
        const g="g"+group;
        h[key]??={};h[key][g]??={};
        for(const uid of uids)h[key][g][uid]=true;
    }
    return h;
}
function pairScores(history){
    const counts=new Map();
    const key=(a,b)=>a<b?JSON.stringify([a,b]):JSON.stringify([b,a]);
    for(const groups of Object.values(history||{})){
        for(const members of Object.values(groups||{})){
            const uids=Object.keys(members||{});
            for(let i=0;i<uids.length;i++)for(let j=i+1;j<uids.length;j++){
                const k=key(uids[i],uids[j]);counts.set(k,(counts.get(k)||0)+1);
            }
        }
    }
    return (a,b)=>counts.get(key(a,b))||0;
}
function betterPlan(uids,round,history,choose=randomIndex){
    if(!isPairRound(round))return groupPlan(uids,round,choose);
    const pool=[...new Set(uids)],n=pool.length;
    if(n<2||n>MAX_GUESTS)return [];
    for(let i=n-1;i>0;i--){const j=choose(i+1);[pool[i],pool[j]]=[pool[j],pool[i]];}
    const score=pairScores(history),groups=[];
    while(pool.length){
        const size=pool.length===3?3:2,group=[pool.pop()];
        while(group.length<size){
            let best=0,cost=Infinity;
            for(let i=0;i<pool.length;i++){
                const value=group.reduce((sum,uid)=>sum+score(uid,pool[i]),0);
                if(value<cost){cost=value;best=i;}
            }
            group.push(pool.splice(best,1)[0]);
        }
        groups.push(group);
    }
    // Local exchange pass lowers total repeat encounters without breaking room sizes.
    const pairCost=g=>g.reduce((sum,a,i)=>sum+g.slice(i+1).reduce((v,b)=>v+score(a,b),0),0);
    for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){
        const a=groups[i],b=groups[j];
        let old=pairCost(a)+pairCost(b);
        if(old===0)continue;
        for(let x=0;x<a.length;x++)for(let y=0;y<b.length;y++){
            [a[x],b[y]]=[b[y],a[x]];
            const cost=pairCost(a)+pairCost(b);
            if(cost<old)old=cost;else [a[x],b[y]]=[b[y],a[x]];
        }
    }
    return groups;
}
function withHistory(record,history,lastSpin){
    const result={...record,history:remember(history,record)};
    if(lastSpin)result.lastSpin=lastSpin;
    if(!Object.keys(result.history).length)delete result.history;
    return result;
}
function freshRecord(existing,r,uids,timestamp){
    const sameEvent=existing?.info?.eventId===r.eventId;
    const history=sameEvent?remember(existing.history,existing):{};
    const plan=betterPlan(uids,r.round,history);
    if(!plan.length)return null;
    return withHistory(assignmentFor(r,plan,timestamp),history,sameEvent?existing.lastSpin:null);
}
function normalize(record,history){
    const groups=groupMap(record.members);
    const members={};
    for(const [group,uids] of groups)for(const uid of uids)members[uid]={
        eventId:record.info.eventId,round:record.info.round,group,size:uids.length
    };
    return withHistory({...record,info:{...record.info,participantCount:Object.keys(members).length},members},history,record.lastSpin);
}
function reconcile(existing,online,release,choose=randomIndex){
    const r=clone(existing),history=remember(r.history,r),members=r.members??={};
    let changed=false;
    for(const uid of Object.keys(members))if(release.has(uid)&&!online.has(uid)){delete members[uid];changed=true;}
    const groups=groupMap(members),cap=capFor(r.info.round),round=r.info.round;
    const waiting=[...online].filter(uid=>!Object.hasOwn(members,uid));
    for(let i=waiting.length-1;i>0;i--){const j=choose(i+1);[waiting[i],waiting[j]]=[waiting[j],waiting[i]];}
    const add=(uid,group)=>{
        members[uid]={eventId:r.info.eventId,round,group,size:1};
        if(!groups.has(group))groups.set(group,[]);
        groups.get(group).push(uid);changed=true;
    };
    let available=MAX_GUESTS-Object.keys(members).length;
    // Do not reuse emptied room numbers. Take only vacant seats in live rooms.
    // Pair rounds preserve existing pairs/trios; only a lone guest gets a partner.
    const candidates=()=>[...groups].filter(([_,uids])=>uids.length<cap&&uids.some(uid=>online.has(uid)))
        .sort((a,b)=>a[1].length-b[1].length||a[0]-b[0]);
    const score=pairScores(history);
    while(waiting.length&&available>0){
        const options=candidates();if(!options.length)break;
        const [group,uids]=options[0];
        let chosen=0;
        if(isPairRound(round)){
            let least=Infinity;
            for(let i=0;i<waiting.length;i++){
                const cost=uids.reduce((s,uid)=>s+score(uid,waiting[i]),0);
                if(cost<least){least=cost;chosen=i;}
            }
        }
        add(waiting.splice(chosen,1)[0],group);available--;
    }
    // Brand-new rooms start with at least two guests; new rooms get unused IDs.
    // Balance a whole batch when there are more arrivals than one room can hold.
    if(waiting.length>=2&&available>=2&&r.info.groupCount<250){
        const batch=waiting.slice(0,available);
        const plan=betterPlan(batch,round,history,choose);
        for(const party of plan){
            if(r.info.groupCount>=250)break;
            const group=++r.info.groupCount;
            for(const uid of party)add(uid,group);
        }
    }
    return changed?normalize(r,history):null;
}
function moveGuest(existing,uid,destination,online){
    if(!online.has(uid)||!existing.members?.[uid])return null;
    const r=clone(existing),source=r.members[uid].group;
    if(source===destination)return null;
    const occupants=groupMap(r.members).get(destination);
    if(!occupants?.some(id=>online.has(id))||occupants.length>=capFor(r.info.round))return null;
    const history=remember(r.history,r);
    r.members[uid].group=destination;
    return normalize(r,history);
}
function usableSpin(spin,record){
    return spin?.stage==="complete"&&typeof spin.text==="string"&&spin.text.trim().length>0&&spin.text.length<=500&&
        ID.test(spin.eventId||"")&&isInteger(spin.revision,1,1000000000000)&&
        !(record?.lastSpin?.eventId===spin.eventId&&record.lastSpin.revision===spin.revision);
}
function publishTopic(existing,spin,timestamp){
    if(!usableSpin(spin,existing))return null;
    const topic={text:spin.text,eventId:spin.eventId,revision:spin.revision,publishedAt:timestamp};
    return {...existing,info:{...existing.info,topic},lastSpin:{eventId:spin.eventId,revision:spin.revision}};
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
#cg-manage{margin-top:16px;padding-top:14px;border-top:2px solid #92243E;text-align:left}
#cg-manage h3{color:#FFB875;font-size:17px;margin:12px 0 6px}
#cg-manage .cg-roster-item{background:#92243E;border-radius:6px;padding:10px;margin:8px 0;overflow-wrap:anywhere}
#cg-manage .cg-roster-item strong{color:#FFB875}
#cg-manage #cg-roster{max-height:360px;overflow-y:auto}
#cg-manage .cg-move-fields{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
#cg-manage select{padding:12px;border:2px solid #92243E;border-radius:6px;background:#fff;color:#61172B;font:15px Arial,sans-serif;max-width:100%;min-width:0;flex:1 1 180px}
#cg-manage .cg-topic{background:#92243E;border-radius:6px;padding:10px;margin:8px 0}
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
        <div id="cg-manage" hidden>
            <h3>Group occupancy</h3>
            <p id="cg-room-count"></p>
            <div id="cg-roster"></div>
            <p id="cg-waiting"></p>
            <button id="cg-place" type="button">Fill Available Seats ♡</button>
            <h3>Move an assigned guest</h3>
            <p class="cg-small">Only available seats are listed. Newly assigned guests can read existing messages in that room.</p>
            <div class="cg-move-fields">
                <select id="cg-move-guest" aria-label="Guest to move"></select>
                <select id="cg-destination" aria-label="Destination group"></select>
            </div>
            <button id="cg-move" type="button" disabled>Move Guest ♡</button>
            <h3>Round topic</h3>
            <div class="cg-topic"><p id="cg-topic-current"></p></div>
            <p id="cg-topic-latest"></p>
            <button id="cg-publish-topic" type="button" disabled>Publish Latest Spin to This Round ♒︎</button>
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
        const key=[uid,info.eventId,info.round,member.group].join(":");
        let seen=lastNotice;
        try{seen=sessionStorage.getItem("cattail.eventGroupNotice")||seen;}catch(_){}
        if(seen===key||lastNotice===key)return;
        lastNotice=key;
        try{sessionStorage.setItem("cattail.eventGroupNotice",key);}catch(_){}
        notice.querySelector("#cg-notice-round").textContent="Round "+info.round+" · "+ROUNDS[info.round-1];
        notice.querySelector("#cg-notice-group").textContent="Group "+member.group+" · "+member.size+(member.size===1?" guest":" guests");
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
            let admin=false,gen=0,offs=[],loaded=[],failed=false;
            let presence=null,access=null,banned=null,assigned=null,profiles=null,spin=null,busy=false,attemptAfter=0;
            let seenKey="",seenAt=0,reconnectedAt=0,errorMessage="",offlineSince=new Map(),displayKey="";
            let seenFrame=null,recentOnline=new Map(),boundaryCohort=new Set(),rosterKey="",stableSince=0;
            function clearBoundary(){
                seenFrame=null;recentOnline.clear();boundaryCohort.clear();rosterKey="";stableSince=now();
            }
            function initialUids(r,roster){
                const ids=new Set(roster.uids);
                if(r&&sameRound(r,seenFrame)&&now()-seenAt<=BOUNDARY_RESERVE_MS){
                    for(const uid of boundaryCohort)if(ids.size<MAX_GUESTS&&eligibleUid(uid,access,banned))ids.add(uid);
                }
                // Genuinely online attendees take priority over reservations.
                // An over-cap online roster is still rejected rather than truncated.
                return [...ids];
            }
            function canPublishInitial(s,manual){
                if(!s.waiting||s.roster.uids.length<2||s.initial.length<2||s.initial.length>MAX_GUESTS)return false;
                if(manual)return true;
                const elapsed=now()-Math.max(seenAt,reconnectedAt);
                return elapsed>=INITIAL_SETTLE_MS&&(now()-stableSince>=INITIAL_STABLE_MS||elapsed>=INITIAL_MAX_WAIT_MS);
            }
            const slots=["presence","access","banned","assigned","profiles","spin"];
            function ready(){return admin&&connected&&offset!==null&&timerLoaded&&!timerError&&loaded.length===slots.length&&loaded.every(Boolean)&&!failed;}
            function hostAttendance(){return attendance(presence,access,banned,now());}
            function state(){
                const r=round(),roster=hostAttendance(),online=new Set(roster.uids);
                const active=r&&controlled(r.round),current=active&&sameRound(assigned?.info,r);
                const members=current?assigned.members||{}:{};
                if(!current)offlineSince.clear();
                for(const uid of Object.keys(members)){
                    if(online.has(uid))offlineSince.delete(uid);
                    else if(!offlineSince.has(uid))offlineSince.set(uid,now());
                }
                for(const uid of offlineSince.keys())if(!Object.hasOwn(members,uid))offlineSince.delete(uid);
                const release=new Set(Object.keys(members).filter(uid=>!eligibleUid(uid,access,banned)||(!online.has(uid)&&now()-(offlineSince.get(uid)??now())>=OFFLINE_GRACE)));
                return {r,roster,online,active,current,members,release,waiting:active&&!current,initial:initialUids(r,roster),late:roster.uids.filter(uid=>!Object.hasOwn(members,uid))};
            }
            const name=uid=>((typeof profiles?.[uid]?.displayName==="string"&&profiles[uid].displayName.trim())||"Guest")+" · "+uid.slice(-5);
            function redrawRooms(s){
                const {members,online,late}=s;
                const groups=[...groupMap(members)].sort((a,b)=>a[0]-b[0]);
                const key=JSON.stringify([groups.map(([g,ids])=>[g,ids.map(uid=>[uid,name(uid),online.has(uid)])]),late.map(uid=>[uid,name(uid)])]);
                if(key===displayKey)return;
                displayKey=key;
                const guest=$("cg-move-guest"),destination=$("cg-destination"),priorGuest=guest.value,priorDest=destination.value;
                $("cg-roster").replaceChildren();guest.replaceChildren();destination.replaceChildren();
                function option(select,value,label){const o=document.createElement("option");o.value=String(value);o.textContent=label;select.append(o);}
                option(guest,"","Select an assigned guest");option(destination,"","Select destination group");
                for(const [group,ids] of groups){
                    const item=document.createElement("div");item.className="cg-roster-item";
                    const title=document.createElement("strong");
                    title.textContent="Group "+group+" · "+ids.filter(uid=>online.has(uid)).length+" online / "+ids.length+" assigned";
                    const detail=document.createElement("p");detail.textContent=ids.map(uid=>name(uid)+(online.has(uid)?"":" (offline)")).join(" · ");
                    item.append(title,detail);$("cg-roster").append(item);
                    for(const uid of ids)if(online.has(uid))option(guest,uid,name(uid)+" (Group "+group+")");
                    if(ids.length<capFor(s.r.round)&&ids.some(uid=>online.has(uid)))option(destination,group,"Group "+group+" · "+ids.length+" assigned");
                }
                if(!groups.length){const p=document.createElement("p");p.textContent="No occupied groups yet."; $("cg-roster").append(p);}
                guest.value=priorGuest;destination.value=priorDest;
                put("cg-waiting",late.length?late.length+" waiting: "+late.map(name).join(" · "):"No guests waiting for a group.");
            }
            function render(){
                const s=state(),{r,roster,waiting,current,online,members,late}=s,can=ready();
                put("cg-count",can?String(roster.uids.length):"—");
                PAGES.forEach((p,i)=>put("cg-"+p,["Waters","Shell","Bae Watch"][i]+": "+(can?roster.byPage[i]:"—")));
                put("cg-round",r?"Round "+r.round+" · "+ROUNDS[r.round-1]:timerLoaded?"Waiting for the next event":"Waiting for event timer…");
                $("cg-assign").hidden=!waiting;
                $("cg-assign").disabled=!can||busy||roster.uids.length<2||s.initial.length>MAX_GUESTS;
                $("cg-manage").hidden=!can||!current;
                if(can&&current){
                    const offline=Object.keys(members).filter(uid=>!online.has(uid)).length,rooms=groupMap(members).size;
                    put("cg-room-count",rooms+" occupied groups · "+Object.keys(members).length+" assigned · "+offline+" offline");
                    redrawRooms(s);
                    put("cg-topic-current",assigned.info.topic?.text||"No topic published for this round.");
                    put("cg-topic-latest",spin?.stage==="complete"&&spin.text?"Latest spin: "+spin.text:"Complete both spins in The Waters first.");
                    $("cg-publish-topic").disabled=busy||!usableSpin(spin,assigned);
                    $("cg-place").disabled=busy;
                    const uid=$("cg-move-guest").value,dest=Number($("cg-destination").value);
                    $("cg-move").disabled=busy||!uid||!dest||members[uid]?.group===dest;
                }else displayKey="";
                let msg=!admin?"Sign in as administrator.":!connected?"Offline · assignments paused.":failed||timerError?
                    "Unable to read grouping data. Check the published rules.":!can?"Loading attendance…":
                    errorMessage?errorMessage:busy?"Saving group changes…":!r?"Attendance is ready. Start the event using the timer.":
                    !controlled(r.round)?"Free roam · no group assignments.":current?
                    (late.length?"Late guests are waiting for available seats or a partner.":"Groups are ready. Vacancies are filled automatically.") :
                    roster.uids.length<2?"Waiting for at least two eligible guests.":s.initial.length>MAX_GUESTS?
                    "Attendance exceeds the "+MAX_GUESTS+"-guest assignment limit.":
                    "Settling round attendance · groups will be assigned automatically shortly.";
                put("cg-message",msg);
            }
            async function change(kind,manual=false,payload={}){
                const s=state();
                if(!ready()||!s.active||busy)return;
                if(!manual&&(now()<attemptAfter||now()-seenAt<GRACE_MS||now()-reconnectedAt<GRACE_MS))return;
                if(kind==="initial"&&!canPublishInitial(s,manual))return;
                if(kind!=="initial"&&!s.current)return;
                if(kind==="reconcile"&&!s.late.length&&!s.release.size)return;
                if(kind==="topic"&&!usableSpin(spin,assigned))return;
                // Avoid transactions every tick when a lone arrival has no available seat.
                if(kind==="reconcile"&&!reconcile(assigned,s.online,s.release)){attemptAfter=now()+GRACE_MS;return;}
                const r=s.r,g=gen,candidateSpin=spin;
                busy=true;errorMessage="";render();
                try{
                    const result=await dbSDK.runTransaction(ref(ROOT+"/current"),existing=>{
                        if(g!==gen||!ready()||!sameRound(round(),r))return undefined;
                        const latest=state(),online=latest.online;
                        if(kind==="initial"){
                            if(sameRound(existing?.info,r)||!canPublishInitial(latest,manual))return undefined;
                            return freshRecord(existing,r,latest.initial,dbSDK.serverTimestamp())||undefined;
                        }
                        if(!sameRound(existing?.info,r))return undefined;
                        if(kind==="topic"){
                            if(!usableSpin(spin,existing)||spin.eventId!==candidateSpin.eventId||spin.revision!==candidateSpin.revision)return undefined;
                            return publishTopic(existing,spin,dbSDK.serverTimestamp())||undefined;
                        }
                        if(kind==="move")return moveGuest(existing,payload.uid,payload.destination,online)||undefined;
                        return reconcile(existing,online,latest.release)||undefined;
                    },{applyLocally:false});
                    if(g!==gen)return;
                    if(result.committed)assigned=result.snapshot.val();
                    else if(manual&&kind==="move")errorMessage="Move not made. The destination may be full or the guest may have left.";
                    else if(manual&&kind==="topic")errorMessage="Topic not published. Complete a fresh spin and try again.";
                    attemptAfter=now()+GRACE_MS;
                }catch(error){
                    if(g!==gen)return;
                    console.error("Event grouping:",error?.code,error?.name,error?.message);
                    errorMessage="Unable to save group changes. Check the connection and published eventGroups rules.";
                    attemptAfter=now()+GRACE_MS;
                }finally{if(g===gen){busy=false;render();}}
            }
            function tick(){
                const r=round(),key=r?r.eventId+":"+r.round:"",t=now();
                if(key!==seenKey){
                    // Only carry a recently observed cohort across a consecutive
                    // boundary of the SAME event with a continuously ready host.
                    boundaryCohort=new Set();
                    if(ready()&&t-reconnectedAt>=BOUNDARY_RECENT_MS&&t-seenAt>=BOUNDARY_RECENT_MS&&
                       r&&seenFrame&&r.eventId===seenFrame.eventId&&r.round===seenFrame.round+1){
                        for(const [uid,at] of recentOnline){
                            if(t-at<=BOUNDARY_RECENT_MS&&eligibleUid(uid,access,banned))boundaryCohort.add(uid);
                        }
                    }
                    if(!r||r.eventId!==seenFrame?.eventId)recentOnline.clear();
                    seenFrame=r;seenKey=key;seenAt=t;attemptAfter=0;errorMessage="";
                    offlineSince.clear();displayKey="";rosterKey="";stableSince=t;
                }
                const s=state();
                if(ready()&&r){
                    // Each eligible recipient is marked as observed only when
                    // Firebase attendance is readable and currently live.
                    for(const [uid,at] of recentOnline)if(t-at>BOUNDARY_RECENT_MS||!eligibleUid(uid,access,banned))recentOnline.delete(uid);
                    for(const uid of s.roster.uids)recentOnline.set(uid,t);
                    const sig=JSON.stringify([...s.roster.uids].sort());
                    if(sig!==rosterKey){rosterKey=sig;stableSince=t;}
                }
                render();
                if(s.waiting)void change("initial");
                else if(s.current)void change("reconcile");
            }
            onTick=tick;onConnection=()=>{reconnectedAt=now();offlineSince.clear();clearBoundary();seenKey="";};
            $("cg-assign").addEventListener("click",()=>void change("initial",true));
            $("cg-place").addEventListener("click",()=>void change("reconcile",true));
            $("cg-publish-topic").addEventListener("click",()=>void change("topic",true));
            $("cg-move-guest").addEventListener("change",render);$("cg-destination").addEventListener("change",render);
            $("cg-move").addEventListener("click",()=>{
                const uid=$("cg-move-guest").value,destination=Number($("cg-destination").value);
                if(!uid||!destination)return;
                if(confirm("Move "+name(uid)+" to Group "+destination+"? They can see the destination room's existing messages."))void change("move",true,{uid,destination});
            });
            authSDK.onAuthStateChanged(auth,user=>{
                const g=++gen;offs.splice(0).forEach(off=>off());admin=user?.uid===ADMIN;
                loaded=slots.map(()=>false);failed=false;presence=access=banned=assigned=profiles=spin=null;busy=false;
                seenKey="";errorMessage="";reconnectedAt=now();attemptAfter=0;offlineSince.clear();displayKey="";clearBoundary();
                if(admin){
                    const paths=[ROOT+"/presence","eventAccess","baewatch/bannedUsers",ROOT+"/current","baewatch/profiles","waters/live"];
                    paths.forEach((path,i)=>offs.push(listen(path,value=>{
                        if(g!==gen)return;
                        if(i===0)presence=value;else if(i===1)access=value;else if(i===2)banned=value;
                        else if(i===3)assigned=value;else if(i===4)profiles=value;else spin=value;
                        loaded[i]=true;tick();
                    },error=>{if(g===gen){
                        console.warn("Cattail event groups host:",slots[i],error?.code||error?.name||"",error?.message||"");
                        failed=true;clearBoundary();render();
                    }})));
                }
                tick();
            });
        } else {
            let user=null,gen=0,sessionOff=[],banOff=null,assignmentOff=[];
            let gate=[null,null,null],gateLoaded=[false,false,false],gateError=false;
            let gateOpening=false,gateRetryAt=0,gateRetries=0;
            const GATE_DELAYS=[1500,3000,6000,10000];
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
                paths.forEach((path,i)=>{
                    if(g!==gen)return;
                    const off=listen(path,value=>{
                        if(g!==gen||!eligible())return;
                        if(i===0){info=value;infoLoaded=true;}else{member=value;memberLoaded=true;}
                        render();
                    },error=>{if(g===gen)failSession(i===0?"assignment info":"assigned member",error);});
                    if(g===gen)assignmentOff.push(off);else off();
                });
            }
            function syncGate() {
                if(!passAllowed()) {stopBan();render();return;}
                if(!connected||banOff)return;
                const g=gen,uid=user.uid;
                const off=listen("baewatch/bannedUsers/"+uid,value=>{
                    if(g!==gen||!passAllowed())return;
                    banned=value===true;banLoaded=true;banError=false;
                    if(banned){stopAssignments();dropPresence(true);}
                    else tick();
                    render();
                },error=>{if(g===gen)failSession("ban status",error);});
                if(g===gen)banOff=off;else off();
            }
            // Cancel ALL listeners in the old generation on auth/connection changes
            // or a cancelled read. Clear access and presence before trying again.
            // Retain the same Firebase Auth identity; no access-rule bypass.
            function resetSession(){
                gen++;gateOpening=false;
                sessionOff.splice(0).forEach(off=>off());
                stopBan();
                gate=[null,null,null];gateLoaded=[false,false,false];gateError=false;
                presenceError=false;
            }
            function failSession(label,error){
                console.warn("Cattail event groups:",label,error?.code||error?.name||"",error?.message||"");
                resetSession();gateError=true;
                gateRetryAt=connected&&user&&user.uid!==ADMIN&&gateRetries<GATE_DELAYS.length
                    ?now()+GATE_DELAYS[gateRetries++]:0;
                render();
            }
            async function startSession(){
                if(!connected||!user||user.uid===ADMIN||gateOpening||sessionOff.length||gateError||gateRetryAt)return;
                const g=++gen,uid=user.uid;
                gateOpening=true;
                try{
                    await user.getIdToken();
                    if(g!==gen||!connected||user?.uid!==uid)return;
                    const paths=["eventAccess/status","eventAccess/grants/"+uid+"/version","eventAccess/revoked/"+uid];
                    paths.forEach((path,i)=>{
                        if(g!==gen)return;
                        const off=listen(path,value=>{
                            if(g!==gen)return;
                            gate[i]=value;gateLoaded[i]=true;syncGate();tick();
                        },error=>{if(g===gen)failSession(["guest status","guest grant","guest revocation"][i],error);});
                        if(g===gen)sessionOff.push(off);else off();
                    });
                }catch(error){if(g===gen)failSession("guest token",error);}
                finally{if(g===gen){gateOpening=false;render();}}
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
                put("cg-group",matched?"Group "+member.group+" · "+member.size+(member.size===1?" guest":" guests"):"");
                let msg=!connected?"Offline · reconnecting…":timerError?"Unable to read the event timer.":
                    gateRetryAt?"Rechecking event access and attendance…":gateError||banError?"Unable to verify event access. Refresh or contact the host.":
                    !passAllowed()?"Waiting for an eligible guest session or valid guest pass.":banned?"Group access restricted.":
                    !banLoaded?"Checking event eligibility…":presenceError?"Attendance could not be registered. Retrying…":
                    !presenceRef?"Checking you into the event…":assignmentError?"Unable to read your assignment. Refresh to retry.":
                    !r?"You're checked in for the next event.":!active?"You're checked in · enjoy free roam.":matched?
                    (member.size===1?"Your partner has left. Stay in your group while the host finds another guest.":"Your group is assigned. Enter your private group conversation.") :
                    !infoLoaded||!memberLoaded||!sameRound(info,r)?"Waiting for the host to assign groups…":
                    "Waiting for an available group seat or another guest to form a group.";
                put("cg-message",msg);
                if(matched)announce(user.uid,member,info);
                else notice.hidden=true;
            }
            function tick() {
                if(gateRetryAt&&now()>=gateRetryAt){gateRetryAt=0;gateError=false;}
                void startSession();
                if(eligible()) {
                    beginAssignments();void register();
                    if(presenceRef&&infoLoaded&&memberLoaded)gateRetries=0;
                }
                render();
            }
            onTick=tick;
            onConnection=()=>{
                // Do not keep cancelled or stale listeners after disconnect/reconnect.
                resetSession();gateRetryAt=0;gateRetries=0;
                if(connected)void startSession();
            };
            authSDK.onAuthStateChanged(auth,next=>{
                resetSession();gateRetryAt=0;gateRetries=0;
                user=next;lastNotice="";
                void startSession();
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
