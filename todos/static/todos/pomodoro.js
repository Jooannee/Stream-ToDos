var uid = null;
var wsUrl = null;
var socket = null;

function passUID(UID) {
    uid = UID;
    const wsScheme = window.location.protocol === "https:" ? "wss://" : "ws://";
    wsUrl = wsScheme + window.location.host + "/ws/pomodoro/" + uid + "/";
}

const DEFAULT_WORK_MINUTES = 30;
const DEFAULT_BREAK_MINUTES = 5;
const DEFAULT_SESSIONS = 3;
const TICK_INTERVAL_MS = 250;
const BELL_SOUND_URL = "/static/todos/bell.mp3";

const state = {
    workMinutes: DEFAULT_WORK_MINUTES,
    breakMinutes: DEFAULT_BREAK_MINUTES,
    totalSessions: DEFAULT_SESSIONS,
    currentStep: 0, // Even = work session, Odd = break
    remainingMs: DEFAULT_WORK_MINUTES * 60 * 1000,
    isRunning: false,
    isPaused: false,
    endTime: null,
    intervalId: null,
};

let timerTextEl = null;
let sessionTextEl = null;
let sessionsContainerEl = null;
let reconnectTimeoutId = null;
let bellAudio = null;

function initBellAudio() {
    if (typeof Audio === "undefined") return;
    bellAudio = new Audio(BELL_SOUND_URL);
    bellAudio.preload = "auto";
}

function playCompletionSound() {
    if (!bellAudio) return;
    bellAudio.currentTime = 0;
    const playPromise = bellAudio.play();
    if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch((err) => {
            console.warn("Could not play completion sound:", err);
        });
    }
}

function getTotalSteps() {
    return state.totalSessions > 0 ? state.totalSessions * 2 - 1 : 0;
}

function isWorkStep(stepIndex) {
    return stepIndex % 2 === 0;
}

function getStepDurationMs(stepIndex) {
    const minutes = isWorkStep(stepIndex) ? state.workMinutes : state.breakMinutes;
    return minutes * 60 * 1000;
}

function shouldShowHours() {
    return state.workMinutes > 60 || state.breakMinutes > 60;
}

function padTwo(value) {
    return String(value).padStart(2, "0");
}

function formatTime(ms) {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    const seconds = totalSeconds % 60;

    if (shouldShowHours()) {
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        return `${padTwo(hours)}:${padTwo(minutes)}:${padTwo(seconds)}`;
    }
    const totalMinutes = Math.floor(totalSeconds / 60);
    return `${padTwo(totalMinutes)}:${padTwo(seconds)}`;
}

function renderTimer() {
    if (!timerTextEl) return;
    timerTextEl.textContent = formatTime(state.remainingMs);
}

function renderSessionLabel() {
    if (!sessionTextEl) return;
    const totalSteps = getTotalSteps();

    if (totalSteps === 0 || state.currentStep >= totalSteps) {
        sessionTextEl.textContent = "Done!";
    }
    else if (state.isPaused) {
        sessionTextEl.textContent = "Paused";
    }
    else if (isWorkStep(state.currentStep)) {
        sessionTextEl.textContent = "Session";
    } else {
        sessionTextEl.textContent = "Break";
    }
}

function renderSessions() {
    if (!sessionsContainerEl) return;
    const totalSteps = getTotalSteps();
    const fragment = document.createDocumentFragment();

    for (let i = 0; i < totalSteps; i++) {
        if (i > 0) {
            fragment.appendChild(document.createTextNode(" "));
        }
        const icon = document.createElement("i");
        const completed = i < state.currentStep;
        if (isWorkStep(i)) {
            icon.className = completed ? "fa-solid fa-circle" : "fa-regular fa-circle";
        } else {
            icon.className = completed ? "fa-solid fa-star" : "fa-regular fa-star";
        }
        fragment.appendChild(icon);
    }

    sessionsContainerEl.replaceChildren(fragment);
}

function renderAll() {
    renderTimer();
    renderSessionLabel();
    renderSessions();
}

function clearTimerInterval() {
    if (state.intervalId !== null) {
        clearInterval(state.intervalId);
        state.intervalId = null;
    }
}

function finishTimer() {
    clearTimerInterval();
    state.isRunning = false;
    state.isPaused = false;
    state.endTime = null;
    state.currentStep = getTotalSteps();
    state.remainingMs = 0;
    renderAll();
}

function advanceStep() {
    const totalSteps = getTotalSteps();
    state.currentStep += 1;

    // Skip zero-length steps (e.g. break set to 0 minutes)
    while (state.currentStep < totalSteps && getStepDurationMs(state.currentStep) <= 0) {
        state.currentStep += 1;
    }

    if (state.currentStep >= totalSteps) {
        finishTimer();
        return;
    }

    state.remainingMs = getStepDurationMs(state.currentStep);
    state.endTime = Date.now() + state.remainingMs;
    renderAll();
}

