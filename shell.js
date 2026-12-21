
// ==========================================
// CATTAIL EVENTS | THE SHELL
// Firebase Integration
// ==========================================

// Firebase Imports

import { initializeApp }
    from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import { getAuth, signInAnonymously, onAuthStateChanged }
    from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    getDatabase,
    ref,
    onValue,
    runTransaction,
    push,
    set,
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


// ==========================================
// HTML Elements
// ==========================================

const songList = document.getElementById("song-list");
const currentSong = document.getElementById("current-song");
const currentArtist = document.getElementById("current-artist");

const requestForm = document.getElementById("request-form");
const submitRequest = document.getElementById("submit-request");

const songTitleInput = document.getElementById("song-title");
const artistNameInput = document.getElementById("artist-name");

const setupNotice = document.querySelector(".setup-notice");


// ==========================================
// Connection Status
// ==========================================

function showStatus(message) {
    if (setupNotice) {
        setupNotice.textContent = message;
    }
}

showStatus("Connecting to The Shell...");

submitRequest.disabled = true;
songList.replaceChildren();


// ==========================================
// Anonymous Authentication
// ==========================================

let authenticationStarted = false;
let listenersStarted = false;

onAuthStateChanged(auth, async (user) => {

    if (user) {

        currentUser = user;

        showStatus("You're connected! Give your favorite song some love. ♡");

        submitRequest.disabled = false;

        if (!listenersStarted) {

            listenersStarted = true;

            loadSongs();
            loadVotes();
            loadNowPlaying();

        }

    } else if (!authenticationStarted) {

        authenticationStarted = true;

        try {

            await signInAnonymously(auth);

        } catch (error) {

            console.error("Authentication error:", error);

            showStatus("Unable to connect. Please refresh the page.");

        }

    }

});


// ==========================================
// Load Songs From Firebase
// ==========================================

function loadSongs() {

    const songsRef = ref(database, "shell/songs");

    onValue(songsRef, (snapshot) => {

        songs = snapshot.val() || {};

        renderSongs();

    }, (error) => {

        console.error("Song loading error:", error);

        showStatus("Unable to load songs.");

    });

}


// ==========================================
// Load Live Votes
// ==========================================

function loadVotes() {

    const votesRef = ref(database, "shell/votes");

    onValue(votesRef, (snapshot) => {

        votes = snapshot.val() || {};

        renderSongs();

    }, (error) => {

        console.error("Vote loading error:", error);

        showStatus("Unable to load votes.");

    });

}


// ==========================================
// Display Songs
// ==========================================

function renderSongs() {

    songList.replaceChildren();

    const songEntries = Object.entries(songs);

    if (songEntries.length === 0) {

        const emptyMessage = document.createElement("li");

        emptyMessage.textContent = "More songs are coming soon!";

        songList.appendChild(emptyMessage);

        return;

    }

    songEntries.forEach(([songId, song]) => {

        const songVotes = votes[songId] || {};

        const voteCount = Object.values(songVotes)
            .filter(value => value === true).length;

        const hasVoted = currentUser
            ? songVotes[currentUser.uid] === true
            : false;


        // Song Item

        const listItem = document.createElement("li");

        listItem.className = "song-item";
        listItem.dataset.songId = songId;


        // Music Icon

        const musicIcon = document.createElement("span");

        musicIcon.className = "music-icon";
        musicIcon.textContent = "♫";
        musicIcon.setAttribute("aria-hidden", "true");


        // Song Information

        const songInfo = document.createElement("div");

        songInfo.className = "song-info";


        const title = document.createElement("h3");

        title.className = "song-title";
        title.textContent = song.title;


        const artist = document.createElement("p");

        artist.className = "artist-name";
        artist.textContent = song.artist;


        songInfo.append(title, artist);


        // Vote Button

        const voteButton = document.createElement("button");

        voteButton.type = "button";
        voteButton.className = "vote-button";
        voteButton.dataset.songId = songId;

        voteButton.setAttribute(
            "aria-label",
            `Vote for ${song.title}`
        );

        voteButton.setAttribute(
            "aria-pressed",
            String(hasVoted)
        );


        if (hasVoted) {

            voteButton.classList.add("voted");

        }


        // Heart Icon

        const heartIcon = document.createElement("span");

        heartIcon.className = "heart-icon";
        heartIcon.textContent = hasVoted ? "♥" : "♡";


        // Vote Count

        const count = document.createElement("span");

        count.className = "vote-count";

        count.textContent =
            `${voteCount} ${voteCount === 1 ? "vote" : "votes"}`;


        voteButton.append(heartIcon, count);


        // Voting Event

        voteButton.addEventListener("click", async () => {

            voteButton.disabled = true;

            try {

                await toggleVote(songId);

            } finally {

                voteButton.disabled = false;

            }

        });


        listItem.append(musicIcon, songInfo, voteButton);

        songList.appendChild(listItem);

    });

}


// ==========================================
// Add or Remove a Vote
// ==========================================

async function toggleVote(songId) {

    if (!currentUser) {

        alert("Please wait while we connect you to The Shell.");

        return;

    }

    const voteRef = ref(
        database,
        `shell/votes/${songId}/${currentUser.uid}`
    );

    try {

        await runTransaction(voteRef, (currentVote) => {

            return currentVote === true ? null : true;

        });

    } catch (error) {

        console.error("Voting error:", error);

        alert("Your vote could not be saved. Please try again.");

    }

}


// ==========================================
// Live Now Playing
// ==========================================

function loadNowPlaying() {

    const nowPlayingRef = ref(
        database,
        "shell/nowPlaying"
    );

    onValue(nowPlayingRef, (snapshot) => {

        const playing = snapshot.val();

        if (playing) {

            currentSong.textContent = playing.title || "Unknown song";

            currentArtist.textContent = playing.artist || "";

        } else {

            currentSong.textContent = "Nothing playing yet";

            currentArtist.textContent = "";

        }

    }, (error) => {

        console.error("Now Playing error:", error);

        currentSong.textContent = "Unable to load current song";

        currentArtist.textContent = "";

    });

}


// ==========================================
// Submit Song Requests
// ==========================================

async function sendSongRequest(event) {

    event.preventDefault();

    if (!currentUser) {

        alert("Please wait while we connect you.");

        return;

    }

    if (submitRequest.disabled) {

        return;

    }

    const title = songTitleInput.value.trim();
    const artist = artistNameInput.value.trim();

    if (!title || !artist) {

        alert("Please enter both the song title and artist.");

        return;

    }

    if (title.length > 150 || artist.length > 150) {

        alert("Please keep each field under 150 characters.");

        return;

    }

    submitRequest.disabled = true;

    submitRequest.textContent = "Sending...";

    try {

        const requestRef = push(
            ref(database, "shell/requests")
        );

        await set(requestRef, {

            title: title,

            artist: artist,

            userId: currentUser.uid,

            timestamp: serverTimestamp()

        });

        requestForm.reset();

        alert("Your song request has been received! ♡");

    } catch (error) {

        console.error("Song request error:", error);

        alert("Unable to submit your request. Please try again.");

    } finally {

        submitRequest.disabled = false;

        submitRequest.textContent = "Submit Request ♡";

    }

}


// ==========================================
// Song Request Events
// ==========================================

submitRequest.addEventListener(
    "click",
    sendSongRequest
);

requestForm.addEventListener(
    "submit",
    sendSongRequest
);

