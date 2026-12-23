// CATTAIL EVENTS | THE BAE WATCH ADMIN
// This dashboard uses your existing Firebase administrator UID and database rules.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut,
    setPersistence, browserSessionPersistence } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getDatabase, ref, onValue, query, orderByChild, limitToLast,
    update, remove, runTransaction } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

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
const MAIN = "main-lounge";
const PERMANENT = ["shallows", "deep-end", "cove", "lagoon"];
const CUSTOM = Array.from({ length: 20 }, (_, i) => "custom-" + String(i+1).padStart(2,"0"));
const ROOM_IDS = [MAIN, ...PERMANENT, ...CUSTOM];
const BASE = "baewatch";
const app = initializeApp(firebaseConfig, "cattail-bae-admin");
const auth = getAuth(app);
const db = getDatabase(app);
const $ = id => document.getElementById(id);
const SOURCES = ["settings", "rooms", "profiles", "presence", "members", "bannedUsers"];

let state = {};
let loaded = new Set();
let subscriptions = [];
let messageOff = null, messageGeneration = 0, generation = 0;
let selectedRoom = MAIN, messages = {}, messagesLoaded = false, messageError = false;
let admin = null, connected = false, busy = false, authBusy = false, authReady = false;
let readError = false, loginError = "", limitDirty = false;

// Always render database-supplied names, descriptions and messages as text.
const node = (tag, text = "", cls = "") => {
    const element = document.createElement(tag);
    if (text !== "") element.textContent = text;
    if (cls) element.className = cls;
    return element;
};
const entries = value => Object.entries(value && typeof value === "object" ? value : {});
const room = id => state.rooms?.[id];
const roomName = id => room(id)?.name || (id === MAIN ? "The Main Lounge" : id);
const banned = uid => state.bannedUsers?.[uid] === true;
const nameOf = uid => state.profiles?.[uid]?.displayName || "Unnamed guest";
const isCustom = id => CUSTOM.includes(id) && room(id)?.permanent === false;
const capacity = id => PERMANENT.includes(id) ? 6 :
    isCustom(id) && Number.isInteger(room(id).capacity) && room(id).capacity >= 2 && room(id).capacity <= 10
        ? room(id).capacity : 0;
const ready = () => Boolean(admin?.uid === ADMIN_UID && connected && loaded.size === SOURCES.length && !readError);
const writable = () => ready() && !busy;

function status(text, kind = "") {
    const e = $("dashboard-status");
    e.className = "status" + (kind ? " " + kind : "");
    e.textContent = text;
}
function loginStatus(text, kind = "") {
    const e = $("login-status");
    e.className = "status login-status" + (kind ? " " + kind : "");
    e.textContent = text;
}
function loginControls() {
    $("login-button").disabled = !authReady || authBusy;
    $("admin-email").disabled = authBusy;
    $("admin-password").disabled = authBusy;
    $("login-button").textContent = authBusy ? "Signing In..." : "Sign In ♡";
}
function control(label, action, cls = "", enabled = true) {
    const b = node("button", label, cls);
    b.type = "button";
    b.disabled = !writable() || !enabled;
    b.addEventListener("click", action);
    return b;
}
function pill(label, off = false) {
    return node("span", label, "pill" + (off ? " off" : ""));
}
function empty(container, text) {
    container.replaceChildren(node("p", text, "empty"));
}
function roomSeats(id) {
    if (!room(id)?.active || state.settings?.breakoutRoomsEnabled !== true) return [];
    return entries(state.members?.[id]).filter(([slot, seat]) =>
        /^s(?:[1-9]|10)$/.test(slot) &&
        Number(slot.slice(1)) <= capacity(id) && seat?.uid && seat?.connectionId &&
        !banned(seat.uid) && state.presence?.[seat.uid]?.[seat.connectionId])
        .map(([, seat]) => seat);
}
function onlineUsers() {
    return entries(state.presence).filter(([uid, connections]) =>
        !banned(uid) && entries(connections).length > 0);
}
function roomLocations(uid) {
    return ROOM_IDS.slice(1).filter(id => roomSeats(id).some(seat => seat.uid === uid));
}
function stats() {
    const online = onlineUsers();
    const inRooms = new Set(ROOM_IDS.slice(1).flatMap(id => roomSeats(id).map(s => s.uid)));
    $("stat-online").textContent = String(online.length);
    $("stat-in-rooms").textContent = String(inRooms.size);
    $("stat-custom").textContent = String(CUSTOM.filter(isCustom).length);
    $("stat-banned").textContent = String(entries(state.bannedUsers).filter(([, v]) => v === true).length);
}