function notifyWorkSessionCompleted(completedStepIndex) {
    if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({
            type: "session_completed",
            session_number: Math.floor(completedStepIndex / 2) + 1,
            total_sessions: state.totalSessions,
            work_time: state.workMinutes,
        }));
    }
}

function tick() {
    if (!state.isRunning || state.endTime === null) return;

    const remaining = state.endTime - Date.now();
    if (remaining <= 0) {
        playCompletionSound();
        if (isWorkStep(state.currentStep)) {
            notifyWorkSessionCompleted(state.currentStep);
        }
        advanceStep();
        return;
    }

    state.remainingMs = remaining;
    renderTimer();
}

function startTimer() {
    if (state.isRunning) return;

    const totalSteps = getTotalSteps();
    if (totalSteps === 0) return;

    if (state.currentStep >= totalSteps) {
        state.currentStep = 0;
        state.remainingMs = getStepDurationMs(0);
    }

    if (state.remainingMs <= 0) {
        advanceStep();
        if (state.currentStep >= totalSteps) return;
    }

    state.isRunning = true;
    state.isPaused = false;
    state.endTime = Date.now() + state.remainingMs;
    clearTimerInterval();
    state.intervalId = setInterval(tick, TICK_INTERVAL_MS);
    renderAll();
}

function pauseTimer() {
    if (!state.isRunning) return;

    if (state.endTime !== null) {
        state.remainingMs = Math.max(0, state.endTime - Date.now());
    }
    clearTimerInterval();
    state.isRunning = false;
    state.isPaused = true;
    state.endTime = null;
    renderAll();
}

function stopTimer() {
    clearTimerInterval();
    state.isRunning = false;
    state.isPaused = false;
    state.endTime = null;
    state.currentStep = 0;
    state.remainingMs = getTotalSteps() > 0 ? getStepDurationMs(0) : 0;
    renderAll();
}

function parseIntClamped(raw, fallback, min) {
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed)) return fallback;
    return Math.max(min, parsed);
}

function applyValueChange(data) {
    state.workMinutes = parseIntClamped(data.work_time, DEFAULT_WORK_MINUTES, 1);
    state.breakMinutes = parseIntClamped(data.break_time, DEFAULT_BREAK_MINUTES, 0);
    state.totalSessions = parseIntClamped(data.sessions, DEFAULT_SESSIONS, 1);

    const totalSteps = getTotalSteps();

    if (!state.isRunning && !state.isPaused) {
        state.currentStep = 0;
        state.remainingMs = getStepDurationMs(0);
    } else if (state.currentStep >= totalSteps) {
        finishTimer();
        return;
    } else {
        const stepDuration = getStepDurationMs(state.currentStep);
        if (stepDuration <= 0) {
            if (state.isRunning) {
                advanceStep();
            } else {
                state.remainingMs = 0;
            }
            renderAll();
            return;
        }
        state.remainingMs = Math.min(state.remainingMs, stepDuration);
        if (state.isRunning) {
            state.endTime = Date.now() + state.remainingMs;
        }
    }

    renderAll();
}

function socketConnect() {
    if (!wsUrl) {
        console.warn("Pomodoro WebSocket URL is not set.");
        return;
    }

    if (reconnectTimeoutId !== null) {
        clearTimeout(reconnectTimeoutId);
        reconnectTimeoutId = null;
    }

    socket = new WebSocket(wsUrl);

    socket.onmessage = function(e) {
        try {
            const data = JSON.parse(e.data);

            switch (data.type) {
                case "value_change":
                    applyValueChange(data);
                    break;
                case "play":
                    startTimer();
                    break;
                case "pause":
                    pauseTimer();
                    break;
                case "stop":
                    stopTimer();
                    break;
            }
        } catch (err) {
            console.error("Error processing websocket message: ", err);
        }
    };

    socket.onclose = function(e) {
        console.warn("Websocket closed. Attempting reconnect in 3 seconds...", e.reason);
        reconnectTimeoutId = setTimeout(socketConnect, 3000);
    };

    socket.onerror = function(err) {
        console.error("Websocket error: ", err);
    };
}

document.addEventListener('DOMContentLoaded', () => {
    timerTextEl = document.getElementById("timer-text");
    sessionTextEl = document.getElementById("session-text");
    sessionsContainerEl = document.getElementById("pomodoro-sessions");

    initBellAudio();
    renderAll();
    socketConnect();
});