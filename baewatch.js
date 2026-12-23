
// ==========================================
// CATTAIL EVENTS | THE BAE WATCH
// ==========================================

import { initializeApp }
    from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
    getAuth,
    signInAnonymously,
    onAuthStateChanged
}
    from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";


import {
    getDatabase,
    ref,
    onValue,
    push,
    set,
    query,
    orderByChild,
    limitToLast,
    serverTimestamp,
    onDisconnect,
    remove
}
    from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";



// ==========================================
// Firebase Configuration
// ==========================================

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


// ==========================================
// Initialize Firebase
// ==========================================

const app = initializeApp(firebaseConfig);

const auth = getAuth(app);
const database = getDatabase(app);

let currentUser = null;
let displayName = "";

let connected = false;
let chatEnabled = false;
let settingsLoaded = false;
let profileLoaded = false;
let banLoaded = false;
let banned = false;
let roomActive = false;

let savingProfile = false;
let sendingMessage = false;
let signingIn = false;

let messagesUnsubscribe = null;

const listeners = [];


// Live guest presence

let presenceRef = null;
let presenceDisconnect = null;
let presenceQueue = Promise.resolve();

let presenceUnsubscribe = null;
let onlineGuests = {};
let presenceLoaded = false;


// ==========================================
// HTML Elements
// ==========================================

const $ = id => document.getElementById(id);

const profileForm = $("profile-form");
const nameInput = $("display-name");
const saveNameButton = $("save-name");

const chatForm = $("chat-form");
const messageInput = $("message-input");
const sendButton = $("send-message");

const chatMessages = $("chat-messages");

const currentRoomName = $("current-room-name");
const currentRoomDescription =
    $("current-room-description");

const onlineCount = $("online-count");


// ==========================================
// Additional Styling
// ==========================================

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


// ==========================================
// Feedback Messages
// ==========================================

function createFeedback(container) {

    const element = document.createElement("p");

    element.className = "bae-feedback";

    element.setAttribute("role", "status");

    element.hidden = true;

    container.appendChild(element);

    return element;

}

const profileFeedback =
    createFeedback(profileForm);

const chatFeedback =
    createFeedback(chatForm);


function showFeedback(element, message, success = false) {

    element.textContent = message;

    element.classList.toggle("success", success);

    element.hidden = false;

}


// ==========================================
// Initial Page Setup
// ==========================================

currentRoomName.textContent = "The Main Lounge";

currentRoomDescription.textContent =
    "General conversation for all event guests.";

onlineCount.textContent =
    "Live guest count coming soon";

nameInput.maxLength = 30;

messageInput.maxLength = 500;

chatMessages.replaceChildren();

chatMessages.setAttribute("role", "log");

chatMessages.setAttribute("aria-live", "polite");


// ==========================================
// Disable Upcoming Breakout Features
// ==========================================

document.querySelectorAll(
    "button[data-room-id]"
).forEach(button => {

    button.disabled = true;

    button.title = "Breakout rooms are coming soon.";

});


const createRoomButton = $("create-room");

if (createRoomButton) {

    createRoomButton.disabled = true;

    createRoomButton.textContent =
        "Breakout Rooms Coming Soon";

}


const createRoomForm = $("create-room-form");

if (createRoomForm) {

    createRoomForm.addEventListener(
        "submit",
        event => event.preventDefault()
    );

    createRoomForm.querySelectorAll(
        "input, select, textarea, button"
    ).forEach(element => {

        element.disabled = true;

    });

}


// ==========================================
// Guest Permissions
// ==========================================

function canSaveProfile() {

    return Boolean(

        currentUser &&
        connected &&
        profileLoaded &&
        banLoaded &&
        !banned &&
        !savingProfile

    );

}


function canSendMessage() {

    return Boolean(

        currentUser &&
        connected &&
        profileLoaded &&
        banLoaded &&
        settingsLoaded &&
        !banned &&
        chatEnabled &&
        roomActive &&
        displayName &&
        !sendingMessage

    );

}


