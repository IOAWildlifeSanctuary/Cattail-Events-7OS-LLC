// ==========================================
// CATTAIL EVENTS | THE SHELL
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
    runTransaction,
    push,
    update,
    serverTimestamp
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

let songs = {};
let votes = {};

let votingEnabled = true;
let requestsEnabled = true;

let settingsLoaded = false;
let songsLoaded = false;
let votesLoaded = false;

let authenticationStarted = false;
let listenersStarted = false;

let connected = false;
let requestPending = false;

// Phase 5B | One request per minute, enforced by Firebase.
const REQUEST_COOLDOWN_MS = 60000;
let requestRateLoaded = false;
let lastRequestAt = null;
let serverOffset = 0;
let requestRateOff = null;
let requestRateUid = null;
let requestGeneration = 0;

function requestWaitMs() {
    return lastRequestAt === null ? 0 :
        Math.max(0, lastRequestAt + REQUEST_COOLDOWN_MS - (Date.now() + serverOffset));
}

// The rules use the same lowercase and escaping operations. Two separate
// keys keep title and artist within Firebase's key size limit.
function requestKey(text) {
    return "k_" + text.toLowerCase()
        .replaceAll("%", "%25")
        .replaceAll(".", "%2E")
        .replaceAll("#", "%23")
        .replaceAll("$", "%24")
        .replaceAll("[", "%5B")
        .replaceAll("]", "%5D")
        .replaceAll("/", "%2F");
}

function watchRequestRate(user) {
    const uid = user?.uid || null;
    if (uid === requestRateUid) return;
    requestRateOff?.();
    requestRateOff = null;
    requestRateUid = uid;
    requestGeneration++;
    requestRateLoaded = false;
    lastRequestAt = null;
    requestPending = false;
    requestFeedback.hidden = true;
    if (!uid) return;
    const g = requestGeneration;
    requestRateOff = onValue(ref(database, "shell/requestRate/" + uid), snapshot => {
        if (g !== requestGeneration) return;
        const rate = snapshot.val();
        lastRequestAt = Number.isFinite(rate?.timestamp) ? rate.timestamp : null;
        requestRateLoaded = true;
        updateRequestControls();
    }, error => {
        if (g !== requestGeneration) return;
        console.error("Request cooldown:", error);
        requestRateLoaded = false;
        showRequestMessage("Unable to check your request limit. Refresh or contact the host.");
        updateRequestControls();
    });
}

const pendingVotes = new Set();


// ==========================================
// HTML Elements
// ==========================================

const songList = document.getElementById("song-list");

const currentSong =
    document.getElementById("current-song");

const currentArtist =
    document.getElementById("current-artist");

const requestForm =
    document.getElementById("request-form");

const submitButton =
    document.getElementById("submit-request");

const titleInput =
    document.getElementById("song-title");

const artistInput =
    document.getElementById("artist-name");

const setupNotice =
    document.querySelector(".setup-notice");

const votingDescription =
    songList.closest(".shell-card")
        .querySelector(".card-description");

const requestDescription =
    requestForm.closest(".shell-card")
        .querySelector(".card-description");


// ==========================================
// Additional Guest Interface Styling
// ==========================================

const style = document.createElement("style");

style.textContent = `

    .vote-button:disabled,
    .submit-button:disabled {
        opacity: 0.55;
        cursor: not-allowed;
        transform: none;
    }

    .vote-button:disabled:hover,
    .submit-button:disabled:hover {
        background-color: #92243E;
        color: #FFFFFF;
        transform: none;
    }

    .vote-button.voted:disabled {
        background-color: #FFB875;
        color: #92243E;
    }

    .request-form input:disabled {
        background-color: #E8C9D0;
        color: #92243E;
        cursor: not-allowed;
        opacity: 0.8;
    }

    .request-feedback,
    .vote-feedback {
        padding: 14px;
        margin-top: 15px;
        border: 2px solid #92243E;
        border-radius: 6px;
        background-color: #92243E;
        color: #FFFFFF;
        font-size: 14px;
        line-height: 1.5;
        text-align: center;
    }

    .request-feedback.success {
        background-color: #FFB875;
        color: #92243E;
        font-weight: bold;
    }

    .request-feedback[hidden],
    .vote-feedback[hidden] {
        display: none;
    }

    .empty-playlist {
        padding: 20px 0;
        text-align: center;
        font-style: italic;
    }

`;

document.head.appendChild(style);


// ==========================================
// Inline Feedback Messages
// ==========================================

const requestFeedback = document.createElement("p");

