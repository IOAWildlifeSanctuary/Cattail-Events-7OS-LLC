// CATTAIL EVENTS | THE BAE WATCH — permanent breakout rooms
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getDatabase, ref, onValue, push, set, query, orderByChild, limitToLast,
    serverTimestamp, onDisconnect, remove, runTransaction } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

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


const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const $ = id => document.getElementById(id);
const MAIN = "main-lounge";
const ROOM_IDS = ["shallows", "deep-end", "cove", "lagoon"];
const SLOTS = ["s1", "s2", "s3", "s4", "s5", "s6"];
const ICONS = { shallows: "🌊", "deep-end": "🐚", cove: "🌴", lagoon: "♡" };

const nameInput = $("display-name");
const saveButton = $("save-name");
const input = $("message-input");
const sendButton = $("send-message");
const chat = $("chat-messages");
const roomList = $("room-list");
const returnButton = $("return-lounge");
const notice = document.querySelector(".setup-notice");

const style = document.createElement("style");

style.textContent = `

    .bae-feedback {
        background-color: #92243E;
        color: #FFFFFF;
        padding: 12px;
        border-radius: 6px;
        margin: 12px 0;
        font-size: 13px;
        line-height: 1.5;
        overflow-wrap: anywhere;
    }

    .bae-feedback.success {
        background-color: #FFB875;
        color: #92243E;
    }

    .bae-feedback[hidden] {
        display: none;
    }

    .live-message {
        background-color: #92243E;
        color: #FFFFFF;
        padding: 14px;
        margin-bottom: 12px;
        border-radius: 8px;
        overflow-wrap: anywhere;
    }

    .live-message.own-message {
        border: 2px solid #FFB875;
    }

    .live-message-header {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 8px;
    }

    .live-message-name {
        color: #FFB875;
        font-size: 14px;
        font-weight: bold;
    }

    .live-message-time {
        color: #FFFFFF;
        font-size: 11px;
        opacity: 0.8;
    }

    .live-message-text {
        font-size: 15px;
        line-height: 1.5;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
    }

    .chat-empty {
        padding: 25px 10px;
        text-align: center;
        font-style: italic;
        line-height: 1.5;
    }

    button:disabled,
    input:disabled,
    select:disabled {
        opacity: 0.55;
        cursor: not-allowed;
    }

    button:disabled:hover {
        transform: none;
    }

    #chat-messages {
        overflow-y: auto;
        max-height: 450px;
        min-height: 250px;
    }

`;

document.head.appendChild(style);


// Keep feedback below the forms rather than squeezing the input row.
const extraStyle = document.createElement("style");
extraStyle.textContent = `
    .room-feedback { margin: 12px 0; line-height: 1.5; }
    .breakout-room.active { border-color: #FFB875; }
    .breakout-room .join-button:disabled { opacity: .65; }
    .chat-messages .live-message-time { flex-shrink: 0; }
`;
document.head.appendChild(extraStyle);
function feedbackAfter(element) {
    const p = document.createElement("p");
    p.className = "bae-feedback";
    p.setAttribute("role", "status");
    p.hidden = true;
    element.insertAdjacentElement("afterend", p);
    return p;
}
const profileFeedback = feedbackAfter($("profile-form"));
const chatFeedback = feedbackAfter($("chat-form"));
const roomFeedback = feedbackAfter(roomList);
function feedback(el, message = "", success = false) {
    el.textContent = message;
    el.hidden = !message;
    el.classList.toggle("success", success);
}

let user = null, displayName = "", connected = false, banned = false;
let profileLoaded = false, banLoaded = false, settingsLoaded = false;
let roomsLoaded = false, presenceLoaded = false, membersLoaded = false;
let settings = {}, rooms = {}, presence = {}, members = {};
let saving = false, sending = false, switching = false, signingIn = false;
let roomId = MAIN, reservation = null, presenceRef = null, presencePending = false;
let subscriptions = [], messageUnsubscribe = null, messageRoom = null;
let generation = 0, connectionGeneration = 0;

