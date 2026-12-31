// CATTAIL | Phase 8G.1 – private event group conversations; recovery for cancelled read listeners.
// Save as event-group-room.js; used only on baewatch-group.html.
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
const SDK="https://www.gstatic.com/firebasejs/11.10.0/";
const ROUNDS=["Roam Round","Hurricane Round","Large Group Round","Small Group Round",
    "One-on-One Round","Hurricane Round","Roam Round","Large Group Round",
    "Small Group Round","One-on-One Round","Hurricane Round","Roam Round"];
const CONTROLLED=[2,3,4,5,6,8,9,10,11];
const ROOT="eventGroupRooms",ID=/^[a-f0-9]{32}$/;
const $=id=>document.getElementById(id);
const put=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value;};
const hide=(id,value)=>{$(id).hidden=value;};
const sameRound=(a,b)=>!!a&&!!b&&a.eventId===b.eventId&&a.round===b.round;
function currentRound(timer,now) {
    if(!timer||!ID.test(timer.eventId||"")||!["running","paused"].includes(timer.mode)||
       !Number.isInteger(timer.elapsedMs)||timer.elapsedMs<0||
       !Number.isFinite(timer.changedAt)||!Number.isFinite(now))return null;
    const elapsed=timer.elapsedMs+(timer.mode==="running"?Math.max(0,now-timer.changedAt):0);
    if(elapsed>=7200000)return null;
    return {eventId:timer.eventId,round:Math.floor(elapsed/600000)+1};
}
function roomFor(info,member,round) {
    if(!sameRound(info,round)||!sameRound(member,round)||!CONTROLLED.includes(round.round)||
       !Number.isInteger(info.groupCount)||!Number.isInteger(member.group)||
       member.group<1||member.group>info.groupCount||
       !Number.isInteger(member.size)||member.size<1||member.size>([3,8].includes(round.round)?6:3))return null;
    return {eventId:round.eventId,round:round.round,group:member.group,size:member.size,
        roundKey:"r"+round.round,groupKey:"g"+member.group,
        path:"messages/"+round.eventId+"/r"+round.round+"/g"+member.group};
}
function delayFor(settings) {
    if(settings?.slowModeEnabled!==true)return 3000;
    const n=settings.slowModeSeconds;
    return Number.isInteger(n)&&n>=3&&n<=60?n*1000:5000;
}
const diagnostic=(label,error)=>console.warn("Cattail group room:",label,error?.code||error?.name||"",error?.message||"");
function clearRoamRoom(){try{sessionStorage.removeItem("cattail.baewatch.room");}catch(_){}}
async function main(){
    const [appSDK,dbSDK,authSDK]=await Promise.all([
        import(SDK+"firebase-app.js"),import(SDK+"firebase-database.js"),import(SDK+"firebase-auth.js")
    ]);
    const app=appSDK.getApps().find(a=>a.name==="[DEFAULT]")||appSDK.initializeApp(CONFIG);
    const db=dbSDK.getDatabase(app),auth=authSDK.getAuth(app);
    const ref=path=>dbSDK.ref(db,path);
    const listen=(path,fn,fail)=>dbSDK.onValue(ref(path),s=>fn(s.val()),fail);
    let user=null,authLoaded=false,connected=false,offset=null,timer=null,timerLoaded=false,timerFailed=false;
    let gateGen=0,gateOff=[],gate=[null,null,null],gateSeen=[false,false,false],gateFailed=false,gateOpening=false;
    const RETRY_DELAYS=[1500,3000,6000,10000];
    let retryCount=0,retryAt=null;
    let protectedGen=0,protectedOff=[],state={},seen=new Set(),failed=false;
    let room=null,entered=null,roomOff=null,roomGen=0,roomReady=false,roomFailed=false;
    let messages=[],nodes=new Map(),busy=false,reactBusy=false,profileBusy=false,navigating=false;
    const now=()=>offset===null?NaN:Date.now()+offset;
    const round=()=>timerLoaded&&!timerFailed?currentRound(timer,now()):null;
    function eligible(){
        if(!user||user.uid===ADMIN||!connected||!gateSeen.every(Boolean)||gateFailed)return false;
        const [status,version,revoked]=gate;
        if(status?.enabled===undefined||status?.enabled===false)return true;
        return status.enabled===true&&ID.test(status.version||"")&&version===status.version&&revoked!==status.version;
    }
    const stopAll=a=>a.splice(0).forEach(off=>off());
    function clearChat(){
        messages=[];nodes.clear();$("gr-messages").replaceChildren();
        const p=document.createElement("p");p.className="gr-empty";p.textContent="Loading your conversation…";
        $("gr-messages").append(p);
    }
    function closeRoom(){
        roomGen++;if(roomOff)roomOff();roomOff=null;room=null;roomReady=false;roomFailed=false;
        clearChat();hide("gr-room",true);$("gr-input").value="";put("gr-feedback","");
    }
    function stopProtected(){
        protectedGen++;stopAll(protectedOff);state={};seen.clear();failed=false;closeRoom();
    }
    // Fail closed. Cancel every old listener and clear any previously displayed
    // messages before re-checking the same identity and assignment. Never sign
    // in another guest or bypass the database's authorization checks.
    function stopAccess(){
        gateGen++;gateOpening=false;stopAll(gateOff);
        gate=[null,null,null];gateSeen=[false,false,false];gateFailed=false;
        stopProtected();
    }
    function accessFailed(label,error){
        diagnostic(label,error);
        stopAccess();gateFailed=true;
        retryAt=connected&&user&&user.uid!==ADMIN&&retryCount<RETRY_DELAYS.length
            ?Date.now()+RETRY_DELAYS[retryCount++]:null;
        render();
    }
    async function startGate(){
        if(!connected||!user||user.uid===ADMIN||gateOpening||gateOff.length||gateFailed||retryAt!==null)return;
        const g=++gateGen,uid=user.uid;
        gateOpening=true;
        try{
            // Wait for the restored Firebase Auth user's token to be ready.
            // The token itself is never stored or logged here.
            await user.getIdToken();
            if(g!==gateGen||uid!==user?.uid||!connected)return;
            const paths=["eventAccess/status","eventAccess/grants/"+uid+"/version","eventAccess/revoked/"+uid];
            paths.forEach((path,i)=>{
                if(g!==gateGen)return;
                const off=listen(path,v=>{
                    if(g!==gateGen)return;
                    gate[i]=v;gateSeen[i]=true;syncProtected();
                },error=>{if(g===gateGen)accessFailed(["guest status","guest grant","guest revocation"][i],error);});
                if(g===gateGen)gateOff.push(off);else off();
            });
        }catch(error){if(g===gateGen)accessFailed("guest token",error);}
        finally{if(g===gateGen){gateOpening=false;render();}}
    }
    function syncProtected(){
        if(!eligible()){if(protectedOff.length||room)stopProtected();render();return;}
        if(protectedOff.length||failed){render();return;}
        const g=protectedGen,uid=user.uid;
        const paths={ban:"baewatch/bannedUsers/"+uid,info:"eventGroups/current/info",
            member:"eventGroups/current/members/"+uid,settings:"baewatch/settings",
            profile:"baewatch/profiles/"+uid,chatRate:ROOT+"/chatRate/"+uid,
            reactionRate:ROOT+"/reactionRate/"+uid};
        for(const [key,path] of Object.entries(paths)){
            if(g!==protectedGen)break;
            const off=listen(path,value=>{
                if(g!==protectedGen||uid!==user?.uid)return;
                state[key]=value;seen.add(key);render();
            },error=>{if(g===protectedGen)accessFailed(key,error);});
            if(g===protectedGen)protectedOff.push(off);else off();
        }
    }
    function refreshButtons(){
        const permitted=roomReady&&!roomFailed&&!!room&&connected&&eligible()&&!failed&&
            state.ban!==true&&state.settings?.chatEnabled===true&&!!state.profile?.displayName&&sameRound(room,round());
        const wait=delayFor(state.settings)-(now()-(state.chatRate?.timestamp||0));
        const reactionWait=1000-(now()-(state.reactionRate?.timestamp||0));
        $("gr-input").disabled=!permitted||busy;
        $("gr-send").disabled=!permitted||busy||wait>0;
        $("gr-send").textContent=permitted&&wait>0?"Wait "+Math.ceil(wait/1000)+"s":"Send ♡";
        $("gr-save").disabled=profileBusy||!room||!connected||state.ban===true||failed;
        for(const node of nodes.values()){
            for(const button of node.buttons)button.disabled=!permitted||reactBusy||reactionWait>0;
        }
    }
    function drawMessages(){
        const container=$("gr-messages");
        const atBottom=container.scrollHeight-container.scrollTop-container.clientHeight<90;
        if(!messages.length){
            clearChat();container.firstChild.textContent="The waters are quiet. Be the first to say hello! ♡";return;
        }
        if(!nodes.size)container.replaceChildren();
        const keep=new Set(messages.map(m=>m.id));
        for(const [id,node] of nodes){if(!keep.has(id)){node.article.remove();nodes.delete(id);}}
        let index=0;
        for(const m of messages){
            let n=nodes.get(m.id);
            if(!n){
                const article=document.createElement("article");article.className="gr-message";
                const header=document.createElement("div");header.className="gr-message-header";
                const name=document.createElement("span");name.className="gr-name";
                const time=document.createElement("span");time.className="gr-time";header.append(name,time);
                const body=document.createElement("p");body.className="gr-text";
                const reactions=document.createElement("div");reactions.className="gr-reactions";
                const buttons=["like","dislike"].map(emoji=>{
                    const button=document.createElement("button");button.type="button";button.className="gr-reaction";
                    button.title=emoji==="like"?"Yes":"No";
                    button.setAttribute("aria-label",button.title);
                    button.addEventListener("click",()=>react(m.id,emoji));
                    reactions.append(button);return button;
                });
                article.append(header,body,reactions);n={article,name,time,body,buttons};nodes.set(m.id,n);
            }
            n.article.classList.toggle("own",m.userId===user?.uid);
            n.name.textContent=(m.displayName||"Guest")+(m.userId===user?.uid?" (You)":"");
            n.time.textContent=Number.isFinite(m.timestamp)?new Date(m.timestamp).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}):"";
            n.body.textContent=typeof m.text==="string"?m.text:"";
            ["like","dislike"].forEach((emoji,i)=>{
                const votes=m.reactions?.[emoji]||{};
                const count=Object.values(votes).filter(v=>v===true).length;
                n.buttons[i].textContent=(emoji==="like"?"👍🏾":"👎🏾")+(count?" "+count:"");
                n.buttons[i].setAttribute("aria-pressed",String(votes[user?.uid]===true));
            });
            if(container.children[index]!==n.article)container.insertBefore(n.article,container.children[index]||null);
            index++;
        }
        if(atBottom)container.scrollTop=container.scrollHeight;
        refreshButtons();
    }
    function openRoom(next){
        if(room?.path===next.path)return;
        closeRoom();room=next;const g=roomGen;
        const q=dbSDK.query(ref(ROOT+"/"+next.path),dbSDK.orderByChild("timestamp"),dbSDK.limitToLast(100));
        const off=dbSDK.onValue(q,snap=>{
            if(g!==roomGen||room?.path!==next.path||!eligible()||!sameRound(next,round()))return;
            const items=[];snap.forEach(child=>{const value=child.val();if(value&&typeof value==="object")items.push({...value,id:child.key});});
            messages=items;roomReady=true;roomFailed=false;entered={...next};
            retryCount=0;retryAt=null;clearRoamRoom();drawMessages();render();
        },error=>{
            if(g!==roomGen)return;
            accessFailed("messages",error);
        });
        if(g===roomGen)roomOff=off;else off();
    }
    function render(){
        if(navigating)return;
        const r=round();
        // A paused timer stays in its current round. Expiry or advance closes the group.
        if(entered&&timerLoaded&&!timerFailed&&offset!==null&&!sameRound(entered,r)){
            navigating=true;closeRoom();clearRoamRoom();location.replace("baewatch.html");return;
        }
        const next=eligible()&&!failed&&state.ban!==true&&
            ["ban","info","member","settings","profile","chatRate","reactionRate"].every(k=>seen.has(k))
            ?roomFor(state.info,state.member,r):null;
        if(room&&(!next||room.path!==next.path))closeRoom();
        if(next&&!room)openRoom(next);
        else if(next&&room?.path===next.path)room.size=next.size;
        if(room&&roomReady&&!roomFailed){
            put("gr-title","Group "+room.group+" ♡");put("gr-round","Round "+room.round+" · "+ROUNDS[room.round-1]);
            put("gr-size",room.size+" assigned "+(room.size===1?"guest":"guests"));hide("gr-room",false);
            const hasName=typeof state.profile?.displayName==="string"&&!!state.profile.displayName;
            hide("gr-profile",hasName);const topic=state.info?.topic;
            const showTopic=typeof topic?.text==="string"&&!!topic.text;
            hide("gr-topic",false);put("gr-topic-text",showTopic?topic.text:"Waiting for the host to publish this round’s topic.");
            $("gr-topic").querySelector("h3").textContent="This round’s discussion topic";
            put("gr-status",state.settings?.chatEnabled!==true?"Chat is currently closed by the host.":!hasName?
                "Choose your display name to join the conversation.":"You're in your assigned group. Guests joining this room can read its earlier messages.");
        }else{
            hide("gr-room",true);put("gr-title","Your Event Group");put("gr-size","");
            put("gr-round",r?"Round "+r.round+" · "+ROUNDS[r.round-1]:"Waiting for the event");
            put("gr-status",!connected?"Offline · reconnecting…":!authLoaded?"Checking your guest session…":
                !user||user.uid===ADMIN?"Return to The Bae Watch to enter as a guest.":retryAt!==null?
                "Rechecking private room access…":gateFailed||failed||timerFailed?
                "Unable to verify room access. Refresh or contact the host.":gateOpening||!gateSeen.every(Boolean)?
                "Checking your guest session…":!eligible()?
                "A valid guest pass is required. Return to The Bae Watch.":state.ban===true?"Group access restricted.":
                !timerLoaded||offset===null?"Synchronizing the event clock…":!r||!CONTROLLED.includes(r.round)?
                "There is no active group round.":roomFailed?"Unable to load this room. Check Firebase rules or refresh.":
                next?"Loading your private conversation…":"Waiting for your group assignment…");
        }
        refreshButtons();
    }
    function actionRoom(){
        if(!room||!roomReady||roomFailed||!eligible()||failed||state.ban===true||
            state.settings?.chatEnabled!==true||!state.profile?.displayName||!sameRound(room,round()))return null;
        return {...room,uid:user.uid,name:state.profile.displayName};
    }
    const rateRecord=(r,id)=>({eventId:r.eventId,roundKey:r.roundKey,groupKey:r.groupKey,messageId:id,timestamp:dbSDK.serverTimestamp()});
    $("gr-profile").addEventListener("submit",async event=>{
        event.preventDefault();const name=$("gr-name").value.trim(),uid=user?.uid;
        if(!name||name.length>30||!uid||!room||!roomReady||!eligible()||state.ban===true||profileBusy)return;
        profileBusy=true;refreshButtons();
        try{await dbSDK.set(ref("baewatch/profiles/"+uid),{displayName:name,updatedAt:dbSDK.serverTimestamp()});
            put("gr-feedback","Your display name is saved.");}catch(error){diagnostic("profile",error);put("gr-feedback","Unable to save your name. Try again.");}
        finally{profileBusy=false;render();}
    });
    $("gr-form").addEventListener("submit",async event=>{
        event.preventDefault();const r=actionRoom(),text=$("gr-input").value.trim();
        if(!r||busy||!text||text.length>500||now()-(state.chatRate?.timestamp||0)<delayFor(state.settings))return;
        busy=true;refreshButtons();
        const id=dbSDK.push(ref(ROOT+"/"+r.path)).key;
        try{
            await dbSDK.update(ref(ROOT),{[r.path+"/"+id]:{userId:r.uid,displayName:r.name,text,timestamp:dbSDK.serverTimestamp()},
                ["chatRate/"+r.uid]:rateRecord(r,id)});
            if(room?.path===r.path&&user?.uid===r.uid){$("gr-input").value="";put("gr-feedback","");$("gr-input").focus();}
        }catch(error){diagnostic("send",error);if(room?.path===r.path)put("gr-feedback","Unable to send. Wait a moment, or check whether the round has ended.");}
        finally{busy=false;refreshButtons();}
    });
    async function react(id,emoji){
        const r=actionRoom(),message=messages.find(m=>m.id===id);
        if(!r||!message||reactBusy||now()-(state.reactionRate?.timestamp||0)<1000)return;
        const active=message.reactions?.[emoji]?.[r.uid]!==true;
        reactBusy=true;refreshButtons();
        try{await dbSDK.update(ref(ROOT),{[r.path+"/"+id+"/reactions/"+emoji+"/"+r.uid]:active?true:null,
            ["reactionRate/"+r.uid]:{...rateRecord(r,id),emoji,active}});}
        catch(error){diagnostic("reaction",error);if(room?.path===r.path)put("gr-feedback","Unable to react. Wait a moment and try again.");}
        finally{reactBusy=false;refreshButtons();}
    }
    listen(".info/connected",value=>{
        connected=value===true;
        if(!connected){retryAt=null;retryCount=0;stopAccess();}
        else void startGate();
        render();
    });
    listen(".info/serverTimeOffset",value=>{offset=Number.isFinite(value)?value:null;render();});
    listen("eventTimer/current",value=>{timer=value;timerLoaded=true;timerFailed=false;render();},
        error=>{diagnostic("timer",error);timerFailed=true;render();});
    authSDK.onAuthStateChanged(auth,value=>{
        stopAccess();entered=null;retryAt=null;retryCount=0;
        user=value;authLoaded=true;void startGate();render();
    },error=>{authLoaded=true;user=null;stopAccess();gateFailed=true;diagnostic("auth",error);render();});
    setInterval(()=>{
        if(retryAt!==null&&Date.now()>=retryAt){
            retryAt=null;gateFailed=false;void startGate();
        }
        render();
    },250);
}
main().catch(error=>{diagnostic("initialization",error);put("gr-status","Unable to initialize the group room. Refresh and try again.");});