// ==========================================
// Update Guest Controls
// ==========================================

function updateControls() {

    nameInput.disabled = !canSaveProfile();

    saveNameButton.disabled = !canSaveProfile();

    messageInput.disabled = !canSendMessage();

    sendButton.disabled = !canSendMessage();


    saveNameButton.textContent = savingProfile

        ? "Saving..."

        : "Save Name ♡";


    if (banned) {

        sendButton.textContent = "Chat Restricted";

        messageInput.placeholder =
            "Your chat access is restricted.";

    } else if (!connected) {

        sendButton.textContent = "Connecting...";

        messageInput.placeholder =
            "Connecting to The Bae Watch...";

    } else if (!settingsLoaded || !banLoaded ||
               !profileLoaded) {

        sendButton.textContent = "Loading...";

        messageInput.placeholder =
            "Loading The Bae Watch...";

    } else if (!chatEnabled || !roomActive) {

        sendButton.textContent = "Chat Closed";

        messageInput.placeholder =
            "Chat is temporarily closed.";

    } else if (!displayName) {

        sendButton.textContent = "Send ♡";

        messageInput.placeholder =
            "Save your display name to start chatting.";

    } else if (sendingMessage) {

        sendButton.textContent = "Sending...";

    } else {

        sendButton.textContent = "Send ♡";

        messageInput.placeholder =
            "Type a message...";


    }
            syncPresence();
}


updateControls();

showFeedback(
    profileFeedback,
    "Connecting to The Bae Watch..."
);


// ==========================================
// Authentication
// ==========================================

onAuthStateChanged(auth, async user => {

    stopListeners();

    currentUser = user;

    displayName = "";

    connected = false;
    chatEnabled = false;
    settingsLoaded = false;
    profileLoaded = false;
    banLoaded = false;
    banned = false;
    roomActive = false;

    nameInput.value = "";

    chatMessages.replaceChildren();

    updateControls();

    if (user) {

        signingIn = false;

        loadConnection();
        loadProfile();
        loadSettings();
        loadRoom();
        loadBanStatus();

    } else if (!signingIn) {

        signingIn = true;

        try {

            await signInAnonymously(auth);

        } catch (error) {

            console.error(error);

            signingIn = false;

            showFeedback(
                profileFeedback,
                "Unable to connect. Please refresh the page."
            );

        }

    }

});


// ==========================================
// Clean Up Firebase Listeners
// ==========================================


function stopListeners() {

    listeners.splice(0).forEach(unsubscribe => {

        unsubscribe();

    });

    stopMessages();

    stopPresenceListener();

    if (connected && presenceRef) {

        presenceQueue = presenceQueue
            .then(() => clearPresence())
            .catch(console.error);

    }

}

function stopMessages() {

    if (messagesUnsubscribe) {

        messagesUnsubscribe();

        messagesUnsubscribe = null;

    }

}



// ==========================================
// Connection Monitoring
// ==========================================

function loadConnection() {

    listeners.push(

        onValue(

            ref(database, ".info/connected"),

            snapshot => {

                connected = snapshot.val() === true;

                updateControls();

            }

        )

    );

}


// ==========================================
// Load Guest Profile
// ==========================================

function loadProfile() {

    listeners.push(

        onValue(

            ref(
                database,
                `baewatch/profiles/${currentUser.uid}`
            ),

            snapshot => {

                const profile = snapshot.val() || {};

                displayName = profile.displayName || "";

                nameInput.value = displayName;

                profileLoaded = true;

                if (displayName) {

                    showFeedback(

                        profileFeedback,

                        `Welcome, ${displayName}! Make waves and make connections. ♡`,

                        true

                    );

                } else {

                    showFeedback(

                        profileFeedback,

                        "Choose a display name to join the conversation."

                    );

                }

                updateControls();

            },

            error => {

                console.error(error);

                profileLoaded = false;

                updateControls();

                showFeedback(
                    profileFeedback,
                    "Unable to load your guest profile."
                );

            }

        )

    );

}


