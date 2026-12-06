(function () {
    var Orig = window.WebSocket;
    var sockets = [];
    function Wrapped(url, protocols) {
        var ws = protocols === undefined ? new Orig(url) : new Orig(url, protocols);
        sockets.push(ws);
        return ws;
    }
    Wrapped.prototype = Orig.prototype;
    Wrapped.CONNECTING = 0; Wrapped.OPEN = 1; Wrapped.CLOSING = 2; Wrapped.CLOSED = 3;
    window.WebSocket = Wrapped;
    window.__freeze = function () {
        var ws = sockets[sockets.length - 1];
        var orig = ws.onmessage;
        window.__deliver = function (msg) { orig.call(ws, { data: JSON.stringify(msg) }); return "delivered " + msg.type; };
        ws.onmessage = function (ev) {
            try { var m = JSON.parse(ev.data); if (m.type === "input" || m.type === "output") return; } catch (e) { }
            orig.call(ws, ev);
        };
        return "frozen, sockets " + sockets.length;
    };
})();
