
// ==========================================
// CATTAIL EVENTS | THE SHELL ADMIN
// ==========================================

import { initializeApp }
    from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
    getAuth,
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    setPersistence,
    browserSessionPersistence
}
    from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    getDatabase,
    ref,
    onValue,
    set,
    push,
    remove,
    update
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

const ADMIN_UID = "P7fL7YRtZZccVfXiQRvzKtNfso23";


// ==========================================
// Initialize Firebase
// ==========================================

// Separate Firebase app for administrator sessions.

const app = initializeApp(firebaseConfig, "shellAdmin");

const auth = getAuth(app);
const database = getDatabase(app);

const $ = id => document.getElementById(id);

let songs = {};
let votes = {};
let requests = {};
let settings = {};

let unsubscribe = null;
let dashboardReady = false;


// ==========================================
// Status Messages
// ==========================================

function showStatus(message) {
    $("admin-status").textContent = message;
}

function isAdmin() {
    return auth.currentUser?.uid === ADMIN_UID;
}

function clearDashboard() {

    dashboardReady = false;

    if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
    }

    songs = {};
    votes = {};
    requests = {};
    settings = {};

    $("admin-dashboard").hidden = true;
    $("login-section").hidden = false;

    $("admin-song-list").replaceChildren();
    $("admin-request-list").replaceChildren();

    $("total-songs").textContent = "0";
    $("total-votes").textContent = "0";
    $("total-requests").textContent = "0";

    $("current-song").textContent = "Nothing playing yet";
    $("current-artist").textContent = "";

    $("now-playing-form").reset();
    $("add-song-form").reset();

    showStatus("");
}


// ==========================================
// Administrator Authentication
// ==========================================

async function initializeAuthentication() {

    try {

        await setPersistence(
            auth,
            browserSessionPersistence
        );

        onAuthStateChanged(auth, async user => {

            if (user && user.uid === ADMIN_UID) {

                $("login-section").hidden = true;
                $("admin-dashboard").hidden = false;

                $("admin-welcome").textContent =
                    "Welcome, Administrator ♡";

                showStatus("Loading The Shell...");

                loadDashboard();

            } else {

                clearDashboard();

                $("login-button").disabled = false;

                if (user) {

                    await signOut(auth);

                    $("login-status").textContent =
                        "Administrator access required.";

                } else {

                    $("login-status").textContent =
                        "Please sign in to continue.";

                }

            }

        });

    } catch (error) {

        console.error(error);

        $("login-status").textContent =
            "Unable to initialize authentication.";

    }

}

initializeAuthentication();


// ==========================================
// Administrator Login
// ==========================================

$("login-form").addEventListener("submit", async event => {

    event.preventDefault();

    const email = $("admin-email").value.trim();
    const password = $("admin-password").value;

    $("login-button").disabled = true;

    $("login-status").textContent = "Signing in...";

    try {

        const credential =
            await signInWithEmailAndPassword(
                auth,
                email,
                password
            );

        if (credential.user.uid !== ADMIN_UID) {

            await signOut(auth);

            $("login-status").textContent =
                "Administrator access required.";

        }

        $("admin-password").value = "";

    } catch (error) {

        console.error(error);

        $("login-status").textContent =
            "Unable to sign in. Check your email and password.";

    } finally {

        $("login-button").disabled = false;

    }

});


// ==========================================
// Administrator Logout
// ==========================================

$("logout-button").addEventListener("click", async () => {

    try {

        await signOut(auth);

        $("login-form").reset();

    } catch (error) {

        showStatus("Unable to sign out. Please try again.");

    }

});


// ==========================================
// Load Live Dashboard Data
// ==========================================

function loadDashboard() {

    if (unsubscribe) {
        unsubscribe();
    }

    unsubscribe = onValue(

        ref(database, "shell"),

        snapshot => {

            if (!isAdmin()) {
                return;
            }

            const data = snapshot.val() || {};

            songs = data.songs || {};
            votes = data.votes || {};
            requests = data.requests || {};
            settings = data.settings || {};

            const playing = data.nowPlaying || {};

            $("current-song").textContent =
                playing.title || "Nothing playing yet";

            $("current-artist").textContent =
                playing.artist || "";

            $("voting-enabled").checked =
                settings.votingEnabled !== false;

            $("requests-enabled").checked =
                settings.requestsEnabled !== false;

            dashboardReady = true;

            updateStatistics();
            renderSongs();
            renderRequests();

            showStatus("Connected to The Shell ♡");

        },

        error => {

            console.error(error);

            clearDashboard();

            $("login-status").textContent =
                "Unable to access administrator data. Check Firebase rules.";

        }

    );

}