// ==========================================
// Save Guest Display Name
// ==========================================

async function saveDisplayName(event) {

    event.preventDefault();

    if (!canSaveProfile()) {
        return;
    }

    const name = nameInput.value.trim();

    if (!name || name.length > 30) {

        showFeedback(

            profileFeedback,

            "Please enter a display name between 1 and 30 characters."

        );

        return;

    }

    savingProfile = true;

    updateControls();

    try {

        await set(

            ref(
                database,
                `baewatch/profiles/${currentUser.uid}`
            ),

            {
                displayName: name,
                updatedAt: serverTimestamp()
            }

        );

        showFeedback(

            profileFeedback,

            `Your display name has been saved, ${name}! ♡`,

            true

        );

    } catch (error) {

        console.error(error);

        showFeedback(

            profileFeedback,

            "Unable to save your display name. Please try again."

        );

    } finally {

        savingProfile = false;

        updateControls();

    }

}


// ==========================================
// Load Administrator Settings
// ==========================================

function loadSettings() {

    listeners.push(

        onValue(

            ref(database, "baewatch/settings"),

            snapshot => {

                const settings = snapshot.val() || {};

                chatEnabled =
                    settings.chatEnabled === true;

                settingsLoaded = true;

                if (!chatEnabled) {

                    showFeedback(

                        chatFeedback,

                        "Chat is temporarily closed. Check back soon! ♡"

                    );

                } else {

                    chatFeedback.hidden = true;

                }

                updateControls();

            },

            error => {

                console.error(error);

                settingsLoaded = false;

                updateControls();

                showFeedback(
                    chatFeedback,
                    "Unable to load chat settings."
                );

            }

        )

    );

}


// ==========================================
// Load Main Lounge Information
// ==========================================

function loadRoom() {

    listeners.push(

        onValue(

            ref(
                database,
                "baewatch/rooms/main-lounge"
            ),

            snapshot => {

                const room = snapshot.val() || {};

                roomActive = room.active === true;

                currentRoomName.textContent =
                    room.name || "The Main Lounge";

                currentRoomDescription.textContent =
                    room.description || "";

                updateControls();

            },

            error => {

                console.error(error);

                roomActive = false;

                updateControls();

            }

        )

    );

}


// ==========================================
// Guest Ban Status
// ==========================================

function loadBanStatus() {

    listeners.push(

        onValue(

            ref(
                database,
                `baewatch/bannedUsers/${currentUser.uid}`
            ),

            snapshot => {

                banned = snapshot.val() === true;

                banLoaded = true;

                if (banned) {

                    stopMessages();

                    chatMessages.replaceChildren();

                    showEmptyChat(
                        "Your access to The Bae Watch is restricted."
                    );

                    showFeedback(
                        chatFeedback,
                        "Your chat access has been restricted."
                    );

                } else {

                    if (!messagesUnsubscribe) {

                        loadMessages();

                    }

                    if (chatEnabled) {

                        chatFeedback.hidden = true;

                    }

                }

                updateControls();

            },

            error => {

                console.error(error);

                banLoaded = false;

                stopMessages();

                chatMessages.replaceChildren();

                updateControls();

                showFeedback(
                    chatFeedback,
                    "Unable to verify chat access."
                );

            }

        )

    );

}


// ==========================================
// Empty Chat Message
// ==========================================

function showEmptyChat(message) {

    const element = document.createElement("p");

    element.className = "chat-empty";

    element.textContent = message;

    chatMessages.appendChild(element);

}


// ==========================================
// Load Real-Time Messages
// ==========================================

function loadMessages() {

    stopMessages();

    const messagesQuery = query(

        ref(
            database,
            "baewatch/messages/main-lounge"
        ),

        orderByChild("timestamp"),

        limitToLast(100)

    );


    messagesUnsubscribe = onValue(

        messagesQuery,

        snapshot => {

            if (banned || !banLoaded) {
                return;
            }

            const messages = [];

            snapshot.forEach(child => {

                messages.push({

                    id: child.key,

                    ...child.val()

                });

            });

            renderMessages(messages);

        },

        error => {

            console.error(error);

            chatMessages.replaceChildren();

            showEmptyChat(
                "Chat messages are currently unavailable."
            );

        }

    );

}


