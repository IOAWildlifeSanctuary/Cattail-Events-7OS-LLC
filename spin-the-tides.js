/* Cattail | Spin the Tides
   Phase 7F: one wheel, personal and hosted modes.
   Save as spin-the-tides.js; keep the separate live module.
   Reads the existing Waters category cards; does not change them or Firebase.
*/
(() => {
    "use strict";

    let instance = null;
    function init(grid = document.querySelector(".waters-grid"), hostOnly = false) {
        if (instance) return instance;
        if (!grid || document.getElementById("spin-the-tides")) return null;

        // Keep the four existing conversation lists as the source of truth.
        const categories = Array.from(grid.querySelectorAll(".category-card"))
            .map(card => {
                const name = card.querySelector("h2")?.textContent.trim() || "";
                const topics = Array.from(card.querySelectorAll("ul li"))
                    .map(li => li.textContent.trim())
                    .filter(Boolean)
                    .map((text, index) => ({
                        text,
                        number: index + 1,
                        key: JSON.stringify([name, text])
                    }));
                return { name, topics };
            })
            .filter(category => category.name && category.topics.length);

        if (!categories.length) {
            console.warn("Spin the Tides: no Waters conversation topics found.");
            return;
        }

        const allTopics = categories.flatMap(category => category.topics);
        const knownKeys = new Set(allTopics.map(topic => topic.key));
        const storageKey = "cattail.spinTheTides.used.v1";
        let used = new Set();
        try {
            const saved = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
            if (Array.isArray(saved)) {
                used = new Set(saved.filter(key => knownKeys.has(key)));
            }
        } catch (_) {
            // The game still works when browser storage is unavailable.
        }
        function saveUsed() {
            try {
                sessionStorage.setItem(storageKey, JSON.stringify([...used]));
            } catch (_) {}
        }

        const style = document.createElement("style");
        style.id = "spin-the-tides-styles";
        style.textContent = `
#spin-the-tides {
    background: #B83250;
    color: #FFFFFF;
    border: 5px solid #92243E;
    border-radius: 10px;
    padding: 25px;
    margin-bottom: 25px;
    box-shadow: 0 6px 12px rgba(80, 16, 32, 0.35);
    min-width: 0;
    font-family: Arial, Helvetica, sans-serif;
}
#spin-the-tides, #spin-the-tides * { box-sizing: border-box; }
#spin-the-tides .stt-header { text-align: center; margin-bottom: 24px; }
#spin-the-tides .stt-header h2 {
    color: #FFB875; font-size: 28px; margin: 0 0 8px;
}
#spin-the-tides .stt-header p { font-size: 15px; margin: 0; font-style: italic; }
#spin-the-tides .stt-layout {
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: center; gap: 30px;
}
#spin-the-tides .stt-wheel-area {
    position: relative; width: 100%; max-width: 360px; margin: 0 auto;
    padding-top: 10px; min-width: 0;
}
#spin-the-tides .stt-wheel {
    display: block; width: 100%; height: auto; aspect-ratio: 1 / 1;
    border-radius: 50%; box-shadow: 0 8px 16px rgba(80,16,32,.35);
    transition: none; transform: rotate(0deg);
}
#spin-the-tides .stt-pointer {
    position: absolute; z-index: 1; top: 0; left: 50%;
    width: 28px; height: 32px; transform: translateX(-50%);
    background: #FFB875; clip-path: polygon(0 0, 100% 0, 50% 100%);
    filter: drop-shadow(0 2px 2px #92243E);
    pointer-events: none;
}
#spin-the-tides .stt-controls { min-width: 0; }
#spin-the-tides .stt-steps {
    display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px;
    margin-bottom: 15px;
}
#spin-the-tides .stt-step {
    background: #92243E; border: 2px solid transparent; border-radius: 6px;
    padding: 10px 8px; text-align: center; font-size: 13px;
    line-height: 1.45; overflow-wrap: anywhere;
}
#spin-the-tides .stt-step[aria-current="step"] { border-color: #FFB875; }
#spin-the-tides .stt-step strong {
    display: block; color: #FFB875; font-size: 14px; margin-bottom: 3px;
}
#spin-the-tides .stt-result {
    background: #92243E; border: 2px solid #92243E; border-radius: 8px;
    padding: 20px 14px; min-height: 133px;
    display: flex; flex-direction: column; justify-content: center;
    align-items: center; text-align: center; overflow-wrap: anywhere;
    margin-bottom: 15px;
}
#spin-the-tides .stt-result[data-complete="true"] { border-color: #FFB875; }
#spin-the-tides .stt-result-label {
    font-size: 13px; color: #FFB875; margin: 0 0 8px; font-weight: bold;
}
#spin-the-tides .stt-result h3 { color: #FFFFFF; font-size: 21px; line-height: 1.35; margin: 0; }
#spin-the-tides .stt-status { margin: 0 0 15px; line-height: 1.5; text-align: center; }
#spin-the-tides .stt-button {
    display: block; width: 100%; background: #92243E; color: #FFFFFF;
    border: 2px solid #92243E; border-radius: 6px;
    padding: 14px 16px; font: bold 15px Arial, Helvetica, sans-serif;
    cursor: pointer; transition: background-color .3s ease, color .3s ease, transform .3s ease;
}
#spin-the-tides .stt-button:not(:disabled):hover { background: #FFB875; color: #92243E; transform: translateY(-3px); }
#spin-the-tides .stt-button:not(:disabled):active { transform: translateY(2px); }
#spin-the-tides .stt-button:disabled { opacity: .65; cursor: wait; }
#spin-the-tides button:focus-visible { outline: 3px solid #FFB875; outline-offset: 4px; }
#spin-the-tides .stt-footer {
    display: flex; flex-wrap: wrap; gap: 10px 16px; justify-content: space-between;
    align-items: center; margin-top: 16px; font-size: 13px;
}
#spin-the-tides .stt-reset {
    color: #FFFFFF; border: 0; padding: 7px 2px; background: transparent;
    font: inherit; text-decoration: underline; cursor: pointer;
}
#spin-the-tides [hidden] { display: none !important; }
#spin-the-tides .stt-reset:disabled { opacity: .6; cursor: default; }
@media (max-width: 650px) {
    #spin-the-tides { padding: 18px 14px; }
    #spin-the-tides .stt-layout { grid-template-columns: minmax(0,1fr); gap: 20px; }
    #spin-the-tides .stt-wheel-area { max-width: 300px; }
    #spin-the-tides .stt-header h2 { font-size: 25px; }
    #spin-the-tides .stt-result h3 { font-size: 19px; }
}
@media (prefers-reduced-motion: reduce) {
    #spin-the-tides .stt-button { transition: none; }
    #spin-the-tides .stt-button:hover,
    #spin-the-tides .stt-button:active { transform: none; }
}
`;
        document.head.append(style);

        const panel = document.createElement("section");
        panel.id = "spin-the-tides";
        panel.setAttribute("aria-labelledby", "stt-heading");
        // All markup here is static; topic text is assigned using textContent.
        panel.innerHTML = `
<header class="stt-header">
    <h2 id="stt-heading">Spin the Tides ♒︎</h2>
    <p>Two spins. One conversation.</p>
</header>
<div class="stt-layout">
    <div class="stt-wheel-area">
        <div class="stt-pointer" aria-hidden="true"></div>
        <canvas class="stt-wheel" width="1000" height="1000" aria-hidden="true"></canvas>
    </div>
    <div class="stt-controls">
        <div class="stt-steps">
            <div class="stt-step" id="stt-step-one" aria-current="step">
                <strong>Spin 1: Category</strong><span id="stt-category">Not selected</span>
            </div>
            <div class="stt-step" id="stt-step-two">
                <strong>Spin 2: Topic</strong><span id="stt-topic-number">Not selected</span>
            </div>
        </div>
        <div class="stt-result" id="stt-result" aria-live="polite" aria-atomic="true" role="status">
            <p class="stt-result-label" id="stt-result-label">Your next conversation</p>
            <h3 id="stt-result-topic">Let the tides decide.</h3>
        </div>
        <p class="stt-status" id="stt-status">Spin to choose a category.</p>
        <button type="button" class="stt-button" id="stt-spin">Spin for Category ♒︎</button>
        <div class="stt-footer">
            <span id="stt-progress"></span>
            <button type="button" class="stt-reset" id="stt-reset">Reset topics</button>
        </div>
    </div>
</div>`;
        grid.before(panel);

        const $ = id => panel.querySelector("#" + id);
        const wheel = panel.querySelector("canvas");
        const ctx = wheel.getContext("2d");
        const spinButton = $("stt-spin");
        const resetButton = $("stt-reset");
        const palette = ["#92243E", "#B83250", "#A12B46", "#C3405E"];
        const TAU = 2 * Math.PI;
        let stage = "category";
        let category = null;
        let entries = [];
        let rotation = 0;
        let spinning = false;
        let liveMode = false;
        let generation = 0;
        let shared = null;
        let sharedBusy = false;
        const sharedNames = ["Icebreakers", "Dive Deeper", "School Me", "The Reef"];
        const byNumber = n => categories.find(c => c.name.toLowerCase() === sharedNames[n-1]?.toLowerCase());
        const sharedTopics = (mask,n) => (byNumber(n)?.topics || []).filter(t => mask[(n-1)*21+t.number-1] === "0");
        const sharedCategories = mask => sharedNames.map((_,i)=>i+1).filter(n=>sharedTopics(mask,n).length).map(n=>byNumber(n));
        const countUsed = mask => [...mask].filter(x=>x==="1").length;
        function sharedProgress(mask) {
            $("stt-progress").textContent = countUsed(mask) + " / 84 topics played";
        }
        function lockGuestButton(label) {
            spinButton.textContent = label;
            spinButton.disabled = true;
            resetButton.hidden = true;
            resetButton.disabled = true;
        }

        function remainingTopics(group) {
            return group.topics.filter(topic => !used.has(topic.key));
        }
        function remainingCategories() {
            return categories.filter(group => remainingTopics(group).length > 0);
        }
        function setResult(label, text, complete = false) {
            $("stt-result-label").textContent = label;
            $("stt-result-topic").textContent = text;
            $("stt-result").dataset.complete = String(complete);
        }
        function updateProgress() {
            $("stt-progress").textContent = `${allTopics.filter(topic => used.has(topic.key)).length} / ${allTopics.length} topics played`;
            resetButton.disabled = spinning || used.size === 0 && stage === "category";
        }
        function setStep(active) {
            for (const [id, number] of [["stt-step-one", 1], ["stt-step-two", 2]]) {
                if (active === number) $(id).setAttribute("aria-current", "step");
                else $(id).removeAttribute("aria-current");
            }
        }

        // The numerical slices correspond to their original positions in the lists.
        // Draw at high resolution and scale through CSS for sharp mobile rendering.
        function drawWheel() {
            if (!ctx) return;
            const scale = wheel.width / 400;
            ctx.setTransform(scale, 0, 0, scale, 0, 0);
            ctx.clearRect(0, 0, 400, 400);
            const center = 200, radius = 194;
            const count = entries.length;
            const step = count ? TAU / count : TAU;
            if (count) {
                entries.forEach((entry, i) => {
                    const mid = -Math.PI / 2 + i * step;
                    const start = mid - step / 2;
                    ctx.beginPath();
                    ctx.moveTo(center, center);
                    ctx.arc(center, center, radius, start, start + step);
                    ctx.closePath();
                    ctx.fillStyle = palette[i % palette.length];
                    ctx.fill();
                    ctx.strokeStyle = "#FFB875";
                    ctx.lineWidth = count > 6 ? 1.3 : 2;
                    ctx.stroke();
                    ctx.fillStyle = "#FFFFFF";
                    ctx.textAlign = "center";
                    ctx.textBaseline = "middle";
                    const isTopic = typeof entry.number === "number";
                    const labelRadius = isTopic ? 158 : 121;
                    const x = center + Math.cos(mid) * labelRadius;
                    const y = center + Math.sin(mid) * labelRadius;
                    ctx.font = isTopic ? "bold 19px Arial, sans-serif" : "bold 18px Arial, sans-serif";
                    const lines = isTopic ? [String(entry.number)] :
                        (entry.name.length > 11 && entry.name.includes(" ") ? entry.name.split(" ") : [entry.name]);
                    lines.forEach((line, lineIndex) => {
                        ctx.fillText(line, x, y + (lineIndex - (lines.length - 1) / 2) * 21, isTopic ? 42 : 133);
                    });
                });
            } else {
                ctx.beginPath();
                ctx.arc(center, center, radius, 0, TAU);
                ctx.fillStyle = "#92243E";
                ctx.fill();
                ctx.font = "bold 19px Arial, sans-serif";
                ctx.textAlign = "center";
                ctx.fillStyle = "#FFFFFF";
                ctx.fillText("All topics played!", center, 100);
            }
            ctx.beginPath();
            ctx.arc(center, center, radius, 0, TAU);
            ctx.strokeStyle = "#92243E";
            ctx.lineWidth = 9;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(center, center, 43, 0, TAU);
            ctx.fillStyle = "#FFB875";
            ctx.fill();
            ctx.lineWidth = 5;
            ctx.stroke();
            // Draw the familiar Cattail outline heart without requiring an emoji font.
            ctx.beginPath();
            ctx.moveTo(center, center + 16);
            ctx.bezierCurveTo(center - 7, center + 7, center - 25, center - 2, center - 18, center - 14);
            ctx.bezierCurveTo(center - 13, center - 23, center - 3, center - 20, center, center - 12);
            ctx.bezierCurveTo(center + 3, center - 20, center + 13, center - 23, center + 18, center - 14);
            ctx.bezierCurveTo(center + 25, center - 2, center + 7, center + 7, center, center + 16);
            ctx.closePath();
            ctx.strokeStyle = "#92243E";
            ctx.lineWidth = 3;
            ctx.lineJoin = "round";
            ctx.stroke();
        }
        function resetWheel(nextEntries) {
            wheel.style.transition = "none";
            rotation = 0;
            wheel.style.transform = "rotate(0deg)";
            entries = nextEntries;
            drawWheel();
            // Force a layout so the next rotation starts from the redrawn wheel.
            void wheel.offsetWidth;
        }
        function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
        async function animateTo(index) {
            const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            const duration = reduced ? 0 : 2800;
            const target = (360 - index * 360 / entries.length) % 360;
            const current = ((rotation % 360) + 360) % 360;
            const delta = (target - current + 360) % 360;
            rotation += (reduced ? 0 : 5 * 360) + delta;
            wheel.style.transition = duration ? `transform ${duration}ms cubic-bezier(.12,.72,.13,1)` : "none";
            wheel.style.transform = `rotate(${rotation}deg)`;
            if (duration) await delay(duration + 40);
        }

        function startRound() {
            stage = "category";
            category = null;
            spinning = false;
            const available = remainingCategories();
            resetWheel(available);
            $("stt-category").textContent = "Not selected";
            $("stt-topic-number").textContent = "Not selected";
            setStep(1);
            spinButton.disabled = false;
            if (available.length) {
                spinButton.textContent = "Spin for Category ♒︎";
                $("stt-status").textContent = "Spin to choose a category.";
                setResult("Your next conversation", "Let the tides decide.");
            } else {
                stage = "exhausted";
                setStep(0);
                spinButton.textContent = "Reset and Play Again ♡";
                $("stt-status").textContent = "Every conversation topic has been played. Reset to start a fresh game.";
                setResult("All topics played", "You've explored all the waters!", true);
            }
            updateProgress();
        }
        function resetGame() {
            if (spinning || liveMode || hostOnly) return;
            used.clear();
            saveUsed();
            startRound();
        }

        spinButton.addEventListener("click", async () => {
            if (spinning || liveMode || hostOnly) return;
            if (stage === "finished") { startRound(); return; }
            if (stage === "exhausted") { resetGame(); return; }
            if (!entries.length) { startRound(); return; }

            const ticket = ++generation;
            spinning = true;
            spinButton.disabled = true;
            spinButton.textContent = "Spinning…";
            updateProgress();
            const index = Math.floor(Math.random() * entries.length);
            const choice = entries[index];

            if (stage === "category") {
                $("stt-status").textContent = "Choosing a category…";
                await animateTo(index);
                if (ticket !== generation) return;
                category = choice;
                $("stt-category").textContent = category.name + " ✓";
                setResult("Category selected", category.name);
                $("stt-status").textContent = "Category locked in!";
                if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) await delay(460);
                if (ticket !== generation) return;
                const availableTopics = remainingTopics(category);
                resetWheel(availableTopics);
                stage = "topic";
                setStep(2);
                $("stt-status").textContent = `Spin again to select one of ${availableTopics.length} remaining topics from ${category.name}.`;
                spinButton.textContent = "Spin for Topic ♒︎";
            } else {
                $("stt-status").textContent = "Choosing your conversation topic…";
                await animateTo(index);
                if (ticket !== generation) return;
                used.add(choice.key);
                saveUsed();
                $("stt-topic-number").textContent = `Topic ${choice.number} ✓`;
                setStep(0);
                stage = "finished";
                setResult(category.name + " · Topic " + choice.number, choice.text, true);
                $("stt-status").textContent = "Enjoy the conversation! Start a new round when you're ready.";
                spinButton.textContent = "Start Next Round ♡";
            }

            spinning = false;
            spinButton.disabled = false;
            updateProgress();
            // Preserve keyboard focus after the temporarily disabled button is re-enabled.
            if (document.activeElement === document.body) spinButton.focus({ preventScroll: true });
        });
        resetButton.addEventListener("click", resetGame);
        // The live module owns Firebase. The same wheel and result card render both modes.
        // An incrementing generation cancels an in-flight personal animation when a live event starts.
        function cancel() {
            generation++;
            spinning = false;
            sharedBusy = false;
            wheel.style.transition = "none";
        }
        function personal(message = "") {
            if (hostOnly) return idleHost(message || "Start a live event from the host controls.");
            const wasLive = liveMode;
            if (wasLive) {
                cancel(); liveMode = false; shared = null;
                resetButton.hidden = false;
                startRound();
            }
            if (message && !spinning && stage === "category")
                $("stt-status").textContent = message;
            else if (!message && stage === "category" && !spinning)
                $("stt-status").textContent = "Spin to choose a category.";
        }
        function idleHost(message) {
            cancel(); liveMode = true; shared = null;
            resetWheel(categories);
            $("stt-category").textContent = "Not selected";
            $("stt-topic-number").textContent = "Not selected";
            setStep(1);
            setResult("Your next conversation", "Let the tides decide.");
            $("stt-status").textContent = message;
            $("stt-progress").textContent = "0 / 84 topics played";
            lockGuestButton("Live event not started ♒︎");
            spinButton.hidden = true;
        }
        function unavailable(message, link = false) {
            // Clear the shared result immediately when access disappears.
            personal(message);
            if (link && !hostOnly && !spinning && stage==="category") {
                // Safe static link; no database text is inserted as HTML.
                const status = $("stt-status");
                status.textContent = message + " ";
                const a = document.createElement("a");
                a.href = "baewatch.html";
                a.textContent = "Enter guest pass";
                a.style.color = "#FFFFFF";
                status.append(a);
            }
        }
        function showFrame(s) {
            if (!liveMode || shared !== s) return;
            sharedProgress(s.mask);
            $("stt-category").textContent = s.category ? sharedNames[s.category-1] + " ✓" : "Not selected";
            $("stt-topic-number").textContent = s.topic ? "Topic " + s.topic + " ✓" : "Not selected";
            if (s.stage === "category") {
                resetWheel(sharedCategories(s.mask)); setStep(1);
                setResult("Round " + s.round, "Let the tides decide.");
                $("stt-status").textContent = "Live event · Waiting for the host to spin for a category.";
            } else if (s.stage === "topic") {
                resetWheel(sharedTopics(s.mask,s.category)); setStep(2);
                setResult("Category selected", sharedNames[s.category-1]);
                $("stt-status").textContent = "Live event · Waiting for the host to spin for a topic.";
            } else {
                const k=(s.category-1)*21+s.topic-1;
                const before=s.mask.slice(0,k)+"0"+s.mask.slice(k+1);
                resetWheel(sharedTopics(before,s.category));
                const i = entries.findIndex(t=>t.number===s.topic);
                if(i>=0) {
                    rotation = (360-i*360/entries.length)%360;
                    wheel.style.transform = "rotate("+rotation+"deg)";
                }
                setStep(0);
                setResult(sharedNames[s.category-1]+" · Topic "+s.topic,s.text,true);
                $("stt-status").textContent = countUsed(s.mask)===84
                    ? "Live event · All 84 topics have been played!"
                    : "Live event · Enjoy the conversation!";
            }
            lockGuestButton(s.stage==="complete" ? "Waiting for Next Round ♡" : "Waiting for Host ♒︎");
            spinButton.hidden = hostOnly;
        }
        async function showLive(s, onAnimationEnd = () => {}) {
            if (!s || s.stage==="offline") { personal(); return; }
            if (shared && shared.eventId===s.eventId && shared.revision===s.revision && liveMode) return;
            const old = liveMode ? shared : null;
            cancel(); liveMode = true; shared = s;
            spinButton.hidden = hostOnly;
            const ticket = generation;
            const adjacent=old && old.eventId===s.eventId && old.round===s.round && old.revision+1===s.revision;
            const catSpin=adjacent && old.stage==="category" && s.stage==="topic";
            const topicSpin=adjacent && old.stage==="topic" && s.stage==="complete";
            if ((catSpin||topicSpin) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                const options=catSpin?sharedCategories(old.mask):sharedTopics(old.mask,s.category);
                const i=catSpin?options.findIndex(c=>c===byNumber(s.category)):options.findIndex(t=>t.number===s.topic);
                if(i>=0) {
                    resetWheel(options);
                    setStep(catSpin?1:2);
                    $("stt-category").textContent=catSpin?"Not selected":sharedNames[s.category-1]+" ✓";
                    $("stt-topic-number").textContent="Not selected";
                    setResult("Round "+s.round,catSpin?"Choosing a category…":"Choosing a topic…");
                    $("stt-status").textContent="Live event · The host is spinning the wheel.";
                    sharedProgress(old.mask);
                    lockGuestButton("Spinning…");
                    sharedBusy = true;
                    await animateTo(i);
                    if(ticket !== generation) return;
                    if(catSpin) {
                        $("stt-category").textContent=sharedNames[s.category-1]+" ✓";
                        setResult("Category selected",sharedNames[s.category-1]);
                        await delay(460);
                    }
                    if(ticket !== generation) return;
                }
            }
            sharedBusy=false;
            showFrame(s);
            onAnimationEnd();
        }
        instance = { personal, unavailable, showLive, isAnimating:()=>sharedBusy };
        if(hostOnly) idleHost("Checking host session…"); else startRound();
        return instance;
    }

    window.CattailTides = { mount: init };
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => init(), { once: true });
    } else {
        init();
    }
})();