// ==========================================
// Count Song Votes
// ==========================================

function countVotes(songId) {

    return Object.values(votes[songId] || {})
        .filter(value => value === true)
        .length;

}


// ==========================================
// Live Statistics
// ==========================================

function updateStatistics() {

    $("total-songs").textContent =
        Object.keys(songs).length;

    $("total-requests").textContent =
        Object.keys(requests).length;

    const totalVotes = Object.keys(songs)
        .reduce((total, songId) => {

            return total + countVotes(songId);

        }, 0);

    $("total-votes").textContent = totalVotes;

}


// ==========================================
// Administrator Action Handler
// ==========================================

let actionPending = false;

async function performAction(action, successMessage) {

    if (!isAdmin() || !dashboardReady || actionPending) {
        return false;
    }

    actionPending = true;

    try {

        await action();

        showStatus(successMessage);

        return true;

    } catch (error) {

        console.error(error);

        showStatus(
            "Action failed. Please check your connection and permissions."
        );

        return false;

    } finally {

        actionPending = false;

    }

}


// ==========================================
// Create Action Buttons
// ==========================================

function createButton(label, action, primary = false) {

    const button = document.createElement("button");

    button.type = "button";
    button.textContent = label;

    if (primary) {
        button.classList.add("primary-button");
    }

    button.addEventListener("click", async () => {

        button.disabled = true;

        try {

            await action();

        } finally {

            button.disabled = false;

        }

    });

    return button;

}


// ==========================================
// Display Playlist
// ==========================================

function renderSongs() {

    const list = $("admin-song-list");

    list.replaceChildren();

    const entries = Object.entries(songs);

    const sortMode = $("sort-songs").value;

    if (sortMode === "votes") {

        entries.sort((a, b) =>
            countVotes(b[0]) - countVotes(a[0])
        );

    } else if (sortMode === "alphabetical") {

        entries.sort((a, b) =>
            String(a[1].title).localeCompare(
                String(b[1].title)
            )
        );

    }

    if (!entries.length) {

        const empty = document.createElement("li");

        empty.className = "empty-message";
        empty.textContent = "No songs in the playlist.";

        list.appendChild(empty);

        return;

    }

    entries.forEach(([songId, song]) => {

        const item = document.createElement("li");

        item.className = "song-item";

        const info = document.createElement("div");

        info.className = "song-info";

        const title = document.createElement("h3");

        title.textContent = song.title;

        const artist = document.createElement("p");

        artist.className = "artist-name";
        artist.textContent = song.artist;

        const voteTotal = document.createElement("p");

        voteTotal.className = "vote-total";
        voteTotal.textContent =
            `♥ ${countVotes(songId)} votes`;

        info.append(title, artist, voteTotal);

        const actions = document.createElement("div");

        actions.className = "action-buttons";

        const playButton = createButton(

            "Set Now Playing",

            () => performAction(

                () => set(
                    ref(database, "shell/nowPlaying"),
                    {
                        title: song.title,
                        artist: song.artist
                    }
                ),

                `${song.title} is now playing. ♫`

            ),

            true

        );

        const removeButton = createButton(

            "Remove",

            async () => {

                if (!confirm(
                    `Remove "${song.title}" and its votes?`
                )) {
                    return;
                }

                await performAction(

                    () => update(
                        ref(database, "shell"),
                        {
                            [`songs/${songId}`]: null,
                            [`votes/${songId}`]: null
                        }
                    ),

                    "Song removed from playlist."

                );

            }

        );

        actions.append(playButton, removeButton);

        item.append(info, actions);

        list.appendChild(item);

    });

}

$("sort-songs").addEventListener(
    "change",
    renderSongs
);


// ==========================================
// Validate Song Information
// ==========================================

function validSong(title, artist) {

    return title.length > 0 &&
           artist.length > 0 &&
           title.length <= 150 &&
           artist.length <= 150;

}


// ==========================================
// Add New Song
// ==========================================