// ==========================================
// Format Message Timestamp
// ==========================================

function formatTime(timestamp) {

    if (typeof timestamp !== "number") {

        return "Sending...";

    }

    return new Date(timestamp).toLocaleTimeString(

        [],

        {
            hour: "numeric",
            minute: "2-digit"
        }

    );

}


// ==========================================
// Render Chat Messages
// ==========================================

function renderMessages(messages) {

    const nearBottom =

        chatMessages.scrollHeight -

        chatMessages.scrollTop -

        chatMessages.clientHeight < 80;


    const previousScroll =
        chatMessages.scrollTop;


    chatMessages.replaceChildren();


    if (!messages.length) {

        showEmptyChat(

            "The lounge is quiet. Be the first to say hello! ♡"

        );

        return;

    }


    messages.forEach(message => {

        const item = document.createElement("div");

        item.className = "live-message";


        const isOwnMessage =

            message.userId === currentUser?.uid;


        if (isOwnMessage) {

            item.classList.add("own-message");

        }


        const header = document.createElement("div");

        header.className = "live-message-header";


        const name = document.createElement("span");

        name.className = "live-message-name";

        name.textContent =

            (message.displayName || "Guest") +

            (isOwnMessage ? " (You)" : "");


        const time = document.createElement("span");

        time.className = "live-message-time";

        time.textContent =
            formatTime(message.timestamp);


        const text = document.createElement("p");

        text.className = "live-message-text";

        text.textContent = message.text || "";


        header.append(name, time);

        item.append(header, text);

        chatMessages.appendChild(item);

    });


    if (nearBottom) {

        chatMessages.scrollTop =
            chatMessages.scrollHeight;

    } else {

        chatMessages.scrollTop = previousScroll;

    }

}


// ==========================================
// Send Chat Message
// ==========================================

async function sendMessage(event) {

    event.preventDefault();

    if (!canSendMessage()) {
        return;
    }

    const text = messageInput.value.trim();

    if (!text || text.length > 500) {

        showFeedback(

            chatFeedback,

            "Please enter a message between 1 and 500 characters."

        );

        return;

    }

    sendingMessage = true;

    chatFeedback.hidden = true;

    updateControls();

    try {

        const messageRef = push(

            ref(
                database,
                "baewatch/messages/main-lounge"
            )

        );

        await set(

            messageRef,

            {
                userId: currentUser.uid,
                displayName: displayName,
                text: text,
                timestamp: serverTimestamp()
            }

        );

        messageInput.value = "";

        chatMessages.scrollTop =
            chatMessages.scrollHeight;

    } catch (error) {

        console.error(error);

        showFeedback(

            chatFeedback,

            "Unable to send your message. Please try again."

        );

    } finally {

        sendingMessage = false;

        updateControls();

        if (!messageInput.disabled) {

            messageInput.focus();

        }

    }

}


// ==========================================
// Form Event Listeners
// ==========================================

profileForm.addEventListener(
    "submit",
    saveDisplayName
);

saveNameButton.addEventListener(
    "click",
    saveDisplayName
);

chatForm.addEventListener(
    "submit",
    sendMessage
);

sendButton.addEventListener(
    "click",
    sendMessage
);


messageInput.addEventListener("keydown", event => {

    if (
        event.key === "Enter" &&
        !event.shiftKey &&
        !event.isComposing
    ) {

        event.preventDefault();

        sendMessage(event);

    }

});


// ==========================================
// LIVE GUEST PRESENCE
// ==========================================

function canTrackPresence() {

    return Boolean(
        currentUser &&
        connected &&
        profileLoaded &&
        banLoaded &&
        !banned &&
        displayName
    );

}


// ==========================================
// Update Online Guest Counter
// ==========================================

