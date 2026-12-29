// CATTAIL | SPIN THE TIDES — Phase 7F, unified wheel and separate host dashboard.
// Replace both existing scripts with their unified versions. Save THIS file as spin-the-tides-live.js.
// Add it as a separate type="module" script at the end of waters.html.
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously, signInWithEmailAndPassword, signOut, setPersistence, browserSessionPersistence } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getDatabase, ref, onValue, runTransaction, serverTimestamp, goOnline, goOffline } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

const firebaseConfig = {
    apiKey: "AIzaSyBsfVPK6wPIPY4EgS47JtBcXTREZmsULrA",
    authDomain: "cattail-events-by-7-of-summers.firebaseapp.com",
    databaseURL: "https://cattail-events-by-7-of-summers-default-rtdb.firebaseio.com",
    projectId: "cattail-events-by-7-of-summers",
    storageBucket: "cattail-events-by-7-of-summers.firebasestorage.app",
    messagingSenderId: "429798304094",
    appId: "1:429798304094:web:3b4774cf4eb99643bc87cf",
    measurementId: "G-0YBBVS0RGG"
};
const ADMIN_UID = "P7fL7YRtZZccVfXiQRvzKtNfso23";
const LIVE_PATH = "waters/live";
const NAMES = ["Icebreakers", "Dive Deeper", "School Me", "The Reef"];
const EMPTY_MASK = "0".repeat(84);
const PHASES = ["offline", "category", "topic", "complete"];
const isInt = (n,min,max) => Number.isInteger(n) && n >= min && n <= max;
const maskIndex = (c,t) => (c-1)*21+t-1;
const availableTopics = (mask,c) => Array.from({length:21},(_,i)=>i+1).filter(t => mask[maskIndex(c,t)] === "0");
const availableCategories = mask => [1,2,3,4].filter(c => availableTopics(mask,c).length);
const markUsed = (mask,c,t) => {
    const i = maskIndex(c,t);
    return mask.slice(0,i)+"1"+mask.slice(i+1);
};
const markUnused = (mask,c,t) => {
    const i = maskIndex(c,t);
    return mask.slice(0,i)+"0"+mask.slice(i+1);
};
const usedCount = mask => Array.from(mask).filter(x=>x==="1").length;
const pick = (list,random) => list[Math.floor(random*list.length)];
const same = (a,b) => a===null && b===null || !!a && !!b && a.eventId===b.eventId && a.revision===b.revision;
const freshId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b=>b.toString(16).padStart(2,"0")).join("");

function validState(s) {
    if (s === null) return true;
    if (!s || typeof s !== "object" || !PHASES.includes(s.stage) ||
        typeof s.eventId!=="string" || !/^[a-f0-9]{32}$/.test(s.eventId) || typeof s.mask!=="string" || !/^[01]{84}$/.test(s.mask) ||
        !isInt(s.revision,1,1e12) || !isInt(s.round,0,84) ||
        !isInt(s.category,0,4) || !isInt(s.topic,0,21) ||
        typeof s.text !== "string" || s.text.length>500 || !Number.isFinite(s.updatedAt)) return false;
    const count=usedCount(s.mask);
    if(s.stage==="offline") return s.category===0 && s.topic===0 && s.text==="" && s.round===0 && s.mask===EMPTY_MASK;
    if(s.stage==="category") return s.category===0 && s.topic===0 && s.text==="" && s.round===count+1 && count<84;
    if(s.stage==="topic") return s.category>0 && s.topic===0 && s.text==="" && s.round===count+1 && availableTopics(s.mask,s.category).length>0;
    return s.round===count && s.category>0 && s.topic>0 && s.text.length>0 && s.mask[maskIndex(s.category,s.topic)]==="1";
}