requestFeedback.className = "request-feedback";
requestFeedback.setAttribute("role", "status");
requestFeedback.hidden = true;

requestForm.appendChild(requestFeedback);


const voteFeedback = document.createElement("p");

voteFeedback.className = "vote-feedback";
voteFeedback.setAttribute("role", "status");
voteFeedback.hidden = true;

songList.insertAdjacentElement(
    "afterend",
    voteFeedback
);


function showRequestMessage(message, success = false) {

    requestFeedback.textContent = message;

    requestFeedback.classList.toggle(
        "success",
        success
    );

    requestFeedback.hidden = false;

}


function showVoteMessage(message) {

    voteFeedback.textContent = message;
    voteFeedback.hidden = false;

}


// ==========================================
// Connection Status
// ==========================================

function updateConnectionStatus() {

    if (!currentUser) {

        setupNotice.textContent =
            "Connecting to The Shell...";

    } else if (!connected) {

        setupNotice.textContent =
            "Reconnecting to The Shell...";

    } else if (!settingsLoaded ||
               !songsLoaded ||
               !votesLoaded) {

        setupNotice.textContent =
            "Loading The Shell...";

    } else {

        setupNotice.textContent =
            "You're connected! Enjoy the good vibes. ♡";

    }

}


function canVote() {

    return Boolean(
        currentUser &&
        connected &&
        settingsLoaded &&
        songsLoaded &&
        votesLoaded &&
        votingEnabled
    );

}


function canTypeRequest() {
    return Boolean(currentUser && connected && settingsLoaded &&
        requestsEnabled && !requestPending);
}

function canRequest() {
    return canTypeRequest() && requestRateLoaded && requestWaitMs() === 0;
}

// Keep the inputs available while cooling down; never redraw the playlist
// merely to update a countdown.
function updateRequestControls() {
    const remaining = Math.ceil(requestWaitMs() / 1000);
    const description = settingsLoaded && !requestsEnabled
        ? "Song requests are temporarily closed. Check back soon!"
        : "One request per minute. Give your favorite song a chance to be heard! ♡";
    const label = settingsLoaded && !requestsEnabled ? "🔒 Requests Closed" :
        requestPending ? "Submitting Request..." :
        !requestRateLoaded ? "Checking..." :
        remaining > 0 ? `Wait ${remaining}s ♡` : "Submit Request ♡";
    if (requestDescription.textContent !== description) requestDescription.textContent = description;
    if (submitButton.textContent !== label) submitButton.textContent = label;
    titleInput.disabled = !canTypeRequest();
    artistInput.disabled = !canTypeRequest();
    submitButton.disabled = !canRequest();
}


// ==========================================
// Update Guest Controls
// ==========================================

function updateGuestControls() {

    if (settingsLoaded && !votingEnabled) {

        votingDescription.textContent =
            "Voting is currently closed. Stay tuned for more good vibes! ♡";

    } else {

        votingDescription.textContent =
            "Give your favorite song a little love!";

    }


    updateRequestControls();

    updateConnectionStatus();

    renderSongs();

}


// ==========================================
// Initial Page State
// ==========================================

songList.replaceChildren();

updateGuestControls();


// ==========================================
// Anonymous Guest Authentication
// ==========================================

onAuthStateChanged(auth, async user => {

    if (user) {

        currentUser = user;
        watchRequestRate(user);

        if (!listenersStarted) {

            listenersStarted = true;

            loadConnection();
            loadSettings();
            loadSongs();
            loadVotes();
            loadNowPlaying();

        }

        updateGuestControls();

    } else {

        currentUser = null;
        watchRequestRate(null);

        updateGuestControls();

        if (authenticationStarted) {
            return;
        }

        authenticationStarted = true;

        try {

            await signInAnonymously(auth);

        } catch (error) {

            console.error(error);

            authenticationStarted = false;

            setupNotice.textContent =
                "Unable to connect to The Shell. Please refresh the page.";

        }

    }

});


// ==========================================
// Monitor Firebase Connection
// ==========================================

function loadConnection() {

    onValue(ref(database, ".info/serverTimeOffset"), snapshot => {
        const value = snapshot.val();
        serverOffset = Number.isFinite(value) ? value : 0;
        updateRequestControls();
    });

    onValue(

        ref(database, ".info/connected"),

        snapshot => {

            connected = snapshot.val() === true;

            updateGuestControls();

        }

    );

}


// ==========================================
// Load Live Administrator Settings
// ==========================================

