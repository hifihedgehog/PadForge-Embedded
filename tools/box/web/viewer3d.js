// The 3D view of a controller on the page. It draws one of the
// bundles pack3d.py makes from PadForge's six licensed models with WebGL2
// and poses it from the messages that pose the 2D drawings: a held button
// sinks into the shell and turns ember, a stick tilts about a point behind
// its cap and sinks when clicked, and a trigger turns about its hinge and
// turns ember as it is pulled. The camera stands where PadForge's stands
// (ControllerModelFraming below), and follows the canvas's size. Dragging
// turns the model, not the camera, and a double-click faces it again.
//
// pages/pad-mappings.js calls BoxModel3D.supported(), then
// BoxModel3D.create(canvas, key, { ready, failed }), which returns
// { pose(p), resize(), dispose() }. Both callbacks come after create has
// returned, and neither comes after dispose. BoxModel3D.pictureRoom(w, h)
// is the room a flat picture keeps clear around its art in a view of that
// size, the room the camera keeps around the model.
//
// pages/home.js also calls BoxModel3D.still(key, done, failed) for a
// card's picture, as PadForge's Home draws a still of the model
// (Models3D/ControllerStill.cs, Common/StagePictures.cs). The model is
// drawn once, at rest and from where the camera starts, 1056 by 696 on a
// canvas of its own, whose graphics context is let go at once. The still
// is the piece of that drawing where the model is, made to fit 352 by 232.
// done gets { url, width, height, cut }: the still as a PNG, its size in
// pixels, and the piece it was cut from as parts of the drawing's width
// and height, measured from the top left. A card that shows the model
// moving asks BoxModel3D.drawsIn3D() first, draws the model with
// { asStill: true } on a canvas of the drawing's shape, which takes the
// still's camera and no drag, and puts that piece on the still's box, as
// LiveStage does (Controls/LiveStage.cs 132-139, 152-172). One still is
// drawn at a time, and a model's still is kept for the page load. A still
// that fails is drawn again when it is next asked for.
(function () {
    "use strict";

    var EMBER = [1.0, 0.42, 0.17];       // --ember, #ff6b2c
    var INK = [0.086, 0.039, 0.012];     // --ember-ink, #160a03

    // Dragging turns the model half a degree a pixel, about Z across and
    // about X up and down, never past 60 degrees either way
    // (ControllerModelView.xaml.cs 1090-1101).
    var TURN = 0.5;
    var PITCH_LIMIT = 60;

    // A still's drawing (ControllerStill.DrawWidth and DrawHeight) and the
    // most room its picture is given (StagePictures.BoxWidth and BoxHeight).
    var DRAW_W = 1056, DRAW_H = 696;
    var BOX_W = 352, BOX_H = 232;

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, +v || 0)); }

    // Support. The answer is worked out once: the picture asks on every status
    // message, and each probe would cost the page a graphics context.

    var canDraw = null;
    var renderer = "";   // what the probe's context named its renderer

    function supported() {
        if (canDraw === null) {
            canDraw = false;
            try {
                // The bundles hold little-endian arrays the page reads in place.
                if (typeof DecompressionStream === "function" && typeof createImageBitmap === "function"
                    && new Uint8Array(new Uint32Array([1]).buffer)[0] === 1) {
                    var gl = document.createElement("canvas").getContext("webgl2");
                    if (gl) {
                        canDraw = true;
                        // A renderer that does not say its name is taken
                        // for a graphics card.
                        try {
                            var info = gl.getExtension("WEBGL_debug_renderer_info");
                            renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
                        } catch (e) {
                            renderer = "";
                        }
                        var lose = gl.getExtension("WEBGL_lose_context");
                        if (lose) lose.loseContext();
                    }
                }
            } catch (e) {
                canDraw = false;
            }
        }
        return canDraw;
    }

    // Whether this computer draws 3D with its graphics card (LiveStage.
    // DrawsIn3D, Controls/LiveStage.cs 90-92). A renderer that draws in
    // software names itself, and there a Home card keeps its still, since
    // a moving model would cost the processor every frame. Only Home's
    // moving model asks: the pad page and the stills draw either way, as
    // PadForge's do (DashboardViewModel.cs 2450). A headless check that
    // wants the moving model in software sets window.BoxForceLiveModel
    // to true before the page's scripts run.
    var SOFTWARE = /swiftshader|llvmpipe|softpipe|microsoft basic render/i;

    function drawsIn3D() {
        if (window.BoxForceLiveModel === true) return supported();
        return supported() && !SOFTWARE.test(renderer);
    }

    // The camera, as PadForge stands it in every 3D view of a controller
    // (Views/ControllerModelFraming.cs, whose lines these are): the pad
    // page's (ControllerModelView.xaml.cs 211-224, 411-420), a Home card's
    // still (Models3D/ControllerStill.cs 77-96) and the model moving over
    // it (Controls/LiveStage.cs 132-139). It looks at the controller's face
    // from in front, 37.5 degrees down, from as near as shows every point
    // of the model with room kept clear around it, but no nearer than the
    // fixed camera it replaced, and at the height that puts the model in
    // the middle of that room. The fit is measured from the model's own
    // points, not its bounding box (6-27).

    var FIELD_OF_VIEW = 55;                        // degrees across the view's width (30-32)
    var LOOK = norm([0, 0.793, -0.609]);           // (34-36)
    var UP = [0, 0, 1];                            // (38-39)
    var CAMERA_RIGHT = norm(cross(LOOK, UP));      // (41-43)
    var CAMERA_UP = cross(CAMERA_RIGHT, LOOK);
    var CLASSIC_DISTANCE = Math.sqrt(172 * 172 + 132 * 132);   // (45-48)
    var CLEAR_SHARE = 0.08;                        // of the height, above and below (50-52)
    var TOP_CLEAR = 46, BOTTOM_CLEAR = 50;         // the least room, in CSS pixels (54-62)
    var SIDE_SHARE = 0.05;                         // of the width, at each side (64-65)
    var FARTHEST_DISTANCE = CLASSIC_DISTANCE * 6;  // (67-69)
    var SLICE_DEPTH = 4, SLICE_COUNT = 128;        // (71-72)

    // The scale PadForge gives each model before the camera frames it
    // (ModelScale in each class under Models3D). The bundles keep the
    // authored millimeters (pack3d.py). A model this does not list keeps
    // its size, as ControllerModelBase.cs 89 does.
    var MODEL_SCALE = {
        ds3: 165.7 / 160.0,                 // ControllerModelDS3.cs 83
        ds4: 1.0,                           // ControllerModelDS4.cs 143
        dualsense: 165.7 / 160.6,           // ControllerModelDualSense.cs 249
        dualsenseedge: 165.7 / 160.6,       // the DualSense's (ControllerModelDualSenseEdge.cs 13)
        xboxseries: 1.0,                    // ControllerModelXboxSeries.cs 177
        switch2pro: 1.02,                   // ControllerModelSwitch2Pro.cs 204
        xbox360: 1.0,                       // ControllerModelXbox360.cs sets none
        steamdeck: 151.45 / 298.30,         // ControllerModelSteamDeck.cs 237
        steamcontroller: 151.45 / 161.17,   // ControllerModelSteamController.cs 443
        steamcontroller2: 151.45 / 158.70   // ControllerModelSteamController2.cs 176
    };

    function scaleOf(key) {
        return Object.prototype.hasOwnProperty.call(MODEL_SCALE, key) ? MODEL_SCALE[key] : 1;
    }

    // How far the view lifts a model so that its vertical center is the
    // point it turns about (RecenterZ, 123-128). The DualShock 4's meshes
    // sit 21.9 mm low.
    function recenterZ(head) {
        var lo = head.bounds[0][2], hi = head.bounds[1][2];
        return -(lo + (hi - lo) / 2);
    }

    // What the view does to a model before it turns it (Placement,
    // 130-134): the recentering, in the model's own units, then its scale.
    function placement(head, key) {
        var s = scaleOf(key), m = identity();
        m[0] = m[5] = m[10] = s;
        m[14] = s * recenterZ(head);
        return m;
    }

    // A model's outline as the camera's direction sees it (Outline and
    // Measure, 74-164), from every point of the model at rest after its
    // placement. The model is cut into slices by depth, and each slice
    // keeps the depth of its nearest point, how far its points reach to
    // either side, and its highest and its lowest point. reach is how far
    // the farthest point lies from the point the model turns about, which
    // bounds the depth the camera sees whatever the turn. Null for a model
    // with no points.
    function measure(b, key) {
        var head = b.head, s = scaleOf(key), rz = recenterZ(head);
        var o = { near: [], side: [], highest: [], lowest: [], count: 0, reach: 0 };
        for (var i = 0; i < SLICE_COUNT; i++) {
            o.near.push(Infinity);
            o.side.push(0);
            o.highest.push(-Infinity);
            o.lowest.push(Infinity);
        }
        var far = 0;
        head.parts.forEach(function (h) {
            var pos = new Float32Array(b.buf, b.body + h.at[0], 3 * h.vertices);
            for (var v = 0; v < pos.length; v += 3) {
                var x = s * pos[v], y = s * pos[v + 1], z = s * (pos[v + 2] + rz);
                var across = x * CAMERA_RIGHT[0] + y * CAMERA_RIGHT[1] + z * CAMERA_RIGHT[2];
                var up = x * CAMERA_UP[0] + y * CAMERA_UP[1] + z * CAMERA_UP[2];
                var depth = x * LOOK[0] + y * LOOK[1] + z * LOOK[2];
                var k = Math.min(SLICE_COUNT - 1, Math.max(0, Math.floor(depth / SLICE_DEPTH) + SLICE_COUNT / 2));
                if (depth < o.near[k]) o.near[k] = depth;
                if (Math.abs(across) > o.side[k]) o.side[k] = Math.abs(across);
                if (up > o.highest[k]) o.highest[k] = up;
                if (up < o.lowest[k]) o.lowest[k] = up;
                far = Math.max(far, x * x + y * y + z * z);
                o.count++;
            }
        });
        o.reach = Math.sqrt(far);
        return o.count > 0 ? o : null;
    }

    // Where the camera stands in a view of this size (Fit, 166-223): how
    // far from the model and how far above the model's center the point
    // it looks at lies. The distance is the nearest, never under the
    // classic one, at which every point is inside the view with the clear
    // room kept above, below and at the sides. The lift puts the model in
    // the middle of what room is left above and below it. No model or no
    // size yet gets the classic camera.
    function fit(o, w, h) {
        if (!o || !(w > 0) || !(h > 0)) return { distance: CLASSIC_DISTANCE, lift: 0 };
        var halfWidth = Math.tan(FIELD_OF_VIEW * Math.PI / 360);
        var halfHeight = halfWidth * h / w;
        var top = Math.max(TOP_CLEAR, CLEAR_SHARE * h) / h;
        var bottom = Math.max(BOTTOM_CLEAR, CLEAR_SHARE * h) / h;
        var sideRoom = halfWidth * (1 - 2 * SIDE_SHARE);
        var topRoom = halfHeight * (1 - 2 * top);
        var bottomRoom = halfHeight * (1 - 2 * bottom);
        // A point at height u and depth z, seen from a camera that stands d
        // off and is lifted by c, is under the room's top when
        // u - c <= (d + z) * topRoom and over its bottom when
        // c - u <= (d + z) * bottomRoom.
        var over = -Infinity, under = Infinity, sides = 0;
        for (var i = 0; i < SLICE_COUNT; i++) {
            var near = o.near[i];
            if (near === Infinity) continue;
            over = Math.max(over, o.highest[i] - near * topRoom);
            under = Math.min(under, o.lowest[i] + near * bottomRoom);
            sides = Math.max(sides, o.side[i] / sideRoom - near);
        }
        var distance = Math.max(CLASSIC_DISTANCE, sides);
        // A view too short for the room above and below has no distance
        // that keeps it, and the camera stops at the farthest.
        var room = topRoom + bottomRoom;
        distance = room > 0 ? Math.max(distance, (over - under) / room) : FARTHEST_DISTANCE;
        distance = Math.min(distance, FARTHEST_DISTANCE);
        var lift = ((over - distance * topRoom) + (under + distance * bottomRoom)) / 2;
        return { distance: distance, lift: lift };
    }

    // The camera's position for a distance and a lift (CameraAt, 242-246):
    // back along its line of sight from the point it looks at, which lies
    // the lift above the model's center.
    function cameraAt(distance, lift) {
        return [CAMERA_UP[0] * lift - LOOK[0] * distance, CAMERA_UP[1] * lift - LOOK[1] * distance,
            CAMERA_UP[2] * lift - LOOK[2] * distance];
    }

    // The room a flat picture keeps clear around its art in a view of this
    // size (PictureRoom, 225-240), the room the camera keeps around the
    // model, in CSS pixels. A view too short for the room above and below
    // keeps none.
    function pictureRoom(w, h) {
        var none = { left: 0, top: 0, right: 0, bottom: 0 };
        if (!(w > 0) || !(h > 0)) return none;
        var top = Math.max(TOP_CLEAR, CLEAR_SHARE * h), bottom = Math.max(BOTTOM_CLEAR, CLEAR_SHARE * h);
        if (top + bottom >= h) return none;
        var side = SIDE_SHARE * w;
        return { left: side, top: top, right: side, bottom: bottom };
    }

    // Bundles. Each is fetched and unpacked once a page load and shared by
    // the views that draw it. A failed fetch is tried again next time.

    var list = null;     // a promise of index.json: model key to file name
    var bundles = {};    // model key to a promise of an unpacked bundle

    function modelList() {
        if (!list) {
            var p = fetch("/models/index.json", { credentials: "same-origin", cache: "no-cache" }).then(function (r) {
                if (!r.ok) throw new Error("the model list answered " + r.status);
                return r.json();
            });
            list = p;
            p.catch(function () { if (list === p) list = null; });
        }
        return list;
    }

    function bundle(key) {
        if (!bundles[key]) {
            var p = modelList().then(function (files) {
                if (!Object.prototype.hasOwnProperty.call(files, key)) throw new Error("the box has no model named " + key);
                return fetch("/models/" + encodeURIComponent(files[key]), { credentials: "same-origin" });
            }).then(function (r) {
                if (!r.ok) throw new Error("the model answered " + r.status);
                return r.arrayBuffer();
            }).then(unscramble).then(inflate).then(parse);
            bundles[key] = p;
            p.catch(function () { if (bundles[key] === p) delete bundles[key]; });
        }
        return bundles[key];
    }

    // A file is "BXS1", a 32-bit seed, and the bundle's bytes XORed with
    // the xorshift32 stream (13, 17, 5) from that seed, 4 bytes a step, a
    // short tail with the low bytes of the next value (pack3d.py, scramble).
    function unscramble(buf) {
        if (buf.byteLength < 9) throw new Error("the model file is too short");
        var dv = new DataView(buf);
        if (dv.getUint32(0, false) !== 0x42585331) throw new Error("the model file has the wrong mark");
        var x = dv.getUint32(4, true);
        var n = buf.byteLength - 8;
        var words = n >>> 2;
        var out = new Uint8Array(4 * words + 4);
        out.set(new Uint8Array(buf, 8));
        var w = new Uint32Array(out.buffer);
        for (var i = 0; i <= words; i++) {
            x ^= x << 13;
            x ^= x >>> 17;
            x ^= x << 5;
            w[i] ^= x;
        }
        // A zlib stream with a 32 KB window starts with 0x78.
        if (out[0] !== 0x78) throw new Error("the model file did not unscramble");
        return out.subarray(0, n);
    }

    // "deflate" is the zlib format Python's zlib.compress writes.
    function inflate(bytes) {
        var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
        return new Response(stream).arrayBuffer();
    }

    // "BXM1", the header's length, the header as JSON, and then the body,
    // which the header's offsets count from.
    function parse(buf) {
        var dv = new DataView(buf);
        if (buf.byteLength < 8 || dv.getUint32(0, false) !== 0x42584D31) throw new Error("the model bundle has the wrong mark");
        var len = dv.getUint32(4, true);
        var head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len)));
        return { head: head, buf: buf, body: 8 + len };
    }

    // Column-major 4x4 matrices

    function identity() { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }

    var IDENTITY = identity();

    function mul(a, b) {
        var o = new Float32Array(16);
        for (var c = 0; c < 4; c++)
            for (var r = 0; r < 4; r++)
                o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
        return o;
    }

    function translation(x, y, z) {
        var m = identity();
        m[12] = x;
        m[13] = y;
        m[14] = z;
        return m;
    }

    // A right-handed turn about X: Y toward Z.
    function turnX(a) {
        var c = Math.cos(a), s = Math.sin(a), m = identity();
        m[5] = c; m[6] = s; m[9] = -s; m[10] = c;
        return m;
    }

    // A right-handed turn about Z: X toward Y.
    function turnZ(a) {
        var c = Math.cos(a), s = Math.sin(a), m = identity();
        m[0] = c; m[1] = s; m[4] = -s; m[5] = c;
        return m;
    }

    // A turn of angle a about the line through p along X.
    function turnXAbout(p, a) {
        return mul(translation(p[0], p[1], p[2]), mul(turnX(a), translation(-p[0], -p[1], -p[2])));
    }

    // A perspective camera's projection, from half the view's width and
    // half its height as shares of the distance to a point. WPF's camera
    // spans its field of view across the width, and the height follows
    // the view's shape.
    function perspective(halfWidth, halfHeight, near, far) {
        var m = new Float32Array(16);
        m[0] = 1 / halfWidth;
        m[5] = 1 / halfHeight;
        m[10] = (far + near) / (near - far);
        m[11] = -1;
        m[14] = 2 * far * near / (near - far);
        return m;
    }

    function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function norm(a) { var l = Math.sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

    function lookAt(eye, at, up) {
        var z = norm(sub(eye, at)), x = norm(cross(up, z)), y = cross(z, x);
        return new Float32Array([
            x[0], y[0], z[0], 0,
            x[1], y[1], z[1], 0,
            x[2], y[2], z[2], 0,
            -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
    }

    // Shaders. Colors are premultiplied by alpha, as the textures are
    // uploaded, so decals and clear plastic blend without dark fringes and
    // leave the canvas's alpha right over the page. Lights sit at the
    // camera, a key from the upper left and a fill from the lower right.
    // A face seen from behind is lit as its front.

    var VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec2 aUv;
uniform mat4 uPart;
uniform mat4 uView;
uniform mat4 uProj;
out vec3 vPos;
out vec3 vNrm;
out vec2 vUv;
void main() {
    vec4 p = uView * uPart * vec4(aPos, 1.0);
    vPos = p.xyz;
    vNrm = mat3(uView) * mat3(uPart) * aNrm;
    vUv = aUv;
    gl_Position = uProj * p;
}
`;

    var FS = `#version 300 es
precision highp float;
in vec3 vPos;
in vec3 vNrm;
in vec2 vUv;
uniform sampler2D uTex;
uniform bool uUseTex;
uniform vec3 uFlat;
uniform float uAlpha;
uniform vec3 uTint;
uniform float uTintAmt;
uniform float uTintSolid;
uniform float uGlow;
uniform float uGloss;
uniform float uShine;
out vec4 outColor;
void main() {
    vec4 base = (uUseTex ? texture(uTex, vUv) : vec4(uFlat, 1.0)) * uAlpha;
    vec4 tint = mix(vec4(uTint * base.a, base.a), vec4(uTint, 1.0), uTintSolid);
    base = mix(base, tint, uTintAmt);
    vec3 n = normalize(vNrm);
    vec3 v = normalize(-vPos);
    if (dot(n, v) < 0.0) n = -n;
    vec3 lKey = normalize(vec3(-0.4, 0.55, 0.75));
    vec3 lFill = normalize(vec3(0.6, -0.25, 0.75));
    float light = 0.3 + 0.6 * max(dot(n, lKey), 0.0) + 0.2 * max(dot(n, lFill), 0.0);
    float spec = uGloss * pow(max(dot(n, normalize(lKey + v)), 0.0), uShine);
    outColor = vec4(base.rgb * light + (vec3(spec) + uTint * uGlow) * base.a, base.a);
}
`;

    var UNIFORMS = ["uPart", "uView", "uProj", "uTex", "uUseTex", "uFlat", "uAlpha", "uTint", "uTintAmt",
        "uTintSolid", "uGlow", "uGloss", "uShine"];

    function compile(gl, type, src) {
        var s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost())
            throw new Error("a shader did not compile: " + gl.getShaderInfoLog(s));
        return s;
    }

    function program(gl) {
        var p = gl.createProgram();
        var vs = compile(gl, gl.VERTEX_SHADER, VS);
        var fs = compile(gl, gl.FRAGMENT_SHADER, FS);
        gl.attachShader(p, vs);
        gl.attachShader(p, fs);
        gl.linkProgram(p);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
            throw new Error("the shaders did not link: " + gl.getProgramInfoLog(p));
        return p;
    }

    // One view

    function create(canvas, key, callbacks) {
        return open(canvas, key, callbacks, null);
    }

    // A still's view keeps the size its canvas was given, which stands in
    // no page, and hands its first frame to capture while the drawing is
    // still there: the context keeps no frame past the task that drew it.
    function open(canvas, key, callbacks, capture) {
        var cb = callbacks || {};
        var asStill = !!capture || !!cb.asStill;
        var state = "loading";   // loading, ready, failed or disposed
        var gl = null, lose = null, prog = null, uni = {};
        var parts = [], textures = [], head = null;
        var outline = null, placed = IDENTITY;
        var pose = null, frame = 0, sentReady = false;
        var yaw = 0, pitch = 0, drag = null;   // the model's turn, in degrees

        var api = { pose: setPose, resize: resize, dispose: dispose };

        function later(fn) { setTimeout(fn, 0); }

        function fail(why) {
            if (state === "failed" || state === "disposed") return;
            state = "failed";
            release();
            later(function () { if (state === "failed" && cb.failed) cb.failed(why); });
        }

        function release() {
            if (frame) {
                cancelAnimationFrame(frame);
                frame = 0;
            }
            if (gl && !gl.isContextLost()) {
                parts.forEach(function (p) {
                    gl.deleteVertexArray(p.vao);
                    gl.deleteBuffer(p.vbo);
                    gl.deleteBuffer(p.ibo);
                });
                textures.forEach(function (t) { gl.deleteTexture(t); });
                if (prog) gl.deleteProgram(prog);
                if (lose) lose.loseContext();
            }
            parts = [];
            textures = [];
            prog = null;
        }

        function dispose() {
            if (state === "disposed") return;
            state = "disposed";
            release();
        }

        function setPose(p) {
            if (state === "failed" || state === "disposed") return;
            pose = p;
            schedule();
        }

        function resize() {
            if (state === "failed" || state === "disposed") return;
            if (!capture) {
                var dpr = Math.min(window.devicePixelRatio || 1, 2);
                var w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
                if (w !== canvas.width || h !== canvas.height) {
                    canvas.width = w;
                    canvas.height = h;
                }
            }
            schedule();
        }

        function schedule() {
            if (frame || state !== "ready") return;
            frame = requestAnimationFrame(draw);
        }

        // The view's size in the units its room is kept in: CSS pixels,
        // which stand for WPF's device-independent ones. A still frames the
        // model for its drawing, and so does a view in a still's place,
        // which takes the still's camera (LiveStage.cs 132-138) at whatever
        // size it is shown.
        function frameSize() {
            return asStill ? [DRAW_W, DRAW_H] : [canvas.clientWidth, canvas.clientHeight];
        }

        // Geometry and textures into the context. Each part has its own
        // vertex array: its positions, normals and texture coordinates sit
        // one after another in the body, and its indices count from its own
        // first vertex.
        function build(b) {
            head = b.head;
            prog = program(gl);
            UNIFORMS.forEach(function (n) { uni[n] = gl.getUniformLocation(prog, n); });
            var byName = {};
            head.parts.forEach(function (h) {
                var at = h.at;
                var vao = gl.createVertexArray();
                gl.bindVertexArray(vao);
                var vbo = gl.createBuffer();
                gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
                gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(b.buf, b.body + at[0], at[3] - at[0]), gl.STATIC_DRAW);
                gl.enableVertexAttribArray(0);
                gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
                gl.enableVertexAttribArray(1);
                gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, at[1] - at[0]);
                gl.enableVertexAttribArray(2);
                gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, at[2] - at[0]);
                var ibo = gl.createBuffer();
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
                gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(b.buf, b.body + at[3], 4 * h.indices), gl.STATIC_DRAW);
                gl.bindVertexArray(null);
                var part = { head: h, vao: vao, vbo: vbo, ibo: ibo, material: head.materials[h.material] };
                parts.push(part);
                byName[h.name] = part;
            });
            parts.forEach(function (p) {
                if (p.head.rides && !byName[p.head.rides]) throw new Error(p.head.name + " rides a part the model lacks");
            });
            // The outline is measured once a model, from the bundle every
            // view of it shares.
            if (!Object.prototype.hasOwnProperty.call(b, "outline")) b.outline = measure(b, key);
            outline = b.outline;
            placed = placement(head, key);
            return Promise.all(head.textures.map(function (t) {
                var blob = new Blob([new Uint8Array(b.buf, b.body + t.at, t.bytes)], { type: t.type });
                return createImageBitmap(blob, { premultiplyAlpha: "premultiply" });
            })).then(function (bitmaps) {
                if (state !== "loading") {
                    bitmaps.forEach(function (m) { m.close(); });
                    return;
                }
                var max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
                var aniso = gl.getExtension("EXT_texture_filter_anisotropic");
                bitmaps.forEach(function (bmp) {
                    if (bmp.width > max || bmp.height > max) {
                        bitmaps.forEach(function (m) { m.close(); });
                        throw new Error("a texture is larger than this device draws");
                    }
                });
                bitmaps.forEach(function (bmp) {
                    var tex = gl.createTexture();
                    gl.bindTexture(gl.TEXTURE_2D, tex);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
                    gl.generateMipmap(gl.TEXTURE_2D);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                    if (aniso)
                        gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT,
                            Math.min(4, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
                    bmp.close();
                    textures.push(tex);
                });
            });
        }

        // Each part's matrix and tint for the pose. A part that rides
        // another, such as a glyph on a button, takes that part's matrix. A
        // glyph on a lit control turns the ember's ink, as the 2D drawings'
        // labels do.
        function looks() {
            var p = pose || {};
            var lit = {};
            (p.lit || []).forEach(function (t) { lit[t] = true; });
            var press = head.pressMm || 0;
            var stickMax = (head.stickDegrees || 0) * Math.PI / 180;
            var triggerMax = (head.triggerDegrees || 0) * Math.PI / 180;
            // A stick cap lights under its thumb button and under the name
            // its part targets. The 2015 Steam Controller's see-through right
            // stick clicks as RightTouchpadClick (Route.cs, ResolveAlias), and
            // PadForge registers that stick under both names
            // (ControllerModelSteamController.cs 199-200).
            var clickName = { L: "LeftThumbButton", R: "RightThumbButton" };
            parts.forEach(function (part) {
                if (part.head.stick && part.head.target) clickName[part.head.stick] = part.head.target;
            });
            var out = {};
            parts.forEach(function (part) {
                var h = part.head;
                var look = { m: null, amt: 0, glow: 0, color: EMBER, solid: 1 };
                if (h.stick) {
                    var left = h.stick === "L";
                    var x = clamp(left ? p.lx : p.rx, -1, 1), y = clamp(left ? p.ly : p.ry, -1, 1);
                    var click = !!(lit[left ? "LeftThumbButton" : "RightThumbButton"] || lit[clickName[h.stick]]);
                    var pv = head.pivots[left ? "stickL" : "stickR"];
                    // Right tilts the cap toward +X and up toward +Z. A click
                    // sinks it along its own axis, into the shell.
                    if (pv)
                        look.m = mul(translation(pv[0], pv[1], pv[2]), mul(turnZ(x * stickMax),
                            mul(turnX(-y * stickMax), translation(-pv[0], -pv[1] + (click ? press : 0), -pv[2]))));
                    if (click) {
                        look.amt = 0.85;
                        look.glow = 0.25;
                    }
                } else if (h.trigger) {
                    var v = clamp(h.trigger === "L" ? p.lt : p.rt, 0, 1);
                    var tp = head.pivots[h.trigger === "L" ? "triggerL" : "triggerR"];
                    // A pull turns the free end toward the grips (-Z).
                    if (tp && v > 0) look.m = turnXAbout(tp, -v * triggerMax);
                    look.amt = 0.85 * v;
                    look.glow = 0.25 * v;
                } else if (h.target && lit[h.target]) {
                    var d = h.press || [0, 1, 0];
                    look.m = translation(d[0] * press, d[1] * press, d[2] * press);
                    look.amt = 0.85;
                    look.glow = 0.25;
                }
                out[h.name] = look;
            });
            parts.forEach(function (part) {
                var h = part.head;
                if (!h.rides) return;
                var base = out[h.rides], mine = out[h.name];
                mine.m = base.m;
                if (base.amt > 0) {
                    mine.amt = base.amt;
                    if (h.layer === 1) {
                        mine.color = INK;
                        mine.solid = 0;
                        mine.glow = 0;
                    } else {
                        mine.glow = base.glow;
                    }
                }
            });
            return out;
        }

        function drawLayer(layer, look) {
            parts.forEach(function (part) {
                var h = part.head;
                if ((h.layer || 0) !== layer) return;
                var mat = part.material, l = look[h.name];
                gl.uniformMatrix4fv(uni.uPart, false, l.m || IDENTITY);
                var tex = mat.texture != null ? textures[mat.texture] : null;
                gl.uniform1i(uni.uUseTex, tex ? 1 : 0);
                if (tex) gl.bindTexture(gl.TEXTURE_2D, tex);
                var c = mat.color || [1, 1, 1];
                gl.uniform3f(uni.uFlat, c[0], c[1], c[2]);
                gl.uniform1f(uni.uAlpha, mat.alpha != null ? mat.alpha : 1);
                gl.uniform3f(uni.uTint, l.color[0], l.color[1], l.color[2]);
                gl.uniform1f(uni.uTintAmt, l.amt);
                gl.uniform1f(uni.uTintSolid, l.solid);
                gl.uniform1f(uni.uGlow, l.glow);
                gl.uniform1f(uni.uGloss, mat.gloss != null ? mat.gloss : 0.2);
                gl.uniform1f(uni.uShine, mat.shine || 16);
                gl.bindVertexArray(part.vao);
                gl.drawElements(gl.TRIANGLES, h.indices, gl.UNSIGNED_INT, 0);
            });
            gl.bindVertexArray(null);
        }

        // Opaque parts first, then the decals over them without writing
        // depth, then the clear plastic.
        function draw() {
            frame = 0;
            if (state !== "ready") return;
            var w = canvas.width, h = canvas.height;
            if (!w || !h) return;
            gl.viewport(0, 0, w, h);
            gl.clearColor(0, 0, 0, 0);
            gl.depthMask(true);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
            gl.disable(gl.CULL_FACE);
            gl.useProgram(prog);
            // The camera for the view's size (ApplyDefaultCamera,
            // ControllerModelView.xaml.cs 211-224), and the model placed and
            // then turned about its center, yaw before pitch (161-173
            // there). The near and far planes hold every point the model
            // can reach, turned and posed.
            var size = frameSize();
            var cam = fit(outline, size[0], size[1]);
            var eye = cameraAt(cam.distance, cam.lift);
            var view = lookAt(eye, [eye[0] + LOOK[0], eye[1] + LOOK[1], eye[2] + LOOK[2]], UP);
            var turn = mul(turnX(pitch * Math.PI / 180), turnZ(yaw * Math.PI / 180));
            gl.uniformMatrix4fv(uni.uView, false, mul(view, mul(turn, placed)));
            var halfWidth = Math.tan(FIELD_OF_VIEW * Math.PI / 360);
            var away = Math.sqrt(dot(eye, eye)), reach = 1.25 * (outline ? outline.reach : 0) + 5;
            gl.uniformMatrix4fv(uni.uProj, false,
                perspective(halfWidth, halfWidth * h / w, Math.max(away - reach, 1), away + reach));
            gl.activeTexture(gl.TEXTURE0);
            gl.uniform1i(uni.uTex, 0);
            var look = looks();
            gl.disable(gl.BLEND);
            gl.disable(gl.POLYGON_OFFSET_FILL);
            drawLayer(0, look);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.depthMask(false);
            gl.enable(gl.POLYGON_OFFSET_FILL);
            gl.polygonOffset(-1, -2);
            drawLayer(1, look);
            gl.disable(gl.POLYGON_OFFSET_FILL);
            drawLayer(2, look);
            gl.depthMask(true);
            if (!sentReady) {
                sentReady = true;
                var err = gl.getError();
                if (err !== gl.NO_ERROR && !gl.isContextLost()) {
                    fail("graphics error 0x" + err.toString(16));
                    return;
                }
                if (capture) capture(drawnBox(gl, w, h));
                later(function () { if (state === "ready" && cb.ready) cb.ready(); });
            }
        }

        // Turning the model. The camera stays where it stands. A still and
        // a view in a still's place take no drag (LiveStage.cs 53-60).

        if (!asStill) {
            canvas.addEventListener("pointerdown", function (e) {
                if (e.button !== 0 || state !== "ready") return;
                drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
                try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
            });
            canvas.addEventListener("pointermove", function (e) {
                if (!drag || e.pointerId !== drag.id) return;
                yaw += (e.clientX - drag.x) * TURN;
                pitch = clamp(pitch + (e.clientY - drag.y) * TURN, -PITCH_LIMIT, PITCH_LIMIT);
                drag.x = e.clientX;
                drag.y = e.clientY;
                schedule();
            });
            var endDrag = function (e) { if (drag && e.pointerId === drag.id) drag = null; };
            canvas.addEventListener("pointerup", endDrag);
            canvas.addEventListener("pointercancel", endDrag);
            canvas.addEventListener("dblclick", function () {
                yaw = 0;
                pitch = 0;
                schedule();
            });
        }

        // Loading

        gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });
        if (!gl) {
            fail("this browser gave the page no WebGL2 context");
            return api;
        }
        lose = gl.getExtension("WEBGL_lose_context");
        canvas.addEventListener("webglcontextlost", function () {
            if (state === "loading" || state === "ready") fail("the graphics context was lost");
        });
        bundle(key).then(function (b) {
            if (state === "loading") return build(b);
        }).then(function () {
            if (state !== "loading") return;
            state = "ready";
            resize();
        }).catch(function (e) {
            fail(e && e.message ? e.message : String(e));
        });
        return api;
    }

    // Stills

    // The box around every pixel of the frame that is not clear, as
    // StagePictures.Drawn finds it (StagePictures.cs 377-395): alpha over
    // 8. The context counts rows from the bottom and the box counts them
    // from the top. Null when nothing is drawn.
    function drawnBox(gl, w, h) {
        var px = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        var left = w, right = -1, low = h, high = -1;
        for (var y = 0; y < h; y++) {
            var row = y * w * 4;
            for (var x = 0; x < w; x++) {
                if (px[row + x * 4 + 3] <= 8) continue;
                if (x < left) left = x;
                if (x > right) right = x;
                if (y < low) low = y;
                high = y;
            }
        }
        if (right < 0) return null;
        return { x: left, y: h - 1 - high, width: right - left + 1, height: high - low + 1 };
    }

    // The piece of the drawing the box holds, made no larger than the
    // room a picture is given (StagePictures.Fit, StagePictures.cs
    // 350-375), on a canvas of its own.
    function cutOut(source, box) {
        var scale = Math.min(1, BOX_W / box.width, BOX_H / box.height);
        var out = document.createElement("canvas");
        out.width = Math.max(1, Math.round(box.width * scale));
        out.height = Math.max(1, Math.round(box.height * scale));
        var ctx = out.getContext("2d");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(source, box.x, box.y, box.width, box.height, 0, 0, out.width, out.height);
        return out;
    }

    var stills = {};                  // model key to a promise of its still
    var lastStill = Promise.resolve();

    function still(key, done, failed) {
        if (!stills[key]) {
            var p = lastStill.then(function () { return makeStill(key); });
            lastStill = p.catch(function () { });
            stills[key] = p;
            p.catch(function () { if (stills[key] === p) delete stills[key]; });
        }
        stills[key].then(function (s) {
            if (done) done(s);
        }, function (e) {
            if (failed) failed(e && e.message ? e.message : String(e));
        });
    }

    function makeStill(key) {
        return new Promise(function (resolve, reject) {
            if (!supported()) {
                reject(new Error("this browser draws no 3D"));
                return;
            }
            var canvas = document.createElement("canvas");
            canvas.width = DRAW_W;
            canvas.height = DRAW_H;
            var view = open(canvas, key, {
                failed: function (why) { reject(new Error(why)); }
            }, function (box) {
                var picture = null, error = null;
                try {
                    if (box) picture = cutOut(canvas, box);
                    else error = new Error("the model drew nothing");
                } catch (e) {
                    error = e;
                }
                view.dispose();
                if (error) {
                    reject(error);
                    return;
                }
                picture.toBlob(function (blob) {
                    if (!blob) {
                        reject(new Error("the still could not be kept"));
                        return;
                    }
                    resolve({
                        url: URL.createObjectURL(blob), width: picture.width, height: picture.height,
                        cut: { x: box.x / DRAW_W, y: box.y / DRAW_H, width: box.width / DRAW_W, height: box.height / DRAW_H }
                    });
                }, "image/png");
            });
        });
    }

    // framing is the camera's arithmetic, for a check or a page that
    // places a picture as the 3D views place the model.
    window.BoxModel3D = {
        supported: supported, drawsIn3D: drawsIn3D, create: create, still: still, pictureRoom: pictureRoom,
        drawWidth: DRAW_W, drawHeight: DRAW_H,
        framing: { fit: fit, measure: measure, cameraAt: cameraAt, scaleOf: scaleOf, recenterZ: recenterZ }
    };
})();