function renderOnlineCount() {

    if (banned) {

        onlineCount.textContent =
            "Access restricted";

        return;

    }

    if (!connected || !presenceLoaded) {

        onlineCount.textContent =
            "Connecting...";

        return;

    }

    const guestCount = Object.values(onlineGuests)
        .filter(connections =>
            connections &&
            Object.keys(connections).length > 0
        ).length;

    onlineCount.textContent =
        `● ${guestCount} ${guestCount === 1
            ? "guest"
            : "guests"} online`;

}


// ==========================================
// Listen for Online Guests
// ==========================================

function loadPresence() {

    if (presenceUnsubscribe) {
        return;
    }

    presenceUnsubscribe = onValue(

        ref(database, "baewatch/presence"),

        snapshot => {

            onlineGuests = snapshot.val() || {};

            presenceLoaded = true;

            renderOnlineCount();

        },

        error => {

            console.error(error);

            presenceLoaded = false;

            onlineCount.textContent =
                "Guest count unavailable";

        }

    );

}


// ==========================================
// Stop Presence Listener
// ==========================================

function stopPresenceListener() {

    if (presenceUnsubscribe) {

        presenceUnsubscribe();

        presenceUnsubscribe = null;

    }

    onlineGuests = {};

    presenceLoaded = false;

    renderOnlineCount();

}


// ==========================================
// Remove Current Connection
// ==========================================

async function clearPresence() {

    const oldRef = presenceRef;
    const oldDisconnect = presenceDisconnect;

    presenceRef = null;
    presenceDisconnect = null;

    if (!oldRef) {
        return;
    }

    try {

        await remove(oldRef);

        if (oldDisconnect) {

            await oldDisconnect.cancel();

        }

    } catch (error) {

        console.error(
            "Presence cleanup:",
            error
        );

    }

}


// ==========================================
// Register Guest Connection
// ==========================================

async function registerPresence() {

    if (!canTrackPresence() || presenceRef) {
        return;
    }

    const userId = currentUser.uid;

    const connectionRef = push(

        ref(
            database,
            `baewatch/presence/${userId}`
        )

    );

    const disconnectHandler =
        onDisconnect(connectionRef);

    presenceRef = connectionRef;
    presenceDisconnect = disconnectHandler;

    try {

        // Register server-side cleanup before
        // marking this connection as online.

        await disconnectHandler.remove();

        if (
            !canTrackPresence() ||
            currentUser.uid !== userId ||
            presenceRef !== connectionRef
        ) {

            await disconnectHandler.cancel();

            if (presenceRef === connectionRef) {

                presenceRef = null;
                presenceDisconnect = null;

            }

            return;

        }

        await set(

            connectionRef,

            {
                roomId: "main-lounge",
                connectedAt: serverTimestamp()
            }

        );

    } catch (error) {

        console.error(
            "Presence registration:",
            error
        );

        if (presenceRef === connectionRef) {

            presenceRef = null;
            presenceDisconnect = null;

        }

        if (connected) {

            try {

                await remove(connectionRef);

                await disconnectHandler.cancel();

            } catch (cleanupError) {

                console.error(cleanupError);

            }

        }

    }

}


// ==========================================
// Synchronize Guest Presence
// ==========================================

function syncPresence() {

    if (
        currentUser &&
        banLoaded &&
        !banned
    ) {

        loadPresence();

    } else {

        stopPresenceListener();

    }

    renderOnlineCount();

    if (!connected) {

        // Firebase handles disconnected records.
        // A fresh connection ID is used on reconnect.

        presenceRef = null;
        presenceDisconnect = null;

        return;

    }

    presenceQueue = presenceQueue

        .then(async () => {

            if (!connected) {
                return;
            }

            if (canTrackPresence()) {

                await registerPresence();

            } else {

                await clearPresence();

            }

        })

        .catch(error => {

            console.error(
                "Presence synchronization:",
                error
            );

        });

}

// ==========================================
// END | THE BAE WATCH
// ==========================================