// Pure state transition. The transaction checks the previously observed revision,
// so two host tabs cannot accidentally perform the same spin twice.
function transition(current,action,random,topics,eventId) {
    const rev=(current?.revision||0)+1;
    const next=(stage,round,category,topic,text,mask,id=current?.eventId)=>({
        eventId:id,revision:rev,stage,round,category,topic,text,mask,updatedAt:serverTimestamp()
    });
    if(action==="start" && (!current || current.stage==="offline"))
        return next("category",1,0,0,"",EMPTY_MASK,eventId);
    if(!current || current.stage==="offline") return undefined;
    if(action==="end") return next("offline",0,0,0,"",EMPTY_MASK);
    if(action==="category" && current.stage==="category") {
        const choice=pick(availableCategories(current.mask),random);
        if(choice) return next("topic",current.round,choice,0,"",current.mask);
    }
    if(action==="topic" && current.stage==="topic") {
        const choice=pick(availableTopics(current.mask,current.category),random);
        const text=topics[current.category-1]?.[choice-1];
        if(choice && text) return next("complete",current.round,current.category,choice,text,markUsed(current.mask,current.category,choice));
    }
    if(action==="next" && current.stage==="complete" && usedCount(current.mask)<84)
        return next("category",current.round+1,0,0,"",current.mask);
    if(action==="restart" && current.stage==="complete" && usedCount(current.mask)===84)
        return next("category",1,0,0,"",EMPTY_MASK,eventId);
    return undefined;
}