function loadSettings() {

    onValue(

        ref(database, "shell/settings"),

        snapshot => {

            const settings = snapshot.val() || {};

            votingEnabled =
                settings.votingEnabled !== false;

            requestsEnabled =
                settings.requestsEnabled !== false;

            settingsLoaded = true;

            voteFeedback.hidden = true;

            updateGuestControls();

        },

        error => {

            console.error(error);

            settingsLoaded = false;

            updateGuestControls();

            setupNotice.textContent =
                "Unable to load event settings. Please refresh.";

        }

    );

}


// ==========================================
// Load Live Playlist
// ==========================================

function loadSongs() {

    onValue(

        ref(database, "shell/songs"),

        snapshot => {

            songs = snapshot.val() || {};

            songsLoaded = true;

            updateGuestControls();

        },

        error => {

            console.error(error);

            songsLoaded = false;

            updateGuestControls();

            showVoteMessage(
                "Unable to load the playlist."
            );

        }

    );

}


// ==========================================
// Load Live Votes
// ==========================================

function loadVotes() {

    onValue(

        ref(database, "shell/votes"),

        snapshot => {

            votes = snapshot.val() || {};

            votesLoaded = true;

            updateGuestControls();

        },

        error => {

            console.error(error);

            votesLoaded = false;

            updateGuestControls();

            showVoteMessage(
                "Unable to load guest votes."
            );

        }

    );

}


// ==========================================
// Load Now Playing
// ==========================================

