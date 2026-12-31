// CATTAIL EVENTS | THE BAE WATCH — Chat reactions + room resume
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getDatabase, ref, onValue, push, set, query, orderByChild, limitToLast,
    serverTimestamp, onDisconnect, remove, runTransaction, update } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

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
const SLOTS = Array.from({length: 10}, (_, i) => "s" + (i + 1));
const CUSTOM_IDS = Array.from({length: 20}, (_, i) => "custom-" + String(i + 1).padStart(2, "0"));
const REACTIONS = [
    { id: "like", emoji: "👍🏾", label: "Yes" },
    { id: "dislike", emoji: "👎🏾", label: "No" }
];
const ICONS = { shallows: "🌊", "deep-end": "🐚", cove: "🌴", lagoon: "♡" };

const nameInput = $("display-name");
const saveButton = $("save-name");
const input = $("message-input");
const sendButton = $("send-message");
const chat = $("chat-messages");
const roomList = $("room-list");
const returnButton = $("return-lounge");
const notice = document.querySelector(".setup-notice");
const createForm = $("create-room-form");
const createButton = $("create-room");
const roomNameInput = $("room-name") || createForm?.querySelector("input[type=text]");
const roomDescriptionInput = $("room-description") || createForm?.querySelector("textarea") || createForm?.querySelectorAll("input[type=text]")[1];
const roomSizeInput = $("room-size") || createForm?.querySelector("select");
const customFormReady = Boolean(createForm && createButton && roomNameInput && roomDescriptionInput && roomSizeInput);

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

    .message-reactions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 7px;
        margin-top: 12px;
    }

    .reaction-button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        background: #FFE5CA;
        color: #92243E;
        border: 2px solid #FFB875;
        border-radius: 18px;
        min-width: 56px;
        min-height: 40px;
        padding: 6px 10px;
        font: 14px Arial, Helvetica, sans-serif;
        cursor: pointer;
        transition: background-color .2s ease, transform .2s ease, box-shadow .2s ease;
    }

    .reaction-button .reaction-emoji {
        font-size: 20px;
        line-height: 1;
    }

    .reaction-button[aria-pressed="true"] {
        background: #FFB875;
        color: #92243E;
        border-color: #92243E;
        box-shadow: 0 0 0 2px #FFB875;
        font-weight: bold;
    }

    .reaction-button:hover:not(:disabled) {
        background: #FFD2A6;
        color: #92243E;
        transform: translateY(-2px);
    }

    .reaction-button[aria-pressed="true"]:hover:not(:disabled) {
        background: #FFB875;
    }

    .reaction-button:active:not(:disabled) {
        transform: translateY(1px);
    }

    .reaction-button:focus-visible {
        outline: 2px solid #FFB875;
        outline-offset: 4px;
    }

    .reaction-button:disabled {
        opacity: .85;
        cursor: not-allowed;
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
const createFeedback = feedbackAfter(createForm || roomList);
function feedback(el, message = "", success = false) {
    el.textContent = message;
    el.hidden = !message;
    el.classList.toggle("success", success);
}

let user = null, displayName = "", connected = false, banned = false;
let profileLoaded = false, banLoaded = false, settingsLoaded = false;
let roomsLoaded = false, presenceLoaded = false, membersLoaded = false;
let settings = {}, rooms = {}, presence = {}, members = {};
let saving = false, sending = false, switching = false, signingIn = false, creating = false;
let roomId = MAIN, reservation = null, presenceRef = null, presencePending = false;
// Remember the last joined room in THIS browser tab, not across guest accounts.
const RESUME_KEY = "cattail.baewatch.room";
let resumeAttempted = false;
function rememberedRoom() {
    try {
        const item = JSON.parse(sessionStorage.getItem(RESUME_KEY) || "null");
        return item?.uid === user?.uid && typeof item?.roomId === "string" ? item.roomId : null;
    } catch (_) { return null; }
}
function rememberRoom(id) {
    try {
        if (id && id !== MAIN && user) sessionStorage.setItem(RESUME_KEY, JSON.stringify({uid: user.uid, roomId: id}));
        else sessionStorage.removeItem(RESUME_KEY);
    } catch (_) { /* The Resume button still works when tab storage is unavailable. */ }
}
let subscriptions = [], messageUnsubscribe = null, messageRoom = null;
let generation = 0, connectionGeneration = 0;
// Server-time cooldown. Firebase rules enforce it even if the browser is modified.
let rateLoaded = false, lastMessageAt = null, serverOffset = 0;
// The same one-second reaction timer applies across rooms and browser tabs.
let reactionRateLoaded = false, lastReactionAt = null, reacting = false;
let messageViews = new Map();
let renderedMessageIds = [];
function reactionWaitMs() {
    return lastReactionAt === null ? 0 : Math.max(0, lastReactionAt + 1000 - (Date.now() + serverOffset));
}
function canReact() {
    return Boolean(eligible() && roomAccess() && settings.chatEnabled === true &&
        !switching && !creating && reactionRateLoaded && !reacting && reactionWaitMs() === 0);
}
function updateReactionControls() {
    const disabled = !canReact();
    for (const view of messageViews.values()) {
        for (const part of view.buttons.values()) {
            if (part.button.disabled !== disabled) part.button.disabled = disabled;
        }
    }
}
function cooldownMs() {
    if (settings.slowModeEnabled !== true) return 3000;
    const seconds = settings.slowModeSeconds;
    return (Number.isInteger(seconds) && seconds >= 3 && seconds <= 60 ? seconds : 5) * 1000;
}
function waitMs() {
    if (lastMessageAt === null) return 0;
    return Math.max(0, lastMessageAt + cooldownMs() - (Date.now() + serverOffset));
}

function eligible() {
    return Boolean(user && connected && banLoaded && !banned && profileLoaded && displayName);
}
function seatActive(seat) {
    return Boolean(seat && typeof seat.uid === "string" &&
        typeof seat.connectionId === "string" &&
        presence[seat.uid]?.[seat.connectionId]);
}
function roomCapacity(id) {
    const room = rooms[id];
    if (!room || !Number.isInteger(room.capacity)) return 0;
    if (ROOM_IDS.includes(id)) return room.capacity === 6 ? 6 : 0;
    if (CUSTOM_IDS.includes(id) && room.permanent === false &&
        room.capacity >= 2 && room.capacity <= 10) return room.capacity;
    return 0;
}
function slotsFor(id) {
    return SLOTS.slice(0, roomCapacity(id));
}
function activeSeats(id) {
    return slotsFor(id).map(slot => members[id]?.[slot]).filter(seatActive);
}
function availableCustomIds() {
    const count = Number.isInteger(settings.maxCustomRooms)
        ? Math.max(0, Math.min(20, settings.maxCustomRooms)) : 0;
    return CUSTOM_IDS.slice(0, count).filter(id => !rooms[id] && !members[id]);
}
function myCustomRoom() {
    return CUSTOM_IDS.find(id => rooms[id]?.createdBy === user?.uid && rooms[id]?.permanent === false);
}
function canCreateRoom() {
    return Boolean(customFormReady && canJoin() && settingsLoaded && roomsLoaded &&
        settings.roomCreationEnabled === true && settings.breakoutRoomsEnabled === true &&
        !myCustomRoom() && availableCustomIds().length);
}
function updateCreateControls() {
    if (!customFormReady) return;
    const allowed = canCreateRoom();
    for (const field of [roomNameInput, roomDescriptionInput, roomSizeInput, createButton]) field.disabled = !allowed;
    const mine = myCustomRoom();
    createButton.textContent = creating ? "Creating..." :
        mine ? "You already have a room" :
        settingsLoaded && (settings.roomCreationEnabled !== true || settings.breakoutRoomsEnabled !== true) ?
            "Room Creation Closed" :
        settingsLoaded && roomsLoaded && !availableCustomIds().length ? "Room Limit Reached" : "Create Breakout Room ♡";
}
function sameSeat(seat, mine) {
    return seat?.uid === mine?.uid && seat?.connectionId === mine?.connectionId;
}
function breakoutOpen(id) {
    return roomCapacity(id) > 0 && settingsLoaded && roomsLoaded &&
        settings.breakoutRoomsEnabled === true && rooms[id]?.active === true;
}
function roomAccess() {
    if (!roomsLoaded || !settingsLoaded || !banLoaded || banned) return false;
    if (roomId === MAIN) return rooms[MAIN]?.active === true;
    return breakoutOpen(roomId) && Boolean(reservation && slotsFor(roomId).includes(reservation.slot) && seatActive(members[roomId]?.[reservation.slot]) &&
        sameSeat(members[roomId]?.[reservation.slot], reservation));
}
function canType() {
    return eligible() && roomAccess() && settings.chatEnabled === true && !sending && !switching && !creating;
}
function canSend() {
    return canType() && rateLoaded && waitMs() === 0;
}
function canJoin() {
    return eligible() && presenceRef && presenceLoaded && membersLoaded &&
        Boolean(presence[user.uid]?.[presenceRef.key]) && !switching && !sending && !creating;
}
function updateSendControls() {
    const remaining = Math.ceil(waitMs() / 1000);
    input.disabled = !canType();
    sendButton.disabled = !canSend();
    const label = banned ? "Chat Restricted" : !connected ? "Connecting..." :
        sending ? "Sending..." : settingsLoaded && settings.chatEnabled !== true ? "Chat Closed" :
        !rateLoaded ? "Checking..." : remaining > 0 ? `Wait ${remaining}s` : "Send ♡";
    if (sendButton.textContent !== label) sendButton.textContent = label;
    input.placeholder = banned ? "Your chat access is restricted." :
        !connected ? "Connecting to The Bae Watch..." :
        !displayName ? "Save your display name to start chatting." :
        !roomAccess() || settings.chatEnabled !== true ? "Chat is currently unavailable." : "Type a message...";
}
function updateControls() {
    nameInput.disabled = !user || !connected || !profileLoaded || !banLoaded || banned || saving;
    saveButton.disabled = nameInput.disabled;
    saveButton.textContent = saving ? "Saving..." : "Save Name ♡";
    updateSendControls();
    returnButton.disabled = roomId === MAIN || switching || !connected || sending || creating;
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
        `${here}/${roomCapacity(roomId)} in this room · ${total} online`;
    renderRooms();
    updateCreateControls();
    updateReactionControls();
}
function renderRooms() {
    roomList.replaceChildren();
    for (const id of [...ROOM_IDS, ...CUSTOM_IDS]) {
        const room = rooms[id];
        const maxGuests = roomCapacity(id);
        if (!room || !maxGuests) continue;
        const count = activeSeats(id).length;
        const alreadyIn = activeSeats(id).some(seat => seat.uid === user?.uid);
        const card = document.createElement("div");
        card.className = "breakout-room" + (roomId === id ? " active" : "");
        card.dataset.roomId = id;
        const icon = document.createElement("span");
        icon.className = "room-icon"; icon.textContent = ICONS[id] || "♡";
        const info = document.createElement("div");
        info.className = "room-info";
        const title = document.createElement("h3"); title.textContent = room.name;
        const desc = document.createElement("p"); desc.className = "room-description"; desc.textContent = room.description;
        const capacity = document.createElement("p"); capacity.className = "room-capacity";
        capacity.textContent = membersLoaded && presenceLoaded ? `${count} / ${maxGuests} guests` : "Loading occupancy...";
        info.append(title, desc, capacity);
        const button = document.createElement("button");
        button.type = "button"; button.className = "action-button join-button"; button.dataset.roomId = id;
        button.textContent = roomId === id ? "Joined" : !breakoutOpen(id) ? "Closed" :
            alreadyIn ? "Resume ♡" : count >= maxGuests ? "Room Full" : "Join ♡";
        // Resuming moves the guest's existing seat, even if the room is full.
        // It does not create a second seat, and the previous connection loses its reservation.
        button.disabled = !canJoin() || !breakoutOpen(id) || roomId === id || (!alreadyIn && count >= maxGuests);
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
    messageViews.clear();
    renderedMessageIds = [];
    chat.replaceChildren();
    const p = document.createElement("p"); p.className = "chat-empty"; p.textContent = text; chat.appendChild(p);
}

function reactionEntries(message, emoji) {
    const entries = message.reactions?.[emoji];
    return entries && typeof entries === "object" ? entries : {};
}

async function toggleReaction(messageId, emoji) {
    const view = messageViews.get(messageId);
    if (!view || !REACTIONS.some(r => r.id === emoji) || !canReact()) return;
    const id = roomId, uid = user.uid, g = generation;
    const desired = reactionEntries(view.message, emoji)[uid] !== true;
    reacting = true;
    feedback(chatFeedback);
    updateReactionControls();
    try {
        // The server only accepts the two matching, atomic changes. No arbitrary
        // counters or direct toggles that skip the per-account reaction timer.
        await update(ref(db, "baewatch"), {
            ["messages/" + id + "/" + messageId + "/reactions/" + emoji + "/" + uid]: desired ? true : null,
            ["reactionRate/" + uid]: {
                timestamp: serverTimestamp(), roomId: id, messageId, emoji, active: desired
            }
        });
    } catch (error) {
        console.warn("Reaction rejected:", error?.code || "write error");
        if (generation === g && roomId === id) feedback(chatFeedback,
            "Couldn't update that reaction. Wait a moment and check your room access.");
    } finally {
        if (generation === g) {
            reacting = false;
            updateReactionControls();
        }
    }
}

function makeMessageView(messageId) {
    const item = document.createElement("div");
    const header = document.createElement("div"); header.className = "live-message-header";
    const name = document.createElement("span"); name.className = "live-message-name";
    const time = document.createElement("span"); time.className = "live-message-time";
    const body = document.createElement("p"); body.className = "live-message-text";
    const row = document.createElement("div"); row.className = "message-reactions";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "React to this message");
    const buttons = new Map();
    for (const reaction of REACTIONS) {
        const button = document.createElement("button");
        button.type = "button"; button.className = "reaction-button";
        button.setAttribute("aria-pressed", "false");
        const emoji = document.createElement("span"); emoji.className = "reaction-emoji";
        emoji.textContent = reaction.emoji; emoji.setAttribute("aria-hidden", "true");
        const count = document.createElement("span"); count.className = "reaction-count";
        button.append(emoji, count);
        button.addEventListener("click", () => toggleReaction(messageId, reaction.id));
        row.appendChild(button);
        buttons.set(reaction.id, {button, count});
    }
    header.append(name, time); item.append(header, body, row);
    return {item, name, time, body, buttons, message: {}};
}

function renderMessages(messages) {
    if (!messages.length) return emptyChat("The room is quiet. Be the first to say hello! ♡");
    const bottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80;
    const scroll = chat.scrollTop;
    const nextViews = new Map(), nextIds = [], nodes = [];
    for (const m of messages) {
        if (!m.id) continue;
        const view = messageViews.get(m.id) || makeMessageView(m.id);
        view.message = m;
        const own = m.userId === user?.uid;
        view.item.className = "live-message" + (own ? " own-message" : "");
        view.name.textContent = (m.displayName || "Guest") + (own ? " (You)" : "");
        view.time.textContent = typeof m.timestamp === "number" ? new Date(m.timestamp).toLocaleTimeString([], {
            hour: "numeric", minute: "2-digit"
        }) : "Sending...";
        view.body.textContent = m.text || "";
        for (const reaction of REACTIONS) {
            const entries = reactionEntries(m, reaction.id);
            const total = Object.values(entries).filter(value => value === true).length;
            const selected = entries[user?.uid] === true;
            const part = view.buttons.get(reaction.id);
            part.count.textContent = total ? String(total) : "";
            part.button.setAttribute("aria-pressed", String(selected));
            part.button.setAttribute("aria-label", reaction.label + ", " + total +
                (total === 1 ? " reaction" : " reactions") + (selected ? ". Remove reaction." : ". Add reaction."));
            part.button.title = reaction.label + (selected ? " — remove" : "");
        }
        nextViews.set(m.id, view);
        nextIds.push(m.id);
        nodes.push(view.item);
    }
    // Reaction-only updates keep existing buttons in the DOM, preserving focus.
    if (nextIds.length !== renderedMessageIds.length ||
        nextIds.some((id, i) => renderedMessageIds[i] !== id)) {
        chat.replaceChildren(...nodes);
        chat.scrollTop = bottom ? chat.scrollHeight : scroll;
    }
    renderedMessageIds = nextIds;
    messageViews = nextViews;
    updateReactionControls();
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
        const messages = []; snap.forEach(child => { messages.push({...child.val(), id: child.key}); });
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
    if (id === roomId || switching || sending || creating || !connected) return;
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
        if (old || id === MAIN) rememberRoom(null);
        reservation = null;
        enterRoom(MAIN);
        if (id === MAIN) return;
        const uid = user.uid, connectionId = presenceRef?.key;
        if (!connectionId) throw new Error("Presence not ready");
        // Try this account's current seat first. If it is still held by the
        // connection from a previous page, atomically transfer that same seat.
        const slots = slotsFor(id);
        const own = slots.filter(slot => members[id]?.[slot]?.uid === uid);
        const candidates = [...own, ...slots.filter(slot => !own.includes(slot))];
        for (const slot of candidates) {
            if (!validSession() || !breakoutOpen(id) || !slotsFor(id).includes(slot)) break;
            const existingSeat = members[id]?.[slot];
            if (seatActive(existingSeat) && existingSeat.uid !== uid) continue;
            const claim = {uid, connectionId};
            let result;
            try {
                result = await runTransaction(ref(db, `baewatch/members/${id}/${slot}`),
                    existing => existing?.uid === uid || !seatActive(existing) ? claim : undefined,
                    {applyLocally: false});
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
                rememberRoom(id);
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
    const moved = old && members[old.roomId]?.[old.slot]?.uid === user?.uid &&
        members[old.roomId]?.[old.slot]?.connectionId !== old.connectionId;
    // A deliberate transfer in another tab must not trigger a tug-of-war.
    rememberRoom(null);
    resumeAttempted = true;
    reservation = null;
    enterRoom(MAIN);
    feedback(roomFeedback, moved ? "Your room was resumed in another tab. Select Resume to move back here." :
        "That breakout room is no longer available. You've returned to the lounge.");
    if (old && !banned) releaseSeat(old).catch(error => console.error("Release:", error));
}
function restoreRoomOnce() {
    if (resumeAttempted || !canJoin() || !settingsLoaded || !roomsLoaded || roomId !== MAIN) return;
    resumeAttempted = true;
    const id = rememberedRoom();
    if (!id || id === MAIN) return;
    if (!breakoutOpen(id) || (activeSeats(id).length >= roomCapacity(id) && !activeSeats(id).some(s => s.uid === user?.uid))) {
        rememberRoom(null);
        feedback(roomFeedback, "Your previous room is closed or full. Choose a room to join.");
        return;
    }
    // One automatic attempt per page session; the user can always Resume manually.
    void switchRoom(id);
}
function refresh() {
    checkReservation();
    updateControls();
    syncMessages();
    syncPresence();
    restoreRoomOnce();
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
        refresh();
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
    rateLoaded = false; lastMessageAt = null; serverOffset = 0;
    reactionRateLoaded = false; lastReactionAt = null; reacting = false;
    presenceRef = null; presencePending = false; reservation = null;
    resumeAttempted = false;
    switching = saving = sending = creating = false;
    feedback(createFeedback);
    roomId = MAIN; nameInput.value = ""; input.value = "";
    emptyChat("Connecting to The Bae Watch...");
    updateControls();
    if (!next) return;
    listen(".info/connected", value => {
        connected = value === true;
        if (!connected) {
            connectionGeneration++; presenceRef = null; presencePending = false;
            resumeAttempted = false;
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
    listen(".info/serverTimeOffset", value => {
        serverOffset = Number.isFinite(value) ? value : 0;
        updateSendControls();
        updateReactionControls();
    });
    // Read only your own cooldown record, shared across tabs and breakout rooms.
    listen("baewatch/chatRate/" + next.uid, value => {
        lastMessageAt = Number.isFinite(value?.timestamp) ? value.timestamp : null;
        rateLoaded = true;
        updateSendControls();
    }, () => {
        rateLoaded = false;
        feedback(chatFeedback, "Unable to check the chat cooldown. Please refresh or contact the host.");
        updateSendControls();
    });
    listen("baewatch/reactionRate/" + next.uid, value => {
        lastReactionAt = Number.isFinite(value?.timestamp) ? value.timestamp : null;
        reactionRateLoaded = true;
        updateReactionControls();
    }, () => {
        reactionRateLoaded = false;
        updateReactionControls();
    });
    // Start access-controlled listeners only after the ban status is known.
    let protectedOff = [];
    listen("baewatch/bannedUsers/" + next.uid, value => {
        const wasAllowed = banLoaded && !banned;
        banned = value === true; banLoaded = true;
        if (banned) {
            rememberRoom(null); resumeAttempted = true;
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
    if (!canSend()) {
        if (canType() && waitMs() > 0) feedback(chatFeedback, `Please wait ${Math.ceil(waitMs()/1000)} seconds before sending again. ♡`);
        return;
    }
    const text = input.value.trim();
    if (!text || text.length > 500) return feedback(chatFeedback, "Enter a message of 1–500 characters.");
    const id = roomId, uid = user.uid, g = generation;
    const messageId = push(ref(db, "baewatch/messages/" + id)).key;
    sending = true; feedback(chatFeedback); updateControls();
    try {
        // An atomic update creates the message AND advances the per-account timer.
        // The server checks both records together and rejects direct message writes.
        await update(ref(db, "baewatch"), {
            ["messages/" + id + "/" + messageId]: {
                userId: uid, displayName, text, timestamp: serverTimestamp()
            },
            ["chatRate/" + uid]: { timestamp: serverTimestamp(), roomId: id, messageId }
        });
        if (generation === g && roomId === id) {
            input.value = ""; chat.scrollTop = chat.scrollHeight;
        }
    } catch (error) {
        console.error("Message send:", error);
        if (generation === g) feedback(chatFeedback,
            waitMs() > 0 ? `Please wait ${Math.ceil(waitMs()/1000)} seconds and try again. ♡` :
            "Message wasn't sent. Wait a few seconds, then check room access or your connection.");
    } finally {
        if (generation === g) { sending = false; refresh(); if (!input.disabled) input.focus(); }
    }
}
$("profile-form").addEventListener("submit", saveName);
saveButton.addEventListener("click", saveName);
$("chat-form").addEventListener("submit", send);
sendButton.addEventListener("click", send);
input.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); send(e); }
});
returnButton.addEventListener("click", () => switchRoom(MAIN));
// Guest-created rooms use a fixed pool of 20 IDs. The server enforces one
// room per account, the configured room limit, and capacity on seat claims.
async function createRoom(event) {
    event.preventDefault();
    if (!canCreateRoom()) return;
    const name = roomNameInput.value.trim();
    const description = roomDescriptionInput.value.trim();
    const capacity = Number(roomSizeInput.value);
    if (!name || name.length > 40 || !description || description.length > 150 ||
        !Number.isInteger(capacity) || capacity < 2 || capacity > 10) {
        feedback(createFeedback, "Enter a name (1–40 characters), topic (1–150 characters), and 2–10 guests.");
        return;
    }
    creating = true;
    feedback(createFeedback);
    updateControls();
    const g = generation, cg = connectionGeneration, uid = user.uid;
    const validSession = () => generation === g && connectionGeneration === cg && connected && eligible();
    const record = {name, description, capacity, permanent: false, createdBy: uid, active: true};
    let createdId = null;
    try {
        for (const id of availableCustomIds()) {
            if (!validSession() || settings.roomCreationEnabled !== true ||
                settings.breakoutRoomsEnabled !== true || myCustomRoom()) break;
            try {
                const result = await runTransaction(ref(db, "baewatch/rooms/" + id),
                    existing => existing === null ? record : undefined, {applyLocally: false});
                if (result.committed) {
                    createdId = id;
                    break;
                }
            } catch (error) {
                // Rules may reject a concurrent creation, a stale slot, or a closed event.
                console.warn("Room creation:", error.code || error.message);
            }
        }
        if (generation !== g) return;
        if (!createdId) {
            const mine = myCustomRoom();
            feedback(createFeedback, mine ? "You already created a breakout room. Join it from the room list." :
                "Unable to create a room. Room creation may be closed or the limit reached.");
            return;
        }
        // An acknowledgement means creation succeeded, even if auto-joining fails.
        if (validSession()) {
            // Keep the acknowledged data until the server-backed room listener catches up.
            if (!rooms[createdId]) rooms = {...rooms, [createdId]: record};
            createForm.reset();
            roomSizeInput.value = "6";
            feedback(createFeedback, `Your room "${name}" was created! ♡`, true);
        }
    } catch (error) {
        console.error("Create room:", error);
        if (generation === g) feedback(createFeedback, "Unable to create your room. Please try again.");
    } finally {
        if (generation === g) {
            creating = false;
            refresh();
        }
    }
    if (createdId && validSession() && breakoutOpen(createdId)) {
        await switchRoom(createdId);
        if (roomId !== createdId) feedback(createFeedback,
            `Your room "${name}" was created. Select Join from the room list to enter it.`, true);
    }
}
if (customFormReady) {
roomNameInput.maxLength = 40;
roomDescriptionInput.maxLength = 150;
roomSizeInput.replaceChildren();
for (let n = 2; n <= 10; n++) {
    const option = document.createElement("option");
    option.value = String(n);
    option.textContent = `${n} guests`;
    roomSizeInput.appendChild(option);
}
roomSizeInput.value = "6";
createForm.addEventListener("submit", createRoom);
createButton.addEventListener("click", createRoom);
} else {
    console.warn("Bae Watch: custom-room form fields not found; chat and joining remain available.");
}
// Refresh the countdown only; avoid rebuilding room cards every quarter-second.
setInterval(() => { updateSendControls(); updateReactionControls(); }, 250);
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