async function init() {
    const hostOnly = document.body.hasAttribute("data-tides-host");
    let grid = document.querySelector(".waters-grid");
    const note = document.getElementById("host-setup-note");
    if (hostOnly) {
        try {
            // Read the exact current category lists from Waters, not a second hard-coded copy.
            const response = await fetch("./waters.html", {cache:"no-cache"});
            if(!response.ok) throw Error("Waters unavailable");
            const parsed = new DOMParser().parseFromString(await response.text(),"text/html");
            const source = parsed.querySelector(".waters-grid");
            if(!source) throw Error("Topic lists missing");
            grid=document.createElement("div");grid.className="waters-grid";grid.hidden=true;
            for(const sourceCard of source.querySelectorAll(".category-card")) {
                const card=document.createElement("section");card.className="category-card";
                const h=document.createElement("h2");h.textContent=sourceCard.querySelector("h2")?.textContent.trim()||"";
                const ul=document.createElement("ul");
                for(const sourceTopic of sourceCard.querySelectorAll("ul li")) {
                    const li=document.createElement("li");li.textContent=sourceTopic.textContent.trim();ul.append(li);
                }
                card.append(h,ul);grid.append(card);
            }
            document.getElementById("host-wheel").append(grid);
        } catch(error) {
            note.textContent="Unable to load Waters topics. Refresh after confirming waters.html is published.";
            return;
        }
    }
    if (!grid || !window.CattailTides) {
        if(note)note.textContent="Unable to load the wheel. Confirm both updated JavaScript files are published.";
        return;
    }
    const wheel=window.CattailTides.mount(grid,hostOnly);
    if(!wheel) {
        if(note)note.textContent="No conversation topics found.";
        return;
    }
    if(note)note.hidden=true;
    const cards=Array.from(grid.querySelectorAll(".category-card"));
    const topics=NAMES.map(name=>{
        const card=cards.find(c=>c.querySelector("h2")?.textContent.trim().toLowerCase()===name.toLowerCase());
        return card ? Array.from(card.querySelectorAll("ul li")).map(li=>li.textContent.trim()) : [];
    });
    const topicListReady=topics.every(list=>list.length===21 && list.every(t=>t.length>0 && t.length<=500) && new Set(list).size===21);
    const $=id=>document.getElementById(id);
    let animating=false, displayed=null, displayReady=false;
    let renderGeneration=0;
    function showState(s) {
        if(displayReady && same(displayed,s)) return;
        displayed=s;displayReady=true;
        const token=++renderGeneration;
        animating=false;
        if(!s||s.stage==="offline") {
            wheel.personal();
        } else if(!topicListReady) {
            wheel.unavailable("The live event needs the original four categories with 21 topics each.");
        } else {
            void wheel.showLive(s,()=>{
                if(token!==renderGeneration)return;
                animating=false; renderHost();
            });
            animating=wheel.isAnimating();
        }
        renderHost();
    }
    function unavailable(message,pass=false) {
        renderGeneration++; animating=false; displayed=null;displayReady=false;
        wheel.unavailable(message,pass);
        renderHost();
    }
    const app=hostOnly?null:(getApps().find(a=>a.name==="[DEFAULT]")||initializeApp(firebaseConfig));
    const auth=app?getAuth(app):null, db=app?getDatabase(app):null;
    // Separate session: signing into host controls never signs a guest out of Shell/Bae Watch.
    const hostApp=hostOnly?(getApps().find(a=>a.name==="cattail-bae-admin")||initializeApp(firebaseConfig,"cattail-bae-admin")):null;
    const hostAuth=hostApp?getAuth(hostApp):null, hostDb=hostApp?getDatabase(hostApp):null;
    let guestUser=null, guestConnected=false, gateStatus=null, grantVersion=null, revokedVersion=null;
    let gateLoaded=[false,false,false], gateError=false, guestReadOff=null, guestReadToken=0, guestWatchOff=[], guestGeneration=0;
    let guestLive=null, guestLiveLoaded=false, guestReadError=false, signingGuest=false, guestAuthError=false;
    let hostUser=null, hostConnected=false, hostLoaded=false, hostState=null, hostError=false, hostOff=null, hostConnectionOff=null, hostGeneration=0;
    let hostAuthReady=false, hostBusy=false, loginBusy=false, hostMessage="";
    const actions={
        offline:["start","Start Live Event ♒︎"],category:["category","Spin for Category ♒︎"],
        topic:["topic","Spin for Topic ♒︎"],complete:["next","Start Next Round ♡"]
    };
    function isHost() {return hostUser?.uid===ADMIN_UID;}
    function readyHost() {return isHost() && hostConnected && hostLoaded && !hostError;}
    function guestAllowed() {
        if(!guestUser||!guestConnected) return false;
        if(guestUser.uid===ADMIN_UID) return true;
        if(!gateLoaded.every(Boolean)||gateError) return false;
        if(gateStatus===null||gateStatus?.enabled===false||gateStatus?.enabled===undefined) return true;
        return gateStatus.enabled===true && typeof gateStatus.version==="string" &&
            grantVersion===gateStatus.version && revokedVersion!==gateStatus.version;
    }
    function render() {
        if(hostOnly) {
            if(!isHost()) return unavailable("Sign in as administrator to host a live event.");
            if(!readyHost()) return unavailable(hostError?"Unable to read the live event. Check your published Waters rules.":"Connecting host session…");
            return showState(hostState);
        }
        if(guestAuthError) return unavailable("Unable to connect as a guest. Refresh to retry.");
        if(!guestUser||!guestConnected) return unavailable("Checking live event · Personal spins available.");
        if(gateError) return unavailable("Unable to verify event access. Refresh to retry.");
        if(!guestAllowed()) {
            if(gateLoaded.every(Boolean)&&gateStatus?.enabled===true) return unavailable("A valid guest pass is required for live rounds.",true,"Guest pass required");
            return unavailable("Checking event access · Personal spins available.");
        }
        if(guestReadError) return unavailable("Live event unavailable. Personal spins available.",gateStatus?.enabled===true);
        if(!guestLiveLoaded) return unavailable("Loading live round · Personal spins available.");
        showState(guestLive);
    }
    function stopGuestRead() {
        guestReadToken++;
        if(guestReadOff) guestReadOff();
        guestReadOff=null;guestLive=null;guestLiveLoaded=false;guestReadError=false;
    }
    function refreshGuest(retry=false) {
        if(!guestAllowed()) {stopGuestRead();render();return;}
        if(guestReadOff) {render();return;}
        if(guestReadError&&!retry) {render();return;}
        guestReadError=false;
        const token=++guestReadToken;
        guestReadOff=onValue(ref(db,LIVE_PATH),snapshot=>{
            if(token!==guestReadToken||!guestAllowed()) return;
            const value=snapshot.val();
            guestLiveLoaded=validState(value);guestLive=guestLiveLoaded?value:null;guestReadError=!guestLiveLoaded;
            render();
        },()=>{
            if(token!==guestReadToken) return;
            stopGuestRead();guestReadError=true;render();
        });
        render();
    }
    if(!hostOnly) {
    onValue(ref(db,".info/connected"),snap=>{
        guestConnected=snap.val()===true;refreshGuest(true);
    });
    onAuthStateChanged(auth,async user=>{
        const g=++guestGeneration;
        guestWatchOff.splice(0).forEach(off=>off());
        stopGuestRead();guestUser=user;gateLoaded=[false,false,false];gateStatus=grantVersion=revokedVersion=null;gateError=false;guestAuthError=false;
        if(!user) {
            render();
            if(!signingGuest) {
                signingGuest=true;
                try {await signInAnonymously(auth);}
                catch{guestAuthError=true;render();}
                finally{signingGuest=false;}
            }
            return;
        }
        const paths=["eventAccess/status","eventAccess/grants/"+user.uid+"/version","eventAccess/revoked/"+user.uid];
        paths.forEach((path,i)=>guestWatchOff.push(onValue(ref(db,path),snap=>{
            if(g!==guestGeneration)return;
            if(i===0)gateStatus=snap.val();else if(i===1)grantVersion=snap.val();else revokedVersion=snap.val();
            gateLoaded[i]=true;refreshGuest(true);
        },()=>{if(g===guestGeneration){gateError=true;refreshGuest();}})));
        refreshGuest(true);
    });

    }
    // Host controls are merely the interface. Firebase rules enforce every write.
    function hostAction() {
        if(hostState?.stage==="complete"&&usedCount(hostState.mask)===84)return ["restart","Reset and Play Again ♡"];
        return actions[hostState?.stage||"offline"];
    }
    function renderHost() {
        if(!hostOnly)return;
        $("lt-login").hidden=!hostAuthReady||isHost();
        $("lt-controls").hidden=!isHost();
        $("lt-signin").disabled=!hostAuthReady||loginBusy;
        $("lt-email").disabled=$("lt-password").disabled=loginBusy;
        const [action,label]=hostAction();
        $("lt-action").textContent=label;
        $("lt-action").disabled=!readyHost()||!topicListReady||hostBusy||animating;
        $("lt-action").dataset.action=action;
        $("lt-end").hidden=!hostState||hostState.stage==="offline";
        $("lt-end").disabled=!readyHost()||hostBusy||animating;
        $("lt-signout").disabled=hostBusy||loginBusy;
        const history=$("lt-history");
        history.hidden=!readyHost();
        const mask=readyHost()?(hostState?.mask||EMPTY_MASK):EMPTY_MASK;
        const count=usedCount(mask);
        $("lt-history-title").textContent="Played topics ("+count+"/84)";
        const list=$("lt-history-list");
        // Avoid re-rendering the list when only the connection or button state changes.
        if(list.dataset.mask!==mask) {
            list.dataset.mask=mask;
            list.replaceChildren();
            for(let c=1;c<=4;c++)for(let t=1;t<=21;t++)if(mask[maskIndex(c,t)]==="1") {
                const li=document.createElement("li");
                li.textContent=NAMES[c-1]+" · "+topics[c-1][t-1];
                list.append(li);
            }
        }
        $("lt-history-empty").hidden=count!==0;
        $("lt-host-note").textContent=hostMessage||(!hostAuthReady?"Checking host session…":!isHost()?"Use your existing Cattail administrator email and password.":!topicListReady?"Live rounds need the original four categories with 21 unique topics each.":!readyHost()?"Connecting host controls…":animating?"Wait for the wheel to finish.":"Host connected. Guests receive the shared results.");
    }
    if(hostOnly) {
    onAuthStateChanged(hostAuth,user=>{
        const g=++hostGeneration;
        if(hostOff)hostOff();hostOff=null;
        if(hostConnectionOff)hostConnectionOff();hostConnectionOff=null;
        hostConnected=false;hostState=null;hostLoaded=false;hostError=false;hostUser=user;hostAuthReady=true;
        if(user&&user.uid!==ADMIN_UID){hostMessage="This account does not have host access.";void signOut(hostAuth).catch(()=>{});}
        if(isHost()) {
            // Only an authenticated administrator opens the extra host connection.
            goOnline(hostDb);
            hostConnectionOff=onValue(ref(hostDb,".info/connected"),snap=>{
                if(g!==hostGeneration)return;
                hostConnected=snap.val()===true;render();renderHost();
            });
            hostOff=onValue(ref(hostDb,LIVE_PATH),snap=>{
                if(g!==hostGeneration||!isHost())return;
                const value=snap.val(); hostLoaded=validState(value);hostState=hostLoaded?value:null;hostError=!hostLoaded;render();renderHost();
            },()=>{if(g===hostGeneration){hostError=true;hostLoaded=false;render();renderHost();}});
        } else goOffline(hostDb);
        render();renderHost();
    });
    $("lt-login").addEventListener("submit",async event=>{
        event.preventDefault();if(!hostAuthReady||loginBusy)return;
        loginBusy=true;hostMessage="Signing in…";renderHost();
        try {
            await setPersistence(hostAuth,browserSessionPersistence);
            const result=await signInWithEmailAndPassword(hostAuth,$("lt-email").value.trim(),$("lt-password").value);
            if(result.user.uid!==ADMIN_UID){await signOut(hostAuth);hostMessage="This account does not have host access.";}
            else hostMessage="";
        }catch{hostMessage="Unable to sign in. Check your administrator email and password.";}
        finally{$("lt-password").value="";loginBusy=false;renderHost();}
    });
    $("lt-signout").addEventListener("click",async()=>{
        if(hostBusy)return;
        try{await signOut(hostAuth);hostMessage="Signed out. The event remains in its current state.";}
        catch{hostMessage="Unable to sign out. Try again.";}
        render();renderHost();
    });
    async function perform(action) {
        if(!readyHost()||hostBusy||animating||(!topicListReady&&action!=="end"))return;
        if(action==="end"&&!confirm("End the live round for all guests?"))return;
        if(action==="restart"&&!confirm("Reset all 84 shared topics and begin a new event?"))return;
        hostBusy=true;hostMessage="Saving…";renderHost();
        const expected=hostState, g=hostGeneration, random=Math.random(), id=freshId();
        try {
            const result=await runTransaction(ref(hostDb,LIVE_PATH),current=>{
                if(g!==hostGeneration||!isHost()||!same(expected,current)||!validState(current))return undefined;
                return transition(current,action,random,topics,id);
            },{applyLocally:false});
            if(g!==hostGeneration)return;
            hostMessage=result.committed?"": "The live round changed in another host tab. Use the current controls.";
        }catch(error){
            console.error("Live Tides host action:",error?.code||"write error");
            if(g===hostGeneration)hostMessage="Unable to save the round. Check connection and Firebase Waters rules.";
        }finally{hostBusy=false;renderHost();}
    }
    $("lt-action").addEventListener("click",()=>perform($("lt-action").dataset.action));
    $("lt-end").addEventListener("click",()=>perform("end"));
    }
    render();renderHost();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>void init(),{once:true});
else void init();