function loadNowPlaying() {

    onValue(

        ref(database, "shell/nowPlaying"),

        snapshot => {

            const playing = snapshot.val() || {};

            currentSong.textContent =
                playing.title || "Nothing playing yet";

            currentArtist.textContent =
                playing.artist || "";

        },

        error => {

            console.error(error);

            currentSong.textContent =
                "Now Playing unavailable";

            currentArtist.textContent = "";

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
// Live Playlist Ranking
// ==========================================

function renderSongs() {

    songList.replaceChildren();

    if (!songsLoaded) {

        const loading = document.createElement("li");

        loading.className = "empty-playlist";

        loading.textContent =
            "Loading the playlist...";

        songList.appendChild(loading);

        return;

    }


    const entries = Object.entries(songs);

    // Highest vote count appears first.
    // Tied songs are sorted alphabetically.

    entries.sort((a, b) => {

        const difference =
            countVotes(b[0]) - countVotes(a[0]);

        if (difference !== 0) {
            return difference;
        }

        return String(a[1].title || "")
            .localeCompare(String(b[1].title || ""));

    });


    if (!entries.length) {

        const empty = document.createElement("li");

        empty.className = "empty-playlist";

        empty.textContent =
            "The playlist is waiting for some good vibes! ♫";

        songList.appendChild(empty);

        return;

    }


    entries.forEach(([songId, song]) => {

        const songVotes = votes[songId] || {};

        const voteCount = countVotes(songId);

        const hasVoted = Boolean(

            currentUser &&
            songVotes[currentUser.uid] === true

        );


        // Song container

        const item = document.createElement("li");

        item.className = "song-item";

        item.dataset.songId = songId;


        // Music icon

        const musicIcon = document.createElement("span");

        musicIcon.className = "music-icon";

        musicIcon.textContent = "♫";

        musicIcon.setAttribute("aria-hidden", "true");


        // Song information

        const info = document.createElement("div");

        info.className = "song-info";


        const title = document.createElement("h3");

        title.className = "song-title";

        title.textContent = song.title || "Untitled";


        const artist = document.createElement("p");

        artist.className = "artist-name";

        artist.textContent = song.artist || "";


        info.append(title, artist);


        // Vote button

        const button = document.createElement("button");

        button.type = "button";

        button.className = "vote-button";

        button.dataset.songId = songId;

        button.disabled =
            !canVote() || pendingVotes.has(songId);

        button.setAttribute(
            "aria-pressed",
            String(hasVoted)
        );

        button.setAttribute(
            "aria-label",
            settingsLoaded && !votingEnabled
                ? `Voting closed for ${song.title}`
                : hasVoted
                    ? `Remove vote for ${song.title}`
                    : `Vote for ${song.title}`
        );


        if (hasVoted) {

            button.classList.add("voted");

        }


        // Heart icon

        const heart = document.createElement("span");

        heart.className = "heart-icon";

        heart.setAttribute("aria-hidden", "true");

        if (settingsLoaded && !votingEnabled) {

            heart.textContent = "🔒";

        } else {

            heart.textContent =
                hasVoted ? "♥" : "♡";

        }


        // Vote counter

        const counter = document.createElement("span");

        counter.className = "vote-count";

        counter.textContent =
            `${voteCount} ${voteCount === 1 ? "vote" : "votes"}`;


        button.append(heart, counter);


        button.addEventListener("click", () => {

            toggleVote(songId);

        });


        item.append(musicIcon, info, button);

        songList.appendChild(item);

    });

}


// ==========================================
// Submit or Remove a Vote
// ==========================================

async function toggleVote(songId) {

    if (!canVote() ||
        pendingVotes.has(songId) ||
        !songs[songId]) {

        return;

    }

    pendingVotes.add(songId);

    voteFeedback.hidden = true;

    renderSongs();

    try {

        const voteRef = ref(

            database,

            `shell/votes/${songId}/${currentUser.uid}`

        );


        await runTransaction(

            voteRef,

            currentVote => {

                return currentVote === true
                    ? null
                    : true;

            }

        );

    } catch (error) {

        console.error(error);

        showVoteMessage(

            !votingEnabled
                ? "Voting is currently closed. ♡"
                : "Unable to update your vote. Please try again."

        );

    } finally {

        pendingVotes.delete(songId);

        renderSongs();

    }

}


// ==========================================
// Submit Song Request
// ==========================================

async function sendSongRequest(event) {
    event.preventDefault();
    if (!canRequest()) {
        if (canTypeRequest() && requestWaitMs() > 0) {
            showRequestMessage(`Please wait ${Math.ceil(requestWaitMs()/1000)} seconds before requesting another song. ♡`);
        }
        return;
    }

    const title = titleInput.value.trim().replace(/ +/g, " ");
    const artist = artistInput.value.trim().replace(/ +/g, " ");
    if (!title || !artist) {
        showRequestMessage("Please enter both the song title and artist name.");
        return;
    }
    if (title.length > 150 || artist.length > 150) {
        showRequestMessage("Song titles and artist names must be 150 characters or fewer.");
        return;
    }
    // Invalid Firebase key characters are escaped below. Control characters
    // aren't useful in song titles and cannot be used in Firebase keys.
    if (/[\x00-\x1F\x7F]/.test(title + artist)) {
        showRequestMessage("Please enter the title and artist on a single line.");
        return;
    }

    // If the song is already on the visible playlist, encourage voting.
    if (Object.values(songs).some(song =>
        String(song?.title || "").trim().replace(/ +/g, " ").toLowerCase() === title.toLowerCase() &&
        String(song?.artist || "").trim().replace(/ +/g, " ").toLowerCase() === artist.toLowerCase()
    )) {
        showRequestMessage("That song is already on the playlist. Give it a vote instead! ♡");
        return;
    }

    const uid = currentUser.uid;
    const g = requestGeneration;
    const requestId = push(ref(database, "shell/requests")).key;
    const indexPath = "requestIndex/" + requestKey(title) + "/" + requestKey(artist);
    requestPending = true;
    requestFeedback.hidden = true;
    updateRequestControls();

    try {
        // All three writes succeed or fail together. The normal request record
        // keeps exactly the same fields the existing Shell admin page expects.
        await update(ref(database, "shell"), {
            ["requests/" + requestId]: { title, artist, userId: uid, timestamp: serverTimestamp() },
            ["requestRate/" + uid]: { requestId, timestamp: serverTimestamp() },
            [indexPath]: requestId
        });
        if (g !== requestGeneration) return;
        requestForm.reset();
        showRequestMessage(`Your request for "${title}" has been sent! Thanks for adding to the vibe. ♡`, true);
    } catch (error) {
        console.error("Song request:", error);
        if (g !== requestGeneration) return;
        showRequestMessage(!requestsEnabled ? "Song requests are currently closed." :
            requestWaitMs() > 0 ? `Please wait ${Math.ceil(requestWaitMs()/1000)} seconds before requesting again. ♡` :
            "Request not submitted. This song may already be pending, or the request was rejected. Try a different song or contact the host.");
    } finally {
        if (g === requestGeneration) {
            requestPending = false;
            updateRequestControls();
        }
    }
}


// ==========================================
// Request Form Event Listeners
// ==========================================

submitButton.addEventListener(
    "click",
    sendSongRequest
);

requestForm.addEventListener(
    "submit",
    sendSongRequest
);


titleInput.addEventListener("input", () => {

    requestFeedback.hidden = true;

});


artistInput.addEventListener("input", () => {

    requestFeedback.hidden = true;

});


// ==========================================
// END | THE SHELL
// ==========================================
// Update just the request controls as the countdown runs.
setInterval(updateRequestControls, 250);
