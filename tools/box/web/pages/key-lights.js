// PadForge's key picture (Views/KeyLightsView.cs, bb59658c8): the lights of a
// device, or a full-size keyboard, each in the color it shows, faded where it
// shows the Base layer's, the picked ones outlined in ember and numbered in
// the order picked. The box runs the picture's own code (model/KeyLights.cs on
// the box): where each light goes, its legend and its name, in the order
// Rebuild adds them (KeyLightsView.cs 276-319), and how Refresh paints each
// (472-523). The page draws that, lays out the chips, which are as wide as
// their legends in the face the page draws them in (293-314), and hands the
// picture's input back as calls the box's part takes
// (model/PageRoot.KeyLights.cs): a click on a light, a drag across the
// picture, and the keys pressed while Select by Pressing Keys is on.
//
// BoxKeyLights.picture(src, holder, picker, name) draws the picture a
// holder sends as its Picture (MacroAction.KeyLights and
// PadViewModel.KeyColorsLights on the box) for picker, whose PickByPressing
// turns picking by pressing on, and returns its element. name is what a
// screen reader calls the picture. pickToggle and pickHint make Select by
// Pressing Keys and the line under the picture for the same picker. Every
// listener they add is src's.
(function (global) {
    "use strict";

    var S = global.BoxShell, K = global.BoxPadKit;
    var h = S.h, el = K.el;

    // PadForge's word for the key (Resources/Strings/Strings.resx, line by
    // key).
    var W = BoxWords({
        Key_Enter: "Enter" // 3904
    });

    // WM_KEYDOWN's key code the picture tests (KeyLightsView.cs 68), and the
    // code of the page's own key beside it (wayOut).
    var VK_TAB = 0x09, VK_RETURN = 0x0D;
    // SystemParameters.MinimumHorizontalDragDistance and
    // MinimumVerticalDragDistance, SM_CXDRAG and SM_CYDRAG, 4 on Windows by
    // default, which a drag must pass before it starts (KeyLightsView.cs
    // 665-666).
    var DRAG = 4;
    // How long a Left Ctrl press waits for the Right Alt that AltGr sends
    // behind it (IsAltGrLeftControl, KeyLightsView.cs 733-745).
    var ALTGR_WAIT = 50;

    function list(v) { return Array.isArray(v) ? v : []; }
    function num(v) { return typeof v === "number" && isFinite(v) ? v : 0; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function rgb(c, alpha) {
        var r = (c >> 16) & 0xFF, g = (c >> 8) & 0xFF, b = c & 0xFF;
        return alpha === undefined ? "rgb(" + r + ", " + g + ", " + b + ")"
            : "rgba(" + r + ", " + g + ", " + b + ", " + (alpha / 255) + ")";
    }

    // One text measure for the chips, in the canvas's own face at the
    // legend's size, as Rebuild measures with FormattedText (296-303).
    var measure = null;
    function textWidth(text, canvas, size) {
        if (!measure) measure = document.createElement("canvas").getContext("2d");
        var cs = global.getComputedStyle(canvas);
        measure.font = cs.fontStyle + " 400 " + size + "px " + cs.fontFamily;
        return measure.measureText(text).width;
    }

    // While picking, the keys leave the picture by Ctrl+Tab in PadForge. A
    // browser keeps that for its own tabs outside full screen and gives the
    // page none of it, so Ctrl+Enter leaves the picture too, and the page's
    // words name it. Escape is a light like any other key. Every language
    // writes Ctrl+Tab the same.
    function wayOut(words) { return words.replace("Ctrl+Tab", "Ctrl+" + W.Key_Enter); }

    function picture(src, holder, picker, name) {
        // The KeyLightsView, left-aligned and 4 over what follows it
        // (PadPage.xaml 12517, 14765 and 14873). Its frame says the picture is
        // listening for keys (KeyLightsView.cs 114-127): 1 wide, corners of
        // 6, 6 in, clear unless picking with the focus inside. In it a
        // Viewbox that only shrinks holds the canvas, left to right in any
        // language (83), in the body face (106).
        var wrap = h("div", "key-lights");
        wrap.setAttribute("role", "group");
        if (name) wrap.setAttribute("aria-label", name);
        var frame = el("div", "key-lights-frame", null, wrap);
        var fit = el("div", "key-lights-fit", null, frame);
        var canvas = el("div", "key-lights-canvas", null, fit);
        var band = el("div", "key-lights-band", null, canvas);
        band.hidden = true;

        var view = null, visuals = [], width = 0, height = 0, scale = 1, focusIndex = -1;
        var dragFrom = null, dragging = false, held = {}, pendingCtrl = null;

        function pic() { return holder && typeof holder.Picture === "object" ? holder.Picture : null; }
        function picking() { return !!picker && picker.PickByPressing === true; }
        function focusWithin() { return wrap.contains(document.activeElement); }
        function send(call, arg) {
            if (view && src.has(view, call)) src.invoke(view, call, arg);
        }

        // SyncFrame (KeyLightsView.cs 236-242).
        function syncFrame() { frame.classList.toggle("picking", picking() && focusWithin()); }

        // The Viewbox: the canvas at its own size, smaller to fit the width
        // the frame is given, never larger (StretchDirection DownOnly).
        function fitCanvas() {
            var room = wrap.clientWidth - 14;
            scale = width > 0 && room > 0 && room < width ? room / width : 1;
            canvas.style.transform = scale < 1 ? "scale(" + scale + ")" : "";
            fit.style.width = (width * scale) + "px";
            fit.style.height = (height * scale) + "px";
        }

        // A light as AddLight draws it (409-468): a ClickBorder of its box,
        // corners of 4 on a key or a zone, 6 on a chip and half its width on
        // any other light, which draws no legend. The legend is 10 high in
        // the middle, drawn smaller to fit a room 4 narrower than the light.
        // The order is 8 high, 3 in from the left and 1 down.
        function lightView(light) {
            var v = { light: light, el: h("div", "key-light"), legend: null, order: null };
            v.el.setAttribute("role", "button");
            v.el.tabIndex = -1;
            v.legend = el("span", "key-light-legend", null, v.el);
            v.order = el("span", "key-light-order", null, v.el);
            v.el.addEventListener("focus", function () { focusIndex = light.Index; tabStop(); });
            return v;
        }

        // Rebuild (276-319): the placed lights at their boxes, then a chip
        // for each other light, its width its legend's and 20, 56 at the
        // least, a row of 26 with 6 between chips and rows, the first row 12
        // under the picture, and a new row where a chip would pass 720.
        // A picture that had the focus puts it back on its light (272 and
        // 318).
        function rebuild() {
            var hadFocus = focusWithin();
            var p = pic();
            view = p;
            visuals.forEach(function (v) { v.el.remove(); });
            visuals = [];
            width = height = 0;
            var sizes = p && p.Sizes && typeof p.Sizes === "object" ? p.Sizes : null;
            var lights = p ? list(p.Lights) : [];
            if (!sizes || !lights.length) {
                canvas.style.width = canvas.style.height = "0px";
                fitCanvas();
                return;
            }
            var legendSize = num(sizes.LegendSize), inset = num(sizes.LegendInset);
            var chipH = num(sizes.ChipHeight), gap = num(sizes.ChipGap), chipMin = num(sizes.ChipMinWidth);
            var target = num(sizes.Width), placed = 0;
            lights.forEach(function (l) {
                if (l && !l.Chip) {
                    placed++;
                    width = Math.max(width, num(l.X) + num(l.Width));
                    height = Math.max(height, num(l.Y) + num(l.Height));
                }
            });
            var x = 0, y = placed > 0 ? height + gap * 2 : 0;
            lights.forEach(function (l) {
                if (!l || typeof l !== "object") return;
                var v = lightView(l), box;
                if (l.Chip) {
                    var w = Math.max(chipMin, textWidth(str(l.Legend), canvas, legendSize) + 20);
                    if (x > 0 && x + w > target) {
                        x = 0;
                        y += chipH + gap;
                    }
                    box = { x: x, y: y, w: w, h: chipH };
                    x += w + gap;
                    width = Math.max(width, box.x + box.w);
                    height = Math.max(height, box.y + box.h);
                } else {
                    box = { x: num(l.X), y: num(l.Y), w: num(l.Width), h: num(l.Height) };
                }
                v.box = box;
                var s = v.el.style;
                s.left = box.x + "px";
                s.top = box.y + "px";
                s.width = box.w + "px";
                s.height = box.h + "px";
                s.borderRadius = (l.Big ? (l.Chip ? 6 : 4) : box.w / 2) + "px";
                v.legend.textContent = str(l.Legend);
                v.legend.style.fontSize = legendSize + "px";
                v.room = Math.max(0, box.w - inset);
                canvas.insertBefore(v.el, band);
                visuals.push(v);
            });
            canvas.style.width = width + "px";
            canvas.style.height = height + "px";
            // A legend wider than its room shrinks to fit (Viewbox Uniform
            // DownOnly with MaxWidth, 424-433).
            visuals.forEach(function (v) {
                v.legend.style.transform = "";
                var w = v.legend.offsetWidth;
                if (w > v.room && w > 0) v.legend.style.transform = "scale(" + (v.room / w) + ")";
            });
            fitCanvas();
            tabStop();
            refresh();
            if (hadFocus) focusPicture();
        }

        // Tab reaches the picture once, at the light that last had the
        // focus, else the first (KeyboardNavigation TabNavigation Once,
        // 109-111).
        function tabStop() {
            var stop = visuals.filter(function (v) { return v.light.Index === focusIndex; })[0] || visuals[0];
            visuals.forEach(function (v) { v.el.tabIndex = v === stop ? 0 : -1; });
        }

        // Refresh (472-523): the light's own color with black or white text,
        // the Base layer's faded under the primary text, or the key fill
        // under the secondary text, the order picked, an ember edge 2 wide
        // on a picked light, and the words of its tooltip and its name.
        function refresh() {
            var p = pic(), paints = p ? list(p.Paints) : [];
            if (paints.length !== visuals.length) paints = [];
            visuals.forEach(function (v, i) {
                var paint = paints[i] && typeof paints[i] === "object" ? paints[i] : null;
                var s = v.el.style, own = paint && typeof paint.Own === "number" ? paint.Own : null;
                var under = paint && own === null && typeof paint.Base === "number" ? paint.Base : null;
                v.el.classList.toggle("own", own !== null);
                v.el.classList.toggle("dark-text", own !== null && paint.DarkText === true);
                v.el.classList.toggle("base", under !== null);
                s.backgroundColor = own !== null ? rgb(own) : under !== null ? rgb(under, 0x66) : "";
                var order = paint ? str(paint.OrderText) : "";
                v.order.textContent = order;
                v.order.hidden = !(paint && paint.Order > 0);
                var selected = !!paint && paint.Selected === true;
                v.el.classList.toggle("selected", selected);
                v.el.setAttribute("aria-pressed", selected ? "true" : "false");
                var state = paint ? str(paint.State) : str(v.light.Name);
                v.el.title = state;
                v.el.setAttribute("aria-label", state);
            });
        }

        function canvasPoint(e) {
            var r = canvas.getBoundingClientRect();
            return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
        }
        function visualOf(node) {
            for (var n = node; n && n !== canvas; n = n.parentNode)
                for (var i = 0; i < visuals.length; i++) if (visuals[i].el === n) return visuals[i];
            return null;
        }
        // FocusPicture (244-250).
        function focusPicture() {
            if (!visuals.length) return;
            var v = visuals.filter(function (x) { return x.light.Index === focusIndex; })[0] || visuals[0];
            v.el.focus({ preventScroll: true });
        }

        // A press puts the focus in the picture, where picking by pressing
        // listens, on the light under it, or on the picture while picking
        // (OnCanvasDown, 637-645). It goes no further, so nothing above the
        // picture takes the focus from it (129-135).
        src.listen(canvas, "pointerdown", function (e) {
            if (e.button !== 0) return;
            dragFrom = canvasPoint(e);
            dragging = false;
            var v = visualOf(e.target);
            if (v) v.el.focus({ preventScroll: true });
            else if (picking()) focusPicture();
            e.preventDefault();
        });
        // A browser that still sends the mouse's own press takes the focus
        // and starts a selection on it, so that press goes no further
        // either.
        src.listen(canvas, "mousedown", function (e) { if (e.button === 0) e.preventDefault(); });
        // A drag starts past the system's distances, takes the pointer and
        // draws its band (OnCanvasMove, 654-677): 1 wide in ember, dashed
        // 3 on and 2 off (85-89).
        src.listen(canvas, "pointermove", function (e) {
            if (!dragFrom) return;
            if ((e.buttons & 1) === 0) {
                endDrag(e);
                return;
            }
            var now = canvasPoint(e);
            if (!dragging) {
                if (Math.abs(now.x - dragFrom.x) <= DRAG && Math.abs(now.y - dragFrom.y) <= DRAG) return;
                dragging = true;
                try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
            }
            var r = rectOf(dragFrom, now);
            band.style.left = r.x + "px";
            band.style.top = r.y + "px";
            band.style.width = r.w + "px";
            band.style.height = r.h + "px";
            band.hidden = false;
        });
        // The release (OnCanvasUp, 679-692): with no drag, the light under
        // the pointer takes the click, a ClickBorder's Click on the left
        // button's release (ClickBorder.cs 89-94). A drag adds every light
        // its band meets, and is no click.
        src.listen(canvas, "pointerup", function (e) {
            if (e.button !== 0 || !dragFrom) return;
            if (!dragging) {
                dragFrom = null;
                var v = visualOf(document.elementFromPoint(e.clientX, e.clientY));
                if (v) send("Click", { index: v.light.Index });
                return;
            }
            var r = rectOf(dragFrom, canvasPoint(e));
            endDrag(e);
            var covered = visuals.filter(function (v) { return meets(r, v.box); }).map(function (v) { return v.light.Index; });
            send("DragEnd", { indexes: covered });
        });
        src.listen(canvas, "lostpointercapture", function () { if (dragging) endDrag(null); });
        // EndDrag (694-701).
        function endDrag(e) {
            var was = dragging;
            dragFrom = null;
            dragging = false;
            band.hidden = true;
            if (was && e && canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) {
                try { canvas.releasePointerCapture(e.pointerId); } catch (_) { }
            }
        }
        // new Rect(a, b) and Rect.IntersectsWith, which counts boxes that
        // only touch (WPF Rect.cs 456-467).
        function rectOf(a, b) {
            return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
        }
        function meets(r, b) {
            return b.x <= r.x + r.w && b.x + b.w >= r.x && b.y <= r.y + r.h && b.y + b.h >= r.y;
        }

        // The arrow keys move between the lights, as WPF moves the focus in
        // a scope that contains its directional navigation (112): a light
        // wholly that way, or level with this one and further along, is a
        // candidate (IsInDirection and IsInRange, KeyboardNavigation.cs
        // 2595-2700). A level light scores the gap along the move
        // (GetPerpDistance, 2529-2548), any other the distance between the
        // corners that lead (GetDistance, 2553-2591). The lowest score wins,
        // and of two alike the nearer, else the first (FindNextInDirection,
        // 2817-2872). None past the edge
        // keeps the focus. Each move starts from the focused light alone,
        // as pages/settings.js moves between its tiles, without the
        // baselines WPF keeps between moves until a layout pass ends them
        // (OnLayoutUpdated and ResetBaseLines, 2757-2766 and 2801-2815).
        function nearest(from, key) {
            var s = from.box, best = null, bestScore = 0, bestDist = 0;
            visuals.forEach(function (v) {
                if (v === from) return;
                var t = v.box, inDir, inRange, perp, dist;
                if (key === "ArrowRight") {
                    inDir = s.x + s.w <= t.x;
                    inRange = t.y + t.h > s.y && t.y < s.y + s.h && t.x > s.x;
                    perp = t.x - s.x;
                    dist = Math.hypot(t.x - s.x, t.y - s.y);
                } else if (key === "ArrowLeft") {
                    inDir = t.x + t.w <= s.x;
                    inRange = t.y + t.h > s.y && t.y < s.y + s.h && t.x + t.w < s.x + s.w;
                    perp = (s.x + s.w) - (t.x + t.w);
                    dist = Math.hypot((t.x + t.w) - (s.x + s.w), t.y - s.y);
                } else if (key === "ArrowUp") {
                    inDir = t.y + t.h <= s.y;
                    inRange = t.x + t.w > s.x && t.x < s.x + s.w && t.y + t.h < s.y + s.h;
                    perp = (s.y + s.h) - (t.y + t.h);
                    dist = Math.hypot(t.x - s.x, (t.y + t.h) - (s.y + s.h));
                } else {
                    inDir = s.y + s.h <= t.y;
                    inRange = t.x + t.w > s.x && t.x < s.x + s.w && t.y > s.y;
                    perp = t.y - s.y;
                    dist = Math.hypot(t.x - s.x, t.y - s.y);
                }
                if (!inDir && !inRange) return;
                var score = inRange ? perp : dist;
                if (best === null || score < bestScore || (score === bestScore && bestDist > dist)) {
                    best = v;
                    bestScore = score;
                    bestDist = dist;
                }
            });
            return best;
        }

        // The next or the previous place the focus can go outside the
        // picture, as MoveFocus with Next or Previous leaves a scope whose
        // Tab stops once (KeyLightsView.cs 720-722).
        function leave(back) {
            var all = Array.prototype.slice.call(document.querySelectorAll(
                "a[href], button, input, select, textarea, [tabindex]")).filter(function (n) {
                return n.tabIndex >= 0 && !n.disabled && n.getClientRects().length > 0 && !wrap.contains(n);
            });
            var after = all.filter(function (n) {
                var at = wrap.compareDocumentPosition(n);
                return back ? (at & Node.DOCUMENT_POSITION_PRECEDING) : (at & Node.DOCUMENT_POSITION_FOLLOWING);
            });
            var to = back ? after[after.length - 1] : after[0];
            if (to) to.focus();
        }

        // The scan key a key message would carry for the key, 0 for one with
        // none (ScanKey, 763-768), and its key code, the browser's keyCode,
        // which is Windows' key code.
        function scanOf(e) {
            var map = global.BoxScanKeys || {};
            return Object.prototype.hasOwnProperty.call(map, e.code) ? map[e.code] : 0;
        }
        function keyArg(e) { return { scanKey: scanOf(e), vk: e.keyCode & 0xFF, repeat: e.repeat === true }; }

        // AltGr comes as a Left Ctrl and then a Right Alt at the same time,
        // and the Left Ctrl is no key the user pressed (IsAltGrLeftControl,
        // 733-745). A Left Ctrl waits for the next key, and goes to the box
        // unless that key is the Right Alt at its time.
        function flushCtrl() {
            if (!pendingCtrl) return;
            var p = pendingCtrl;
            pendingCtrl = null;
            global.clearTimeout(p.timer);
            send("KeyDown", p.arg);
        }

        // OnPreviewKeyDown (707-728): while picking, every key is the
        // picture's. Ctrl+Tab and Ctrl+Shift+Tab leave the picture, as do
        // Ctrl+Enter and Ctrl+Shift+Enter on the page (wayOut), and the
        // Ctrl and Shift held for them are not picks. A repeat picks
        // nothing. Any other key goes to the box. Print Screen picks on its
        // release, since Windows sends its release alone (755-757), so its
        // press goes nowhere.
        src.listen(wrap, "keydown", function (e) {
            if (picking()) {
                e.preventDefault();
                e.stopPropagation();
                var arg = keyArg(e);
                if (e.code === "AltRight" && pendingCtrl && Math.abs(e.timeStamp - pendingCtrl.time) < 1) {
                    global.clearTimeout(pendingCtrl.timer);
                    pendingCtrl = null;
                } else {
                    flushCtrl();
                }
                if (!e.repeat) held[e.code] = true;
                if ((arg.vk === VK_TAB || arg.vk === VK_RETURN) && e.ctrlKey) {
                    send("LeaveByTab");
                    held = {};
                    leave(e.shiftKey);
                    return;
                }
                if (e.repeat || e.code === "PrintScreen") return;
                if (e.code === "ControlLeft") {
                    pendingCtrl = { arg: arg, time: e.timeStamp, timer: global.setTimeout(flushCtrl, ALTGR_WAIT) };
                    return;
                }
                send("KeyDown", arg);
                return;
            }
            // A light's own keys while not picking: Enter or Space with no
            // modifier held clicks it (ClickBorder.cs 96-106), and the
            // arrows move between the lights.
            var v = visualOf(e.target);
            if (!v || e.target !== v.el) return;
            if ((e.key === "Enter" || e.key === " ") && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
                e.preventDefault();
                send("Click", { index: v.light.Index });
                return;
            }
            if (/^Arrow(Left|Right|Up|Down)$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) {
                e.preventDefault();
                var to = nearest(v, e.key);
                if (to) to.el.focus();
            }
        });
        // OnPreviewKeyUp (747-758).
        src.listen(wrap, "keyup", function (e) {
            delete held[e.code];
            if (!picking()) return;
            e.preventDefault();
            e.stopPropagation();
            flushCtrl();
            var arg = keyArg(e);
            send("KeyUp", { scanKey: arg.scanKey, vk: arg.vk });
        });
        // The focus leaving the picture ends the keys it held (141-145). A
        // browser keeps Ctrl+Tab and Ctrl+Shift+Tab for its own tabs
        // outside full screen (Chromium browser_command_controller.cc
        // 520-527), so the picture is left the browser's way: the page
        // loses the focus with the Ctrl still down, and the picks the Ctrl
        // and Shift made are taken back as Ctrl+Tab takes them back. The
        // light stays the page's focused element then. A press, which clears
        // the window's keyboard first (shell/shell.js, clearKeyboard),
        // leaves none, and takes no pick back (120-124).
        src.listen(wrap, "focusin", function () { syncFrame(); sayFocus(); });
        src.listen(wrap, "focusout", function (e) {
            if (e.relatedTarget && wrap.contains(e.relatedTarget)) return;
            flushCtrl();
            if (picking() && !e.relatedTarget && focusWithin() && (held.ControlLeft || held.ControlRight)) send("LeaveByTab");
            held = {};
            send("FocusLost");
            global.setTimeout(syncFrame, 0);
        });

        // OnCardPropertyChanged (219-227): turning picking on from its
        // switch sends the keys to the picture.
        function onPicking() {
            held = {};
            syncFrame();
            sayFocus();
            if (picking() && !focusWithin()) global.setTimeout(function () { if (picking() && !focusWithin()) focusPicture(); }, 0);
        }

        // The lit keyboard is at the box, whose keys the box hears itself
        // (model/OwnKeys.cs). They pick while the picture has the focus, as
        // this computer's do, so the page says that it has it, and again
        // while that lasts: a page that is gone takes no keys.
        var saying = 0;
        function sayFocus() {
            global.clearTimeout(saying);
            saying = 0;
            if (src.closed || !picking() || !focusWithin()) return;
            send("Focused");
            saying = global.setTimeout(sayFocus, 2000);
        }
        src.offs.push(function () { global.clearTimeout(saying); });

        function watchPicture() {
            var p = pic();
            if (p) src.watch(p, ["Lights", "Sizes"], function () { src.frame(rebuild); });
            if (p) src.watch(p, "Paints", function () { src.frame(refresh); });
        }
        var shown = pic();
        watchPicture();
        src.watch(holder, "Picture", function () {
            if (pic() !== shown) {
                shown = pic();
                watchPicture();
            }
            src.frame(rebuild);
        });
        if (picker) src.watch(picker, "PickByPressing", onPicking);
        if (global.ResizeObserver) {
            var ro = new global.ResizeObserver(function () { fitCanvas(); });
            ro.observe(wrap);
            src.offs.push(function () { ro.disconnect(); });
        }
        // The legends are measured once the picture is in the page.
        global.requestAnimationFrame(function () { if (!src.closed) rebuild(); });
        syncFrame();
        return wrap;
    }

    // Select by Pressing Keys (PadPage.xaml 12555-12559 on the Key Colors
    // card, 14785-14788 and 14887-14890 on the key colors steps): a
    // ToggleButton in WPF-UI's style (controls/controls.css), its IsChecked
    // bound TwoWay to the picker's PickByPressing, with its tooltip. A click
    // turns it over and writes the picker's PickByPressing
    // (ToggleButton.OnClick and OnToggle, ToggleButton.cs 245-249 and
    // 323-335), which shows the line under the picture and sends the keys
    // to the picture (KeyLightsView.cs 219-227). It is disabled where the
    // box sent no picker. words and tip are its words and its tooltip, which
    // names the way out of the picture (wayOut), and cls places it in its
    // panel.
    function pickToggle(src, picker, words, tip, cls) {
        var b = h("button", "ui-toggle-button " + cls, words);
        b.type = "button";
        b.title = wayOut(tip);
        function shown(v) { b.setAttribute("aria-pressed", v === true ? "true" : "false"); }
        if (!picker) {
            shown(false);
            b.disabled = true;
            return b;
        }
        shown(picker.PickByPressing);
        b.addEventListener("click", function () {
            var on = b.getAttribute("aria-pressed") !== "true";
            shown(on);
            src.set(picker, "PickByPressing", on);
            src.settle(picker, "PickByPressing", shown);
        });
        src.watch(picker, "PickByPressing", shown);
        return b;
    }

    // The line under the picture (12519-12521 on the card, 14767 and 14875
    // on the steps): its words in the ember text color, wrapping, 4 over
    // what follows, shown while the picker's PickByPressing is true. They
    // end on the way out of the picture (wayOut).
    function pickHint(src, picker, words, cls) {
        var hint = h("div", cls, wayOut(words));
        function shown() { K.show(hint, !!picker && picker.PickByPressing === true); }
        shown();
        if (picker) src.watch(picker, "PickByPressing", shown);
        return hint;
    }

    global.BoxKeyLights = { picture: picture, pickToggle: pickToggle, pickHint: pickHint };
})(window);