async function perform(label, work) {
    if (!writable()) return;
    const g = generation;
    busy = true;
    status(label + "...");
    render();
    try {
        const result = await work();
        if (generation === g) status(result === false ? "No change was made. Refresh the dashboard and try again." : label + " complete. ♡", result === false ? "error" : "success");
    } catch (error) {
        console.error("Bae Watch admin:", error);
        if (generation === g) status("Action failed. Check your connection and administrator permissions. (" + (error.code || "unknown error") + ")", "error");
    } finally {
        if (generation === g) {
            busy = false;
            render();
        }
    }
}
const change = patch => update(ref(db, BASE), patch);

function renderSettings() {
    const parent = $("settings-list");
    parent.replaceChildren();
    const specs = [
        ["chatEnabled", "Live chatting", "Allow guests to send messages."],
        ["breakoutRoomsEnabled", "Breakout sessions", "Closing sessions returns guests to the lounge."],
        ["roomCreationEnabled", "Guest-created rooms", "Allow guests to create new breakout rooms."]
    ];
    for (const [key, title, description] of specs) {
        const enabled = state.settings?.[key] === true;
        const row = node("div", "", "setting");
        const info = node("div");
        info.append(node("h3", title), node("p", description, "subtle"), pill(enabled ? "Enabled" : "Disabled", !enabled));
        row.append(info, control(enabled ? "Disable" : "Enable", () => {
            if (!writable()) return;
            if (enabled && key === "breakoutRoomsEnabled" && !confirm("Close all breakout sessions and return guests to the lounge?")) return;
            perform(enabled ? "Setting disabled" : "Setting enabled", () => change({ ["settings/" + key]: !enabled }));
        }, enabled ? "" : "primary"));
        parent.append(row);
    }
    if (!limitDirty) $("room-limit").value = Number.isInteger(state.settings?.maxCustomRooms) ? state.settings.maxCustomRooms : 20;
    $("room-limit").disabled = !writable();
    $("save-limit").disabled = !writable();
}
function renderRooms() {
    const parent = $("room-list-admin");
    parent.replaceChildren();
    for (const id of ROOM_IDS) {
        const r = room(id);
        if (!r) continue;
        const open = r.active === true && (id === MAIN || state.settings?.breakoutRoomsEnabled === true);
        const seats = roomSeats(id);
        const card = node("div", "", "entry");
        const head = node("div", "", "entry-head");
        const info = node("div");
        info.append(node("h3", roomName(id)), node("p", id === MAIN ? "Main conversation" : (isCustom(id) ? "Guest-created room" : "Permanent room"), "subtle"));
        head.append(info, pill(open ? "Open" : "Closed", !open));
        card.append(head);
        if (r.description) card.append(node("p", r.description));
        if (id === MAIN) {
            const lounge = onlineUsers().filter(([uid, connections]) =>
                entries(connections).some(([connectionId]) =>
                    !ROOM_IDS.slice(1).some(rid => roomSeats(rid).some(s => s.uid === uid && s.connectionId === connectionId)))).length;
            card.append(node("p", lounge + " guests in lounge", "accent"));
        } else {
            card.append(node("p", seats.length + " / " + capacity(id) + " guests", "accent"));
            if (seats.length) card.append(node("p", seats.map(s => nameOf(s.uid)).join(" · "), "subtle"));
        }
        const actions = node("div", "", "actions");
        actions.append(control("View Chat", () => selectRoom(id)));
        if (id !== MAIN) {
            actions.append(control(r.active === true ? "Close Room" : "Open Room", () => {
                const desired = r.active !== true;
                if (!writable() || (!desired && !confirm("Close " + roomName(id) + "? Guests will return to the lounge."))) return;
                // Update an existing room only. Never recreate a concurrently deleted room.
                perform(desired ? "Room opened" : "Room closed", async () => {
                    const result = await runTransaction(ref(db, BASE + "/rooms/" + id), existing => {
                        if (!existing || existing.createdBy !== r.createdBy || existing.name !== r.name) return;
                        return { ...existing, active: desired };
                    }, { applyLocally: false });
                    return result.committed;
                });
            }, r.active === true ? "" : "primary"));
        }
        if (isCustom(id)) {
            actions.append(control("Delete Room", () => {
                if (!writable() || !isCustom(id)) return;
                if (!confirm("Permanently delete " + roomName(id) + ", its messages and reservations? This cannot be undone.")) return;
                perform("Room deleted", () => change({ ["rooms/" + id]: null, ["members/" + id]: null, ["messages/" + id]: null }));
            }, "danger"));
        }
        card.append(actions);
        parent.append(card);
    }
    if (!parent.children.length) empty(parent, "No rooms found.");
}
function renderGuests() {
    const parent = $("guest-list-admin");
    const filter = $("guest-search").value.trim().toLowerCase();
    const online = new Set(onlineUsers().map(([uid]) => uid));
    const ids = [...new Set([
        ...entries(state.profiles).map(([uid]) => uid),
        ...entries(state.presence).map(([uid]) => uid),
        ...entries(state.bannedUsers).filter(([, v]) => v === true).map(([uid]) => uid)
    ])].filter(uid => !filter || (nameOf(uid) + " " + uid).toLowerCase().includes(filter))
       .sort((a,b) => Number(online.has(b)) - Number(online.has(a)) || nameOf(a).localeCompare(nameOf(b)));
    parent.replaceChildren();
    for (const uid of ids) {
        const isBanned = banned(uid);
        const card = node("div", "", "entry");
        const head = node("div", "", "entry-head");
        head.append(node("h3", nameOf(uid)), pill(isBanned ? "Blocked" : online.has(uid) ? "Online" : "Offline", isBanned || !online.has(uid)));
        const locations = roomLocations(uid);
        card.append(head, node("p", uid, "uid"));
        if (online.has(uid)) card.append(node("p", locations.length ? locations.map(roomName).join(" · ") : "The Main Lounge", "subtle"));
        const actions = node("div", "", "actions");
        if (uid !== ADMIN_UID) actions.append(control(isBanned ? "Unban Guest" : "Ban Guest", () => {
            if (!writable() || uid === ADMIN_UID) return;
            if (!confirm((isBanned ? "Restore access for " : "Block access for ") + nameOf(uid) + "?")) return;
            perform(isBanned ? "Guest unbanned" : "Guest banned", () => change(isBanned
                ? { ["bannedUsers/" + uid]: null }
                : { ["bannedUsers/" + uid]: true, ["presence/" + uid]: null }));
        }, isBanned ? "primary" : "danger"));
        else actions.append(node("span", "Administrator account", "subtle"));
        card.append(actions);
        parent.append(card);
    }
    if (!ids.length) empty(parent, filter ? "No matching guests." : "No guest profiles yet.");
}
function renderRoomSelect() {
    const select = $("message-room");
    const ids = ROOM_IDS.filter(id => id === MAIN || room(id));
    if (!ids.includes(selectedRoom)) selectRoom(MAIN);
    const options = ids.map(id => {
        const op = node("option", roomName(id));
        op.value = id;
        return op;
    });
    select.replaceChildren(...options);
    select.value = selectedRoom;
    select.disabled = !admin || !connected || busy || readError;
}
function renderMessages() {
    const parent = $("message-list-admin");
    $("clear-room").disabled = !writable() || !messagesLoaded || messageError;
    $("clear-all").disabled = !writable();
    if (messageError) return empty(parent, "Could not read this conversation. Try selecting the room again.");
    if (!messagesLoaded) return empty(parent, "Loading messages...");
    const items = entries(messages).sort((a,b) => Number(b[1]?.timestamp || 0) - Number(a[1]?.timestamp || 0) || b[0].localeCompare(a[0]));
    parent.replaceChildren();
    if (!items.length) return empty(parent, "No messages in this conversation.");
    const id = selectedRoom;
    for (const [key, m] of items) {
        if (!m || typeof m !== "object") continue;
        const card = node("div", "", "entry");
        const head = node("div", "", "message-head");
        const date = new Date(Number(m.timestamp));
        head.append(node("strong", m.displayName || nameOf(m.userId)), node("span", Number.isFinite(date.getTime()) ? date.toLocaleString() : "Unknown time", "subtle"));
        card.append(head, node("p", m.text || "", "message-text"));
        const actions = node("div", "", "actions");
        actions.append(control("Delete Message", () => {
            if (!writable() || selectedRoom !== id || !confirm("Permanently delete this message?")) return;
            perform("Message deleted", () => remove(ref(db, BASE + "/messages/" + id + "/" + key)));
        }, "danger"));
        card.append(actions);
        parent.append(card);
    }
}
function render() {
    $("connection-label").textContent = !connected ? "● Offline — controls paused" :
        readError ? "● Access error — controls paused" :
        loaded.size < SOURCES.length ? "● Loading event data..." : "● Connected to Firebase";
    if (!admin) return;
    if (ready() && $("dashboard-status").textContent === "Loading event data...") status("Dashboard ready. ♡", "success");
    if (loaded.size === SOURCES.length) stats();
    renderSettings();
    renderRooms();
    renderGuests();
    renderRoomSelect();
    renderMessages();
}
function selectRoom(id) {
    if (!ROOM_IDS.includes(id) || (id !== MAIN && !room(id)) || !admin) return;
    if (messageOff) messageOff();
    messageOff = null;
    selectedRoom = id;
    messages = {};
    messagesLoaded = false;
    messageError = false;
    $("message-room").value = id;
    const g = generation, mg = ++messageGeneration;
    renderMessages();
    messageOff = onValue(query(ref(db, BASE + "/messages/" + id), orderByChild("timestamp"), limitToLast(100)), snap => {
        if (g !== generation || mg !== messageGeneration) return;
        messages = snap.val() || {};
        messagesLoaded = true;
        renderMessages();
    }, error => {
        if (g !== generation || mg !== messageGeneration) return;
        console.error("Message listener:", error);
        messageError = true;
        renderMessages();
    });
}
function stopDashboard() {
    generation++;
    messageGeneration++;
    subscriptions.splice(0).forEach(off => off());
    if (messageOff) messageOff();
    messageOff = null;
    state = {}; loaded = new Set(); messages = {};
    messagesLoaded = messageError = readError = connected = busy = limitDirty = false;
    selectedRoom = MAIN;
    admin = null;
    $("dashboard").hidden = true;
    $("login-panel").hidden = false;
    $("session-label").textContent = "";
    $("guest-search").value = "";
    for (const id of ["settings-list", "room-list-admin", "guest-list-admin", "message-list-admin"]) $(id).replaceChildren();
    for (const id of ["stat-online","stat-in-rooms","stat-custom","stat-banned"]) $(id).textContent = "—";
    $("message-room").replaceChildren();
}
function startDashboard(user) {
    stopDashboard();
    admin = user;
    $("login-panel").hidden = true;
    $("dashboard").hidden = false;
    $("session-label").textContent = user.email || "Administrator";
    status("Loading event data...");
    const g = generation;
    subscriptions.push(onValue(ref(db, ".info/connected"), snap => {
        if (g !== generation) return;
        connected = snap.val() === true;
        render();
    }));
    for (const key of SOURCES) {
        subscriptions.push(onValue(ref(db, BASE + "/" + key), snap => {
            if (g !== generation) return;
            state[key] = snap.val() || {};
            loaded.add(key);
            render();
            if (ready() && $("dashboard-status").textContent === "Loading event data...")
                status("Dashboard ready. ♡", "success");
        }, error => {
            if (g !== generation) return;
            console.error("Admin listener:", key, error);
            readError = true;
            status("Administrator access denied or data unavailable. Confirm your published Firebase rules and account.", "error");
            render();
        }));
    }
    selectRoom(MAIN);
    render();
}