$("add-song-form").addEventListener("submit", async event => {

    event.preventDefault();

    const title = $("new-song-title").value.trim();
    const artist = $("new-song-artist").value.trim();

    if (!validSong(title, artist)) {

        showStatus("Enter a valid song title and artist.");

        return;

    }

    const success = await performAction(

        () => set(
            push(ref(database, "shell/songs")),
            {
                title,
                artist
            }
        ),

        `${title} added to the playlist. ♡`

    );

    if (success) {
        $("add-song-form").reset();
    }

});


// ==========================================
// Update Now Playing
// ==========================================

$("now-playing-form").addEventListener(
    "submit",
    async event => {

        event.preventDefault();

        const title = $("playing-title").value.trim();
        const artist = $("playing-artist").value.trim();

        if (!validSong(title, artist)) {

            showStatus("Enter a valid song title and artist.");

            return;

        }

        const success = await performAction(

            () => set(
                ref(database, "shell/nowPlaying"),
                {
                    title,
                    artist
                }
            ),

            "Now Playing updated. ♫"

        );

        if (success) {
            $("now-playing-form").reset();
        }

    }
);


// ==========================================
// Display Guest Requests
// ==========================================

function renderRequests() {

    const list = $("admin-request-list");

    list.replaceChildren();

    const entries = Object.entries(requests);

    entries.sort((a, b) =>
        (a[1].timestamp || 0) -
        (b[1].timestamp || 0)
    );

    if (!entries.length) {

        const empty = document.createElement("li");

        empty.className = "empty-message";

        empty.textContent =
            "No pending song requests.";

        list.appendChild(empty);

        return;

    }

    entries.forEach(([requestId, request]) => {

        const item = document.createElement("li");

        item.className = "request-item";

        const info = document.createElement("div");

        info.className = "song-info";

        const title = document.createElement("h3");

        title.textContent = request.title;

        const artist = document.createElement("p");

        artist.className = "artist-name";
        artist.textContent = request.artist;

        info.append(title, artist);

        const actions = document.createElement("div");

        actions.className = "action-buttons";

        const approveButton = createButton(

            "Approve",

            async () => {

                if (!validSong(
                    String(request.title || "").trim(),
                    String(request.artist || "").trim()
                )) {

                    showStatus("Invalid song request.");

                    return;

                }

                await performAction(

                    () => {

                        // A stable ID prevents duplicate
                        // playlist entries for this request.

                        const songId = `request_${requestId}`;

                        return update(

                            ref(database, "shell"),

                            {
                                [`songs/${songId}`]: {
                                    title: request.title,
                                    artist: request.artist
                                },

                                [`requests/${requestId}`]: null
                            }

                        );

                    },

                    "Request approved and added to playlist. ♡"

                );

            },

            true

        );

        const rejectButton = createButton(

            "Reject",

            async () => {

                if (!confirm(
                    `Reject "${request.title}"?`
                )) {
                    return;
                }

                await performAction(

                    () => remove(
                        ref(
                            database,
                            `shell/requests/${requestId}`
                        )
                    ),

                    "Song request rejected."

                );

            }

        );

        actions.append(approveButton, rejectButton);

        item.append(info, actions);

        list.appendChild(item);

    });

}


// ==========================================
// Enable or Disable Guest Voting
// ==========================================

$("voting-enabled").addEventListener(
    "change",
    async event => {

        const enabled = event.target.checked;

        const success = await performAction(

            () => set(
                ref(database, "shell/settings/votingEnabled"),
                enabled
            ),

            enabled
                ? "Guest voting is open."
                : "Guest voting is closed."

        );

        if (!success) {

            $("voting-enabled").checked =
                settings.votingEnabled !== false;

        }

    }
);


// ==========================================
// Enable or Disable Song Requests
// ==========================================

$("requests-enabled").addEventListener(
    "change",
    async event => {

        const enabled = event.target.checked;

        const success = await performAction(

            () => set(
                ref(database, "shell/settings/requestsEnabled"),
                enabled
            ),

            enabled
                ? "Song requests are open."
                : "Song requests are closed."

        );

        if (!success) {

            $("requests-enabled").checked =
                settings.requestsEnabled !== false;

        }

    }
);


// ==========================================
// Reset All Votes
// ==========================================

$("reset-votes").addEventListener("click", async () => {

    if (!confirm(
        "Reset ALL guest votes? This cannot be undone."
    )) {
        return;
    }

    await performAction(

        () => update(

            ref(database, "shell"),

            {
                "settings/votingEnabled": false,
                "votes": null
            }

        ),

        "All votes cleared. Voting is now closed."

    );

});