function eligible() {
    return Boolean(user && connected && banLoaded && !banned && profileLoaded && displayName);
}
function seatActive(seat) {
    return Boolean(seat && typeof seat.uid === "string" &&
        typeof seat.connectionId === "string" &&
        presence[seat.uid]?.[seat.connectionId]);
}
function activeSeats(id) {
    return SLOTS.map(slot => members[id]?.[slot]).filter(seatActive);
}
function sameSeat(seat, mine) {
    return seat?.uid === mine?.uid && seat?.connectionId === mine?.connectionId;
}
function breakoutOpen(id) {
    return ROOM_IDS.includes(id) && settingsLoaded && roomsLoaded &&
        settings.breakoutRoomsEnabled === true && rooms[id]?.active === true &&
        rooms[id]?.capacity === 6;
}
function roomAccess() {
    if (!roomsLoaded || !settingsLoaded || !banLoaded || banned) return false;
    if (roomId === MAIN) return rooms[MAIN]?.active === true;
    return breakoutOpen(roomId) && Boolean(reservation && seatActive(members[roomId]?.[reservation.slot]) &&
        sameSeat(members[roomId]?.[reservation.slot], reservation));
}
function canSend() {
    return eligible() && roomAccess() && settings.chatEnabled === true && !sending && !switching;
}
function canJoin() {
    return eligible() && presenceRef && presenceLoaded && membersLoaded &&
        Boolean(presence[user.uid]?.[presenceRef.key]) && !switching && !sending;
}
function updateControls() {
    nameInput.disabled = !user || !connected || !profileLoaded || !banLoaded || banned || saving;
    saveButton.disabled = nameInput.disabled;
    saveButton.textContent = saving ? "Saving..." : "Save Name ♡";
    input.disabled = !canSend();
    sendButton.disabled = input.disabled;
    sendButton.textContent = banned ? "Chat Restricted" : !connected ? "Connecting..." :
        sending ? "Sending..." : settingsLoaded && settings.chatEnabled !== true ? "Chat Closed" : "Send ♡";
    input.placeholder = banned ? "Your chat access is restricted." :
        !connected ? "Connecting to The Bae Watch..." :
        !displayName ? "Save your display name to start chatting." :
        !roomAccess() || settings.chatEnabled !== true ? "Chat is currently unavailable." : "Type a message...";
    returnButton.disabled = roomId === MAIN || switching || !connected || sending;
    if (notice) notice.textContent = banned ? "Your chat access is restricted." :
        !connected ? "Connecting to The Bae Watch..." :
        !profileLoaded || !banLoaded || !settingsLoaded || !roomsLoaded ? "Loading The Bae Watch..." :
        "You're connected! Make waves and make connections. ♡";
    $("current-room-name").textContent = rooms[roomId]?.name || "The Main Lounge";
    $("current-room-description").textContent = rooms[roomId]?.description || "";
    const total = Object.values(presence).filter(x => x && Object.keys(x).length).length;
    const here = activeSeats(roomId).length;
    $("online-count").textContent = banned ? "Access restricted" :
        !connected || !presenceLoaded ? "Connecting..." :
        roomId === MAIN ? `● ${total} ${total === 1 ? "guest" : "guests"} online` :
        `${here}/6 in this room · ${total} online`;
    renderRooms();
}
function renderRooms() {
    roomList.replaceChildren();
    for (const id of ROOM_IDS) {
        const room = rooms[id];
        if (!room) continue;
        const count = activeSeats(id).length;
        const alreadyIn = activeSeats(id).some(seat => seat.uid === user?.uid);
        const card = document.createElement("div");
        card.className = "breakout-room" + (roomId === id ? " active" : "");
        card.dataset.roomId = id;
        const icon = document.createElement("span");
        icon.className = "room-icon"; icon.textContent = ICONS[id];
        const info = document.createElement("div");
        info.className = "room-info";
        const title = document.createElement("h3"); title.textContent = room.name;
        const desc = document.createElement("p"); desc.className = "room-description"; desc.textContent = room.description;
        const capacity = document.createElement("p"); capacity.className = "room-capacity";
        capacity.textContent = membersLoaded && presenceLoaded ? `${count} / 6 guests` : "Loading occupancy...";
        info.append(title, desc, capacity);
        const button = document.createElement("button");
        button.type = "button"; button.className = "action-button join-button"; button.dataset.roomId = id;
        button.textContent = roomId === id ? "Joined" : !breakoutOpen(id) ? "Closed" :
            alreadyIn ? "Joined in another tab" : count >= 6 ? "Room Full" : "Join ♡";
        button.disabled = !canJoin() || !breakoutOpen(id) || roomId === id || alreadyIn || count >= 6;
        button.addEventListener("click", () => switchRoom(id));
        card.append(icon, info, button); roomList.appendChild(card);
    }
}
function stopMessages() {
    if (messageUnsubscribe) messageUnsubscribe();
    messageUnsubscribe = null;
    messageRoom = null;
}
function emptyChat(text) {
    chat.replaceChildren();
    const p = document.createElement("p"); p.className = "chat-empty"; p.textContent = text; chat.appendChild(p);
}
function renderMessages(messages) {
    const bottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80;
    const scroll = chat.scrollTop;
    chat.replaceChildren();
    if (!messages.length) return emptyChat("The room is quiet. Be the first to say hello! ♡");
    for (const m of messages) {
        const item = document.createElement("div");
        const own = m.userId === user?.uid;
        item.className = "live-message" + (own ? " own-message" : "");
        const header = document.createElement("div"); header.className = "live-message-header";
        const name = document.createElement("span"); name.className = "live-message-name";
        name.textContent = (m.displayName || "Guest") + (own ? " (You)" : "");
        const time = document.createElement("span"); time.className = "live-message-time";
        time.textContent = typeof m.timestamp === "number" ? new Date(m.timestamp).toLocaleTimeString([], {
            hour: "numeric", minute: "2-digit"
        }) : "Sending...";
        const body = document.createElement("p"); body.className = "live-message-text"; body.textContent = m.text || "";
        header.append(name, time); item.append(header, body); chat.appendChild(item);
    }
    chat.scrollTop = bottom ? chat.scrollHeight : scroll;
}
function syncMessages() {
    if (!connected || !roomAccess()) {
        stopMessages();
        emptyChat(banned ? "Your access is restricted." : "Waiting for room access...");
        return;
    }
    if (messageRoom === roomId && messageUnsubscribe) return;
    stopMessages();
    const id = roomId, g = generation;
    messageRoom = id;
    emptyChat("Loading conversation...");
    messageUnsubscribe = onValue(query(ref(db, "baewatch/messages/" + id),
        orderByChild("timestamp"), limitToLast(100)), snap => {
        if (generation !== g || roomId !== id || !roomAccess()) return;
        const messages = []; snap.forEach(child => { messages.push(child.val()); });
        renderMessages(messages);
    }, error => {
        if (generation !== g || roomId !== id) return;
        console.error("Chat read:", error);
        stopMessages(); emptyChat("Chat unavailable. Please reconnect or return to the lounge.");
    });
}
function enterRoom(id) {
    stopMessages();
    roomId = id;
    input.value = "";
    emptyChat("Loading conversation...");
    updateControls();
    syncMessages();
}
async function releaseSeat(seat) {
    if (!seat || !connected) return;
    // Only remove the exact reservation made by this connection.
    await runTransaction(ref(db, `baewatch/members/${seat.roomId}/${seat.slot}`),
        existing => sameSeat(existing, seat) ? null : undefined, {applyLocally: false});
}
async function switchRoom(id) {
    if (id === roomId || switching || sending || !connected) return;
    if (id !== MAIN && (!canJoin() || !breakoutOpen(id))) return;
    switching = true;
    feedback(roomFeedback);
    updateControls();
    const g = generation, cg = connectionGeneration;
    const validSession = () => generation === g && connectionGeneration === cg && connected && eligible();
    try {
        const old = reservation;
        if (old) await releaseSeat(old);
        if (!validSession()) return;
        reservation = null;
        enterRoom(MAIN);
        if (id === MAIN) return;
        const uid = user.uid, connectionId = presenceRef?.key;
        if (!connectionId) throw new Error("Presence not ready");
        if (activeSeats(id).some(s => s.uid === uid)) {
            feedback(roomFeedback, "This account is already in that room in another tab.");
            return;
        }
        for (const slot of SLOTS) {
            if (!validSession() || !breakoutOpen(id)) break;
            if (seatActive(members[id]?.[slot])) continue;
            const claim = {uid, connectionId};
            let result;
            try {
                result = await runTransaction(ref(db, `baewatch/members/${id}/${slot}`),
                    existing => seatActive(existing) ? undefined : claim, {applyLocally: false});
            } catch (error) {
                // Another guest may have claimed this seat. The database rules decide.
                console.warn("Seat claim:", error.code || error.message);
                continue;
            }
            if (result.committed) {
                const seat = {...claim, roomId: id, slot};
                if (!validSession() || !breakoutOpen(id)) {
                    if (connected && generation === g) await releaseSeat(seat);
                    return;
                }
                reservation = seat;
                members[id] = {...members[id], [slot]: claim};
                enterRoom(id);
                feedback(roomFeedback, `You've joined ${rooms[id].name}! ♡`, true);
                return;
            }
        }
        feedback(roomFeedback, "Room unavailable or full. Try another room.");
    } catch (error) {
        console.error("Room switch:", error);
        feedback(roomFeedback, "Couldn't switch rooms. Please try again.");
    } finally {
        switching = false;
        refresh();
    }
}
function checkReservation() {
    if (switching || roomId === MAIN || !connected || !membersLoaded || !presenceLoaded) return;
    if (roomAccess()) return;
    const old = reservation;
    reservation = null;
    enterRoom(MAIN);
    feedback(roomFeedback, "That breakout room is no longer available. You've returned to the lounge.");
    if (old && !banned) releaseSeat(old).catch(error => console.error("Release:", error));
}
function refresh() {
    checkReservation();
    updateControls();
    syncMessages();
    syncPresence();
}
async function syncPresence() {
    if (!eligible() || presencePending || presenceRef) return;
    const uid = user.uid, cg = connectionGeneration, g = generation;
    const connection = push(ref(db, "baewatch/presence/" + uid));
    const disconnect = onDisconnect(connection);
    presencePending = true;
    try {
        await disconnect.remove();
        if (g !== generation || cg !== connectionGeneration || !eligible()) {
            return;
        }
        await set(connection, {roomId: MAIN, connectedAt: serverTimestamp()});
        if (g !== generation || cg !== connectionGeneration || !eligible()) {
            // Best effort: a disconnect normally removes this connection.
            if (connected && user?.uid === uid) await remove(connection);
            return;
        }
        presenceRef = connection;
        updateControls();
    } catch (error) {
        console.error("Presence registration:", error);
        feedback(roomFeedback, "Your online connection could not be registered. Refresh to retry.");
    } finally {
        if (g === generation && cg === connectionGeneration) presencePending = false;
    }
}
function listen(path, callback, onError) {
    const g = generation;
    subscriptions.push(onValue(ref(db, path), snap => {
        if (g === generation) callback(snap.val());
    }, error => {
        if (g !== generation) return;
        console.error(path, error);
        if (onError) onError();
        updateControls();
    }));
}
function clearSubscriptions() {
    subscriptions.splice(0).forEach(off => off());
    stopMessages();
}
function startGuest(next) {
    generation++;
    connectionGeneration++;
    clearSubscriptions();
    user = next; connected = false; banned = false; displayName = "";
    profileLoaded = banLoaded = settingsLoaded = roomsLoaded = presenceLoaded = membersLoaded = false;
    settings = {}; rooms = {}; presence = {}; members = {};
    presenceRef = null; presencePending = false; reservation = null;
    switching = saving = sending = false;
    roomId = MAIN; nameInput.value = ""; input.value = "";
    emptyChat("Connecting to The Bae Watch...");
    updateControls();
    if (!next) return;
    listen(".info/connected", value => {
        connected = value === true;
        if (!connected) {
            connectionGeneration++; presenceRef = null; presencePending = false;
            reservation = null; enterRoom(MAIN);
        }
        refresh();
    });
    listen("baewatch/profiles/" + next.uid, value => {
        displayName = value?.displayName || "";
        nameInput.value = displayName; profileLoaded = true;
        feedback(profileFeedback, displayName ? `Welcome, ${displayName}! ♡` :
            "Choose a display name to join the conversation.", Boolean(displayName));
        refresh();
    }, () => feedback(profileFeedback, "Couldn't load your guest profile."));
    listen("baewatch/settings", value => { settings = value || {}; settingsLoaded = true; refresh(); });
    // Start access-controlled listeners only after the ban status is known.
    let protectedOff = [];
    listen("baewatch/bannedUsers/" + next.uid, value => {
        const wasAllowed = banLoaded && !banned;
        banned = value === true; banLoaded = true;
        if (banned) {
            protectedOff.forEach(off => off()); protectedOff = [];
            if (presenceRef && connected) remove(presenceRef).catch(console.error);
            presenceRef = null; presence = {}; members = {};
            presenceLoaded = membersLoaded = roomsLoaded = false;
            reservation = null; enterRoom(MAIN);
        } else if (!wasAllowed) {
            const before = subscriptions.length;
            listen("baewatch/rooms", value => { rooms = value || {}; roomsLoaded = true; refresh(); },
                () => {roomsLoaded = false; refresh();});
            listen("baewatch/presence", value => {presence = value || {}; presenceLoaded = true; refresh();},
                () => {presenceLoaded = false; refresh();});
            listen("baewatch/members", value => {members = value || {}; membersLoaded = true; refresh();},
                () => {membersLoaded = false; refresh();});
            protectedOff = subscriptions.slice(before);
        }
        refresh();
    }, () => {banLoaded = false; refresh();});
}
async function saveName(event) {
    event.preventDefault();
    if (saveButton.disabled) return;
    const name = nameInput.value.trim();
    if (!name || name.length > 30) return feedback(profileFeedback, "Use a name of 1–30 characters.");
    saving = true; updateControls();
    try {
        await set(ref(db, "baewatch/profiles/" + user.uid), {displayName: name, updatedAt: serverTimestamp()});
        feedback(profileFeedback, `Your display name has been saved, ${name}! ♡`, true);
    } catch (error) {
        console.error(error); feedback(profileFeedback, "Unable to save your name. Please try again.");
    } finally { saving = false; refresh(); }
}
async function send(event) {
    event.preventDefault();
    if (!canSend()) return;
    const text = input.value.trim();
    if (!text || text.length > 500) return feedback(chatFeedback, "Enter a message of 1–500 characters.");
    const id = roomId;
    sending = true; feedback(chatFeedback); updateControls();
    try {
        await set(push(ref(db, "baewatch/messages/" + id)), {
            userId: user.uid, displayName, text, timestamp: serverTimestamp()
        });
        if (roomId === id) { input.value = ""; chat.scrollTop = chat.scrollHeight; }
    } catch (error) {
        console.error(error); feedback(chatFeedback, "Message couldn't be sent. Check your room access and connection.");
    } finally { sending = false; refresh(); if (!input.disabled) input.focus(); }
}
$("profile-form").addEventListener("submit", saveName);
saveButton.addEventListener("click", saveName);
$("chat-form").addEventListener("submit", send);
sendButton.addEventListener("click", send);
input.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); send(e); }
});
returnButton.addEventListener("click", () => switchRoom(MAIN));
// Custom rooms stay disabled until their separate capacity/moderation rules are built.
const createForm = $("create-room-form");
createForm?.addEventListener("submit", e => e.preventDefault());
createForm?.querySelectorAll("input, select, textarea, button").forEach(el => el.disabled = true);
if ($("create-room")) $("create-room").textContent = "Custom Rooms Coming Soon";
nameInput.maxLength = 30; input.maxLength = 500;
updateControls();
onAuthStateChanged(auth, async next => {
    startGuest(next);
    if (next || signingIn) return;
    signingIn = true;
    try { await signInAnonymously(auth); }
    catch (error) {
        console.error(error); feedback(profileFeedback, "Unable to connect. Please refresh.");
    } finally { signingIn = false; }
});