$("login-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!authReady || authBusy) return;
    authBusy = true;
    loginError = "";
    loginStatus("Signing in...");
    loginControls();
    try {
        const result = await signInWithEmailAndPassword(auth, $("admin-email").value.trim(), $("admin-password").value);
        if (result.user.uid !== ADMIN_UID) {
            loginError = "This account is not authorized to administer The Bae Watch.";
            await signOut(auth);
            loginStatus(loginError, "error");
        }
    } catch (error) {
        console.error("Admin login:", error.code || error.message);
        loginError = "Unable to sign in. Check your administrator email and password.";
        loginStatus(loginError, "error");
    } finally {
        $("admin-password").value = "";
        authBusy = false;
        loginControls();
    }
});
$("logout-button").addEventListener("click", async () => {
    try { loginError = ""; await signOut(auth); }
    catch (error) { console.error(error); status("Could not sign out. Try again.", "error"); }
});
$("guest-search").addEventListener("input", renderGuests);
$("message-room").addEventListener("change", event => selectRoom(event.target.value));
$("room-limit").addEventListener("input", () => { limitDirty = true; });
$("limit-form").addEventListener("submit", event => {
    event.preventDefault();
    const value = Number($("room-limit").value);
    if (!writable() || $("room-limit").value === "" || !Number.isInteger(value) || value < 0 || value > 20) return;
    perform("Room limit saved", async () => {
        await change({ "settings/maxCustomRooms": value });
        limitDirty = false;
    });
});
$("clear-room").addEventListener("click", () => {
    const id = selectedRoom;
    if (!writable() || !messagesLoaded || messageError || !confirm("Permanently erase all messages in " + roomName(id) + "?")) return;
    perform("Conversation cleared", () => remove(ref(db, BASE + "/messages/" + id)));
});
$("clear-all").addEventListener("click", () => {
    if (!writable()) return;
    if (prompt("This permanently erases all Bae Watch conversations and disables chatting. Type CLEAR ALL to confirm.") !== "CLEAR ALL") return;
    perform("Chat history cleared", () => change({ "messages": null, "settings/chatEnabled": false }));
});

(async () => {
    try {
        // Separate named app and session persistence keep the guest login independent.
        await setPersistence(auth, browserSessionPersistence);
        authReady = true;
        loginControls();
        onAuthStateChanged(auth, async user => {
            if (user?.uid === ADMIN_UID) {
                loginError = "";
                startDashboard(user);
            } else {
                stopDashboard();
                if (user) {
                    loginError = "This account is not authorized to administer The Bae Watch.";
                    loginStatus(loginError, "error");
                    try { await signOut(auth); } catch (error) { console.error(error); }
                } else {
                    loginStatus(loginError || "Use your existing Shell administrator email and password.", loginError ? "error" : "");
                }
            }
        }, error => {
            console.error("Admin authentication:", error);
            stopDashboard();
            loginStatus("Authentication failed. Refresh to retry.", "error");
        });
    } catch (error) {
        console.error("Firebase initialization:", error);
        loginStatus("Unable to initialize Firebase. Refresh or try another browser.", "error");
    }
})();
