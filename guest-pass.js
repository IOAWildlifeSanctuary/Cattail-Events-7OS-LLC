// CATTAIL EVENTS | Optional Guest Pass
// Load the existing guest module only after access is confirmed.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getDatabase, ref, onValue, set, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

// Identical configuration to shell.js and baewatch.js, so the existing modules
// reuse the same default Firebase app and anonymous account.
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
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const validVersion = value => typeof value === "string" && /^[a-f0-9]{32}$/.test(value);
const normalizeCode = value => value.replace(/[\s-]/g, "").toUpperCase();
async function verifier(code) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,"0")).join("");
}

export function startGuestPass(loadGuestModule) {
    const main = document.querySelector("main");
    if (!main) throw new Error("Guest Pass requires the page's existing <main> element.");
    const originalDisplay = main.style.display;
    const style = document.createElement("style");
    style.textContent = `
        #cattail-pass[hidden],#cattail-pass-form[hidden] { display:none !important; }
        #cattail-pass { box-sizing:border-box; max-width:480px; width:calc(100% - 32px); margin:40px auto; padding:26px; text-align:center; background:#B83250; border:5px solid #92243E; border-radius:10px; box-shadow:0 6px 12px rgba(80,16,32,.35); color:#fff; font:15px/1.5 Arial,Helvetica,sans-serif; }
        #cattail-pass img { width:220px; max-width:85%; height:auto; margin:0 auto 14px; display:block; }
        #cattail-pass h1 { color:#FFB875; font-size:28px; margin:0 0 12px; }
        #cattail-pass p { margin:0 0 16px; overflow-wrap:anywhere; }
        #cattail-pass-form { display:flex; flex-direction:column; gap:12px; text-align:left; }
        #cattail-pass label { color:#FFB875; font-weight:bold; }
        #cattail-pass input { box-sizing:border-box; border:2px solid #92243E; border-radius:6px; width:100%; background:#fff; color:#92243E; padding:13px; font:16px Arial,sans-serif; min-height:46px; }
        #cattail-pass button,#cattail-pass-return { box-sizing:border-box; border:2px solid #92243E; border-radius:6px; background:#92243E; color:#fff; padding:12px; min-height:44px; font:15px Arial,sans-serif; cursor:pointer; text-decoration:none; }
        #cattail-pass button:hover:not(:disabled),#cattail-pass-return:hover { background:#FFB875; color:#7C1D36; }
        #cattail-pass button:disabled { opacity:.55; cursor:not-allowed; }
        #cattail-pass :focus-visible { outline:3px solid #FFB875; outline-offset:3px; }
        #cattail-pass-return { display:inline-block; margin-top:18px; }
    `;
    document.head.appendChild(style);
    const panel = document.createElement("section");
    panel.id = "cattail-pass";
    panel.setAttribute("aria-label","Event guest pass");
    // Fixed interface markup only. User input and Firebase data are rendered as text.
    panel.innerHTML = `
        <img src="images/logo3.png" alt="Cattail Events">
        <h1>Your Guest Pass ♡</h1>
        <p id="cattail-pass-status" role="status" aria-live="polite">Connecting to Cattail...</p>
        <form id="cattail-pass-form" hidden>
            <label for="cattail-pass-code">Event access code</label>
            <input id="cattail-pass-code" type="password" autocomplete="off" spellcheck="false" autocapitalize="characters" maxlength="100" required placeholder="Paste the code from your host">
            <button id="cattail-pass-submit" type="submit">Unlock the Waters ♡</button>
        </form>
        <a id="cattail-pass-return" href="index.html">Return to Shore</a>
    `;
    main.insertAdjacentElement("beforebegin",panel);
    const $ = id => document.getElementById(id);
    const message = $("cattail-pass-status"),form = $("cattail-pass-form");
    const input = $("cattail-pass-code"),button = $("cattail-pass-submit");

    let user = null, connected = false, status = null, grantVersion = null, revokedVersion = null;
    let statusLoaded = false, grantLoaded = false, revokeLoaded = false;
    let pending = false, signInPending = false, generation = 0;
    let subscriptions = [], moduleStarted = false, moduleLoaded = false, reloading = false;
    let errorMessage = "", readError = false, retryUntil = 0;

    function hideGuest() {
        main.hidden = true;
        main.inert = true;
        main.style.display = "none";
        panel.hidden = false;
    }
    function showGuest() {
        main.style.display = originalDisplay;
        main.hidden = false;
        main.inert = false;
        panel.hidden = true;
        input.value = "";
    }
    function ready() {
        return Boolean(user && connected && !readError && statusLoaded && grantLoaded && revokeLoaded);
    }
    function isRevoked() {
        return validVersion(status?.version) && revokedVersion === status.version;
    }
    function allowed() {
        if (!ready() || pending) return false;
        if (user.uid === ADMIN_UID) return true;
        const enabled = status?.enabled;
        // No configuration is open by design. A malformed explicit value fails closed.
        if (enabled === undefined || enabled === null || enabled === false) return true;
        return enabled === true && validVersion(status.version) &&
            grantVersion === status.version && !isRevoked();
    }
    function render() {
        if (reloading) return;
        const access = allowed();
        if (access) {
            form.hidden = true;
            if (moduleLoaded) { showGuest(); return; }
            hideGuest();
            message.textContent = "Opening the Waters...";
            if (!moduleStarted) {
                moduleStarted = true;
                Promise.resolve().then(loadGuestModule).then(() => {
                    moduleLoaded = true;
                    render();
                }).catch(error => {
                    console.error("Unable to load guest module:",error?.code || "module error");
                    readError = true;
                    errorMessage = "The guest page could not load. Refresh or contact the host.";
                    hideGuest();
                    message.textContent = errorMessage;
                });
            }
            return;
        }
        hideGuest();
        // After the module has started, a confirmed revocation or new event
        // version must unload old listeners and presence. Reload once; the
        // fresh page shows the gate without importing the guest script.
        if (moduleStarted && ready() && !pending) {
            reloading = true;
            message.textContent = "Your event access changed. Returning to the guest pass...";
            window.location.reload();
            return;
        }
        form.hidden = !ready() || status?.enabled !== true || !validVersion(status?.version) || isRevoked();
        input.disabled = pending;
        button.disabled = pending || Date.now() < retryUntil;
        button.textContent = pending ? "Checking Code..." : "Unlock the Waters ♡";
        if (errorMessage) message.textContent = errorMessage;
        else if (!user || !connected) message.textContent = "Connecting to Cattail...";
        else if (readError) message.textContent = "Unable to verify access. Refresh or contact the host.";
        else if (!ready()) message.textContent = "Checking your guest pass...";
        else if (isRevoked()) message.textContent = "Your pass for this event was revoked. Please contact the host.";
        else if (!form.hidden) message.textContent = "Enter the event access code shared by your host.";
        else message.textContent = "The guest-pass settings are not ready. Please contact the host.";
    }
    function watch(path,fn,g) {
        subscriptions.push(onValue(ref(db,path), snapshot => {
            if (g !== generation) return;
            fn(snapshot.val());
            render();
        }, error => {
            if (g !== generation) return;
            console.error("Guest Pass listener:",error?.code || "read error");
            readError = true;
            errorMessage = "Unable to check event access. Refresh or contact the host.";
            render();
        }));
    }
    hideGuest();
    onValue(ref(db,".info/connected"), snap => {
        connected = snap.val() === true;
        render();
    });
    onAuthStateChanged(auth, async next => {
        const g = ++generation;
        subscriptions.splice(0).forEach(off => off());
        if (moduleStarted && user && user.uid !== next?.uid) {
            hideGuest();
            reloading = true;
            window.location.reload();
            return;
        }
        user = next;
        status = null;
        grantVersion = revokedVersion = null;
        statusLoaded = grantLoaded = revokeLoaded = false;
        pending = false; readError = false; errorMessage = ""; retryUntil = 0;
        input.value = "";
        render();
        if (!next) {
            if (signInPending) return;
            signInPending = true;
            try { await signInAnonymously(auth); }
            catch (error) {
                console.error("Guest sign-in:",error?.code || "sign-in error");
                errorMessage = "Couldn't connect to Cattail. Refresh to retry.";
                render();
            } finally { signInPending = false; }
            return;
        }
        watch("eventAccess/status", value => {
            if (status?.version !== value?.version) {
                errorMessage = ""; retryUntil = 0;
            }
            status = value;
            statusLoaded = true;
        },g);
        watch("eventAccess/grants/" + next.uid + "/version", value => {
            grantVersion = value;
            grantLoaded = true;
        },g);
        watch("eventAccess/revoked/" + next.uid, value => {
            revokedVersion = value;
            revokeLoaded = true;
            if (isRevoked()) errorMessage = "";
        },g);
    });
    input.addEventListener("input", () => {
        if (!pending) { errorMessage = ""; render(); }
    });
    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!ready() || pending || form.hidden || Date.now() < retryUntil) return;
        const code = normalizeCode(input.value);
        if (!/^[A-F0-9]{32}$/.test(code)) {
            errorMessage = "Paste the complete 32-character code shared by your host.";
            render();
            return;
        }
        const g = generation, uid = user.uid, version = status.version;
        const previousGrant = grantVersion;
        pending = true; errorMessage = "";
        render();
        try {
            const proof = await verifier(code);
            if (generation !== g || status?.version !== version || !connected) {
                if (generation === g) errorMessage = "Access changed. Please enter the current code.";
                return;
            }
            // Rules compare the proof against a private verifier. Wait for server
            // acknowledgement: optimistic local events never unlock the module.
            await set(ref(db,"eventAccess/grants/" + uid), {
                version, proof, admittedAt: serverTimestamp()
            });
            if (generation === g && status?.version === version) {
                grantVersion = version;
                input.value = "";
            }
        } catch (error) {
            if (generation === g) {
                grantVersion = previousGrant;
                retryUntil = Date.now() + 2000;
                errorMessage = "Incorrect or expired code, or access was rejected. Check with your host.";
                input.value = "";
                setTimeout(() => { if (generation === g) render(); },2050);
            }
        } finally {
            if (generation === g) {
                pending = false;
                render();
            }
        }
    });
    render();
}
