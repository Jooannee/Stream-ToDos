var uid = null;
var wsURL = null;

function passUID(UID) {
    uid = UID
    const wsScheme = window.location.protocol === "https:" ? "wss://" : "ws://";
    wsUrl = wsScheme + window.location.host + "/ws/pomodoro/" + uid + "/";
}
var socket = null;

function socketConnect() {
    socket = new WebSocket(wsUrl);
    
    socket.onmessage = function(e) {
        try {
            const data = JSON.parse(e.data);
            timerText = document.getElementById("timer-text")
            sessionsContainer = document.getElementById("pomodoro-sessions")
            
            switch (data.type) {
                case "value_change":
                    break;
                case "play":
                    break;
                case "pause":
                    break;
                case "stop":
                    break;
            }
        } catch (err) {
            console.error("Error processing websocket message: ", err);
        }
    };

    socket.onclose = function(e) {
        console.warn("Websocket closed. Attempting reconnect in 3 seconds...", e.reason);
        setTimeout(socketConnect, 3000);
    };

    socket.onerror = function(err) {
        console.error("Websocket error: ", err);
    };
}

document.addEventListener('DOMContentLoaded', () => {
    socketConnect();
});