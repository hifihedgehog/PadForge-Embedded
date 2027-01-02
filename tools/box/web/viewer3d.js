// The 3D view of a controller on the page, a port of PadForge's at
// bb59658c8: Views/ControllerModelView.xaml(.cs), Models3D/ModelGlow.cs,
// Models3D/LiveModel.cs, Models3D/ControllerStill.cs,
// Models3D/ControllerPose.cs, Views/ControllerModelFraming.cs,
// Views/ControllerModelPickBox.cs and Controls/LiveStage.cs. A comment
// names the file and the lines each part follows. It draws the bundles
// pack3d.py packs from PadForge's model classes. Every number that belongs
// to one model (its parts, materials, pivots, angles and scale) comes from
// the bundle, and this file holds only PadForge's behavior and its
// model-independent constants. The drawing follows WPF's 3D renderer
// (dotnet/wpf, WpfGfx) and the lights HelixToolkit 2.27.3's, both MIT.
//
// BoxModel3D.view(host) makes the controller page's view in an element
// (ControllerModelView). It returns
//   bind(pad)    shows pad, the graph's PadViewModel from padforge.model, and
//                follows its changes (Bind, 230-244). Binding another pad
//                drops the first. A new graph drops every listener, so the
//                host binds the new graph's pad again.
//   unbind()     stops following the pad and drops the model (Unbind,
//                2154-2168).
//   dispose()    unbinds and lets go of the graphics context.
//   pickBounds(target)  where the control a mapping target names is drawn,
//                as { x, y, width, height, round } in the host's CSS
//                pixels, or null (TryGetPickBounds, 1949-1976).
//   onRecordRequested(target)    set by the host. Called inside the click's
//                own dispatch when a click lands on a control. A click on
//                no control goes on to the host (1007-1048).
//   onPickBoundsChanged()        set by the host. Called once for a frame
//                that draws the model elsewhere at the same size
//                (TrackWhereTheModelIsDrawn, 1936-1942).
//   onFailed()   set by the host. Called once, after bind has returned,
//                when the model did not load, the browser gives no
//                graphics context, or it takes the context away. The view
//                draws nothing from then on.
//   onRestored() set by the host. Called when the browser gives a lost
//                context back. The host makes a new view, since the model
//                and its textures went with the old context.
//   setAnnotationsEnabled(on)    the legend on or off, as the host
//                pushes the pad's AnnotationOverlayEnabled when it binds
//                (AnnotationsEnabled, ControllerModelView.Annotations.cs
//                76-109).
//   onAnnotationChipNavigate(target)  set by the host. Called when a
//                legend chip is clicked, with its row's target.
//   onAnnotationsToggled(on)     set by the host. Called when the legend's
//                toggle is clicked, with the legend's new state.
// The host must be a positioned element. The view fills it with a canvas.
//
// BoxModel3D.create(canvas, key, { ready, failed }) draws a Home card's
// moving model on a canvas of the caller's (LiveStage, LiveModelInstance)
// and returns { pose(p), resize(), dispose() }. pose(p) takes a StagePose,
// { leftX, leftY, rightX, rightY, leftPull, rightPull, held, leftTouch,
// rightTouch } with held a Set of ButtonRoles names. Both callbacks come
// after create has returned, and neither comes after dispose.
//
// BoxModel3D.still(key, done, failed) draws a Home card's still
// (ControllerStill.Render): the model at rest from where the camera
// starts, 1056 by 696, cut to the part that is drawn and made to fit 352
// by 232 (StagePictures.Fit). done gets { url, width, height, cut }.
//
// A key names a bundle, or a bundle and a shell laid over it:
// "xboxseries|3fa9c1...". BoxModel3D.colorwayKey(family, appearances)
// gives the key of what a pad wears, and BoxModel3D.lookKey(family, look)
// the key of a look no pad wears yet (the shell builder's).
// BoxModel3D.appearancesOf(family) lists a family's colorways and shells.
// shell-paint.js puts a shell together.
(function () {
    "use strict";

    // ---------------------------------------------------------------
    // PadForge's constants
    // ---------------------------------------------------------------

    var f32 = Math.fround;

    // How far a stick is tilted, as a part of full tilt on either axis,
    // before its cap glows (ModelGlow.cs 21), and how far a trigger is
    // pulled before it glows (25). Both are floats there.
    var STICK_GLOWS_FROM = f32(0.05);
    var TRIGGER_GLOWS_FROM = f32(0.03);

    // The glow a touched stick top takes (ControllerModelView.xaml.cs 809).
    var STICK_TOUCH_GLOW = f32(0.4);

    // Pixels before a left press becomes a drag (98).
    var DRAG_THRESHOLD = 5;
    // How far a finger may slip and still tap.
    var TAP_SLIP = 10;

    // The Map All flash's beat (2006).
    var FLASH_MS = 400;

    // EmberTheme.Accent (EmberTheme.cs 14), ModelGlow.BrushColor's answer
    // for a brush with no single color (ModelGlow.cs 120-125).
    var EMBER_ACCENT = [255, 0xFF, 0x6B, 0x2C];

    // ResolveAccentColor's answer when the theme has no accent brush
    // (ControllerModelView.xaml.cs 504-513, 1446, 1686, 1733).
    var NO_ACCENT_RESOURCE = [255, 0x21, 0x96, 0xF3];

    // The theme keys EmberTheme pins to its accent: SystemAccentColorPrimary
    // (EmberTheme.cs 105), AccentFillColorDefaultBrush (118) and
    // AccentButtonBackground (363). The page's shell carries the accent as
    // --AccentFillColorDefaultBrush (shell/shell.css).
    var ACCENT_KEYS = ["SystemAccentColorPrimary", "AccentFillColorDefaultBrush", "AccentButtonBackground"];

    // Every button role the view lights, in the order it lights them
    // (ButtonReaders, 653-686). A Home card's model reads the same list
    // (ButtonRoles, 711).
    var ROLES = ["ButtonA", "ButtonB", "ButtonX", "ButtonY", "LeftShoulder", "RightShoulder",
        "ButtonBack", "ButtonStart", "ButtonGuide", "ButtonShare", "ButtonMute", "LeftFunction",
        "RightFunction", "ButtonC", "LeftPaddle", "RightPaddle", "DPadUp", "DPadDown", "DPadLeft",
        "DPadRight", "LeftThumbButton", "RightThumbButton", "ButtonQuickAccess", "Paddle1", "Paddle2",
        "Paddle3", "Paddle4", "LeftGrip", "RightGrip", "LeftTouchpadClick", "RightTouchpadClick"];

    // PadForge's words (Resources/Strings/Strings.resx, line by key).
    var WORDS = BoxWords({
        Pad_ResetView: "Reset View",                 // 3800
        Pad_ToggleAnnotations: "Mapping Annotations" // 3801
    });

    // High-churn readouts the view never draws (OnVmPropertyChanged, 272-281).
    var IGNORED = { GyroLiveRatePitch: 1, GyroLiveRateYaw: 1, GyroLiveRateRoll: 1, AccelLiveX: 1, AccelLiveY: 1, AccelLiveZ: 1 };

    // A still's drawing (ControllerStill.cs 26) and the most room its
    // picture is given (StagePictures.BoxWidth and BoxHeight).
    var DRAW_W = 1056, DRAW_H = 696;
    var BOX_W = 352, BOX_H = 232;

    // ---------------------------------------------------------------
    // Vectors and column-major 4x4 matrices
    // ---------------------------------------------------------------

    function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
    function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
    function scale3(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function len(a) { return Math.sqrt(dot(a, a)); }
    // Vector3D.Normalize leaves a zero vector as it is.
    function norm(a) { var l = len(a); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [a[0], a[1], a[2]]; }

    function identity() { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }

    function mul(a, b) {
        var o = new Array(16);
        for (var c = 0; c < 4; c++)
            for (var r = 0; r < 4; r++)
                o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
        return o;
    }

    function translation(x, y, z) { var m = identity(); m[12] = x; m[13] = y; m[14] = z; return m; }

    function scaling(s) { var m = identity(); m[0] = m[5] = m[10] = s; return m; }

    // A right-handed turn of deg degrees about the X or the Z axis, as
    // WPF's AxisAngleRotation3D turns for a positive angle.
    function turnX(deg) {
        var a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), m = identity();
        m[5] = c; m[6] = s; m[9] = -s; m[10] = c;
        return m;
    }

    function turnZ(deg) {
        var a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), m = identity();
        m[0] = c; m[1] = s; m[4] = -s; m[5] = c;
        return m;
    }

    // RotateTransform3D with a center: to the center, the turn, and back.
    function about(center, turn) {
        return mul(translation(center[0], center[1], center[2]), mul(turn, translation(-center[0], -center[1], -center[2])));
    }

    function apply(m, p) {
        return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
            m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
            m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
            m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]];
    }

    function applyPoint(m, p) {
        var q = apply(m, p);
        return q[3] !== 1 && q[3] !== 0 ? [q[0] / q[3], q[1] / q[3], q[2] / q[3]] : [q[0], q[1], q[2]];
    }

    function applyVector(m, v) {
        return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
            m[2] * v[0] + m[6] * v[1] + m[10] * v[2]];
    }

    function invert(m) {
        var a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7],
            a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
        var b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10,
            b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12,
            b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30,
            b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
        var det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
        if (!det) return null;
        det = 1 / det;
        return [(a11 * b11 - a12 * b10 + a13 * b09) * det, (a02 * b10 - a01 * b11 - a03 * b09) * det,
            (a31 * b05 - a32 * b04 + a33 * b03) * det, (a22 * b04 - a21 * b05 - a23 * b03) * det,
            (a12 * b08 - a10 * b11 - a13 * b07) * det, (a00 * b11 - a02 * b08 + a03 * b07) * det,
            (a32 * b02 - a30 * b05 - a33 * b01) * det, (a20 * b05 - a22 * b02 + a23 * b01) * det,
            (a10 * b10 - a11 * b08 + a13 * b06) * det, (a01 * b08 - a00 * b10 - a03 * b06) * det,
            (a30 * b04 - a31 * b02 + a33 * b00) * det, (a21 * b02 - a20 * b04 - a23 * b00) * det,
            (a11 * b07 - a10 * b09 - a12 * b06) * det, (a00 * b09 - a01 * b07 + a02 * b06) * det,
            (a31 * b01 - a30 * b03 - a32 * b00) * det, (a20 * b03 - a21 * b01 + a22 * b00) * det];
    }

    // The matrix a normal takes: the inverse transpose of the upper 3x3,
    // as WPF's WorldViewAdjTrans transform (HwHLSLShaderFragments.cpp
    // 801), which the shader normalizes.
    function normalMatrix(m) {
        var a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
        var A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
        var D = -(b * i - c * h), E = a * i - c * g, F = -(a * h - b * g);
        var G = b * f - c * e, H = -(a * f - c * d), I = a * e - b * d;
        var det = a * A + b * B + c * C || 1;
        // The inverse transpose is the cofactor matrix over det, here
        // column by column.
        return new Float32Array([A / det, D / det, G / det, B / det, E / det, H / det, C / det, F / det, I / det]);
    }

    function sameMatrix(a, b) {
        return !!a && !!b && a.every(function (v, i) { return v === b[i]; });
    }

    // ---------------------------------------------------------------
    // Support
    // ---------------------------------------------------------------

    var canDraw = null;
    var renderer = "";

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
    // software names itself, and there a Home card keeps its still. A
    // headless check that wants the moving model in software sets
    // window.BoxForceLiveModel to true before the page's scripts run.
    var SOFTWARE = /swiftshader|llvmpipe|softpipe|microsoft basic render/i;

    function drawsIn3D() {
        if (window.BoxForceLiveModel === true) return supported();
        return supported() && !SOFTWARE.test(renderer);
    }

    // ---------------------------------------------------------------
    // The camera (Views/ControllerModelFraming.cs)
    // ---------------------------------------------------------------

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

    // How far the view lifts a model so that its vertical center is the
    // point it turns about (RecenterZ, 127-128), from the model's bounds
    // at rest.
    function recenterZ(bounds) {
        var lo = bounds[0][2], hi = bounds[1][2];
        return !(hi >= lo) ? 0 : -(lo + (hi - lo) / 2);
    }

    // What the view does to a model before it turns it (Placement,
    // 133-134): the recentering in the model's own units, then its scale.
    function placement(bounds, modelScale) {
        return mul(scaling(modelScale), translation(0, 0, recenterZ(bounds)));
    }

    // A model's outline as the camera's direction sees it (Outline,
    // Measure and Visit, 84-164): every point of every mesh, each group's
    // own transform first, then the placement. Null with no points.
    function measure(model, place) {
        var o = { near: [], side: [], highest: [], lowest: [], count: 0 };
        for (var i = 0; i < SLICE_COUNT; i++) {
            o.near.push(Infinity);
            o.side.push(0);
            o.highest.push(-Infinity);
            o.lowest.push(Infinity);
        }
        model.scene.forEach(function (g) {
            var m = g.transform ? mul(place, g.transform.m) : place;
            g.children.forEach(function (geo) {
                var pos = geo.mesh.positions;
                if (!pos) return;
                for (var v = 0; v < pos.length; v += 3) {
                    var p = applyPoint(m, [pos[v], pos[v + 1], pos[v + 2]]);
                    var across = dot(p, CAMERA_RIGHT), up = dot(p, CAMERA_UP), depth = dot(p, LOOK);
                    var k = Math.min(SLICE_COUNT - 1, Math.max(0, Math.floor(depth / SLICE_DEPTH) + SLICE_COUNT / 2));
                    if (depth < o.near[k]) o.near[k] = depth;
                    if (Math.abs(across) > o.side[k]) o.side[k] = Math.abs(across);
                    if (up > o.highest[k]) o.highest[k] = up;
                    if (up < o.lowest[k]) o.lowest[k] = up;
                    o.count++;
                }
            });
        });
        return o.count > 0 ? o : null;
    }

    // Where the camera stands in a view of this size (Fit, 180-223): how
    // far from the model and how far above its center the point it looks
    // at lies. No model or no size gets the classic camera. What the page
    // lays over the view's foot can ask for more room there (foot, in CSS
    // pixels).
    function fit(o, w, h, foot) {
        if (!o || !(w > 0) || !(h > 0)) return { distance: CLASSIC_DISTANCE, lift: 0 };
        var halfWidth = Math.tan(FIELD_OF_VIEW * Math.PI / 360);
        var halfHeight = halfWidth * h / w;
        var top = Math.max(TOP_CLEAR, CLEAR_SHARE * h) / h;
        var bottom = Math.max(BOTTOM_CLEAR, CLEAR_SHARE * h, foot || 0) / h;
        var sideRoom = halfWidth * (1 - 2 * SIDE_SHARE);
        var topRoom = halfHeight * (1 - 2 * top);
        var bottomRoom = halfHeight * (1 - 2 * bottom);
        var over = -Infinity, under = Infinity, sides = 0;
        for (var i = 0; i < SLICE_COUNT; i++) {
            var near = o.near[i];
            if (near === Infinity) continue;
            over = Math.max(over, o.highest[i] - near * topRoom);
            under = Math.min(under, o.lowest[i] + near * bottomRoom);
            sides = Math.max(sides, o.side[i] / sideRoom - near);
        }
        var distance = Math.max(CLASSIC_DISTANCE, sides);
        var room = topRoom + bottomRoom;
        distance = room > 0 ? Math.max(distance, (over - under) / room) : FARTHEST_DISTANCE;
        distance = Math.min(distance, FARTHEST_DISTANCE);
        var lift = ((over - distance * topRoom) + (under + distance * bottomRoom)) / 2;
        return { distance: distance, lift: lift };
    }

    // The camera's position for a distance and a lift (CameraAt, 245-246).
    function cameraAt(distance, lift) {
        return [CAMERA_UP[0] * lift - LOOK[0] * distance, CAMERA_UP[1] * lift - LOOK[1] * distance,
            CAMERA_UP[2] * lift - LOOK[2] * distance];
    }

    // A perspective camera's projection from half the view's width and
    // height as shares of the distance: WPF spans the field of view across
    // the width (HelixToolkit Viewport3DHelper.GetProjectionMatrix).
    function perspective(halfWidth, halfHeight, near, far) {
        var m = new Array(16).fill(0);
        m[0] = 1 / halfWidth;
        m[5] = 1 / halfHeight;
        m[10] = (far + near) / (near - far);
        m[11] = -1;
        m[14] = 2 * far * near / (near - far);
        return m;
    }

    function lookAt(eye, look, up) {
        var z = norm(scale3(look, -1)), x = norm(cross(up, z)), y = cross(z, x);
        return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
            -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
    }

    // ---------------------------------------------------------------
    // The lights
    // ---------------------------------------------------------------

    // HelixToolkit's SunLight with its defaults (SunLight.cs 24-43,
    // 129-139): a light of (byte)(255 * 0.6) gray along Rz(130) Ry(60)
    // (1, 0, 0), and an ambient light of (byte)(255 * 0.4).
    var SUN_DIRECTION = applyVector(turnZ(130), applyVector(rotY(60), [1, 0, 0]));
    var SUN_GRAY = Math.trunc(255 * 0.6), AMBIENT_GRAY = Math.trunc(255 * 0.4);

    function rotY(deg) {
        var a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), m = identity();
        m[0] = c; m[2] = -s; m[8] = s; m[10] = c;
        return m;
    }

    // The page's DirectionalHeadLight at 0.35 (ControllerModelView.xaml 30):
    // (byte)(0.35 * 255) gray (GenericHeadLight.cs 138-141). It takes its
    // direction from the camera the viewport holds when the light joins it
    // (85-97, 148-159), and the XAML adds the lights before it sets the
    // page's camera (29-30 before 43-48), so the light follows
    // HelixViewport3D's own first camera (CameraHelper.cs 484-486) and
    // never moves.
    var HEAD_GRAY = Math.trunc(0.35 * 255);
    var PAGE_HEAD_DIRECTION = (function () {
        var look = [-2, -16, -20], up = [0, 0, 1];
        var x = norm(cross(look, up)), y = norm(look), z = cross(x, y);
        // The light stands at Position (0, 0, 3) in the camera's frame and
        // shines at Position + LookDirection.
        return norm(sub(look, scale3(z, 3)));
    })();

    // The ember rim light (ControllerModelView.xaml 35-39).
    var RIM = [0x5A, 0x32, 0x1C], RIM_DIRECTION = [0, -0.7, 0.7];

    // The page's lights, and a still's and a Home card's, which put the
    // head light along the camera's line of sight (ControllerStill.cs
    // 99-106, LiveStage.cs 63-68) in the same 89 gray (HeadLight, 175) and
    // keep the rim light (RimLight, 178). A light shines along its
    // direction, so the shader takes the way back toward it.
    function lights(head) {
        var c = function (g) { return [g / 255, g / 255, g / 255]; };
        return {
            ambient: c(AMBIENT_GRAY),
            toLight: [norm(scale3(SUN_DIRECTION, -1)), norm(scale3(head, -1)), norm(scale3(RIM_DIRECTION, -1))],
            color: [c(SUN_GRAY), c(HEAD_GRAY), [RIM[0] / 255, RIM[1] / 255, RIM[2] / 255]]
        };
    }

    var PAGE_LIGHTS = lights(PAGE_HEAD_DIRECTION);
    var STILL_LIGHTS = lights(LOOK);

    // ---------------------------------------------------------------
    // The accent
    // ---------------------------------------------------------------

    // A theme color the page's shell carries, as [a, r, g, b] bytes, or
    // null. EmberTheme pins all three accent keys to one color, which the
    // shell names --AccentFillColorDefaultBrush.
    function themeColor(key) {
        if (ACCENT_KEYS.indexOf(key) < 0) return null;
        var v = "";
        try {
            v = getComputedStyle(document.documentElement).getPropertyValue("--AccentFillColorDefaultBrush").trim();
        } catch (e) {
            v = "";
        }
        var m = /^#([0-9a-f]{6})$/i.exec(v);
        if (!m) return null;
        var n = parseInt(m[1], 16);
        return [255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    // The accent a model's highlight is made from (ControllerModelBase.
    // CreateAccentHighlight, 664-683).
    function highlightAccent() { return themeColor("SystemAccentColorPrimary") || EMBER_ACCENT.slice(); }

    // ResolveAccentColor (504-513).
    function resolveAccentColor() { return themeColor("AccentFillColorDefaultBrush") || NO_ACCENT_RESOURCE.slice(); }

    // The materials CreateAccentHighlight made (ControllerModelBase.cs
    // 630-635 and 681), which pack3d.py writes with the accent brush.
    var accentHighlights = new WeakSet();

    // CreateAccentHighlight (664-683): a material of its own, a solid brush
    // in the pinned accent.
    function createAccentHighlight() {
        var m = diffuse(solidBrush(highlightAccent()));
        accentHighlights.add(m);
        return m;
    }

    // RetintAccentHighlights (637-659): every highlight entry made from the
    // accent gets one new material in the accent in force, and a part lit
    // at that moment takes it too, so the view still knows it as its own.
    // An entry holding a material the model made itself stays.
    function retintAccentHighlights(m) {
        if (!m) return;
        var fresh = null;
        Array.from(m.highlights.keys()).forEach(function (group) {
            var old = m.highlights.get(group);
            if (!old || !accentHighlights.has(old)) return;
            fresh = fresh || createAccentHighlight();
            m.highlights.set(group, fresh);
            group.children.forEach(function (geo) {
                if (geo.material === old) geo.material = fresh;
                if (geo.back === old) geo.back = fresh;
            });
        });
    }

    // ---------------------------------------------------------------
    // Bundles
    // ---------------------------------------------------------------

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

    // appearances.json (pack3d.py): for each family whose model class lists
    // its colorways (Appearances, ControllerModelBase.cs 739-746), their ids
    // and names in the class's order and the bundle each is packed under.
    // Appearances is a static of the model classes, so the view takes the
    // list before its first model. A request that fails leaves none in
    // hand: each family draws its one bundle, and the next call asks again.
    var looks = null;      // a promise of the list, null again after a failure
    var lookList = null;   // the list, once an answer or a failure came

    function shellBases() { return window.BoxShellPaint ? window.BoxShellPaint.bases() : Promise.resolve({}); }

    function appearanceList() {
        if (!looks) {
            looks = fetch("/models/appearances.json", { credentials: "same-origin", cache: "no-cache" }).then(function (r) {
                if (!r.ok) throw new Error("the colorway list answered " + r.status);
                return r.json();
            }).then(function (v) {
                // The families' files for their shells come with it.
                return shellBases().then(function () {
                    lookList = v && typeof v === "object" && !Array.isArray(v) ? v : {};
                    return lookList;
                });
            }).catch(function () {
                looks = null;
                lookList = {};
                return lookList;
            });
        }
        return looks;
    }

    // The colorways of a family as the box lists them, which are the lines of
    // PadForge's own picker in its order (root.Shells, PageRoot.Shells.cs,
    // and ColorwayChoices.cs 109-123), or null before the box's first list.
    function choicesOf(family) {
        var m = window.padforge && window.padforge.model, root = m && m.root ? m.root() : null;
        var families = root && root.Shells && Array.isArray(root.Shells.Families) ? root.Shells.Families : [];
        for (var i = 0; i < families.length; i++) {
            var f = families[i];
            if (f && lowerOf(f.Family) === lowerOf(family)) return Array.isArray(f.Choices) && f.Choices.length ? f.Choices.filter(Boolean) : null;
        }
        return null;
    }

    // The key of a family's model in a look, or null for a family that
    // takes no shell. The look is kept under its key, since a key is all
    // that the views and the cards hand around.
    var dressed = {};      // key to { entry, look }

    function lookKey(family, look) {
        var paint = window.BoxShellPaint, entry = paint ? paint.base(family) : null;
        if (!entry || !look || !look.Key) return null;
        var key = entry.base + "|" + look.Key;
        dressed[key] = { entry: entry, look: look };
        return key;
    }

    function shellOf(key) { return key == null ? null : dressed[key] || null; }

    // The bundle a key names.
    function bundleOf(key) {
        if (key == null) return key;
        var bar = key.indexOf("|");
        return bar < 0 ? key : key.slice(0, bar);
    }

    // Everything a family's model can wear, in the order PadForge shows it:
    // its colors, its special editions and the user's own files. Each is
    // { id, name, kind, group, note, tip, key, isFile, own, fault, item }: the
    // id a pad's store holds, the kind and the words of the heading it stands
    // under, the line under its name or null, its story or null, the key it
    // is drawn under or null when it cannot be, whether it is a file of the
    // user's, whether it is the look the controller has without a choice, the
    // words for what is wrong with it or null, and the box's own object for a
    // shell. Before the box's first list a family has the colorways its class
    // lists, the controller's own look first.
    function appearancesOf(family) {
        var own = lookList && lookList[family], keys = Object.create(null), out = [];
        var ids = own && Array.isArray(own.ids) ? own.ids : [];
        ids.forEach(function (id, i) { keys[id] = Array.isArray(own.keys) ? own.keys[i] : null; });
        var choices = choicesOf(family);
        if (!choices) {
            ids.forEach(function (id, i) {
                out.push({
                    id: id, name: Array.isArray(own.names) && own.names[i] != null ? String(own.names[i]) : "", kind: "Colors",
                    group: null, note: null, tip: null, key: keys[id], isFile: false, own: i === 0, fault: null, item: null
                });
            });
            return out;
        }
        var shells = !!(window.BoxShellPaint && window.BoxShellPaint.base(family));
        choices.forEach(function (c) {
            var id = c.Id == null ? "" : String(c.Id), file = c.IsFile === true, painted = file || !!c.Look;
            // A box without the family's files for shells draws none.
            if (painted && !shells) return;
            out.push({
                id: id, name: c.Name == null ? "" : String(c.Name), kind: c.Kind, group: c.Group || null, note: c.Note || null, tip: c.Tip || null,
                key: painted ? lookKey(family, c.Look) : id in keys ? keys[id] : bundleKey(family),
                isFile: file, own: c.IsOwn === true, fault: file && c.Note ? String(c.Note) : null, item: painted ? c : null
            });
        });
        return out;
    }

    // ResolveAppearance (ControllerModelView.xaml.cs 303-309) and FinishFor
    // (ControllerStill.cs 31-36) over a family's list: the colorway or shell
    // a store names when the list has it, or the controller's own look (Picked,
    // ColorwayChoices.cs), with the list and the key each is drawn under. Null
    // for a family with no list, or before the list has come.
    function appearanceOf(family, appearances) {
        var list = appearancesOf(family);
        if (!list.length) return null;
        var chosen = modelAppearanceIn(appearances, family), at = Math.max(0, list.findIndex(function (a) { return a.own; }));
        // A file's id is found in any case (ColorwayChoices.cs 215-218).
        if (chosen) list.forEach(function (a, i) { if (a.id === chosen || a.isFile && lowerOf(a.id) === lowerOf(chosen)) at = i; });
        return {
            family: family, list: list, at: at,
            ids: list.map(function (a) { return a.id; }),
            names: list.map(function (a) { return a.name; }),
            keys: list.map(function (a) { return a.key; })
        };
    }

    // The bundle a family's model is drawn from in the colorway a store
    // names, as a Home card's still takes it (StagePictures.StillFor,
    // StagePictures.cs 141-146), or null until the list has come
    // (colorways()). A family with no list draws its one bundle.
    function colorwayKey(name3D, appearances) {
        if (lookList === null) return null;
        var look = appearanceOf(name3D, appearances);
        return look && look.keys[look.at] ? look.keys[look.at] : bundleKey(name3D);
    }

    function bundle(key) {
        key = bundleOf(key);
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
        if (out[0] !== 0x78) throw new Error("the model file did not unscramble");
        return out.subarray(0, n);
    }

    function inflate(bytes) {
        var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
        return new Response(stream).arrayBuffer();
    }

    // "BXM1", the header's length, the header as JSON, and the body, which
    // the header's offsets count from. This file reads the second form.
    function parse(buf) {
        var dv = new DataView(buf);
        if (buf.byteLength < 8 || dv.getUint32(0, false) !== 0x42584D31) throw new Error("the model bundle has the wrong mark");
        var len = dv.getUint32(4, true);
        var head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len)));
        if (head.v !== 2) throw new Error("the model bundle is of form " + head.v + ", and this page reads form 2");
        var body = 8 + len;
        // The meshes' arrays, read in place, shared by every view of the model.
        var meshes = head.meshes.map(function (m) {
            var out = { vertices: m.vertices, indices: m.indices, min: m.min || null, max: m.max || null };
            if (m.indices) {
                out.positions = new Float32Array(buf, body + m.position, 3 * m.vertices);
                out.normals = new Float32Array(buf, body + m.normal, 3 * m.vertices);
                out.uvs = m.uv != null ? new Float32Array(buf, body + m.uv, 2 * m.vertices) : null;
                out.index = new Uint32Array(buf, body + m.index, m.indices);
                out.sides = m.sides != null ? new Uint8Array(buf, body + m.sides, m.indices / 3) : null;
                if (m.pieces) {
                    out.piece = new Uint32Array(buf, body + m.piece, 9 * m.pieces);
                    out.added = { positions: new Float32Array(buf, body + m.addedPosition, 3 * m.added), normals: new Float32Array(buf, body + m.addedNormal, 3 * m.added) };
                }
            }
            return out;
        });
        // Whether each texture carries transparency once decoded, as
        // ControllerModelPickBox.IsSeeThrough asks (107-128). WPF's
        // BitmapImage gives Bgra32 for a PNG of color type 4 or 6, and for
        // one of color type 2 with a tRNS chunk. A JPEG, any other type 2,
        // a gray PNG and a palette PNG come out as Bgr32, Gray8 or an
        // indexed format, none of which carries transparency there.
        var alpha = head.textures.map(function (t) {
            if (t.type !== "image/png" || t.size < 33) return false;
            var bytes = new Uint8Array(buf, body + t.at, t.size);
            var kind = bytes[25];
            if (kind !== 2) return kind === 4 || kind === 6;
            // A tRNS chunk comes before the pixels.
            var at = 8, name = "";
            while (at + 8 <= bytes.length && name !== "tRNS" && name !== "IDAT" && name !== "IEND") {
                name = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]);
                at += 12 + (((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0);
            }
            return name === "tRNS";
        });
        return { head: head, buf: buf, body: body, meshes: meshes, alpha: alpha };
    }

    // ---------------------------------------------------------------
    // Materials (WPF's DiffuseMaterial, SpecularMaterial, MaterialGroup)
    // ---------------------------------------------------------------

    // A brush is { kind: "solid", color: [a, r, g, b], opacity } or
    // { kind: "image", texture, alpha, opacity }, and a white twin of an
    // image brush is { kind: "mask", texture, opacity } (ModelGlow.cs
    // 136-157: every pixel white, its alpha kept, the brush's settings
    // cloned). A diffuse material's color and ambient color are WPF's
    // defaults, white, until a glow sets them.
    function solidBrush(color, opacity) { return { kind: "solid", color: color, opacity: opacity == null ? 1 : opacity }; }

    function diffuse(brush) {
        return { kind: "diffuse", brush: brush, color: [255, 255, 255, 255], ambient: [255, 255, 255, 255] };
    }

    function isImage(material) {
        return !!material && material.kind === "diffuse" && !!material.brush && material.brush.kind === "image";
    }

    // The leaves a material draws, in order: a MaterialGroup draws each of
    // its children as its own pass.
    function layersOf(material, out) {
        if (!material) return out;
        if (material.kind === "group") material.children.forEach(function (c) { layersOf(c, out); });
        else out.push(material);
        return out;
    }

    // ---------------------------------------------------------------
    // A model, as ControllerModelBase keeps it
    // ---------------------------------------------------------------

    // Builds a view's own model from a bundle: its groups and geometries,
    // its materials, and its maps. extraControls wires the extra controls
    // as buttons (ControllerModelBase.RegisterExtraButton, 603-607).
    function buildModel(b, extraControls) {
        var head = b.head;
        var accent = highlightAccent();
        // Every group has materials of its own, and so has every sign on
        // one, so that a shell can change one without another.
        var materials = head.groups.map(function () { return []; });
        function brushOf(e) {
            var o = e.opacity == null ? 1 : e.opacity;
            if (e.image != null) return { kind: "image", texture: e.image, alpha: b.alpha[e.image], opacity: o };
            if (e.solid) return solidBrush(e.solid.slice(), o);
            if (e.accent) return solidBrush(accent.slice(), o);
            if (e.theme) return solidBrush(themeColor(e.theme) || e.fallback.slice(), o);
            throw new Error("the model names a brush this page does not draw");
        }
        function material(i, kept) {
            if (i == null) return null;
            if (kept[i]) return kept[i];
            var e = head.materials[i];
            var m;
            if (e.type === "diffuse") {
                m = diffuse(brushOf(e.brush));
                if (e.brush && e.brush.accent) accentHighlights.add(m);
            } else if (e.type === "specular") {
                m = { kind: "specular", brush: brushOf(e.brush), power: e.power, color: [255, 255, 255, 255] };
            } else if (e.type === "group") {
                m = { kind: "group", children: [] };
                m.children = e.children.map(function (c) { return material(c, kept); });
            } else {
                throw new Error("the model names a material this page does not draw");
            }
            kept[i] = m;
            return m;
        }
        var riders = new Set(), covering = new Set();
        var groups = head.groups.map(function (g, gi) {
            var group = { name: g.name, index: gi, transform: null, children: [] };
            if (g.of == null) group.children = g.children.map(function (c, ci) {
                var kept = c.rider ? [] : materials[gi];
                var geo = { mesh: b.meshes[c.mesh], material: material(c.material, kept), back: material(c.back, kept), group: group };
                geo.rest = [geo.material, geo.back];
                if (c.rider) riders.add(geo);
                if (c.covering) covering.add(geo);
                return geo;
            });
            return group;
        });
        // A bumper that the scene draws a second time, before the triggers,
        // is the same geometry both times, so what lights it lights both.
        head.groups.forEach(function (g, gi) {
            if (g.of != null) groups[gi].children = g.children.map(function (ci) { return groups[g.of].children[ci]; });
        });
        function group(i) { return i == null ? null : groups[i]; }
        var buttonMap = new Map(head.buttonMap.map(function (e) { return [e[0], e[1].map(group)]; }));
        var clickMap = head.clickMap.map(function (e) { return [group(e[0]), e[1]]; });
        if (!extraControls) {
            // An unwired build leaves the extras out of the button and
            // click maps (pack3d.py without_extras).
            head.extra.wired.forEach(function (w) {
                var name = w[0], g = group(w[1]);
                var groupsOf = buttonMap.get(name);
                if (groupsOf) {
                    var k = groupsOf.indexOf(g);
                    if (k >= 0) groupsOf.splice(k, 1);
                    if (!groupsOf.length) buttonMap.delete(name);
                }
                clickMap = clickMap.filter(function (e) { return !(e[0] === g && e[1] === name); });
            });
        }
        var parts = {};
        Object.keys(head.parts).forEach(function (k) { parts[k] = group(head.parts[k]); });
        var surface = function (s) {
            return s ? { center: s.center, normal: s.normal, u: s.axisU, v: s.axisV, extentU: s.extentU, extentV: s.extentV, radius: s.radius } : null;
        };
        return {
            key: head.key, family: head.family, name: head.model, modelScale: head.modelScale, bounds: head.bounds,
            scene: head.scene.map(group), groups: groups,
            defaults: new Map(head.defaults.map(function (e) { return [group(e[0]), material(e[1], materials[e[0]])]; })),
            highlights: new Map(head.highlights.map(function (e) { return [group(e[0]), material(e[1], materials[e[0]])]; })),
            buttonMap: buttonMap, clickMap: clickMap,
            clickTarget: function (g) {
                for (var i = 0; i < clickMap.length; i++) if (clickMap[i][0] === g) return clickMap[i][1];
                return null;
            },
            quadrantMap: head.quadrantMap.map(function (e) { return [group(e[0]), e[1]]; }),
            parts: parts, riders: riders, covering: covering,
            rotation: head.rotation,
            insets: head.touch.insets, surfaces: [surface(head.touch.surfaces[0]), surface(head.touch.surfaces[1])],
            textures: head.textures, bundle: b
        };
    }

    // ---------------------------------------------------------------
    // A shell's part of a model that is no picture (ShellLook.cs, and
    // ControllerModelBase.PaintParts)
    // ---------------------------------------------------------------

    var GLOSS_SHARE = 0.6, GLOSS_POWER = 40;

    // Makes a material another one in place. A part, its defaults and its
    // glow all know a material by the object itself.
    function become(m, other) {
        Object.keys(m).forEach(function (k) { delete m[k]; });
        Object.assign(m, other);
    }

    // ShellLook.Shine: a shell's gloss over a material.
    function shine(m, gloss) {
        if (!(gloss > 0)) return m;
        return {
            kind: "group", children: [m, {
                kind: "specular", brush: solidBrush([255, 255, 255, 255], gloss * GLOSS_SHARE), power: GLOSS_POWER,
                color: [255, 255, 255, 255]
            }]
        };
    }

    // ControllerModelBase.Recolored: a material in another color. It stays
    // as clear as it was, and a highlight over it stays.
    function recolored(m, rgb) {
        function plain(l) { return diffuse(solidBrush([l.brush.kind === "solid" ? l.brush.color[0] : 255].concat(rgb))); }
        if (m.kind !== "group") return plain(m);
        return { kind: "group", children: m.children.map(function (l) { return l.kind === "diffuse" ? plain(l) : l; }) };
    }

    // Everything a part wears at rest: its two sides and, for one that is
    // no sign on another part, the default of its group.
    function restOf(model, geo) {
        var out = geo.rest.slice();
        if (!model.riders.has(geo)) out.push(model.defaults.get(geo.group) || null);
        return out.filter(function (m, i) { return !!m && out.indexOf(m) === i; });
    }

    // LayHalves: a body with the coordinates of a picture of its two
    // halves. A triangle of the front lies in the left half, by its place in
    // the box, and one of the back in the right half, from right to left. A
    // corner that both use is there twice. The bundle says which half each
    // triangle belongs to. One that the line between the halves crosses
    // comes in three pieces, whose corners count on behind the mesh's own.
    function layHalves(mesh, box, width) {
        var I = mesh.index, whole = mesh.vertices, inside = 0.5 / width, cut = 0;
        var pos = [], nrm = [], uv = [], index = [], many = whole + (mesh.piece ? mesh.added.positions.length / 3 : 0);
        var at = [new Int32Array(many).fill(-1), new Int32Array(many).fill(-1)];
        function between(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
        function corner(v, side) {
            if (at[side][v] < 0) {
                var from = v < whole ? mesh : mesh.added, k = 3 * (v < whole ? v : v - whole), P = from.positions, N = from.normals;
                at[side][v] = pos.length / 3;
                pos.push(P[k], P[k + 1], P[k + 2]);
                nrm.push(N[k], N[k + 1], N[k + 2]);
                var across = between((P[k] - box[0]) / (box[1] - box[0]), 0, 1) / 2;
                uv.push(side ? between(1 - across, 0.5 + inside, 1 - inside) : between(across, inside, 0.5 - inside),
                    between((box[3] - P[k + 2]) / (box[3] - box[2]), 0, 1));
            }
            index.push(at[side][v]);
        }
        for (var t = 0; 3 * t < I.length; t++) {
            var side = mesh.sides[t], k;
            if (side < 2) {
                for (k = 0; k < 3; k++) corner(I[3 * t + k], side);
                continue;
            }
            // The first piece has the corner that is alone in its half.
            for (k = 0; k < 9; k++) corner(mesh.piece[9 * cut + k], k < 3 ? side - 2 : 3 - side);
            cut++;
        }
        return {
            vertices: pos.length / 3, indices: index.length, positions: new Float32Array(pos), normals: new Float32Array(nrm),
            uvs: new Float32Array(uv), index: new Uint32Array(index), min: mesh.min, max: mesh.max
        };
    }

    // ShellComposer.ComposeInside: the look whose halves are what the body
    // shows from inside. Through a gap in the back one looks at the inside of
    // the front, which has the color of what is around the gap.
    function insideOut(look) {
        var paint = window.BoxShellPaint, other = {};
        other[paint.SHELL] = paint.BACK;
        other[paint.BACK] = paint.SHELL;
        return {
            Colors: (Array.isArray(look.Colors) ? look.Colors : []).filter(function (c) { return other[c[0]]; })
                .map(function (c) { return [other[c[0]], c[1]]; })
        };
    }

    // AddLinings: the sheet close behind a touchpad, its own ground that
    // looks to the back, or all of it for one that is no more than a sheet.
    function sheetBehind(mesh) {
        var P = mesh.positions, I = mesh.index, CLEAR = 0.35, BEHIND = 0.3;
        function looking(way) {
            var found = [];
            for (var t = 0; t + 2 < I.length; t += 3) {
                var a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2];
                var look = cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]);
                if (way * look[1] > CLEAR * Math.sqrt(dot(look, look))) found.push(I[t], I[t + 1], I[t + 2]);
            }
            return found;
        }
        var rear = looking(1), places = new Float32Array(P);
        if (!rear.length) rear = looking(-1);
        for (var v = 1; v < places.length; v += 3) places[v] += BEHIND;
        function moved(p) { return p && [p[0], p[1] + BEHIND, p[2]]; }
        return {
            vertices: mesh.vertices, indices: rear.length, positions: places, normals: mesh.normals, uvs: null,
            index: new Uint32Array(rear), min: moved(mesh.min), max: moved(mesh.max)
        };
    }

    // Takes off what putOn put on a model.
    function takeOff(model) {
        (model.plain || []).forEach(function (p) { become(p[0], p[1]); });
        model.plain = [];
        (model.halved || []).forEach(function (geo) { geo.mesh = geo.whole; });
        model.halved = [];
        (model.lined || []).forEach(function (l) {
            l.geo.back = l.back;
            l.geo.rest = l.rest;
        });
        model.lined = [];
        if (model.linings) model.scene.splice(model.scene.indexOf(model.linings), 1);
        model.linings = null;
    }

    // The geometry a row of shells.json names, or undefined.
    function named(model, row) {
        return model.groups[row[0]] && model.groups[row[0]].children[row[1]];
    }

    // A look's colors by the parts' numbers, as [r, g, b] bytes.
    function givenBy(look) {
        var out = {};
        (Array.isArray(look.Colors) ? look.Colors : []).forEach(function (pair) {
            var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(pair[1]);
            if (m) out[pair[0]] = [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
        });
        return out;
    }

    // The parts of a family without an atlas that take a picture of their
    // two halves (PaintParts), each as { geo, part (its number), own (the
    // color the halves have where the shell gives none) }: the body, and
    // every part that a side picture names. A field of the body in a color
    // of its own keeps it until the shell says what lies there.
    function halvedBy(model, entry, look) {
        var paint = window.BoxShellPaint, given = givenBy(look), out = [];
        function add(row, part) {
            var geo = named(model, row), own = geo && ownColor(geo);
            if (own) out.push({ geo: geo, part: part, own: own });
        }
        entry.body.forEach(function (row) {
            if (!row[2] || given[paint.SHELL] || paint.liesOn(look, paint.SHELL)) add(row, paint.SHELL);
        });
        (entry.parts || []).forEach(function (row) { if (row[3] && paint.liesOn(look, row[2])) add(row, row[2]); });
        out.forEach(function (h) { h.own = h.part === paint.SHELL ? out[0].own : h.own; });
        return out;
    }

    // The color a part has by itself, or null for one that wears a picture.
    function ownColor(geo) {
        var own = layersOf(geo.rest[0], []).find(function (l) { return l.kind === "diffuse"; });
        return own && own.brush.kind === "solid" ? own.brush.color : null;
    }

    // Puts on a model what a shell gives it beside its pictures: the gloss
    // over what wears the body's picture (image, its place among the
    // model's, or null for a family without an atlas), the pictures of two
    // halves (halvedBy, each with its texture's place and, for the body, that
    // of its inside), the sheets behind the touchpads, and the color of each
    // other part that has one of its own.
    function putOn(model, shell, image, halved) {
        var entry = shell.entry, look = shell.look, gloss = +look.Gloss || 0, colors = givenBy(look), paint = window.BoxShellPaint;
        model.plain = [];
        model.halved = [];
        model.lined = [];
        // Through the gaps of the back one looks at the rear of the
        // touchpads, which stays as dark as it was.
        if (image == null && (colors[paint.TOUCHPAD] || paint.liesOn(look, paint.TOUCHPAD))) {
            var sheets = { name: "linings", index: -1, transform: null, children: [] };
            (entry.parts || []).forEach(function (p) {
                var geo = named(model, p);
                if (p[2] !== paint.TOUCHPAD || !geo || model.riders.has(geo)) return;
                if (!geo.sheet) geo.sheet = sheetBehind(geo.whole || geo.mesh);
                var own = Object.assign({}, model.defaults.get(geo.group) || geo.rest[0]);
                sheets.children.push({ mesh: geo.sheet, material: own, back: own, rest: [own, own], group: sheets });
            });
            if (sheets.children.length) model.scene.push(model.linings = sheets);
        }
        function change(m, other) {
            if (!m || model.plain.some(function (p) { return p[0] === m; })) return;
            model.plain.push([m, Object.assign({}, m)]);
            become(m, other(model.plain[model.plain.length - 1][1]));
        }
        // A part with a gloss of its own over the picture, the front cover of
        // the DualSense Edge, keeps that one alone: it is the stronger one
        // under every shell (ControllerModelDualSenseEdge.cs 43-47).
        if (image != null && gloss > 0) model.groups.forEach(function (g) {
            g.children.forEach(function (geo) {
                restOf(model, geo).forEach(function (m) {
                    var layers = layersOf(m, []);
                    if (layers.some(function (l) { return l.kind === "specular"; })) return;
                    layers.forEach(function (l) {
                        if (isImage(l) && l.brush.texture === image) change(l, function (was) { return shine(was, gloss); });
                    });
                });
            });
        });
        function wearing(texture) { return diffuse({ kind: "image", texture: texture, alpha: false, opacity: 1 }); }
        function lay(geo, texture, inside) {
            if (!geo.whole) geo.whole = geo.mesh;
            if (!geo.laid) geo.laid = layHalves(geo.whole, entry.box, paint.halvesWidth);
            geo.mesh = geo.laid;
            model.halved.push(geo);
            restOf(model, geo).forEach(function (m) {
                change(m, function () { return shine(wearing(texture), gloss); });
            });
            if (inside == null) return;
            model.lined.push({ geo: geo, back: geo.back, rest: geo.rest });
            geo.back = wearing(inside);
            geo.rest = [geo.rest[0], geo.back];
        }
        halved.forEach(function (h) { lay(h.geo, h.texture, h.inside); });
        // A sign that wears a picture has the shell's already, a part that
        // shines by itself gets no second highlight, and a sign beside an
        // atlas shines as little as one in it.
        (Array.isArray(entry.parts) ? entry.parts : []).forEach(function (p) {
            var c = colors[p[2]], geo = named(model, p);
            if (!c || !geo || model.halved.indexOf(geo) >= 0) return;
            var sign = model.riders.has(geo);
            restOf(model, geo).forEach(function (m) {
                if (sign && (m.kind !== "diffuse" || m.brush.kind !== "solid")) return;
                change(m, function (was) {
                    var made = recolored(was, c);
                    return sign || image != null || was.kind !== "diffuse" ? made : shine(made, gloss);
                });
            });
        });
    }

    // The point at normalized (u, v) on a touch face, lifted off it along
    // its normal, held inside a round pad's circle (TouchSurface.At,
    // ControllerModelBase.cs 156-173).
    function surfaceAt(s, u, v, lift) {
        var du = (u - 0.5) * s.extentU;
        var dv = (0.5 - v) * s.extentV;
        if (s.radius > 0) {
            var away = Math.sqrt(du * du + dv * dv);
            if (away > s.radius && away > 1e-9) {
                var k = s.radius / away;
                du *= k;
                dv *= k;
            }
        }
        return add(add(add(s.center, scale3(s.u, du)), scale3(s.v, dv)), scale3(s.normal, lift));
    }

    // Model3DGroup.Bounds: the box of a group's meshes under its own
    // transform, the eight corners of each mesh's box taken through it.
    function groupBounds(g) {
        var lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        g.children.forEach(function (geo) {
            var m = geo.mesh;
            if (!m.min) return;
            for (var c = 0; c < 8; c++) {
                var p = [c & 1 ? m.max[0] : m.min[0], c & 2 ? m.max[1] : m.min[1], c & 4 ? m.max[2] : m.min[2]];
                if (g.transform) p = applyPoint(g.transform.m, p);
                for (var i = 0; i < 3; i++) {
                    if (p[i] < lo[i]) lo[i] = p[i];
                    if (p[i] > hi[i]) hi[i] = p[i];
                }
            }
        });
        return lo[0] <= hi[0] ? { lo: lo, hi: hi } : null;
    }

    // MeshCentroid (1567-1571): the middle of a group's bounds.
    function meshCentroid(g) {
        var b = groupBounds(g);
        if (!b) return [NaN, NaN, NaN];
        return [b.lo[0] + (b.hi[0] - b.lo[0]) / 2, b.lo[1] + (b.hi[1] - b.lo[1]) / 2, b.lo[2] + (b.hi[2] - b.lo[2]) / 2];
    }

    // ---------------------------------------------------------------
    // Meshes made in code (HelixToolkit's MeshBuilder, and WPF's normals)
    // ---------------------------------------------------------------

    function builtMesh(positions, normals, indices) {
        var lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (var i = 0; i < positions.length; i += 3)
            for (var k = 0; k < 3; k++) {
                lo[k] = Math.min(lo[k], positions[i + k]);
                hi[k] = Math.max(hi[k], positions[i + k]);
            }
        return {
            vertices: positions.length / 3, indices: indices.length, positions: new Float32Array(positions),
            normals: new Float32Array(normals || wpfNormals(positions, indices)), uvs: null,
            index: new Uint32Array(indices), min: positions.length ? lo : null, max: positions.length ? hi : null
        };
    }

    // The normals WPF makes for a mesh that has none (CMILMesh3D::
    // CalculateNormals, WpfGfx/core/api/api_mesh3d.cpp 189-263): each
    // face's unit normal, cross(V0 - V1, V0 - V2), summed at its corners
    // and made unit length.
    function wpfNormals(positions, indices) {
        var acc = new Float64Array(positions.length);
        for (var t = 0; t + 2 < indices.length; t += 3) {
            var a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
            var p = [positions[a], positions[a + 1], positions[a + 2]];
            var n = cross(sub(p, [positions[b], positions[b + 1], positions[b + 2]]), sub(p, [positions[c], positions[c + 1], positions[c + 2]]));
            var l = len(n);
            if (!l) continue;
            [a, b, c].forEach(function (v) {
                acc[v] += n[0] / l;
                acc[v + 1] += n[1] / l;
                acc[v + 2] += n[2] / l;
            });
        }
        var out = new Array(positions.length);
        for (var i = 0; i < positions.length; i += 3) {
            var m = Math.sqrt(acc[i] * acc[i] + acc[i + 1] * acc[i + 1] + acc[i + 2] * acc[i + 2]);
            out[i] = m ? acc[i] / m : 0;
            out[i + 1] = m ? acc[i + 1] / m : 0;
            out[i + 2] = m ? acc[i + 2] / m : 0;
        }
        return out;
    }

    // MeshBuilder.AddSphere (MeshBuilder.cs 2946-2949) through
    // AddEllipsoid (1371-1410) and AddRectangularMeshTriangleIndices with
    // isSpherical (2685-2707): rows of phi from the top, columns of theta
    // from the X axis, normals along the radius.
    function sphereMesh(center, radius, thetaDiv, phiDiv) {
        var pos = [], nrm = [], idx = [];
        var dt = 2 * Math.PI / thetaDiv, dp = Math.PI / phiDiv;
        for (var pi = 0; pi <= phiDiv; pi++) {
            var phi = pi * dp;
            for (var ti = 0; ti <= thetaDiv; ti++) {
                var theta = ti * dt;
                var x = Math.cos(theta) * Math.sin(phi), y = Math.sin(theta) * Math.sin(phi), z = Math.cos(phi);
                pos.push(center[0] + radius * x, center[1] + radius * y, center[2] + radius * z);
                nrm.push(x, y, z);
            }
        }
        var rows = phiDiv + 1, columns = thetaDiv + 1;
        for (var i = 0; i < rows - 1; i++)
            for (var j = 0; j < columns - 1; j++) {
                var ij = i * columns + j;
                if (i > 0) idx.push(ij, ij + 1 + columns, ij + 1);
                if (i < rows - 2) idx.push(ij + 1 + columns, ij, ij + columns);
            }
        return builtMesh(pos, nrm, idx);
    }

    // A mesh being built: AddCubeFace (1071-1109), AddBox (895-980),
    // AddTriangle (3328-3385) and AddQuad (2232-2320).
    function meshBuilder() {
        var pos = [], nrm = [], idx = [];
        function vertex(p, n) { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); }
        function cubeFace(center, normal, up, dist, width, height) {
            var right = cross(normal, up);
            var n = scale3(normal, dist / 2);
            var u = scale3(up, height / 2);
            var r = scale3(right, width / 2);
            var i0 = pos.length / 3;
            vertex(sub(sub(add(center, n), u), r), normal);
            vertex(add(sub(add(center, n), u), r), normal);
            vertex(add(add(add(center, n), u), r), normal);
            vertex(sub(add(add(center, n), u), r), normal);
            idx.push(i0 + 2, i0 + 1, i0, i0, i0 + 3, i0 + 2);
        }
        return {
            box: function (center, xl, yl, zl) {
                var x = [1, 0, 0], y = [0, 1, 0], z = cross(x, y);
                cubeFace(center, x, z, xl, yl, zl);
                cubeFace(center, scale3(x, -1), z, xl, yl, zl);
                cubeFace(center, scale3(y, -1), z, yl, xl, zl);
                cubeFace(center, y, z, yl, xl, zl);
                cubeFace(center, z, y, zl, xl, yl);
                cubeFace(center, scale3(z, -1), y, zl, xl, yl);
            },
            triangle: function (p0, p1, p2) {
                var w = norm(cross(sub(p1, p0), sub(p2, p0)));
                var i0 = pos.length / 3;
                vertex(p0, w); vertex(p1, w); vertex(p2, w);
                idx.push(i0, i0 + 1, i0 + 2);
            },
            quad: function (p0, p1, p2, p3) {
                var w = norm(cross(sub(p1, p0), sub(p3, p0)));
                var i0 = pos.length / 3;
                vertex(p0, w); vertex(p1, w); vertex(p2, w); vertex(p3, w);
                idx.push(i0, i0 + 1, i0 + 2, i0 + 2, i0 + 3, i0);
            },
            mesh: function () { return builtMesh(pos, nrm, idx); }
        };
    }

    // ---------------------------------------------------------------
    // The glow (Models3D/ModelGlow.cs)
    // ---------------------------------------------------------------

    // Each kept per geometry, as the class keeps them per GeometryModel3D
    // (37-38, 46-47, 52-53, 167-168), and the white twins per brush
    // (133-134).
    var highlightMaterials = new WeakMap();
    var texturedHighlightGroups = new WeakMap();
    var riderDefaults = new WeakMap();
    var riderTints = new WeakMap();
    var whiteMaskBrushes = new WeakMap();

    // A float32 product cut to a byte, as C#'s (byte)(float) cast does for
    // the values these take, 0 to 255.
    function toByte(v) { return Math.trunc(f32(v)); }

    // A color part of the way from one to another, each channel worked in
    // float32 as C# works start * (1 - factor) + end * factor (109-112),
    // and cut to a byte.
    function blendByte(start, end, factor) {
        var rest = f32(1 - factor);
        return toByte(f32(f32(start * rest) + f32(end * factor)));
    }

    // BrushColor (120-125): a solid brush's color, and the accent for any
    // other.
    function brushColor(brush) {
        return brush && brush.kind === "solid" ? brush.color : EMBER_ACCENT;
    }

    function whiteMaskBrush(rb) {
        var mask = whiteMaskBrushes.get(rb);
        if (!mask) {
            mask = { kind: "mask", texture: rb.texture, opacity: rb.opacity };
            whiteMaskBrushes.set(rb, mask);
        }
        return mask;
    }

    // GradientHighlight (55-118).
    function gradientHighlight(owner, defaultMaterial, highlightMaterial, factor, riderDecal) {
        factor = Math.min(1, Math.max(0, f32(factor)));
        if (isImage(defaultMaterial) || (defaultMaterial && defaultMaterial.kind === "group")) {
            var grp = texturedHighlightGroups.get(owner);
            if (!grp) {
                grp = {
                    kind: "group", children: [defaultMaterial,
                        riderDecal && isImage(defaultMaterial)
                            ? diffuse(whiteMaskBrush(defaultMaterial.brush))
                            : diffuse(solidBrush([0, 0, 0, 0]))]
                };
                texturedHighlightGroups.set(owner, grp);
            }
            if (grp.children[0] !== defaultMaterial) grp.children[0] = defaultMaterial;
            var accent = brushColor(highlightMaterial && highlightMaterial.kind === "diffuse" ? highlightMaterial.brush : null);
            var overlay = grp.children[1];
            var tint = [toByte(factor * 255), accent[1], accent[2], accent[3]];
            if (overlay.brush.kind === "solid") {
                overlay.brush.color = tint;
            } else {
                overlay.color = tint;
                overlay.ambient = tint.slice();
            }
            return grp;
        }
        var start = brushColor(defaultMaterial && defaultMaterial.kind === "diffuse" ? defaultMaterial.brush : null);
        var end = brushColor(highlightMaterial && highlightMaterial.kind === "diffuse" ? highlightMaterial.brush : null);
        var color = [0, 1, 2, 3].map(function (k) { return blendByte(start[k], end[k], factor); });
        var mat = highlightMaterials.get(owner);
        if (!mat) {
            mat = diffuse(solidBrush([0, 0, 0, 0]));
            highlightMaterials.set(owner, mat);
        }
        mat.brush.color = color;
        return mat;
    }

    // RiderDefault (173-174) and TryRiderDefault (177-178): a geometry's
    // material the first time it is asked for.
    function riderDefault(geo) {
        if (!riderDefaults.has(geo)) riderDefaults.set(geo, geo.material);
        return riderDefaults.get(geo);
    }

    // SetGroupHighlight (182-239).
    function setGroupHighlightGlow(group, primary, hlMat, wholeGlow, riders, covering) {
        if (wholeGlow) {
            group.children.forEach(function (g2) {
                g2.material = gradientHighlight(g2, riderDefault(g2), hlMat, 1, riders.has(g2));
            });
            return wholeGlow;
        }
        var covered = false;
        group.children.forEach(function (g2) {
            if (g2 === primary || !riders.has(g2)) return;
            var rest = riderDefault(g2);
            if (covering.has(g2) && isImage(rest)) {
                var accent = brushColor(hlMat && hlMat.kind === "diffuse" ? hlMat.brush : null);
                var tint = riderTints.get(g2);
                if (!tint) {
                    tint = diffuse(rest.brush);
                    riderTints.set(g2, tint);
                }
                tint.color = [255, accent[1], accent[2], accent[3]];
                tint.ambient = tint.color.slice();
                g2.material = tint;
                g2.back = tint;
                covered = true;
            } else {
                g2.material = null;
                g2.back = null;
            }
        });
        if (!covered) {
            primary.material = hlMat;
            primary.back = hlMat;
        }
        return covered;
    }

    // RestoreRiders (242-254).
    function restoreRiders(group, primary, riders) {
        group.children.forEach(function (g2) {
            if (g2 === primary || !riders.has(g2)) return;
            if (riderDefaults.has(g2)) {
                var rest = riderDefaults.get(g2);
                g2.material = rest;
                g2.back = rest;
            }
        });
    }

    // ---------------------------------------------------------------
    // Drawing (WPF's 3D renderer)
    // ---------------------------------------------------------------

    // Lighting is worked per vertex, as WPF's shaders work it
    // (HwHLSLShaderFragments.cpp 789-1121, api_lightdata.cpp 697-750 and
    // 769-861). A diffuse pass takes the ambient light times the material's
    // ambient color plus each directional light times the material's color
    // and the cosine to it, held at 1 (hwshaderfragmenttohlslconverter.cpp
    // 1550-1551), with the material's alpha. A specular pass adds each
    // light toward which the normal faces, times the specular color and
    // the half vector's cosine to the power, with no alpha (1062-1121).
    // Material colors are premultiplied by their alpha and an ambient or
    // specular color's alpha is dropped (api_lightdata.cpp 326-406). A
    // back material's pass turns the normal around (856-868). The pixel is
    // the brush's premultiplied color times its opacity times the light.
    var VS = "#version 300 es\n" +
        "invariant gl_Position;\n" +
        "layout(location = 0) in vec3 aPos;\n" +
        "layout(location = 1) in vec3 aNrm;\n" +
        "layout(location = 2) in vec2 aUv;\n" +
        "uniform mat4 uWorld;\n" +
        "uniform mat3 uNormal;\n" +
        "uniform mat4 uViewProj;\n" +
        "uniform vec3 uEye;\n" +
        "uniform vec3 uAmbient;\n" +
        "uniform vec3 uToLight[3];\n" +
        "uniform vec3 uLight[3];\n" +
        "uniform vec4 uMatColor;\n" +
        "uniform vec3 uMatAmbient;\n" +
        "uniform float uPower;\n" +
        "uniform float uFlip;\n" +
        "uniform int uPass;\n" +
        "out vec4 vColor;\n" +
        "out vec2 vUv;\n" +
        "void main() {\n" +
        "    vec4 world = uWorld * vec4(aPos, 1.0);\n" +
        "    vec3 n = normalize(uNormal * aNrm) * uFlip;\n" +
        "    vec3 c;\n" +
        "    float a;\n" +
        "    if (uPass == 0) {\n" +
        "        c = uAmbient * uMatAmbient;\n" +
        "        for (int i = 0; i < 3; i++) c += uLight[i] * uMatColor.rgb * max(dot(n, uToLight[i]), 0.0);\n" +
        "        a = uMatColor.a;\n" +
        "    } else {\n" +
        "        c = vec3(0.0);\n" +
        "        vec3 v = normalize(uEye - world.xyz / world.w);\n" +
        "        for (int i = 0; i < 3; i++) {\n" +
        "            if (dot(uToLight[i], n) > 0.0) {\n" +
        "                vec3 h = normalize(v + uToLight[i]);\n" +
        "                c += uLight[i] * uMatColor.rgb * pow(max(dot(h, n), 0.0), uPower);\n" +
        "            }\n" +
        "        }\n" +
        "        a = 0.0;\n" +
        "    }\n" +
        "    vColor = vec4(min(c, vec3(1.0)), a);\n" +
        "    vUv = aUv;\n" +
        "    gl_Position = uViewProj * world;\n" +
        "}\n";

    var FS = "#version 300 es\n" +
        "precision highp float;\n" +
        "in vec4 vColor;\n" +
        "in vec2 vUv;\n" +
        "uniform int uBrushKind;\n" +
        "uniform vec4 uBrush;\n" +
        "uniform float uOpacity;\n" +
        "uniform sampler2D uTex;\n" +
        "out vec4 outColor;\n" +
        "void main() {\n" +
        "    vec4 b;\n" +
        "    if (uBrushKind == 0) b = uBrush;\n" +
        "    else {\n" +
        "        vec4 t = texture(uTex, vUv);\n" +
        "        b = uBrushKind == 1 ? t : vec4(t.a);\n" +
        "    }\n" +
        "    outColor = b * uOpacity * vColor;\n" +
        "}\n";

    var UNIFORMS = ["uWorld", "uNormal", "uViewProj", "uEye", "uAmbient", "uToLight", "uLight", "uMatColor",
        "uMatAmbient", "uPower", "uFlip", "uPass", "uBrushKind", "uBrush", "uOpacity", "uTex"];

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

    // A color of bytes as WPF's lighting takes it: sRGB in 0 to 1,
    // premultiplied by its alpha.
    function premultiplied(c) {
        var a = c[0] / 255;
        return [c[1] / 255 * a, c[2] / 255 * a, c[3] / 255 * a, a];
    }

    // The meshes of a bundle that a picture is drawn on, by its index, in
    // the order of their files' names with the body's own last: where two
    // share a place of the picture, the first one's place on the controller
    // counts. The motors are left out (ShellAtlasMap.ReadPlaces).
    function wearers(b, texture) {
        function wears(i) {
            var m = i == null ? null : b.head.materials[i];
            if (!m) return false;
            if (m.type === "group") return m.children.some(wears);
            return !!m.brush && m.brush.image === texture;
        }
        var out = [];
        function isBody(g) { return g.name.indexOf("MainBody") >= 0 ? 1 : 0; }
        b.head.groups.filter(function (g) { return g.of == null && g.name.indexOf("Motor") !== 0; }).sort(function (g, h) {
            return isBody(g) - isBody(h) || (g.name < h.name ? -1 : g.name > h.name ? 1 : 0);
        }).forEach(function (g) {
            g.children.forEach(function (c) {
                var mesh = b.meshes[c.mesh];
                if (mesh.indices && mesh.uvs && wears(c.material) && out.indexOf(mesh) < 0) out.push(mesh);
            });
        });
        return out;
    }

    // One canvas's drawing: its context, its program, the meshes and
    // textures it has taken, and the frame it draws.
    function makeStage(canvas, onLost, onRestored) {
        var gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });
        if (!gl) throw new Error("this browser gave the page no WebGL2 context");
        var lose = gl.getExtension("WEBGL_lose_context");
        var prog = program(gl);
        var uni = {};
        UNIFORMS.forEach(function (n) { uni[n] = gl.getUniformLocation(prog, n); });
        var meshGl = new Map();     // mesh to { vao, vbo, ibo }
        var textures = [];          // a model's textures, by its index
        var sizes = [];             // each one's width and height
        var undressed = {};         // a model's own texture by the index a shell took
        var shellPainter = null;
        var lost = false, released = false;
        // Preventing the default asks the browser to give the context back.
        // The context release() drops is gone for good.
        canvas.addEventListener("webglcontextlost", function (e) {
            if (released) return;
            e.preventDefault();
            lost = true;
            if (onLost) onLost();
        });
        canvas.addEventListener("webglcontextrestored", function () {
            if (!released && onRestored) onRestored();
        });

        function meshOf(mesh) {
            var m = meshGl.get(mesh);
            if (m) return m;
            var vao = gl.createVertexArray();
            gl.bindVertexArray(vao);
            var vbo = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
            var n = mesh.vertices;
            var bytes = 24 * n + (mesh.uvs ? 8 * n : 0);
            gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.positions);
            gl.bufferSubData(gl.ARRAY_BUFFER, 12 * n, mesh.normals);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
            gl.enableVertexAttribArray(1);
            gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 12 * n);
            if (mesh.uvs) {
                gl.bufferSubData(gl.ARRAY_BUFFER, 24 * n, mesh.uvs);
                gl.enableVertexAttribArray(2);
                gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 24 * n);
            } else {
                gl.disableVertexAttribArray(2);
            }
            var ibo = gl.createBuffer();
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);
            gl.bindVertexArray(null);
            m = { vao: vao, vbo: vbo, ibo: ibo };
            meshGl.set(mesh, m);
            return m;
        }

        function dropMesh(mesh) {
            var m = meshGl.get(mesh);
            if (!m) return;
            meshGl.delete(mesh);
            if (!lost) {
                gl.deleteVertexArray(m.vao);
                gl.deleteBuffer(m.vbo);
                gl.deleteBuffer(m.ibo);
            }
        }

        // A model's textures, decoded with their alpha premultiplied and
        // clamped at the edges as an ImageBrush with TileMode None is. WPF
        // draws a mesh's brushes anisotropic (modelrenderwalker.cpp 401):
        // on a graphics card that is mipmaps blended linearly between
        // levels, anisotropic filtering at no more than 4 to 1, and
        // trilinear filtering where the card has no anisotropic filter
        // (hwtexturedcolorsource.cpp 199-210, d3drenderstate.cpp 568-579,
        // d3ddevice.h 585-590). A model the view no longer wants once its
        // pictures are decoded (wanted) leaves the ones that are up alone.
        var anisotropic = gl.getExtension("EXT_texture_filter_anisotropic");
        function takeTextures(model, wanted) {
            var b = model.bundle;
            return Promise.all(model.textures.map(function (t) {
                var blob = new Blob([new Uint8Array(b.buf, b.body + t.at, t.size)], { type: t.type });
                return createImageBitmap(blob, { premultiplyAlpha: "premultiply", colorSpaceConversion: "none" });
            })).then(function (bitmaps) {
                if (wanted && !wanted()) {
                    bitmaps.forEach(function (m) { m.close(); });
                    return;
                }
                if (lost) {
                    bitmaps.forEach(function (m) { m.close(); });
                    throw new Error("the graphics context was lost");
                }
                var max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
                var big = bitmaps.some(function (bmp) { return bmp.width > max || bmp.height > max; });
                if (big) {
                    bitmaps.forEach(function (m) { m.close(); });
                    throw new Error("a texture is larger than this device draws");
                }
                dropTextures();
                bitmaps.forEach(function (bmp) {
                    var tex = gl.createTexture();
                    gl.bindTexture(gl.TEXTURE_2D, tex);
                    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
                    gl.generateMipmap(gl.TEXTURE_2D);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                    if (anisotropic)
                        gl.texParameterf(gl.TEXTURE_2D, anisotropic.TEXTURE_MAX_ANISOTROPY_EXT,
                            Math.min(4, gl.getParameter(anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
                    sizes.push([bmp.width, bmp.height]);
                    bmp.close();
                    textures.push(tex);
                });
            });
        }

        function dropTextures() {
            if (!lost) {
                textures.forEach(function (t) { gl.deleteTexture(t); });
                Object.keys(undressed).forEach(function (i) { gl.deleteTexture(undressed[i]); });
            }
            textures = [];
            sizes = [];
            undressed = {};
        }

        // Gives a texture the ways of a model's own (takeTextures).
        function readAsTheOthers(tex) {
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            if (anisotropic)
                gl.texParameterf(gl.TEXTURE_2D, anisotropic.TEXTURE_MAX_ANISOTROPY_EXT,
                    Math.min(4, gl.getParameter(anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        }

        // Puts a shell (shellOf) on a model whose textures are up, or takes
        // it off with none. keep holds on to the model's own pictures, so
        // that another shell can go on without loading them again. A shell
        // that cannot be painted, as when one of its pictures does not come,
        // leaves the model as it is by itself (ShellComposer.Compose answers
        // nothing then, and the view shows the family's first look). wanted
        // is asked once the pictures are there, and gets them, or null for a
        // shell without one of its pictures. With its no the model stays as it
        // is.
        function dress(model, shell, wanted, keep) {
            var paint = window.BoxShellPaint;
            return (shell ? paint.load(shell.entry, shell.look) : Promise.resolve(null)).catch(function () { return null; }).then(function (loaded) {
                if (lost) {
                    paint.close(loaded);
                    throw new Error("the graphics context was lost");
                }
                if (wanted && !wanted(loaded)) {
                    paint.close(loaded);
                    return;
                }
                Object.keys(undressed).forEach(function (i) {
                    gl.deleteTexture(textures[i]);
                    textures[i] = undressed[i];
                });
                undressed = {};
                takeOff(model);
                while (textures.length > model.textures.length) {
                    gl.deleteTexture(textures.pop());
                    sizes.pop();
                }
                if (!loaded) return;
                try {
                    paintOn(model, shell, loaded, keep);
                } catch (e) {
                    // Nothing is on the model before all of it is painted.
                    if (gl.isContextLost()) throw e;
                } finally {
                    paint.close(loaded);
                }
            });
        }

        function paintOn(model, shell, loaded, keep) {
            var paint = window.BoxShellPaint, entry = shell.entry, look = shell.look;
            function own(file) {
                var i = model.textures.findIndex(function (t) { return t.file === file; });
                return i < 0 ? null : { at: i, texture: textures[i], width: sizes[i][0], height: sizes[i][1] };
            }
            if (!shellPainter) shellPainter = paint.painter(gl);
            if (!entry.regions) {
                // Parts of one region and one color share a picture.
                var halved = halvedBy(model, entry, look), made = {}, turned = insideOut(look);
                function picture(h, what, name) {
                    var key = name + h.part + " " + h.own;
                    if (!(key in made)) {
                        var tex = shellPainter.halves({
                            entry: entry, look: what, loaded: loaded, part: h.part,
                            own: [h.own[1] / 255, h.own[2] / 255, h.own[3] / 255]
                        });
                        readAsTheOthers(tex);
                        made[key] = textures.push(tex) - 1;
                        sizes.push([paint.halvesWidth, 0]);
                    }
                    return made[key];
                }
                halved.forEach(function (h) {
                    h.texture = picture(h, look, "");
                    if (h.part === paint.SHELL) h.inside = picture(h, turned, "inside ");
                });
                putOn(model, shell, null, halved);
                return;
            }
            var worn = {};
            paint.atlases.forEach(function (name) { if (entry[name]) worn[name] = own(entry[name]); });
            if (!worn.body) throw new Error("the model has no picture named " + entry.body);
            var painted = shellPainter.paint({
                entry: entry, look: look, loaded: loaded, own: worn,
                meshes: wearers(model.bundle, worn.body.at).map(function (mesh) { return { vao: meshOf(mesh).vao, count: mesh.indices }; })
            });
            putOn(model, shell, worn.body.at, []);
            Object.keys(painted).forEach(function (name) {
                var at = worn[name].at;
                readAsTheOthers(painted[name]);
                if (keep) undressed[at] = worn[name].texture;
                else gl.deleteTexture(worn[name].texture);
                textures[at] = painted[name];
            });
        }

        function setBrush(brush) {
            if (brush.kind === "solid") {
                gl.uniform1i(uni.uBrushKind, 0);
                gl.uniform4fv(uni.uBrush, premultiplied(brush.color));
            } else {
                gl.uniform1i(uni.uBrushKind, brush.kind === "image" ? 1 : 2);
                gl.bindTexture(gl.TEXTURE_2D, textures[brush.texture] || null);
            }
            gl.uniform1f(uni.uOpacity, brush.opacity);
        }

        // One pass of one leaf material. A diffuse pass blends over what is
        // drawn and writes depth. A specular pass adds its light and leaves
        // depth alone.
        function drawLayer(layer, count) {
            if (layer.kind === "diffuse") {
                var c = premultiplied(layer.color), am = premultiplied(layer.ambient);
                gl.uniform1i(uni.uPass, 0);
                gl.uniform4fv(uni.uMatColor, c);
                gl.uniform3f(uni.uMatAmbient, am[0], am[1], am[2]);
                gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                gl.depthMask(true);
            } else if (layer.kind === "specular") {
                var s = premultiplied(layer.color);
                gl.uniform1i(uni.uPass, 1);
                gl.uniform4f(uni.uMatColor, s[0], s[1], s[2], 0);
                gl.uniform1f(uni.uPower, layer.power);
                gl.blendFunc(gl.ONE, gl.ONE);
                gl.depthMask(false);
            } else {
                return;
            }
            setBrush(layer.brush);
            gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
        }

        // Draws a frame. items is every geometry in the order WPF renders
        // the scene: each group's geometries in order, then the overlays.
        // Each item is { mesh, material, back, world }. A geometry draws its
        // back material's passes with the front faces culled, then its
        // material's with the back faces culled.
        function draw(frame) {
            if (lost) return;
            var w = canvas.width, h = canvas.height;
            gl.viewport(0, 0, w, h);
            gl.clearColor(0, 0, 0, 0);
            gl.depthMask(true);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            if (!frame || !w || !h) return;
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
            gl.enable(gl.CULL_FACE);
            gl.frontFace(gl.CCW);
            gl.enable(gl.BLEND);
            gl.useProgram(prog);
            gl.activeTexture(gl.TEXTURE0);
            gl.uniform1i(uni.uTex, 0);
            gl.uniformMatrix4fv(uni.uViewProj, false, new Float32Array(frame.viewProj));
            gl.uniform3fv(uni.uEye, frame.eye);
            var L = frame.lights;
            gl.uniform3fv(uni.uAmbient, L.ambient);
            gl.uniform3fv(uni.uToLight, [].concat(L.toLight[0], L.toLight[1], L.toLight[2]));
            gl.uniform3fv(uni.uLight, [].concat(L.color[0], L.color[1], L.color[2]));
            frame.items.forEach(function (it) {
                if (!it.mesh.indices || (!it.material && !it.back)) return;
                var m = meshOf(it.mesh);
                gl.bindVertexArray(m.vao);
                gl.uniformMatrix4fv(uni.uWorld, false, new Float32Array(it.world));
                gl.uniformMatrix3fv(uni.uNormal, false, normalMatrix(it.world));
                if (it.back) {
                    gl.cullFace(gl.FRONT);
                    gl.uniform1f(uni.uFlip, -1);
                    layersOf(it.back, []).forEach(function (l) { drawLayer(l, it.mesh.indices); });
                }
                if (it.material) {
                    gl.cullFace(gl.BACK);
                    gl.uniform1f(uni.uFlip, 1);
                    layersOf(it.material, []).forEach(function (l) { drawLayer(l, it.mesh.indices); });
                }
            });
            gl.bindVertexArray(null);
            gl.depthMask(true);
        }

        function release() {
            released = true;
            meshGl.forEach(function (m, mesh) { dropMesh(mesh); });
            dropTextures();
            if (shellPainter && !lost) shellPainter.release();
            if (!lost) {
                gl.deleteProgram(prog);
                if (lose) lose.loseContext();
            }
            lost = true;
        }

        return {
            gl: gl, draw: draw, takeTextures: takeTextures, dress: dress, dropMesh: dropMesh, release: release,
            isLost: function () { return lost; },
            error: function () { var e = gl.getError(); return e === gl.NO_ERROR || gl.isContextLost() ? 0 : e; }
        };
    }

    // The near and far planes WPF draws a frame with. It takes the depth
    // of the eight corners of every mesh's box, whatever its material, as
    // far as the camera sees along its line of sight (prerenderwalker.cpp
    // 166-190, geometrymodel3d.cpp 33-99), keeps that span inside the
    // camera's own, 0.125 to no limit for a PerspectiveCamera that sets
    // neither, makes the far plane at least 4 times the near one, and
    // widens the span by 4 steps of a 24-bit depth buffer so a mesh on
    // either plane still draws (ProjectionCamera.cpp 79-163,
    // perspectivecamera.cpp 144-205 and 256-278). Null when nothing is in
    // front of the camera.
    var DEPTH_STEP = Math.pow(2, -22);

    function depthPlanes(items, view) {
        var zmin = Infinity, zmax = -Infinity;
        items.forEach(function (it) {
            var m = it.mesh;
            if (!m.min) return;
            var mv = mul(view, it.world);
            for (var c = 0; c < 8; c++) {
                var p = apply(mv, [c & 1 ? m.max[0] : m.min[0], c & 2 ? m.max[1] : m.min[1], c & 4 ? m.max[2] : m.min[2]]);
                var z = -p[2] / p[3];
                if (zmax < z) zmax = z;
                if (zmin > z) zmin = z;
            }
        });
        var near = 0.125, far = Infinity;
        if (!(zmin <= zmax)) return { near: near, far: 1e6 };
        function within(n1, f1, n2, f2) { return [n1 >= n2 ? n1 : n2, f1 <= f2 ? f1 : f2]; }
        var span = within(near, far, zmin, zmax);
        var n = span[0], f = span[1];
        if (n > f) return null;
        if (f === 0) f = 1;
        else if (f < n * 4) {
            var mean = Math.sqrt(n * f);
            n = mean / 2;
            f = mean * 2;
        }
        var numerator = n * f * (2 * DEPTH_STEP - 1), k = DEPTH_STEP * (n + f);
        var n2 = numerator / (k - f), f2 = numerator / (k - n);
        if (!(n >= n2)) n2 = n;
        if (!(f <= f2)) f2 = f;
        span = within(near, far, n2, f2);
        return { near: span[0], far: span[1] };
    }

    // The frame for a camera, a size and what it draws: the matrices and
    // WPF's depth planes. Null when nothing is in front of the camera.
    function frameFor(camera, w, h, items) {
        var halfWidth = Math.tan(camera.fieldOfView * Math.PI / 360);
        var halfHeight = halfWidth * (h > 0 && w > 0 ? h / w : 1);
        var view = lookAt(camera.position, camera.look, camera.up);
        var planes = depthPlanes(items, view);
        if (!planes) return null;
        return {
            eye: camera.position, view: view, halfWidth: halfWidth, halfHeight: halfHeight, items: items,
            viewProj: mul(perspective(halfWidth, halfHeight, planes.near, planes.far), view)
        };
    }

    // The matrix that puts a point of the world on the view in CSS pixels,
    // with w the point's depth along the line of sight (HelixToolkit
    // Viewport3DHelper.GetTotalTransform: the camera, the projection and
    // the viewport).
    function screenMatrix(camera, w, h) {
        var halfWidth = Math.tan(camera.fieldOfView * Math.PI / 360);
        var halfHeight = halfWidth * h / w;
        var view = lookAt(camera.position, camera.look, camera.up);
        var proj = new Array(16).fill(0);
        proj[0] = 1 / halfWidth;
        proj[5] = 1 / halfHeight;
        proj[10] = 1;
        proj[11] = -1;
        var port = [w / 2, 0, 0, 0, 0, -h / 2, 0, 0, 0, 0, 1, 0, w / 2, h / 2, 0, 1];
        return mul(port, mul(proj, view));
    }

    // ---------------------------------------------------------------
    // Hit testing (WPF's ray hit test, HelixToolkit's FindHits)
    // ---------------------------------------------------------------

    // Every hit of a ray from the eye through a point of the view, nearest
    // first (Viewport3DHelper.FindHits). A geometry is hit on its front
    // faces when it has a material and on its back faces when it has a
    // back material, and not at all with neither (GeometryModel3D.cs
    // 70-92). Each hit is { item, position, distance } in world units.
    function findHits(items, camera, w, h, x, y) {
        if (!(w > 0) || !(h > 0)) return [];
        var halfWidth = Math.tan(camera.fieldOfView * Math.PI / 360), halfHeight = halfWidth * h / w;
        var look = norm(camera.look), right = norm(cross(look, camera.up)), up = cross(right, look);
        var nx = 2 * x / w - 1, ny = 1 - 2 * y / h;
        var dir = norm(add(look, add(scale3(right, nx * halfWidth), scale3(up, ny * halfHeight))));
        var eye = camera.position;
        var hits = [];
        items.forEach(function (it) {
            var mesh = it.mesh;
            var front = !!it.material, back = !!it.back;
            if (!mesh.indices || !mesh.min || (!front && !back)) return;
            var inv = invert(it.world);
            if (!inv) return;
            var o = applyPoint(inv, eye), d = applyVector(inv, dir);
            if (!rayMeetsBox(o, d, mesh.min, mesh.max)) return;
            var P = mesh.positions, I = mesh.index;
            for (var t = 0; t + 2 < I.length; t += 3) {
                var a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2];
                var e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2];
                var e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
                var px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
                var det = e1x * px + e1y * py + e1z * pz;
                // det over zero: the face looks toward the eye.
                if (det > 1e-12 ? !front : det < -1e-12 ? !back : true) continue;
                var inv_det = 1 / det;
                var sx = o[0] - P[a], sy = o[1] - P[a + 1], sz = o[2] - P[a + 2];
                var u = (sx * px + sy * py + sz * pz) * inv_det;
                if (u < 0 || u > 1) continue;
                var qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
                var v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv_det;
                if (v < 0 || u + v > 1) continue;
                var dist = (e2x * qx + e2y * qy + e2z * qz) * inv_det;
                if (!(dist > 0)) continue;
                hits.push({ item: it, position: add(eye, scale3(dir, dist)), distance: dist });
            }
        });
        hits.sort(function (p, q) { return p.distance - q.distance; });
        return hits;
    }

    function rayMeetsBox(o, d, lo, hi) {
        var t0 = -Infinity, t1 = Infinity;
        for (var i = 0; i < 3; i++) {
            if (d[i] === 0) {
                if (o[i] < lo[i] || o[i] > hi[i]) return false;
                continue;
            }
            var a = (lo[i] - o[i]) / d[i], b = (hi[i] - o[i]) / d[i];
            if (a > b) { var s = a; a = b; b = s; }
            t0 = Math.max(t0, a);
            t1 = Math.min(t1, b);
            if (t0 > t1) return false;
        }
        return t1 >= 0;
    }

    // ---------------------------------------------------------------
    // Where a control is drawn (Views/ControllerModelPickBox.cs)
    // ---------------------------------------------------------------

    var MOST_POINTS = 800;       // (44)
    var DEPTH_SLACK = 0.004;     // (50)

    function reach(lo, hi) {     // (55-56)
        return Math.min(20, Math.max(6, Math.max(hi[0] - lo[0], Math.max(hi[1] - lo[1], hi[2] - lo[2]))));
    }

    // IsRound (62-67).
    function isRound(box) {
        if (!(box.width > 0) || !(box.height > 0)) return false;
        var wide = box.width / box.height;
        return wide > 0.6 && wide < 1.67;
    }

    // IsSeeThrough (107-123).
    function isSeeThrough(material) {
        if (!material) return false;
        if (material.kind === "group") {
            var first = material.children.find(function (layer) {
                return !!layer && (layer.kind === "diffuse" || layer.kind === "group");
            });
            return !!first && isSeeThrough(first);
        }
        if (material.kind !== "diffuse" || !material.brush) return false;
        var brush = material.brush;
        if (brush.opacity < 0.99) return true;
        if (brush.kind === "solid") return brush.color[0] < 250;
        // A white twin is a Bgra32 bitmap (ModelGlow.cs 149-150).
        if (brush.kind === "mask") return true;
        return brush.kind === "image" && brush.alpha;
    }

    // Read (136-161): the control's points, and the corners and triangles
    // of the rest of the model within reach of them that light does not
    // pass through. What each part wears at rest is the model's defaults,
    // as TryGetPickBounds passes DefaultMaterials (ControllerModelView
    // 1971-1972). Points are kept three numbers at a time.
    function readShape(model, parts) {
        var shape = { points: new Float64Array(0), cover: new Float64Array(0), cornerOf: new Int32Array(0) };
        // GatherPoints (172-183): every point of every mesh of the parts.
        // A part holds meshes only: pack3d.py builds no group inside one.
        var own = [];
        parts.forEach(function (g) {
            g.children.forEach(function (geo) {
                var pos = geo.mesh.positions;
                if (pos) for (var i = 0; i < pos.length; i++) own.push(pos[i]);
            });
        });
        if (own.length) {
            var lo = [own[0], own[1], own[2]], hi = [own[0], own[1], own[2]];
            for (var i = 3; i < own.length; i += 3) {
                for (var k = 0; k < 3; k++) {
                    if (own[i + k] < lo[k]) lo[k] = own[i + k];
                    if (own[i + k] > hi[k]) hi[k] = own[i + k];
                }
            }
            var r = reach(lo, hi);
            var from = [lo[0] - r, lo[1] - r, lo[2] - r];
            var to = [from[0] + (hi[0] - lo[0] + 2 * r), from[1] + (hi[1] - lo[1] + 2 * r), from[2] + (hi[2] - lo[2] + 2 * r)];
            var corners = [], cornerOf = [];
            gatherCover(model, parts, from, to, corners, cornerOf);
            shape.points = thin(own);
            shape.cover = new Float64Array(corners);
            shape.cornerOf = new Int32Array(cornerOf);
        }
        shape.at = new Float64Array(shape.points.length);
        shape.coverAt = new Float64Array(shape.cover.length);
        shape.kept = new Int32Array(shape.cornerOf.length / 3);
        shape.cellStart = new Int32Array(0);
        shape.cellItems = new Int32Array(0);
        return shape;
    }

    // Thin (163-170).
    function thin(own) {
        var count = own.length / 3;
        if (count <= MOST_POINTS) return new Float64Array(own);
        var step = Math.floor((count + MOST_POINTS - 1) / MOST_POINTS);
        var kept = [];
        for (var i = 0; i < count; i += step) kept.push(own[3 * i], own[3 * i + 1], own[3 * i + 2]);
        return new Float64Array(kept);
    }

    // GatherCover (185-257) over the model's parts: the control's own parts
    // are passed over, where the scene draws one a second time too, and a
    // mesh wears what its part wears at rest, or else what it wears now.
    // Nothing is kept of a mesh with no material or one light passes
    // through. A triangle that reaches into the box is kept as three places
    // among the corners.
    function gatherCover(model, parts, from, to, corners, cornerOf) {
        model.scene.forEach(function (g) {
            if (parts.indexOf(g) >= 0) return;
            var worn = model.defaults.get(g) || null;
            g.children.forEach(function (geo) {
                if (parts.indexOf(geo.group) >= 0) return;
                var wears = worn || geo.material;
                if (!wears || isSeeThrough(wears)) return;
                var P = geo.mesh.positions, I = geo.mesh.index;
                if (!P || !I) return;
                var points = P.length / 3, place = null;
                for (var t = 0; t + 2 < I.length; t += 3) {
                    var ia = I[t], ib = I[t + 1], ic = I[t + 2];
                    if (ia >= points || ib >= points || ic >= points) continue;
                    var a = 3 * ia, b = 3 * ib, c = 3 * ic;
                    if (Math.max(P[a], Math.max(P[b], P[c])) < from[0] || Math.min(P[a], Math.min(P[b], P[c])) > to[0]
                        || Math.max(P[a + 1], Math.max(P[b + 1], P[c + 1])) < from[1] || Math.min(P[a + 1], Math.min(P[b + 1], P[c + 1])) > to[1]
                        || Math.max(P[a + 2], Math.max(P[b + 2], P[c + 2])) < from[2] || Math.min(P[a + 2], Math.min(P[b + 2], P[c + 2])) > to[2])
                        continue;
                    if (!place) place = new Int32Array(points);
                    cornerOf.push(placeOf(ia), placeOf(ib), placeOf(ic));
                }
                // PlaceOf (259-267): where a point stands among the
                // corners, plus one. Zero is a point not yet named.
                function placeOf(k) {
                    if (place[k] === 0) {
                        corners.push(P[3 * k], P[3 * k + 1], P[3 * k + 2]);
                        place[k] = corners.length / 3;
                    }
                    return place[k] - 1;
                }
            });
        });
    }

    // TryGetBox (274-389): the box of the control's points that nothing
    // stands in front of, or of all its points when fewer than three show.
    // Null for a control with no points, or with a point at or behind the
    // eye.
    function shapeBox(shape, toScreen) {
        var points = shape.points, count = points.length / 3;
        if (count === 0) return null;
        var m = toScreen;
        // Each point as x, y on the screen and its distance from the eye.
        var at = shape.at, whole = null;
        for (var i = 0; i < count; i++) {
            var px = points[3 * i], py = points[3 * i + 1], pz = points[3 * i + 2];
            var w = m[3] * px + m[7] * py + m[11] * pz + m[15];
            if (!(w > 0)) return null;
            var x = (m[0] * px + m[4] * py + m[8] * pz + m[12]) / w;
            var y = (m[1] * px + m[5] * py + m[9] * pz + m[13]) / w;
            at[3 * i] = x;
            at[3 * i + 1] = y;
            at[3 * i + 2] = w;
            whole = grow(whole, x, y);
        }
        // Each corner of the cover on the screen, once. One at or behind
        // the eye has no place there, and a distance of zero marks it.
        var corners = shape.cover, cornerAt = shape.coverAt;
        for (var j = 0; j < corners.length; j += 3) {
            var cx0 = corners[j], cy0 = corners[j + 1], cz0 = corners[j + 2];
            var cw = m[3] * cx0 + m[7] * cy0 + m[11] * cz0 + m[15];
            if (cw > 0) {
                cornerAt[j] = (m[0] * cx0 + m[4] * cy0 + m[8] * cz0 + m[12]) / cw;
                cornerAt[j + 1] = (m[1] * cx0 + m[5] * cy0 + m[9] * cz0 + m[13]) / cw;
                cornerAt[j + 2] = cw;
            } else cornerAt[j + 2] = 0;
        }
        // The triangles that reach into the control's box. One with a
        // corner behind the eye is left out.
        var cornerOf = shape.cornerOf, kept = shape.kept, n = 0;
        for (var t = 0; t + 2 < cornerOf.length; t += 3) {
            var a = cornerOf[t] * 3, b = cornerOf[t + 1] * 3, c = cornerOf[t + 2] * 3;
            if (!(cornerAt[a + 2] > 0) || !(cornerAt[b + 2] > 0) || !(cornerAt[c + 2] > 0)) continue;
            var ax = cornerAt[a], ay = cornerAt[a + 1], bx = cornerAt[b], by = cornerAt[b + 1], cx = cornerAt[c], cy = cornerAt[c + 1];
            if (Math.max(ax, Math.max(bx, cx)) < whole.left || Math.min(ax, Math.min(bx, cx)) > whole.right
                || Math.max(ay, Math.max(by, cy)) < whole.top || Math.min(ay, Math.min(by, cy)) > whole.bottom)
                continue;
            kept[n++] = t;
        }
        // The box is cut into cells, and each kept triangle is listed under
        // the cells its own box lies over, so a point is held against the
        // triangles of its own cell. A count becomes where the cell's list
        // begins, and the fill moves it to where the list ends.
        var cells = cellsFor(n, whole), start = shape.cellStart, items = shape.cellItems;
        if (cells > 0) {
            var total = cells * cells;
            if (start.length < total) shape.cellStart = start = new Int32Array(total);
            start.fill(0, 0, total);
            var span = [0, 0, 0, 0];
            for (var k = 0; k < n; k++) {
                cellsOf(cornerAt, cornerOf, kept[k], whole, cells, span);
                for (var cyc = span[2]; cyc <= span[3]; cyc++)
                    for (var cxc = span[0]; cxc <= span[1]; cxc++) start[cyc * cells + cxc]++;
            }
            var listed = 0;
            for (var s = 0; s < total; s++) {
                var many = start[s];
                start[s] = listed;
                listed += many;
            }
            if (items.length < listed) shape.cellItems = items = new Int32Array(listed + (listed >> 1));
            for (var q = 0; q < n; q++) {
                cellsOf(cornerAt, cornerOf, kept[q], whole, cells, span);
                for (var ry = span[2]; ry <= span[3]; ry++)
                    for (var rx = span[0]; rx <= span[1]; rx++) items[start[ry * cells + rx]++] = kept[q];
            }
        }
        var seen = null, inView = 0;
        for (var e = 0; e < count; e++) {
            var ex = at[3 * e], ey = at[3 * e + 1], far = at[3 * e + 2];
            var hidden;
            if (cells === 0) hidden = isHidden(cornerAt, cornerOf, kept, 0, n, ex, ey, far * (1 - DEPTH_SLACK));
            else {
                var cell = cellOf(ey, whole.top, whole.bottom - whole.top, cells) * cells
                    + cellOf(ex, whole.left, whole.right - whole.left, cells);
                hidden = isHidden(cornerAt, cornerOf, items, cell === 0 ? 0 : start[cell - 1], start[cell],
                    ex, ey, far * (1 - DEPTH_SLACK));
            }
            if (hidden) continue;
            inView++;
            seen = grow(seen, ex, ey);
        }
        var box = inView >= 3 && seen.right - seen.left > 0 && seen.bottom - seen.top > 0 ? seen : whole;
        var out = { x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top };
        return out.width > 0 && out.height > 0 ? out : null;
    }

    // Rect.Union with a point.
    function grow(r, x, y) {
        if (!r) return { left: x, top: y, right: x, bottom: y };
        r.left = Math.min(r.left, x);
        r.top = Math.min(r.top, y);
        r.right = Math.max(r.right, x);
        r.bottom = Math.max(r.bottom, y);
        return r;
    }

    // CellsFor (395-398): none for fewer than 64 triangles or a box with
    // no width or height, else about four triangles to a cell, 4 to 32 a
    // side.
    function cellsFor(triangles, whole) {
        var width = whole.right - whole.left, height = whole.bottom - whole.top;
        if (triangles < 64 || !(width > 0) || !(height > 0)) return 0;
        return Math.min(32, Math.max(4, Math.floor(Math.sqrt(triangles / 4))));
    }

    // Cell (407-411): the cell a place along the box falls in, held to the
    // cells before it is made a whole number.
    function cellOf(place, from, size, cells) {
        var cell = (place - from) * cells / size;
        return cell >= cells ? cells - 1 : cell > 0 ? Math.floor(cell) : 0;
    }

    // CellsOf (413-426): the cells a triangle's box lies over, as x0, x1,
    // y0, y1. A corner that is no number gives its box no order, and one
    // cell holds the triangle.
    function cellsOf(cornerAt, cornerOf, triangle, whole, cells, out) {
        var a = cornerOf[triangle] * 3, b = cornerOf[triangle + 1] * 3, c = cornerOf[triangle + 2] * 3;
        var ax = cornerAt[a], ay = cornerAt[a + 1], bx = cornerAt[b], by = cornerAt[b + 1], cx = cornerAt[c], cy = cornerAt[c + 1];
        var width = whole.right - whole.left, height = whole.bottom - whole.top;
        out[0] = cellOf(Math.min(ax, Math.min(bx, cx)), whole.left, width, cells);
        out[1] = cellOf(Math.max(ax, Math.max(bx, cx)), whole.left, width, cells);
        out[2] = cellOf(Math.min(ay, Math.min(by, cy)), whole.top, height, cells);
        out[3] = cellOf(Math.max(ay, Math.max(by, cy)), whole.top, height, cells);
        if (out[1] < out[0]) out[1] = out[0];
        if (out[3] < out[2]) out[3] = out[2];
    }

    // IsHidden (432-455): whether one of the listed triangles lies over the
    // point nearer than nearest. Distance from the eye runs straight across
    // a triangle on the screen only as its inverse.
    function isHidden(cornerAt, cornerOf, list, from, to, x, y, nearest) {
        var hidden = false;
        for (var k = from; k < to && !hidden; k++) {
            var t = list[k];
            var a = cornerOf[t] * 3, b = cornerOf[t + 1] * 3, c = cornerOf[t + 2] * 3;
            var ax = cornerAt[a], ay = cornerAt[a + 1], bx = cornerAt[b], by = cornerAt[b + 1], cx = cornerAt[c], cy = cornerAt[c + 1];
            if ((x < ax && x < bx && x < cx) || (x > ax && x > bx && x > cx)
                || (y < ay && y < by && y < cy) || (y > ay && y > by && y > cy))
                continue;
            var span = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
            if (Math.abs(span) < 1e-9) continue;
            var wa = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / span;
            var wb = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / span;
            var wc = 1 - wa - wb;
            if (wa < 0 || wb < 0 || wc < 0) continue;
            var inverse = wa / cornerAt[a + 2] + wb / cornerAt[b + 2] + wc / cornerAt[c + 2];
            hidden = inverse > 0 && 1 / inverse < nearest;
        }
        return hidden;
    }

    // ---------------------------------------------------------------
    // Which model a pad shows
    // ---------------------------------------------------------------

    function startsWith(s, prefix) { return lowerOf(s).indexOf(prefix) === 0; }
    function lowerOf(s) { return String(s == null ? "" : s).toLowerCase(); }

    // ResolveAssetFolders (HMaestroProfileCatalog.cs 900-983): the 2D and
    // 3D asset folders for a profile and a slot type, and whether the
    // profile has art of its own.
    function assetFolders(profileId, slotType) {
        var id = lowerOf(profileId);
        function pick(name2D, name3D) { return { name2D: name2D, name3D: name3D, dedicated: true }; }
        if (startsWith(id, "dualsense-edge")) return pick("DUALSENSEEDGE", "DualSenseEdge");
        if (startsWith(id, "dualsense")) return pick("DualSense", "DualSense");
        if (startsWith(id, "dualshock-3")) return pick("DS3", "DS3");
        if (startsWith(id, "dualshock")) return pick("DS4", "DS4");
        if (startsWith(id, "xbox-series-")) return pick("XBOXSERIES", "XboxSeries");
        if (startsWith(id, "xbox-one-") || startsWith(id, "xbox-elite-") || id === "xbox-adaptive")
            return pick("XBOXONE", "XboxSeries");
        if (startsWith(id, "xbox-360")) return pick("XBOX360", "XBOX360");
        if (startsWith(id, "switch2-pro")) return pick("SWITCH2PRO", "Switch2Pro");
        if (startsWith(id, "switch-pro")) return pick("SWITCHPRO", "SwitchPro");
        if (startsWith(id, "steam-controller-2")) return pick("STEAMCONTROLLER2", "SteamController2");
        if (startsWith(id, "steam-controller")) return pick("STEAMCONTROLLER", "SteamController");
        if (startsWith(id, "steam-deck")) return pick("STEAMDECK", "SteamDeck");
        return slotType === "PlayStation"
            ? { name2D: "DS4", name3D: "DS4", dedicated: false }
            : { name2D: "XBOX360", name3D: "XBOX360", dedicated: false };
    }

    // The bundle a 3D folder is packed as (pack3d.py names each after its
    // model class's folder, in lower case).
    function bundleKey(name3D) { return lowerOf(name3D); }

    // HasExtraControls (ControllerModelBase.cs 617-624).
    function hasExtraControls(family, profileId) {
        return family === "XboxSeries" && profileId != null && startsWith(profileId, "xbox-series-");
    }

    // ModelAppearanceIn (PadViewModel.cs 7030-7040): the colorway a pad's
    // store ("family=id,family=id", Model3DAppearances) names for a
    // family, or null. GetModelAppearance (7023) reads the pad's own. The
    // store writes a comma of an id as %2C and a percent sign as %25, which
    // the path of a user's own shell may hold (AppearanceFromList). The 2D and
    // the 3D art spell the Xbox 360 differently, and it is one controller
    // (IsFamily).
    function modelAppearanceIn(appearances, family) {
        if (typeof appearances !== "string" || !appearances || family == null) return null;
        var pairs = appearances.split(",");
        for (var i = 0; i < pairs.length; i++) {
            var pair = pairs[i];
            if (!pair) continue;
            var eq = pair.indexOf("=");
            if (eq > 0 && lowerOf(pair.slice(0, eq).trim()) === lowerOf(family)) return pair.slice(eq + 1).trim().replace(/%2C/gi, ",").replace(/%25/g, "%");
        }
        return null;
    }

    // ---------------------------------------------------------------
    // The controller page's view (Views/ControllerModelView.xaml.cs)
    // ---------------------------------------------------------------

    function pageView(host, canvas) {
        var api = {
            bind: bind, unbind: unbind, dispose: dispose, pickBounds: pickBounds, keepClear: keepClear,
            onRecordRequested: null, onPickBoundsChanged: null, onFailed: null, onRestored: null,
            onAnnotationChipNavigate: null, onAnnotationsToggled: null
        };
        var disposed = false;
        // Null in a browser that gives no graphics context.
        var stage = null;
        try {
            stage = makeStage(canvas, fail, function () {
                setTimeout(function () { if (!disposed && api.onRestored) api.onRestored(); }, 0);
            });
        } catch (e) { }

        // State (52-135).
        var vm = null, offVm = null;
        var currentModel = null, currentKey = null, currentExtra = false, loading = null;
        var painting = null;     // the shell that goes on the model that is drawn
        var askedAgain = false;  // whether the view asked for a list that had failed
        var currentLook = null;  // the family's colorways and the one drawn (_currentModelAppearance, 298)
        var dirty = false, needsDraw = true;
        var triggerAngleLeft = 0, triggerAngleRight = 0;
        var flashTimer = 0, flashTarget = null, flashOn = false;
        var arrowVisual = null, quadrantRingVisual = null, quadrantRingMaterial = null;
        var hoverGroup = null, hoverQuadrant = null, hoverQuadrantVisual = null;
        var touchpadHighlightMaterial = null, touchpadCurrentlyHighlighted = false;
        var finger0 = null, finger1 = null;
        var isRightDragging = false, isLeftDragging = false, leftMouseActive = false;
        var leftDragStart = null, rightDragLast = null, leftPointer = null, rightPointer = null;
        var modelYaw = 0, modelPitch = 0;
        var touchDragId = null, touchSecondId = null, touchSecondLast = null, pinchStartDist = 0, pinchMidpoint = null;
        var modelOutline = null, cameraIsDefault = true, touchRow = null;
        var camera = { position: cameraAt(CLASSIC_DISTANCE, 0), look: LOOK.slice(), up: UP.slice(), fieldOfView: FIELD_OF_VIEW };
        var stickTransforms = new Map(), stickParts = new Map(), pickShapes = new Map();
        var lastToScreen = null;
        var frame = 0, lastClickWasDrag = false;

        // The host hears of the first failure, after the call that met it.
        var hostTold = false;
        function fail() {
            if (hostTold || disposed) return;
            hostTold = true;
            setTimeout(function () { if (!disposed && api.onFailed) api.onFailed(); }, 0);
        }

        // The model's own place: the recentering, its scale, the yaw and
        // the pitch, in that order (161-173).
        function visualMatrix() {
            if (!currentModel) return identity();
            var place = placement(currentModel.bounds, currentModel.modelScale);
            return mul(turnX(modelPitch), mul(turnZ(modelYaw), place));
        }

        function viewSize() { return [canvas.clientWidth, canvas.clientHeight]; }

        // ApplyDefaultCamera (215-224).
        function applyDefaultCamera() {
            var size = viewSize();
            var f = fit(modelOutline, size[0], size[1], touchRow && touchRow.room);
            camera.position = cameraAt(f.distance, f.lift);
            camera.look = LOOK.slice();
            camera.up = UP.slice();
            camera.fieldOfView = FIELD_OF_VIEW;
            needsDraw = true;
        }

        // The page's row of touch sensors at the view's foot, or null
        // (pad-mappings.js, placeTouch): the model and the labels end above
        // it.
        function keepClear(row) {
            if (disposed) return;
            var was = touchRow;
            touchRow = row;
            if ((was && was.room) !== (row && row.room) && cameraIsDefault) applyDefaultCamera();
            reprojectAnnotations();
        }

        // Bind (230-244).
        function bind(pad) {
            if (disposed) return;
            if (offVm) {
                offVm();
                offVm = null;
            }
            vm = pad || null;
            if (vm) {
                startFrames();
                var m = window.padforge && window.padforge.model;
                if (m && vm.$id !== undefined) offVm = m.on(vm, "*", onVmPropertyChanged);
                watchShells();
                ensureModel();
                rebuildAnnotations();
            }
        }

        // ShellCatalog.Changed: the user's list or one of its files
        // changed. A view that shows one of them draws it anew.
        var offShells = [];
        function watchShells() {
            leaveShells();
            var m = window.padforge && window.padforge.model, root = m && m.root ? m.root() : null;
            if (!root || !m.on) return;
            function hear(o, prop) {
                if (o && o.$id !== undefined) offShells.push(m.on(o, prop, function () {
                    watchShells();
                    ensureModel();
                }));
            }
            hear(root, "Shells");
            if (!root.Shells) return;
            hear(root.Shells, "*");
            (Array.isArray(root.Shells.Families) ? root.Shells.Families : []).forEach(function (f) { hear(f, "*"); });
        }

        function leaveShells() {
            offShells.forEach(function (off) { off(); });
            offShells = [];
        }

        // OnVmPropertyChanged (246-286).
        function onVmPropertyChanged(value, prop) {
            if (prop === "OutputType" || prop === "ProfileId" || prop === "Model3DAppearances") {
                ensureModel();
                return;
            }
            if (prop === "CurrentRecordingTarget") {
                var target = vm ? vm.CurrentRecordingTarget : null;
                updateFlashTarget(target);
                showArrowForTarget(target);
                return;
            }
            if (IGNORED[prop]) return;
            dirty = true;
        }

        // EnsureModel (340-429). The model's bundle arrives later, and a
        // load the pad no longer wants is dropped.
        function ensureModel() {
            if (!vm) return;
            // Without a list in hand the view asks for it once more.
            if (lookList === null || (!looks && !askedAgain)) {
                if (lookList !== null) askedAgain = true;
                appearanceList().then(function () { if (!disposed) ensureModel(); });
                return;
            }
            var needed = assetFolders(vm.ProfileId, vm.OutputType).name3D;
            // The appearance (359): a family's colorway has a bundle of
            // its own, so the key holds the colorway as the guard does.
            var look = resolveAppearance(needed);
            var key = look && look.keys[look.at] ? look.keys[look.at] : bundleKey(needed);
            var extra = hasExtraControls(needed, vm.ProfileId);
            if ((currentModel || loading) && currentKey === key && currentExtra === extra) {
                // The list may have changed around the one drawn.
                currentLook = look;
                updateAppearancePicker(look);
                return;
            }
            currentLook = look;
            updateAppearancePicker(look);
            // Another shell over the model that is drawn: the model stays,
            // as the camera and the turn do, and takes the new pictures.
            if (currentModel && stage && currentExtra === extra && bundleOf(currentKey) === bundleOf(key)
                && window.BoxShellPaint && window.BoxShellPaint.base(needed)) {
                currentKey = key;
                var turn = painting = {};
                stage.dress(currentModel, shellOf(key), function () { return painting === turn && !disposed; }, true).then(function () {
                    if (painting === turn) needsDraw = true;
                }).catch(function () { if (painting === turn) fail(); });
                return;
            }
            stickTransforms.clear();
            stickParts.clear();
            pickShapes.clear();
            lastToScreen = null;
            triggerAngleLeft = 0;
            triggerAngleRight = 0;
            removeArrow();
            dropModel();
            currentKey = key;
            currentExtra = extra;
            if (!stage) {
                fail();
                return;
            }
            var ticket = loading = {};
            bundle(key).then(function (b) {
                if (loading !== ticket || disposed) return null;
                var model = buildModel(b, extra);
                var wanted = function () { return loading === ticket && !disposed; };
                return stage.takeTextures(model, wanted)
                    .then(function () { if (shellOf(key) && wanted()) return stage.dress(model, shellOf(key), wanted, true); })
                    .then(function () { return model; });
            }).then(function (model) {
                if (!model || loading !== ticket || disposed) return;
                loading = null;
                currentModel = model;
                var place = placement(model.bounds, model.modelScale);
                modelOutline = measure(model, place);
                if (cameraIsDefault) applyDefaultCamera();
                buildTouchpadFingerVisuals();
                dirty = true;
                needsDraw = true;
                rebuildAnnotations();
                // A recording that started while the model loaded flashes
                // on the model now, with its quadrant and its arrow.
                if (vm && vm.CurrentRecordingTarget) {
                    updateFlashTarget(vm.CurrentRecordingTarget);
                    showArrowForTarget(vm.CurrentRecordingTarget);
                }
            }).catch(function () {
                if (loading !== ticket) return;
                loading = null;
                fail();
            });
        }

        function dropModel() {
            if (currentModel && stage) {
                currentModel.groups.forEach(function (g) {
                    g.children.forEach(function (geo) { [geo.mesh, geo.whole, geo.laid, geo.sheet].forEach(stage.dropMesh); });
                });
            }
            [finger0, finger1, arrowVisual, quadrantRingVisual, hoverQuadrantVisual].forEach(function (v) {
                if (v && stage) stage.dropMesh(v.mesh);
            });
            currentModel = null;
            loading = null;
            painting = null;
            finger0 = finger1 = null;
            arrowVisual = null;
            quadrantRingVisual = null;
            quadrantRingMaterial = null;
            hoverGroup = null;
            hoverQuadrant = null;
            hoverQuadrantVisual = null;
            touchpadHighlightMaterial = null;
            touchpadCurrentlyHighlighted = false;
            modelOutline = null;
            needsDraw = true;
        }

        // An overlay: a mesh of its own under the model's place, as a
        // ModelVisual3D child of the model's visual.
        function overlay(mesh, material, offset) {
            return { mesh: mesh, material: material, back: material, offset: offset || null };
        }

        // BuildTouchpadFingerVisuals (435-458) and CreateFingerSphere
        // (485-502): two spheres, parked far off while no finger is down.
        function buildTouchpadFingerVisuals() {
            finger0 = finger1 = null;
            touchpadHighlightMaterial = null;
            touchpadCurrentlyHighlighted = false;
            if (!currentModel || !currentModel.parts.Touchpad) return;
            touchpadHighlightMaterial = makeTouchpadHighlight();
            finger0 = overlay(sphereMesh([0, 0, 0], 2.5, 12, 8), diffuse(solidBrush([0xE6, 0xFF, 0x66, 0x00])), [0, -10000, 0]);
            finger1 = overlay(sphereMesh([0, 0, 0], 2.5, 12, 8), diffuse(solidBrush([0xE6, 0x00, 0x66, 0xFF])), [0, -10000, 0]);
        }

        // MakeTouchpadHighlight (460-468): solid accent, fully opaque.
        function makeTouchpadHighlight() {
            var a = resolveAccentColor();
            return diffuse(solidBrush([0xFF, a[1], a[2], a[3]]));
        }

        // RetintTouchpadHighlight (470-483): the touchpad click's highlight
        // made again in the accent in force, and put on the touchpad while
        // the click is held.
        function retintTouchpadHighlight() {
            if (!touchpadHighlightMaterial) return;
            touchpadHighlightMaterial = makeTouchpadHighlight();
            var pad = currentModel && currentModel.parts.Touchpad;
            var geo = pad && pad.children.length ? pad.children[0] : null;
            if (touchpadCurrentlyHighlighted && geo) {
                geo.material = touchpadHighlightMaterial;
                geo.back = touchpadHighlightMaterial;
            }
        }

        // UpdateTouchpadPreview3D (515-554).
        function updateTouchpadPreview3D() {
            var m = currentModel;
            if (!m || !m.parts.Touchpad || !vm) return;
            var pad = m.parts.Touchpad;
            var clickPressed = !m.parts.TouchpadRight && !!vm.TouchpadClickPressed;
            var geo = pad.children[0];
            if (clickPressed !== touchpadCurrentlyHighlighted && geo) {
                if (clickPressed && touchpadHighlightMaterial) {
                    geo.material = touchpadHighlightMaterial;
                    geo.back = touchpadHighlightMaterial;
                    touchpadCurrentlyHighlighted = true;
                } else if (m.defaults.has(pad)) {
                    var def = m.defaults.get(pad);
                    geo.material = def;
                    geo.back = def;
                    touchpadCurrentlyHighlighted = false;
                }
            }
            positionFingerSphere(finger0, !!vm.TouchpadFinger0Down, +vm.TouchpadFinger0X || 0, +vm.TouchpadFinger0Y || 0, m.surfaces[0], m);
            positionFingerSphere(finger1, !!vm.TouchpadFinger1Down, +vm.TouchpadFinger1X || 0, +vm.TouchpadFinger1Y || 0, m.surfaces[1], m);
        }

        // PositionFingerSphere (556-590).
        function positionFingerSphere(v, down, normX, normY, surface, model) {
            if (!v) return;
            if (!surface || !(surface.extentU > 0) || !(surface.extentV > 0) || !down) {
                v.offset = [0, -10000, 0];
                return;
            }
            var xi = model.insets[0], zt = model.insets[1], zb = model.insets[2];
            var u = xi + f32(normX) * (1.0 - 2 * xi);
            var w = zt + f32(normY) * (1.0 - zt - zb);
            v.offset = surfaceAt(surface, u, w, 1.5);
        }

        // OnRendering (596-638), on every frame the view is shown.
        function onRendering() {
            trackWhereTheModelIsDrawn();
            if (!dirty || !vm || !currentModel) return;
            dirty = false;
            needsDraw = true;
            var m = currentModel, r = m.rotation;
            highlightButtons();
            updateJoystick(vm.RawThumbLX, vm.RawThumbLY, m.parts.LeftThumbRing, m.parts.LeftThumb, r.stickLeft, r.stickMaxDeg);
            updateJoystick(vm.RawThumbRX, vm.RawThumbRY, m.parts.RightThumbRing, m.parts.RightThumb, r.stickRight, r.stickMaxDeg);
            triggerAngleLeft = updateTrigger(vm.LeftTrigger, m.parts.LeftShoulderTrigger, r.triggerLeft, r.triggerMaxDeg, triggerAngleLeft);
            triggerAngleRight = updateTrigger(vm.RightTrigger, m.parts.RightShoulderTrigger, r.triggerRight, r.triggerMaxDeg, triggerAngleRight);
            updateTouchpadPreview3D();
            updateAnnotationChipLights();
        }

        function held(role) { return !!(vm && vm[role]); }

        // HighlightButtons (725-795).
        function highlightButtons() {
            var m = currentModel;
            var hoverTarget = hoverGroup ? m.clickTarget(hoverGroup) : null;
            ROLES.forEach(function (prop) {
                var groups = m.buttonMap.get(prop);
                if (!groups) return;
                var pressed = held(prop);
                if (prop === hoverTarget) return;
                groups.forEach(function (group) {
                    var geo = group.children[0];
                    if (!geo) return;
                    var isStick = group === m.parts.LeftThumbRing || group === m.parts.RightThumbRing
                        || group === m.parts.LeftThumb || group === m.parts.RightThumb || isShoulderButtonGroup(group);
                    var ours = (m.defaults.has(group) && geo.material === m.defaults.get(group))
                        || (m.highlights.has(group) && geo.material === m.highlights.get(group));
                    if (!isStick && !ours) return;
                    if (group === hoverGroup) return;
                    if (pressed && m.highlights.has(group)) {
                        setGroupHighlight(group, geo, m.highlights.get(group));
                    } else if (m.defaults.has(group)) {
                        var def = m.defaults.get(group);
                        geo.material = def;
                        geo.back = def;
                        restoreRiderFlash(group, geo);
                    }
                });
            });
        }

        // StickParts (823-838).
        function stickPartsOf(ring, thumb, buttonRole) {
            var cached = stickParts.get(ring);
            if (cached) return cached;
            var parts = [ring];
            if (thumb && thumb !== ring) parts.push(thumb);
            var registered = currentModel.buttonMap.get(buttonRole);
            if (registered) registered.forEach(function (g) { if (g && parts.indexOf(g) < 0) parts.push(g); });
            stickParts.set(ring, parts);
            return parts;
        }

        // A stick's tilt (916-922): about the up axis through the pivot,
        // then about the across axis through it, the first turn first.
        function tiltMatrix(pivot, aboutUp, aboutAcross) {
            return mul(about(pivot, turnX(aboutAcross)), about(pivot, turnZ(aboutUp)));
        }

        // StickAngles (ControllerPose.cs 13-18), in float32 as there.
        function stickAngles(rawX, rawY, maxDeg) {
            var nx = f32(f32(rawX) / 32767), ny = f32(f32(rawY) / 32767);
            return [f32(maxDeg * nx), f32(-maxDeg * ny)];
        }

        // TriggerAngle (ControllerPose.cs 23).
        function triggerAngle(pull, maxDeg) { return f32(-maxDeg * f32(pull)); }

        // UpdateJoystick (840-940).
        function updateJoystick(rawX, rawY, thumbRing, thumb, rotationPoint, maxAngleDeg) {
            if (!thumbRing) return;
            var m = currentModel;
            rawX = +rawX || 0;
            rawY = +rawY || 0;
            var normX = f32(rawX / 32767), normY = f32(rawY / 32767);
            var btnProp = thumbRing === m.parts.LeftThumbRing ? "LeftThumbButton" : "RightThumbButton";
            var buttonOwned = held(btnProp) || (hoverGroup && m.clickTarget(hoverGroup) === btnProp) || flashTarget === btnProp;
            if (!buttonOwned) {
                var moved = Math.abs(normX) > STICK_GLOWS_FROM || Math.abs(normY) > STICK_GLOWS_FROM;
                var factor = Math.max(Math.abs(normX), Math.abs(normY));
                var touched = !!(vm && (btnProp === "LeftThumbButton" ? vm.LeftStickTouch : vm.RightStickTouch));
                if (touched) {
                    moved = true;
                    factor = Math.max(factor, STICK_TOUCH_GLOW);
                }
                var grade = function (grp) {
                    var def = m.defaults.get(grp), hl = m.highlights.get(grp);
                    grp.children.forEach(function (g2) {
                        if (moved && def && hl)
                            g2.material = gradientHighlight(g2, riderDefault(g2), hl, factor, m.riders.has(g2));
                        else if (riderDefaults.has(g2))
                            g2.material = riderDefaults.get(g2);
                    });
                };
                grade(thumbRing);
                var lit = m.buttonMap.get(btnProp);
                if (lit) lit.forEach(function (part) { if (part && part !== thumbRing) grade(part); });
            }
            var angles = stickAngles(rawX, rawY, maxAngleDeg);
            var st = stickTransforms.get(thumbRing);
            if (!st) {
                st = { m: identity(), pivot: rotationPoint, lastX: NaN, lastY: NaN };
                stickTransforms.set(thumbRing, st);
                stickPartsOf(thumbRing, thumb, btnProp).forEach(function (part) { part.transform = st; });
            }
            if (st.lastX !== angles[0] || st.lastY !== angles[1]) {
                st.m = tiltMatrix(rotationPoint, angles[0], angles[1]);
                st.lastX = angles[0];
                st.lastY = angles[1];
                if (thumbRing.transform !== st)
                    stickPartsOf(thumbRing, thumb, btnProp).forEach(function (part) { part.transform = st; });
            }
        }

        // UpdateTrigger (950-991). Returns the angle the trigger keeps.
        function updateTrigger(triggerNorm, triggerModel, rotationPoint, maxAngleDeg, prevAngle) {
            if (!triggerModel) return prevAngle;
            if (triggerModel === hoverGroup) return prevAngle;
            var m = currentModel;
            var value = f32(+triggerNorm || 0);
            var def = m.defaults.get(triggerModel), hl = m.highlights.get(triggerModel);
            triggerModel.children.forEach(function (g2) {
                if (value > TRIGGER_GLOWS_FROM && def && hl)
                    g2.material = gradientHighlight(g2, riderDefault(g2), hl, value, m.riders.has(g2));
                else if (riderDefaults.has(g2))
                    g2.material = riderDefaults.get(g2);
            });
            var angle = triggerAngle(+triggerNorm || 0, maxAngleDeg);
            if (Math.abs(f32(angle - prevAngle)) < f32(0.01)) return prevAngle;
            triggerModel.transform = { m: about(rotationPoint, turnX(angle)) };
            return angle;
        }

        // IsShoulderButtonGroup (2076-2083).
        function isShoulderButtonGroup(group) {
            return ["LeftShoulder", "RightShoulder"].some(function (key) {
                var l = currentModel.buttonMap.get(key);
                return !!l && l.length > 0 && l[0] === group;
            });
        }

        // SetGroupHighlight (2085-2090): a stick's ring and a bumper glow
        // whole.
        function setGroupHighlight(group, primary, hlMat) {
            var m = currentModel;
            return setGroupHighlightGlow(group, primary, hlMat,
                group === m.parts.LeftThumbRing || group === m.parts.RightThumbRing || isShoulderButtonGroup(group),
                m.riders, m.covering);
        }

        function restoreRiderFlash(group, primary) { restoreRiders(group, primary, currentModel.riders); }

        // ---- What the frame draws ----

        function items() {
            var out = [];
            if (!currentModel) return out;
            var visual = visualMatrix();
            currentModel.scene.forEach(function (g) {
                var world = g.transform ? mul(visual, g.transform.m) : visual;
                g.children.forEach(function (geo) {
                    out.push({ mesh: geo.mesh, material: geo.material, back: geo.back, world: world, geo: geo, group: geo.group });
                });
            });
            // The visual's children after its content, in the order they
            // were added: the finger spheres, then the overlays.
            [finger0, finger1, arrowVisual, quadrantRingVisual, hoverQuadrantVisual].forEach(function (v) {
                if (!v) return;
                var world = v.offset ? mul(visual, translation(v.offset[0], v.offset[1], v.offset[2])) : visual;
                out.push({ mesh: v.mesh, material: v.material, back: v.back, world: world, geo: null, group: null });
            });
            return out;
        }

        function draw() {
            var dpr = window.devicePixelRatio || 1;
            var size = viewSize();
            var w = Math.max(0, Math.round(size[0] * dpr)), h = Math.max(0, Math.round(size[1] * dpr));
            if (w !== canvas.width || h !== canvas.height) {
                canvas.width = w;
                canvas.height = h;
            }
            var fr = frameFor(camera, size[0], size[1], items());
            if (fr) fr.lights = PAGE_LIGHTS;
            stage.draw(fr);
        }

        // The view's frames: each one runs OnRendering and draws when
        // anything changed. A hidden page draws nothing (596-607).
        function startFrames() {
            if (!frame && !disposed) frame = requestAnimationFrame(tick);
        }

        function tick() {
            frame = 0;
            if (disposed || !stage || stage.isLost()) return;
            if (!vm && !currentModel) return;
            frame = requestAnimationFrame(tick);
            if (document.hidden || !canvas.isConnected || !canvas.clientWidth || !canvas.clientHeight) return;
            onRendering();
            if (needsDraw) {
                needsDraw = false;
                draw();
            }
        }

        // ---- Where a control is drawn (1913-1976) ----

        // TryGetToScreen (1920-1931).
        function toScreen() {
            var size = viewSize();
            if (!(size[0] >= 1) || !(size[1] >= 1)) return null;
            return mul(screenMatrix(camera, size[0], size[1]), visualMatrix());
        }

        // TrackWhereTheModelIsDrawn (1936-1942).
        function trackWhereTheModelIsDrawn() {
            if (!api.onPickBoundsChanged || !currentModel) return;
            var t = toScreen();
            if (!t || sameMatrix(t, lastToScreen)) return;
            lastToScreen = t;
            api.onPickBoundsChanged();
        }

        // TryGetPickBounds (1949-1976). The canvas fills the host, so the
        // view's own coordinates are the host's (PicturePick.TryMap).
        function pickBounds(target) {
            if (!target || !currentModel) return null;
            if (target.indexOf("Raw") === 0) {
                var map = window.BoxNintendoMap;
                target = map ? map.artRole(map.toPreview(target, vm ? vm.ProfileId : null)) : null;
                if (!target) return null;
            }
            var parts = resolveFlashGroups(target);
            if (!parts || !parts.length) {
                var named = endsWith(target, "Neg") ? target.substring(0, target.length - 3) : target;
                var anchor = resolveAnnotationAnchor(named);
                if (!anchor) return null;
                parts = [anchor];
            }
            var t = toScreen();
            if (!t) return null;
            var shape = pickShapes.get(target);
            if (!shape) {
                shape = readShape(currentModel, parts);
                pickShapes.set(target, shape);
            }
            var box = shapeBox(shape, t);
            if (!box) return null;
            return { x: box.x + canvas.offsetLeft, y: box.y + canvas.offsetTop, width: box.width, height: box.height, round: isRound(box) };
        }

        // ResolveAnnotationAnchor (ControllerModelView.Annotations.cs 283-305).
        function resolveAnnotationAnchor(targetSettingName) {
            if (targetSettingName.indexOf("Raw") === 0) {
                var map = window.BoxNintendoMap;
                targetSettingName = map ? map.toPreview(targetSettingName, vm ? vm.ProfileId : null) : null;
                if (targetSettingName == null) return null;
            }
            var m = currentModel;
            var groups = m.buttonMap.get(targetSettingName);
            if (groups && groups.length) return groups[0];
            switch (targetSettingName) {
                case "LeftThumbAxisX": case "LeftThumbAxisY": return m.parts.LeftThumb;
                case "RightThumbAxisX": case "RightThumbAxisY": return m.parts.RightThumb;
                case "LeftTrigger": return m.parts.LeftShoulderTrigger;
                case "RightTrigger": return m.parts.RightShoulderTrigger;
                default: return null;
            }
        }

        // ---- The annotation overlay (ControllerModelView.Annotations.cs) ----
        // A steel chip for each row with a source whose control the model
        // has, at the picture's edge, with a cold leader to the control's
        // projected middle, lit by the control's output. The chip picks its
        // row through the host (onAnnotationChipNavigate) and, hovered,
        // shows the row's wiring in a strip at the picture's foot. It is on
        // while the host says (setAnnotationsEnabled, pushed on bind,
        // PadPage.xaml.cs 1676), and the toggle tells the host
        // (onAnnotationsToggled, 1718-1722). The chips and the readout are
        // the 2D view's (pages/pad-mappings.js, pad-mappings.css), and so is
        // the chip's tooltip, which reads the chip's row from wiringOf.
        var annotationsOn = false, annotationDragHidden = false, annotationTimer = 0;
        var legend = null, legendToggle = null;
        var ANNOTATION_TICK_MS = 150; // _annotationTimer (86-90)

        function legendLayer() {
            if (legend) return legend;
            var layer = document.createElement("div");
            layer.className = "pv-legend";
            layer.hidden = true;
            var lines = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            lines.setAttribute("class", "pv-legend-lines");
            lines.setAttribute("aria-hidden", "true");
            layer.appendChild(lines);
            var strip = document.createElement("div");
            strip.className = "pv-legend-strip";
            strip.hidden = true;
            layer.appendChild(strip);
            legend = { layer: layer, lines: lines, strip: strip, chips: [], offs: [], queued: false, shown: null };
            return legend;
        }

        // AnnotationsEnabled (76-109): on, the layer shows, unless a drag
        // hides it, the clock runs and the chips are made again. Off, they go.
        function setAnnotationsEnabled(on) {
            annotationsOn = !!on;
            var lg = legendLayer();
            if (annotationsOn) {
                lg.layer.hidden = false;
                lg.layer.style.visibility = annotationDragHidden ? "hidden" : "";
                startAnnotationClock();
                rebuildAnnotations();
            } else {
                stopAnnotationClock();
                clearAnnotationVisuals();
                lg.layer.hidden = true;
            }
            updateAnnotationToggleChrome();
        }
        api.setAnnotationsEnabled = setAnnotationsEnabled;

        // AnnotationToggle_Click (111-115).
        function annotationToggleClick(e) {
            if (e) e.stopPropagation();
            setAnnotationsEnabled(!annotationsOn);
            if (api.onAnnotationsToggled) api.onAnnotationsToggled(annotationsOn);
        }

        // UpdateAnnotationToggleChrome (120-135).
        function updateAnnotationToggleChrome() {
            if (legendToggle) legendToggle.classList.toggle("on", annotationsOn);
        }

        // The clock (46-60, AnnotationTick 859-881): a look every 150 ms
        // while the view is on and can be seen, and one when it can be seen
        // again. The chips are placed again only when what they are placed
        // by changed since the last look: the picture's place, the layer's
        // size, the corner tools or the chips themselves. The sticks and the
        // triggers move no anchor.
        var lastLook = null;
        function startAnnotationClock() {
            if (annotationTimer || disposed) return;
            annotationTimer = setInterval(annotationTick, ANNOTATION_TICK_MS);
            setTimeout(annotationTick, 0);
        }
        function stopAnnotationClock() {
            if (annotationTimer) clearInterval(annotationTimer);
            annotationTimer = 0;
        }
        function annotationTick() {
            if (!annotationsOn || !vm || !currentModel || disposed) return;
            if (document.visibilityState === "hidden" || !canvas.isConnected) return;
            if (annotationDragHidden || !legend) return;
            var t = toScreen(), layer = legend.layer;
            var look = t && { t: t, chips: legend.chips, size: [layer.clientWidth, layer.clientHeight,
                cornerTools ? cornerTools.offsetHeight : 0, canvas.offsetLeft, canvas.offsetTop].concat(pickedTargets()).join() };
            if (look && lastLook && look.chips === lastLook.chips && look.size === lastLook.size && sameMatrix(t, lastLook.t)) return;
            lastLook = look;
            reprojectAnnotations();
        }
        // A font that comes late changes the chips' widths.
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { lastLook = null; });

        // ClearAnnotationVisuals (219-226).
        function clearAnnotationVisuals() {
            if (!legend) return;
            legend.offs.forEach(function (off) { off(); });
            legend.offs = [];
            legend.chips.forEach(function (c) {
                if (c.el.parentNode) c.el.parentNode.removeChild(c.el);
                if (c.leader.parentNode) c.leader.parentNode.removeChild(c.leader);
            });
            legend.chips = [];
            legend.strip.hidden = true;
            legend.shown = null;
        }

        // RebuildAnnotations (161-199): a chip for each row with a source
        // whose control resolves, every anchored row heard, and the pad's
        // rows (OnAnnotationRowPropertyChanged 231-257, QueueAnnotationRebuild
        // 259-269).
        function rebuildAnnotations() {
            // The keyboard stays on the chip of the control it was on.
            var held = legend && legend.chips.filter(function (c) { return c.el === document.activeElement; })[0];
            clearAnnotationVisuals();
            if (!annotationsOn || !vm || !currentModel || !legend) return;
            var m = window.padforge && window.padforge.model, lg = legend;
            function hear(obj, prop, fn) { if (m && obj && obj.$id !== undefined) lg.offs.push(m.on(obj, prop, fn)); }
            function queue() {
                if (lg.queued) return;
                lg.queued = true;
                setTimeout(function () {
                    lg.queued = false;
                    if (legend === lg && !disposed) rebuildAnnotations();
                }, 0);
            }
            hear(vm, "Mappings", queue);
            (Array.isArray(vm.Mappings) ? vm.Mappings : []).forEach(function (row) {
                if (!row || !row.TargetSettingName) return;
                var anchor = resolveAnnotationAnchor(row.TargetSettingName);
                if (!anchor) return;
                ["SourceDescriptor", "IsMapped", "HasAnySource"].forEach(function (p) { hear(row, p, queue); });
                hear(row, "SourceDisplayText", function () { if (lg.shown === row) showAnnotationDetail(row); });
                if (row.HasAnySource !== true) return;
                lg.chips.push(createAnnotationChip(row, anchor));
            });
            reprojectAnnotations();
            if (held) lg.chips.forEach(function (c) { if (c.row.TargetSettingName === held.row.TargetSettingName) c.el.focus({ preventScroll: true }); });
        }

        // CreateAnnotationChip (657-708) and AnnotationChip_MouseLeftButtonUp
        // (710-717). The chip's words are its output's name (586-589). The
        // keyboard reaches a chip too, presses it with Enter or Space and
        // shows its readout as the pointer does.
        function createAnnotationChip(row, anchor) {
            var lg = legend;
            var el = document.createElement("div");
            el.className = "pv-legend-chip";
            el.wiringOf = row;
            el.hidden = true;
            var words = document.createElement("span");
            words.className = "pv-legend-words";
            words.textContent = String(row.TargetLabel || "").trim();
            el.appendChild(words);
            var leader = document.createElementNS("http://www.w3.org/2000/svg", "line");
            leader.setAttribute("class", "pv-legend-leader");
            leader.style.display = "none";
            lg.lines.appendChild(leader);
            lg.layer.appendChild(el);
            el.addEventListener("click", function (e) {
                e.stopPropagation();
                if (api.onAnnotationChipNavigate) api.onAnnotationChipNavigate(row.TargetSettingName);
            });
            el.addEventListener("mouseenter", function () { showAnnotationDetail(row); });
            el.addEventListener("mouseleave", hideAnnotationDetail);
            el.tabIndex = 0;
            el.setAttribute("role", "button");
            el.addEventListener("keydown", function (e) {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                if (!e.repeat) el.click();
            });
            el.addEventListener("focus", function () { showAnnotationDetail(row); });
            el.addEventListener("blur", hideAnnotationDetail);
            var chip = { row: row, anchor: anchor, el: el, words: words, leader: leader, step: -1, at: null };
            lightChip(chip, chipStep(row.TargetSettingName));
            return chip;
        }

        // ShowAnnotationDetail, HideAnnotationDetail and
        // PositionAnnotationDetailStrip (619-655).
        function showAnnotationDetail(row) {
            var lg = legend;
            if (!lg) return;
            var w = lg.layer.clientWidth, edge = LEGEND.edgeMargin;
            var budget = Math.max(104, Math.max(120, w - 2 * edge) - 16);
            lg.strip.textContent = "";
            lg.strip.appendChild(annotationDetail(row, vm, budget));
            lg.strip.style.maxWidth = Math.max(120, w - 2 * edge) + "px";
            lg.strip.hidden = false;
            lg.strip.style.left = Math.max(8, (w - lg.strip.offsetWidth) / 2) + "px";
            lg.strip.style.top = legendDetailTop(lg.layer.clientHeight, lg.strip.offsetHeight, touchRow) + "px";
            lg.shown = row;
        }
        function hideAnnotationDetail() {
            if (!legend) return;
            legend.strip.hidden = true;
            legend.shown = null;
        }

        // ProjectAnnotationAnchor (728-754): a group's middle taken through
        // the model's place and the camera to the view, in the host's
        // pixels, or null for a point at or behind the eye.
        function projectAnnotationAnchor(group, t) {
            if (!group || !t) return null;
            var c = meshCentroid(group);
            var w = t[3] * c[0] + t[7] * c[1] + t[11] * c[2] + t[15];
            if (!(w > 0)) return null;
            var x = (t[0] * c[0] + t[4] * c[1] + t[8] * c[2] + t[12]) / w;
            var y = (t[1] * c[0] + t[5] * c[1] + t[9] * c[2] + t[13]) / w;
            if (!isFinite(x) || !isFinite(y)) return null;
            return { x: x + canvas.offsetLeft, y: y + canvas.offsetTop };
        }

        // ReprojectAnnotations (770-812): each chip shown only for a control
        // in the picture, in the column of the side the camera sees it on. That
        // side does not come from the projected place, which moves with the
        // picture's size, and a control in the exact middle counts as right
        // (ProjectAnnotationAnchor, 732-768). The picture takes the height its
        // labels need in the view it opens with: turning the controller moves
        // labels from one side to the other, and a picture that grew with them
        // would move the page under the pointer.
        function reprojectAnnotations() {
            if (!annotationsOn || annotationDragHidden || !vm || !currentModel || !legend) return;
            var lg = legend, w = lg.layer.clientWidth, hgt = lg.layer.clientHeight;
            if (w < 40 || hgt < 40) return;
            lg.lines.setAttribute("width", w);
            lg.lines.setAttribute("height", hgt);
            var t = toScreen(), place = visualMatrix(), toRight = norm(cross(camera.look, camera.up)), left = [], right = [];
            lg.chips.forEach(function (chip) {
                var p = projectAnnotationAnchor(chip.anchor, t);
                var shown = !!p && p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= hgt;
                chip.el.hidden = !shown;
                chip.leader.style.display = shown ? "" : "none";
                if (!shown) return;
                chip.at = p;
                var fromEye = sub(apply(place, meshCentroid(chip.anchor)), camera.position);
                (dot(fromEye, toRight) < -1e-3 ? left : right).push(chip);
            });
            var corner = legendCorner(cornerTools, cornerButtons), picked = pickedTargets();
            var need = Math.max(legendLayoutColumn(left, true, w, hgt, corner.left, touchRow, picked),
                legendLayoutColumn(right, false, w, hgt, corner.right, touchRow, picked));
            if (cameraIsDefault && modelYaw === 0 && modelPitch === 0) legendNeeds(lg.layer, need);
        }

        // The targets of the picked control, whose label comes first in a
        // picture too low for them all (PickedTargets, PadViewModel.Sections.cs).
        function pickedTargets() { return typeof api.pickedTargets === "function" ? api.pickedTargets() : []; }

        // UpdateAnnotationChipLights and LightChip (883-903).
        function updateAnnotationChipLights() {
            if (!annotationsOn || !vm || !legend) return;
            legend.chips.forEach(function (chip) { lightChip(chip, chipStep(chip.row.TargetSettingName)); });
        }
        function lightChip(chip, step) {
            if (chip.step === step) return;
            chip.step = step;
            tagPaint(chip.el, chip.words, step);
        }

        // ChipStep (905-918), with GetButtonState (797-800) over the roles
        // the view reads (ButtonReaderByName, 693-694).
        function chipStep(target) {
            if (!target || !vm) return 0;
            if (target.indexOf("Raw") === 0) {
                var map = window.BoxNintendoMap;
                target = map ? map.toPreview(target, vm.ProfileId) : null;
                if (target == null) return 0;
            }
            var level = tagAnalogLevel(vm, target);
            return tagStepOf(level != null ? level : (ROLES.indexOf(target) >= 0 && vm[target] === true ? 1 : 0));
        }

        // SetAnnotationsDragHidden (920-935): hidden while a drag turns,
        // pans or zooms the model, and back with one projection when it ends.
        function setAnnotationsDragHidden(hidden) {
            annotationDragHidden = !!hidden;
            if (!annotationsOn || !legend) return;
            if (annotationDragHidden) {
                legend.layer.style.visibility = "hidden";
            } else {
                legend.layer.style.visibility = "";
                reprojectAnnotations();
            }
        }

        // TeardownAnnotations (205-217): the clock stopped, the chips gone,
        // and the legend off until the host pushes its state on the next
        // bind.
        function teardownAnnotations() {
            stopAnnotationClock();
            clearAnnotationVisuals();
            annotationsOn = false;
            annotationDragHidden = false;
            if (legend) {
                legend.layer.hidden = true;
                legend.layer.style.visibility = "";
            }
            updateAnnotationToggleChrome();
        }

        // ---- Hover (1303-1483) ----

        function hitsAt(x, y) {
            var size = viewSize();
            return findHits(items(), camera, size[0], size[1], x, y);
        }

        // UpdateHoverHighlight (1303-1346).
        function updateHoverHighlight(x, y) {
            if (!currentModel) return;
            var hits = hitsAt(x, y);
            for (var i = 0; i < hits.length; i++) {
                var hit = hits[i];
                var q = tryResolveQuadrantHit(hit.item, hit.position);
                if (q.hit) {
                    if (q.target === hoverQuadrant) return;
                    clearHover();
                    hoverQuadrant = q.target;
                    showHoverQuadrant(q.target);
                    canvas.style.cursor = "pointer";
                    return;
                }
                var g = hit.item.group;
                if (g && currentModel.clickTarget(g) !== null && g.children.indexOf(hit.item.geo) >= 0) {
                    if (hoverGroup === g) return;
                    clearHover();
                    hoverGroup = g;
                    applyHoverHighlight(g);
                    canvas.style.cursor = "pointer";
                    return;
                }
            }
            clearHover();
        }

        // ApplyHoverHighlight (1368-1378).
        function applyHoverHighlight(group) {
            if (!currentModel) return;
            resolveTargetGroups(group).forEach(function (g) {
                var geo = g.children[0];
                if (!geo) return;
                if (currentModel.highlights.has(g)) setGroupHighlight(g, geo, currentModel.highlights.get(g));
            });
            needsDraw = true;
        }

        // ResolveTargetGroups (1384-1391).
        function resolveTargetGroups(group) {
            var target = currentModel.clickTarget(group);
            var list = target !== null ? currentModel.buttonMap.get(target) : null;
            if (list && list.indexOf(group) >= 0) return list;
            return [group];
        }

        // RestoreHoverGroup (1393-1424).
        function restoreHoverGroup(group) {
            if (!currentModel || !group) return;
            resolveTargetGroups(group).forEach(function (g) {
                var geo = g.children[0];
                if (!geo) return;
                if (flashTarget !== null) {
                    var flashGroups = resolveFlashGroups(flashTarget);
                    if (flashGroups && flashGroups.indexOf(g) >= 0) return;
                }
                if (currentModel.defaults.has(g)) {
                    var def = currentModel.defaults.get(g);
                    geo.material = def;
                    geo.back = def;
                }
                restoreRiderFlash(g, geo);
            });
            needsDraw = true;
        }

        // ShowHoverQuadrant (1426-1459).
        function showHoverQuadrant(target) {
            removeHoverQuadrant();
            if (!currentModel) return;
            var s = tryFindQuadrantSurface(target);
            if (!s) return;
            var mesh = buildClippedQuadrantMesh(s.surface, meshCentroid(s.surface), s.isX, s.isNeg);
            if (!mesh.vertices) return;
            var a = resolveAccentColor();
            hoverQuadrantVisual = overlay(mesh, diffuse(solidBrush([120, a[1], a[2], a[3]])));
            needsDraw = true;
        }

        function removeHoverQuadrant() {
            if (hoverQuadrantVisual) {
                if (stage) stage.dropMesh(hoverQuadrantVisual.mesh);
                hoverQuadrantVisual = null;
                needsDraw = true;
            }
        }

        // ClearHover (1470-1483).
        function clearHover() {
            if (hoverGroup) {
                restoreHoverGroup(hoverGroup);
                hoverGroup = null;
            }
            if (hoverQuadrant !== null) {
                removeHoverQuadrant();
                hoverQuadrant = null;
            }
            canvas.style.cursor = "default"; // Cursors.Arrow (1482)
        }

        // TryResolveQuadrantHit (1491-1515): { hit, target }.
        function tryResolveQuadrantHit(item, worldPos) {
            var none = { hit: false, target: null };
            if (!currentModel || !item.geo) return none;
            var inv = invert(visualMatrix());
            var local = inv ? applyPoint(inv, worldPos) : worldPos;
            var qm = currentModel.quadrantMap;
            for (var i = 0; i < qm.length; i++) {
                var surface = qm[i][0];
                if (surface.children.indexOf(item.geo) < 0) continue;
                if (currentModel.clickTarget(surface) !== null && !isOuterCapHit(surface, local)) return none;
                var target = qm[i][1][quadrantSlot(local, meshCentroid(surface))];
                return { hit: !!target, target: target || null };
            }
            return none;
        }

        // QuadrantSlot (1520-1526): 0 up, 1 down, 2 left, 3 right.
        function quadrantSlot(p, center) {
            var dx = p[0] - center[0], dz = p[2] - center[2];
            if (Math.abs(dx) > Math.abs(dz)) return dx >= 0 ? 3 : 2;
            return dz >= 0 ? 0 : 1;
        }

        // TryFindQuadrantSurface (1533-1547).
        function tryFindQuadrantSurface(target) {
            if (!currentModel || !target) return null;
            var qm = currentModel.quadrantMap;
            for (var i = 0; i < qm.length; i++) {
                var slot = qm[i][1].indexOf(target);
                if (slot < 0) continue;
                return { surface: qm[i][0], isX: slot >= 2, isNeg: slot === 0 || slot === 2 };
            }
            return null;
        }

        // IsOuterCapHit (1553-1562).
        function isOuterCapHit(cap, local) {
            var b = groupBounds(cap);
            if (!b) return false;
            var rx = (b.hi[0] - b.lo[0]) / 2, rz = (b.hi[2] - b.lo[2]) / 2;
            if (rx <= 0 || rz <= 0) return false;
            var nx = (local[0] - (b.lo[0] + rx)) / rx;
            var nz = (local[2] - (b.lo[2] + rz)) / rz;
            return nx * nx + nz * nz > 0.25;
        }

        // ---- The arrow (1598-1706) ----

        // CreateFlatArrow (1598-1651).
        function createFlatArrow(center, isX, negative, color) {
            var sign = isX ? (negative ? -1 : 1) : (negative ? 1 : -1);
            var dir = isX ? [sign, 0, 0] : [0, 0, sign];
            var perp = isX ? [0, 0, 1] : [1, 0, 0];
            var depthDir = [0, 1, 0];
            var shaftHalfLen = 6.0, headLen = 6.0, shaftW = 2.0, headHalfW = 3.0, depth = 2.0;
            var halfDepth = depth / 2;
            var mb = meshBuilder();
            if (isX) mb.box(center, shaftHalfLen * 2, depth, shaftW);
            else mb.box(center, shaftW, depth, shaftHalfLen * 2);
            var headBase = add(center, scale3(dir, shaftHalfLen));
            var tip = add(center, scale3(dir, shaftHalfLen + headLen));
            var h0f = sub(sub(headBase, scale3(perp, headHalfW)), scale3(depthDir, halfDepth));
            var h1f = sub(tip, scale3(depthDir, halfDepth));
            var h2f = sub(add(headBase, scale3(perp, headHalfW)), scale3(depthDir, halfDepth));
            var h0b = add(sub(headBase, scale3(perp, headHalfW)), scale3(depthDir, halfDepth));
            var h1b = add(tip, scale3(depthDir, halfDepth));
            var h2b = add(add(headBase, scale3(perp, headHalfW)), scale3(depthDir, halfDepth));
            mb.triangle(h0f, h1f, h2f);
            mb.triangle(h2b, h1b, h0b);
            mb.quad(h0f, h0b, h1b, h1f);
            mb.quad(h1f, h1b, h2b, h2f);
            mb.quad(h2f, h2b, h0b, h0f);
            return overlay(mb.mesh(), diffuse(solidBrush(color)));
        }

        // ShowArrowForTarget (1657-1697).
        function showArrowForTarget(target) {
            removeArrow();
            if (!currentModel || !target) return;
            if (target.indexOf("Raw") === 0) {
                var map = window.BoxNintendoMap;
                target = map ? map.toPreview(target, vm ? vm.ProfileId : null) : null;
                if (!target) return;
            }
            var s = tryFindQuadrantSurface(target);
            if (!s) return;
            var c = meshCentroid(s.surface);
            arrowVisual = createFlatArrow([c[0], c[1] - 25, c[2]], s.isX, s.isNeg, resolveAccentColor());
            needsDraw = true;
        }

        function removeArrow() {
            if (arrowVisual) {
                if (stage) stage.dropMesh(arrowVisual.mesh);
                arrowVisual = null;
                needsDraw = true;
            }
        }

        // ---- The quadrant ring (1717-1911) ----

        // ShowQuadrantRingOverlay (1717-1749).
        function showQuadrantRingOverlay(target) {
            removeQuadrantRing();
            if (!currentModel || !target) return;
            var s = tryFindQuadrantSurface(target);
            if (!s) return;
            var mesh = buildClippedQuadrantMesh(s.surface, meshCentroid(s.surface), s.isX, s.isNeg);
            if (!mesh.vertices) return;
            var a = resolveAccentColor();
            quadrantRingMaterial = diffuse(solidBrush([200, a[1], a[2], a[3]]));
            quadrantRingVisual = overlay(mesh, quadrantRingMaterial);
            needsDraw = true;
        }

        // FlashQuadrantRing (1752-1760).
        function flashQuadrantRing(on) {
            if (!quadrantRingVisual || !quadrantRingMaterial) return;
            var c = quadrantRingMaterial.brush.color;
            quadrantRingMaterial.brush = solidBrush([on ? 200 : 0, c[1], c[2], c[3]]);
            needsDraw = true;
        }

        function removeQuadrantRing() {
            if (quadrantRingVisual) {
                if (stage) stage.dropMesh(quadrantRingVisual.mesh);
                quadrantRingVisual = null;
                quadrantRingMaterial = null;
                needsDraw = true;
            }
        }

        // BuildClippedQuadrantMesh (1780-1842), OffsetTorusOutward
        // (1849-1870) and ClipPolygonByHalfPlane (1876-1911). The mesh has
        // no normals of its own, and WPF makes them.
        function buildClippedQuadrantMesh(ring, center, isX, isNeg) {
            var a1, b1, a2, b2;
            if (isX && !isNeg) { a1 = 1; b1 = -1; a2 = 1; b2 = 1; }
            else if (isX && isNeg) { a1 = -1; b1 = -1; a2 = -1; b2 = 1; }
            else if (!isX && isNeg) { a1 = -1; b1 = 1; a2 = 1; b2 = 1; }
            else { a1 = 1; b1 = -1; a2 = -1; b2 = -1; }
            var totalDist = 0, vertCount = 0;
            ring.children.forEach(function (geo) {
                var P = geo.mesh.positions;
                if (!P) return;
                for (var i = 0; i < P.length; i += 3) {
                    var dx = P[i] - center[0], dz = P[i + 2] - center[2];
                    totalDist += Math.sqrt(dx * dx + dz * dz);
                    vertCount++;
                }
            });
            var majorR = vertCount > 0 ? totalDist / vertCount : 10.0;
            var pos = [], idx = [];
            ring.children.forEach(function (geo) {
                var P = geo.mesh.positions, I = geo.mesh.index;
                if (!P || !I) return;
                for (var t = 0; t + 2 < I.length; t += 3) {
                    var poly = [I[t], I[t + 1], I[t + 2]].map(function (k) { return [P[3 * k], P[3 * k + 1], P[3 * k + 2]]; });
                    poly = clipPolygonByHalfPlane(poly, center, a1, b1);
                    if (poly.length < 3) continue;
                    poly = clipPolygonByHalfPlane(poly, center, a2, b2);
                    if (poly.length < 3) continue;
                    for (var i = 1; i < poly.length - 1; i++) {
                        var base = pos.length / 3;
                        [poly[0], poly[i], poly[i + 1]].forEach(function (p) {
                            var q = offsetTorusOutward(p, center, majorR);
                            pos.push(q[0], q[1], q[2]);
                        });
                        idx.push(base, base + 1, base + 2);
                    }
                }
            });
            return builtMesh(pos, null, idx);
        }

        function offsetTorusOutward(p, center, majorR) {
            var offset = 0.8;
            var dx = p[0] - center[0], dz = p[2] - center[2];
            var dist = Math.sqrt(dx * dx + dz * dz);
            if (dist < 0.001) return p;
            var sx = center[0] + majorR * dx / dist, sy = center[1], sz = center[2] + majorR * dz / dist;
            var ox = p[0] - sx, oy = p[1] - sy, oz = p[2] - sz;
            var odist = Math.sqrt(ox * ox + oy * oy + oz * oz);
            if (odist < 0.001) return p;
            return [p[0] + ox / odist * offset, p[1] + oy / odist * offset, p[2] + oz / odist * offset];
        }

        function clipPolygonByHalfPlane(poly, center, a, b) {
            var result = [];
            for (var i = 0; i < poly.length; i++) {
                var curr = poly[i], next = poly[(i + 1) % poly.length];
                var dCurr = a * (curr[0] - center[0]) + b * (curr[2] - center[2]);
                var dNext = a * (next[0] - center[0]) + b * (next[2] - center[2]);
                if (dCurr >= 0) {
                    result.push(curr);
                    if (dNext < 0) result.push(lerpPoint(curr, next, dCurr / (dCurr - dNext)));
                } else if (dNext >= 0) {
                    result.push(lerpPoint(curr, next, dCurr / (dCurr - dNext)));
                }
            }
            return result;
        }

        function lerpPoint(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

        // ---- The Map All flash (1982-2129) ----

        // UpdateFlashTarget (1982-2010).
        function updateFlashTarget(target) {
            stopFlash();
            if (!target) return;
            if (target.indexOf("Raw") === 0) {
                var map = window.BoxNintendoMap;
                target = map ? map.artRole(map.toPreview(target, vm ? vm.ProfileId : null)) : null;
                if (!target) return;
            }
            flashTarget = target;
            flashOn = false;
            showQuadrantRingOverlay(target);
            flashTimer = setInterval(flashTick, FLASH_MS);
            flashTick();
        }

        // ResolveFlashGroups (2016-2038).
        function resolveFlashGroups(target) {
            if (!currentModel || target == null) return null;
            var s = tryFindQuadrantSurface(target);
            if (s) return [s.surface];
            var btn = currentModel.buttonMap.get(target);
            if (btn) return btn;
            var cm = currentModel.clickMap;
            for (var i = 0; i < cm.length; i++) if (cm[i][1] === target) return [cm[i][0]];
            return null;
        }

        // FlashTick (2040-2072).
        function flashTick() {
            if (!currentModel || flashTarget === null) return;
            flashOn = !flashOn;
            if (quadrantRingVisual) {
                flashQuadrantRing(flashOn);
                return;
            }
            var groups = resolveFlashGroups(flashTarget);
            if (!groups) return;
            groups.forEach(function (group) {
                var geo = group.children[0];
                if (!geo) return;
                if (flashOn && currentModel.highlights.has(group)) {
                    setGroupHighlight(group, geo, currentModel.highlights.get(group));
                } else if (currentModel.defaults.has(group)) {
                    var def = currentModel.defaults.get(group);
                    geo.material = def;
                    geo.back = def;
                    restoreRiderFlash(group, geo);
                }
            });
            needsDraw = true;
        }

        // StopFlash (2095-2129).
        function stopFlash() {
            if (flashTimer) {
                clearInterval(flashTimer);
                flashTimer = 0;
            }
            if (currentModel && flashTarget !== null) {
                var groups = resolveFlashGroups(flashTarget);
                if (groups) groups.forEach(function (group) {
                    var geo = group.children[0];
                    if (!geo) return;
                    if (currentModel.defaults.has(group)) {
                        var def = currentModel.defaults.get(group);
                        geo.material = def;
                        geo.back = def;
                    }
                    restoreRiderFlash(group, geo);
                });
            }
            flashTarget = null;
            removeQuadrantRing();
            removeArrow();
            needsDraw = true;
        }

        // ResolveAppearance (303-309) over the family's list
        // (AppearanceRegistry, 295-296): the colorway the pad's store names
        // when the list has it, or the controller's own look. Null for a
        // family with no list.
        function resolveAppearance(family) {
            return appearanceOf(family, vm ? vm.Model3DAppearances : null);
        }

        // UpdateAppearancePicker (311-327), on the picker of shell-picker.js.
        function updateAppearancePicker(look) {
            if (colorway) colorway.show(look);
        }

        // ResetView_Click (2135-2148).
        function resetView() {
            cameraIsDefault = true;
            applyDefaultCamera();
            modelYaw = 0;
            modelPitch = 0;
            needsDraw = true;
            reprojectAnnotations();
        }

        // The corner tools (ControllerModelView.xaml 60-95): a row of
        // buttons at the view's top right, and under it the line of text that
        // says why the picked colorway is not the one that shows
        // (pad-mappings.css). The colorway picker (67-74) comes first, with
        // its reset and the menu of the shells (shell-picker.js), all
        // centered on the row (ComboBox.xaml 165, App.xaml 754). The legend's
        // toggle follows (77-85). Reset View is a plain Button (86-89), so it
        // takes the app's button style, with a padding of 8 by 4. They come
        // after the legend's layer in the view and lie over it, since a short
        // picture gives the corner's room to the legend (LegendColumn.cs
        // 20-24).
        var cornerTools = null, cornerButtons = null, cornerWatch = null, colorway = null;
        function buildCornerTools(parent) {
            if (!parent) return;
            cornerTools = document.createElement("div");
            cornerTools.className = "model-corner-tools";
            cornerButtons = document.createElement("div");
            cornerButtons.className = "pv-corner-buttons";
            cornerTools.appendChild(cornerButtons);
            colorway = window.BoxShellPicker ? window.BoxShellPicker.create({ pad: function () { return vm; } }) : null;
            if (colorway) {
                cornerButtons.appendChild(colorway.el);
                cornerTools.appendChild(colorway.note);
                colorway.takeDrops(parent);
            }
            // The legend's toggle (77-85): an EmberIconButton with the tag
            // glyph at 14, 8 after it, before Reset View. Its layer lies
            // over the model and under the corner's buttons (52-55).
            legendToggle = document.createElement("button");
            legendToggle.type = "button";
            legendToggle.className = "ui-button icon pv-legend-toggle";
            legendToggle.style.marginBlock = "0";
            legendToggle.style.marginInline = "0 8px";
            legendToggle.title = WORDS.Pad_ToggleAnnotations;
            legendToggle.setAttribute("aria-label", WORDS.Pad_ToggleAnnotations);
            if (window.BoxUI && window.BoxUI.kindIcon) legendToggle.appendChild(window.BoxUI.kindIcon(String.fromCharCode(0xE8EC), null, 14));
            legendToggle.addEventListener("click", annotationToggleClick);
            cornerButtons.appendChild(legendToggle);
            var reset = document.createElement("button");
            reset.type = "button";
            reset.className = "ui-button";
            reset.style.padding = "4px 8px";
            reset.textContent = WORDS.Pad_ResetView;
            // A button over the picture keeps its own click: the host's
            // click lets go of the pick only on the bare picture
            // (PictureHost_MouseLeftButtonUp, IsBarePicture and
            // IsAControlOverThePicture, PadPage.xaml.cs 361-390).
            reset.addEventListener("click", function (e) {
                e.stopPropagation();
                resetView();
            });
            cornerButtons.appendChild(reset);
            if (window.BoxUI && window.BoxUI.upgrade) window.BoxUI.upgrade(cornerTools);
            parent.appendChild(legendLayer().layer);
            parent.appendChild(cornerTools);
            // The labels make room for the corner as it grows
            // (ControllerModelView.xaml.cs 229).
            if (typeof ResizeObserver !== "function") return;
            cornerWatch = new ResizeObserver(reprojectAnnotations);
            cornerWatch.observe(cornerTools);
        }

        // Unbind (2154-2168).
        function unbind() {
            stopFlash();
            removeArrow();
            if (offVm) {
                offVm();
                offVm = null;
            }
            leaveShells();
            teardownAnnotations();
            dropModel();
            currentKey = null;
            stickTransforms.clear();
            stickParts.clear();
            pickShapes.clear();
            vm = null;
            if (frame) {
                cancelAnimationFrame(frame);
                frame = 0;
            }
            if (stage) stage.draw(null);
        }

        function dispose() {
            if (disposed) return;
            unbind();
            disposed = true;
            window.removeEventListener("padforge-look-applied", onLook);
            if (sizeWatch) sizeWatch.disconnect();
            if (cornerWatch) cornerWatch.disconnect();
            if (stage) stage.release();
            if (cornerTools && cornerTools.parentNode) cornerTools.parentNode.removeChild(cornerTools);
            cornerTools = cornerButtons = null;
            if (legend && legend.layer.parentNode) legend.layer.parentNode.removeChild(legend.layer);
            legend = null;
        }

        // ---- Input (997-1297) ----

        function at(e) {
            var r = canvas.getBoundingClientRect();
            return { x: e.clientX - r.left, y: e.clientY - r.top };
        }

        function panBy(dx, dy) {
            var look = norm(camera.look), up = norm(camera.up);
            var right = norm(cross(look, up)), trueUp = norm(cross(right, look));
            var panScale = 0.5;
            camera.position = add(camera.position, add(scale3(right, -dx * panScale), scale3(trueUp, dy * panScale)));
            cameraIsDefault = false;
            needsDraw = true;
        }

        function zoomBy(delta) {
            camera.position = add(camera.position, scale3(norm(camera.look), delta));
            cameraIsDefault = false;
            needsDraw = true;
        }

        function turnBy(dx, dy) {
            modelYaw += dx * 0.5;
            modelPitch = Math.min(60, Math.max(-60, modelPitch + dy * 0.5));
            needsDraw = true;
        }

        canvas.style.touchAction = "none";
        // Neither the view (ControllerModelView.xaml) nor the picture's host
        // (PictureHost, PadPage.xaml 3590-3605) sets a cursor, so the arrow
        // shows until a control is under the pointer (1325, 1338).
        canvas.style.cursor = "default";

        // Viewport_PreviewMouseLeftButtonDown (997-1005) and
        // Viewport_MouseRightButtonDown (1054-1061).
        canvas.addEventListener("pointerdown", function (e) {
            if (e.pointerType === "touch") {
                touchDown(e);
                return;
            }
            var p = at(e);
            if (e.button === 0) {
                lastClickWasDrag = false;
                leftMouseActive = true;
                leftDragStart = p;
                isLeftDragging = false;
                rightDragLast = p;
                leftPointer = e.pointerId;
            } else if (e.button === 2) {
                isRightDragging = true;
                setAnnotationsDragHidden(true);
                rightDragLast = p;
                rightPointer = e.pointerId;
            } else {
                return;
            }
            try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
        });

        // The end of a drag whose button is up. A click follows the left
        // button's release, and one that ended a drag asks for nothing.
        function endDrags(left, right) {
            if (left && leftMouseActive) {
                lastClickWasDrag = isLeftDragging;
                isLeftDragging = false;
                leftMouseActive = false;
                leftPointer = null;
            }
            if (right) {
                isRightDragging = false;
                rightPointer = null;
            }
            if (!isLeftDragging && !isRightDragging) setAnnotationsDragHidden(false);
        }

        // Viewport_PreviewMouseMove (1075-1137). With two buttons held, a
        // browser tells of the first release by a move alone, whose buttons
        // are the ones still down.
        canvas.addEventListener("pointermove", function (e) {
            if (e.pointerType === "touch") {
                touchMove(e);
                return;
            }
            var p = at(e);
            var leftUp = leftMouseActive && !(e.buttons & 1), rightUp = isRightDragging && !(e.buttons & 2);
            if (leftUp || rightUp) endDrags(leftUp, rightUp);
            if (leftMouseActive && !isLeftDragging) {
                var ddx = p.x - leftDragStart.x, ddy = p.y - leftDragStart.y;
                if (ddx * ddx + ddy * ddy > DRAG_THRESHOLD * DRAG_THRESHOLD) {
                    isLeftDragging = true;
                    setAnnotationsDragHidden(true);
                }
            }
            if (isLeftDragging) {
                turnBy(p.x - rightDragLast.x, p.y - rightDragLast.y);
                rightDragLast = p;
                return;
            }
            if (isRightDragging) {
                var dx = p.x - rightDragLast.x, dy = p.y - rightDragLast.y;
                rightDragLast = p;
                if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) panBy(dx, dy);
                return;
            }
            updateHoverHighlight(p.x, p.y);
        });

        // Viewport_PreviewMouseLeftButtonUp (1007-1048) up to its hit test,
        // which the click below runs, and Viewport_MouseRightButtonUp
        // (1063-1072). A browser sends this for the last button to go up.
        canvas.addEventListener("pointerup", function (e) {
            if (e.pointerType === "touch") {
                touchUp(e);
                return;
            }
            endDrags(true, true);
        });

        canvas.addEventListener("pointercancel", function (e) {
            if (e.pointerType === "touch") {
                touchUp(e);
                return;
            }
            endDrags(true, true);
            lastClickWasDrag = false;
        });

        // The click's hit test (1021-1047): the nearest hit that resolves
        // to a direction or a control asks for a recording, and the click
        // stops there. A drag is no click. A click on no control goes on
        // to the host. PadForge's view keeps touches for turning and
        // zooming (1164-1287), since a PC has a mouse beside them. A phone
        // has none, so here a finger that lifts where it came down clicks.
        canvas.addEventListener("click", function (e) {
            if (lastClickWasDrag) {
                lastClickWasDrag = false;
                e.stopPropagation();
                return;
            }
            if (!currentModel) return;
            var p = at(e);
            var hits = hitsAt(p.x, p.y);
            for (var i = 0; i < hits.length; i++) {
                var hit = hits[i];
                if (!hit.item.geo) continue;
                var q = tryResolveQuadrantHit(hit.item, hit.position);
                if (q.hit) {
                    e.stopPropagation();
                    if (api.onRecordRequested) api.onRecordRequested(q.target);
                    return;
                }
                var cm = currentModel.clickMap;
                for (var k = 0; k < cm.length; k++) {
                    if (cm[k][0].children.indexOf(hit.item.geo) >= 0) {
                        e.stopPropagation();
                        if (api.onRecordRequested) api.onRecordRequested(cm[k][1]);
                        return;
                    }
                }
            }
        });

        // The right button turns the camera and opens no menu.
        canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });

        // Viewport_MouseLeave (1348-1366).
        canvas.addEventListener("pointerleave", function (e) {
            if (e.pointerType === "touch") return;
            if (isRightDragging || isLeftDragging) {
                isRightDragging = false;
                isLeftDragging = false;
                try {
                    if (leftPointer !== null) canvas.releasePointerCapture(leftPointer);
                    if (rightPointer !== null) canvas.releasePointerCapture(rightPointer);
                } catch (err) { }
                setAnnotationsDragHidden(false);
            }
            leftMouseActive = false;
            clearHover();
        });

        // Viewport_PreviewMouseWheel (1143-1158): Delta is the wheel's own
        // count, 120 a notch, which Chromium hands over as wheelDeltaY.
        canvas.addEventListener("wheel", function (e) {
            e.preventDefault();
            var delta = typeof e.wheelDeltaY === "number" ? e.wheelDeltaY : -e.deltaY * 1.2;
            zoomBy(delta * 0.05);
            reprojectAnnotations();
        }, { passive: false });

        // Touch (1164-1297): one finger turns the model, two zoom and pan
        // the camera.
        function touchDown(e) {
            var p = at(e);
            if (touchDragId === null) {
                touchDragId = e.pointerId;
                rightDragLast = p;
                leftDragStart = p;
                lastClickWasDrag = false;
                try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
                setAnnotationsDragHidden(true);
            } else if (touchSecondId === null && e.pointerId !== touchDragId) {
                touchSecondId = e.pointerId;
                touchSecondLast = p;
                lastClickWasDrag = true;
                pinchStartDist = distance(rightDragLast, touchSecondLast);
                pinchMidpoint = midpoint(rightDragLast, touchSecondLast);
                try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
            }
        }

        function touchMove(e) {
            var p = at(e);
            if (touchSecondId !== null) {
                if (e.pointerId === touchDragId) rightDragLast = p;
                else if (e.pointerId === touchSecondId) touchSecondLast = p;
                else return;
                var dist = distance(rightDragLast, touchSecondLast);
                var mid = midpoint(rightDragLast, touchSecondLast);
                cameraIsDefault = false;
                if (pinchStartDist > 1) zoomBy((dist / pinchStartDist - 1.0) * 50);
                var panDx = mid.x - pinchMidpoint.x, panDy = mid.y - pinchMidpoint.y;
                if (Math.abs(panDx) > 0.5 || Math.abs(panDy) > 0.5) panBy(panDx, panDy);
                pinchStartDist = dist;
                pinchMidpoint = mid;
            } else if (e.pointerId === touchDragId) {
                if (distance(p, leftDragStart) > TAP_SLIP) lastClickWasDrag = true;
                turnBy(p.x - rightDragLast.x, p.y - rightDragLast.y);
                rightDragLast = p;
            }
        }

        function touchUp(e) {
            if (touchSecondId !== null && e.pointerId === touchSecondId) {
                touchSecondId = null;
            } else if (touchDragId !== null && e.pointerId === touchDragId) {
                if (touchSecondId !== null) {
                    touchDragId = touchSecondId;
                    rightDragLast = touchSecondLast;
                    touchSecondId = null;
                } else {
                    touchDragId = null;
                    setAnnotationsDragHidden(false);
                }
            }
        }

        function distance(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
        function midpoint(a, b) { return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 }; }

        // SizeChanged (202-208): a view of another shape needs another
        // distance to show the whole controller.
        var sizeWatch = typeof ResizeObserver === "function" ? new ResizeObserver(function () {
            if (cameraIsDefault) applyDefaultCamera();
            reprojectAnnotations();
            needsDraw = true;
        }) : null;
        if (sizeWatch) sizeWatch.observe(canvas);

        // A look put on while the view lives makes the glows from the
        // accent again, the touchpad click's with the rest (152-159, which
        // ThemeTokens.Follow runs on each look, ThemeTokens.cs 48-77). A
        // model built later reads the accent in force then.
        function onLook() {
            if (disposed) return;
            retintAccentHighlights(currentModel);
            retintTouchpadHighlight();
            needsDraw = true;
            startFrames();
        }
        window.addEventListener("padforge-look-applied", onLook);

        buildCornerTools(host);
        return api;
    }

    function endsWith(s, tail) { return s.length >= tail.length && s.lastIndexOf(tail) === s.length - tail.length; }

    // BoxModel3D.view(host): the page's view in an element of its own.
    function view(host) {
        if (getComputedStyle(host).position === "static") host.style.position = "relative";
        var canvas = document.createElement("canvas");
        canvas.style.position = "absolute";
        canvas.style.left = "0";
        canvas.style.top = "0";
        canvas.style.width = "100%";
        canvas.style.height = "100%";
        canvas.style.display = "block";
        host.appendChild(canvas);
        var v = pageView(host, canvas);
        var dispose = v.dispose;
        v.dispose = function () {
            dispose();
            if (canvas.parentNode === host) host.removeChild(canvas);
        };
        return v;
    }

    // ---------------------------------------------------------------
    // A Home card's moving model (Models3D/LiveModel.cs)
    // ---------------------------------------------------------------

    // The view a Home card shows over its still: the still's camera and
    // lights, no input, and the card's pose (LiveStage.cs 51-144). capture,
    // when set, gets the box of what the first frame drew and the view
    // draws nothing more: that is a still (ControllerStill.Render).
    function liveView(canvas, key, cb, capture) {
        cb = cb || {};
        var disposed = false, sentReady = false, sentFailed = false;
        var stage = null, model = null, instance = null, frame = 0, needsDraw = false;
        var pose = null, camera = null, place = null;
        var api = { pose: setPose, resize: resize, dispose: dispose };

        function fail(why) {
            if (sentFailed || disposed) return;
            sentFailed = true;
            release();
            setTimeout(function () { if (!disposed && cb.failed) cb.failed(why); }, 0);
        }

        function release() {
            if (frame) {
                cancelAnimationFrame(frame);
                frame = 0;
            }
            if (stage) stage.release();
            stage = null;
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            release();
        }

        function setPose(p) {
            if (disposed || sentFailed) return;
            pose = p || null;
            if (instance) {
                instance.pose(stagePose(pose));
                needsDraw = true;
                schedule();
            }
        }

        function resize() { needsDraw = true; schedule(); }

        function schedule() {
            if (!frame && !disposed && stage && model) frame = requestAnimationFrame(draw);
        }

        // The size the camera frames: the still's drawing, at whatever size
        // the card shows it (LiveStage.cs 132-139, 152-172).
        function draw() {
            frame = 0;
            if (disposed || !stage || !instance) return;
            if (!needsDraw) return;
            needsDraw = false;
            if (!capture) {
                var dpr = window.devicePixelRatio || 1;
                var w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
                if (w !== canvas.width || h !== canvas.height) {
                    canvas.width = w;
                    canvas.height = h;
                }
            }
            var fr = frameFor(camera, DRAW_W, DRAW_H, instance.items(place));
            if (fr) fr.lights = STILL_LIGHTS;
            stage.draw(fr);
            if (!sentReady) {
                sentReady = true;
                var err = stage.error();
                if (err) {
                    fail("graphics error 0x" + err.toString(16));
                    return;
                }
                if (capture) capture(drawnBox(stage.gl, canvas.width, canvas.height));
                setTimeout(function () { if (!disposed && cb.ready) cb.ready(); }, 0);
            }
        }

        try {
            stage = makeStage(canvas, function () { fail("the graphics context was lost"); });
        } catch (e) {
            fail(e && e.message ? e.message : String(e));
            return api;
        }
        bundle(key).then(function (b) {
            if (disposed || !stage) return null;
            // A still marks every extra control (ControllerStill.cs 48).
            var m = buildModel(b, true);
            return stage.takeTextures(m).then(function () {
                if (shellOf(key) && stage && !disposed) return stage.dress(m, shellOf(key), null, false);
            }).then(function () { return m; });
        }).then(function (m) {
            if (!m || disposed || !stage) return;
            model = m;
            place = placement(m.bounds, m.modelScale);
            var outline = measure(m, place);
            var f = fit(outline, DRAW_W, DRAW_H);
            camera = { position: cameraAt(f.distance, f.lift), look: LOOK.slice(), up: UP.slice(), fieldOfView: FIELD_OF_VIEW };
            instance = liveInstance(m);
            instance.pose(stagePose(pose));
            needsDraw = true;
            schedule();
        }).catch(function (e) {
            fail(e && e.message ? e.message : String(e));
        });
        return api;
    }

    // A StagePose from what a card hands over (LiveStage.cs 16-20), or its
    // Rest for nothing.
    function stagePose(p) {
        p = p || {};
        return {
            leftX: +p.leftX || 0, leftY: +p.leftY || 0, rightX: +p.rightX || 0, rightY: +p.rightY || 0,
            leftPull: +p.leftPull || 0, rightPull: +p.rightPull || 0,
            held: p.held instanceof Set ? p.held : new Set(p.held || []),
            leftTouch: !!p.leftTouch, rightTouch: !!p.rightTouch
        };
    }

    // LiveModel's constructor (19-108) and LiveModelInstance (269-475) for
    // one card's model. The card's model is its own, so its geometries are
    // the copies NewInstance makes (191-263).
    function liveInstance(m) {
        function stick(ring, thumb, click) {
            if (!ring) return { tilt: [], glow: [], click: null };
            var tilt = [ring], glow = [ring];
            if (thumb && thumb !== ring) tilt.push(thumb);
            var registered = m.buttonMap.get(click);
            if (registered) registered.forEach(function (g) {
                if (g && g !== ring) {
                    if (tilt.indexOf(g) < 0) tilt.push(g);
                    if (glow.indexOf(g) < 0) glow.push(g);
                }
            });
            return { tilt: tilt, glow: glow, click: ROLES.indexOf(click) >= 0 ? click : null };
        }
        var left = stick(m.parts.LeftThumbRing, m.parts.LeftThumb, "LeftThumbButton");
        var right = stick(m.parts.RightThumbRing, m.parts.RightThumb, "RightThumbButton");
        var buttons = [];
        ROLES.forEach(function (role) {
            var groups = m.buttonMap.get(role);
            if (!groups) return;
            var lit = groups.filter(function (g) { return g && g.children.length > 0; });
            if (!lit.length) return;
            buttons.push({ role: role, groups: lit });
        });
        function firstOf(role) { var l = m.buttonMap.get(role); return l && l.length ? l[0] : null; }
        var leftBumper = firstOf("LeftShoulder"), rightBumper = firstOf("RightShoulder");
        var lights = new Map();
        function take(group) {
            if (!group || lights.has(group)) return;
            var accent = m.highlights.get(group) || null, rest = m.defaults.get(group) || null;
            var whole = group === m.parts.LeftThumbRing || group === m.parts.RightThumbRing
                || group === leftBumper || group === rightBumper;
            var leaves = group.children.slice();
            lights.set(group, {
                group: group, accent: accent, grades: !!rest && !!accent, whole: whole, primary: group.children[0] || null,
                leaves: leaves, rest: leaves.map(function (g) { return g.material; }),
                restBack: leaves.map(function (g) { return g.back; }),
                rider: leaves.map(function (g) { return m.riders.has(g); }),
                shown: "Rest", wanted: "Rest", shownBy: 0, wantedBy: 0
            });
        }
        buttons.forEach(function (b) { b.groups.forEach(take); });
        left.glow.forEach(take);
        right.glow.forEach(take);
        take(m.parts.LeftShoulderTrigger);
        take(m.parts.RightShoulderTrigger);
        function lightsOf(groups) { return groups.map(function (g) { return lights.get(g); }).filter(Boolean); }
        var buttonLights = buttons.map(function (b) { return { role: b.role, lights: lightsOf(b.groups) }; });
        var leftGlow = lightsOf(left.glow), rightGlow = lightsOf(right.glow);
        var leftTriggerLight = m.parts.LeftShoulderTrigger ? lights.get(m.parts.LeftShoulderTrigger) || null : null;
        var rightTriggerLight = m.parts.RightShoulderTrigger ? lights.get(m.parts.RightShoulderTrigger) || null : null;

        // Tilt (345-356) and Turn (360-366): one transform each, shared by
        // the parts it turns.
        function tilt(parts, pivot) {
            var t = { m: identity(), up: 0, across: 0, pivot: pivot };
            parts.forEach(function (g) { g.transform = t; });
            return t;
        }
        function turn(part, hinge) {
            if (!part) return null;
            var t = { m: identity(), angle: 0, pivot: hinge };
            part.transform = t;
            return t;
        }
        var r = m.rotation;
        var leftStick = tilt(left.tilt, r.stickLeft), rightStick = tilt(right.tilt, r.stickRight);
        var leftTrigger = turn(m.parts.LeftShoulderTrigger, r.triggerLeft);
        var rightTrigger = turn(m.parts.RightShoulderTrigger, r.triggerRight);

        function setStick(t, rawX, rawY) {
            var nx = f32(f32(rawX) / 32767), ny = f32(f32(rawY) / 32767);
            var aboutUp = f32(r.stickMaxDeg * nx), aboutAcross = f32(-r.stickMaxDeg * ny);
            if (t.up === aboutUp && t.across === aboutAcross) return;
            t.up = aboutUp;
            t.across = aboutAcross;
            t.m = mul(about(t.pivot, turnX(aboutAcross)), about(t.pivot, turnZ(aboutUp)));
        }

        function setTurn(t, pull) {
            if (!t) return;
            var angle = f32(-r.triggerMaxDeg * f32(pull));
            if (t.angle === angle) return;
            t.angle = angle;
            t.m = about(t.pivot, turnX(angle));
        }

        // Pose (373-380) and LightUp (386-410).
        function pose(p) {
            setStick(leftStick, p.leftX, p.leftY);
            setStick(rightStick, p.rightX, p.rightY);
            setTurn(leftTrigger, p.leftPull);
            setTurn(rightTrigger, p.rightPull);
            lights.forEach(function (l) {
                l.wanted = l.shown;
                l.wantedBy = l.shownBy;
            });
            buttonLights.forEach(function (b) {
                var isHeld = p.held.has(b.role);
                b.lights.forEach(function (l) { want(l, isHeld && l.accent ? "Pressed" : "Rest", 0); });
            });
            grade(leftGlow, left.click, p.leftX, p.leftY, p.leftTouch, p.held);
            grade(rightGlow, right.click, p.rightX, p.rightY, p.rightTouch, p.held);
            pull(leftTriggerLight, p.leftPull);
            pull(rightTriggerLight, p.rightPull);
            lights.forEach(show);
        }

        // Grade (416-429).
        function grade(glow, click, x, y, touched, heldSet) {
            if (!glow.length || (click && heldSet.has(click))) return;
            var across = f32(f32(x) / 32767), up = f32(f32(y) / 32767);
            var moved = Math.abs(across) > STICK_GLOWS_FROM || Math.abs(up) > STICK_GLOWS_FROM;
            var by = Math.max(Math.abs(across), Math.abs(up));
            if (touched) {
                moved = true;
                by = Math.max(by, STICK_TOUCH_GLOW);
            }
            glow.forEach(function (l) { want(l, moved && l.grades ? "Graded" : "Rest", by); });
        }

        // Pull (431-436).
        function pull(l, value) {
            if (!l) return;
            var by = f32(value);
            want(l, by > TRIGGER_GLOWS_FROM && l.grades ? "Graded" : "Rest", by);
        }

        function want(l, glow, by) {         // (438-442)
            l.wanted = glow;
            l.wantedBy = glow === "Graded" ? by : 0;
        }

        // Show (446-463).
        function show(l) {
            if (l.wanted === l.shown && l.wantedBy === l.shownBy) return;
            if (l.wanted !== l.shown)
                for (var i = 0; i < l.leaves.length; i++) {
                    l.leaves[i].material = l.rest[i];
                    l.leaves[i].back = l.restBack[i];
                }
            if (l.wanted === "Pressed")
                setGroupHighlightGlow(l.group, l.primary, l.accent, l.whole, m.riders, m.covering);
            else if (l.wanted === "Graded")
                for (var k = 0; k < l.leaves.length; k++)
                    l.leaves[k].material = gradientHighlight(l.leaves[k], l.rest[k], l.accent, l.wantedBy, l.rider[k]);
            l.shown = l.wanted;
            l.shownBy = l.wantedBy;
        }

        function items(placed) {
            var out = [];
            m.scene.forEach(function (g) {
                var world = g.transform ? mul(placed, g.transform.m) : placed;
                g.children.forEach(function (geo) {
                    out.push({ mesh: geo.mesh, material: geo.material, back: geo.back, world: world });
                });
            });
            return out;
        }

        return { pose: pose, items: items };
    }

    // BoxModel3D.create: a Home card's moving model.
    function create(canvas, key, callbacks) { return liveView(canvas, key, callbacks, null); }

    // BoxModel3D.turntable: one model in several pictures, each seen from
    // straight ahead, as a colorway's picture for that side is cut, and
    // turned on its own (Views/Controls/ColorwayPreview.cs), which takes
    // another shell while it stands there. pictures are [{ canvas, yaw }],
    // yaw the side it shows at rest. The model is drawn on a canvas of its
    // own and copied into each, so all of them take the memory of one. wear
    // paints one shell at a time: a key that comes while one is painted
    // waits, and the last one is painted next.
    var STRAIGHT_VIEW = 24, MOST_TILT = 90;        // (ColorwayPreview.cs 21)
    var STRAIGHT = [0, 1, 0], STRAIGHT_LIGHTS = lights(STRAIGHT);

    function turntable(pictures, key, cb) {
        cb = cb || {};
        var disposed = false, failed = false, told = false, frame = 0, busy = false;
        var canvas = document.createElement("canvas");
        var stage = null, model = null, instance = null, center = null, size = null;
        var wanted = key, worn = null;
        var views = pictures.map(function (p) { return { canvas: p.canvas, home: p.yaw || 0, yaw: p.yaw || 0, pitch: 0 }; });

        function release() {
            if (frame) cancelAnimationFrame(frame);
            frame = 0;
            if (stage) stage.release();
            stage = null;
        }

        function fail(why) {
            if (failed || disposed) return;
            failed = true;
            release();
            setTimeout(function () { if (!disposed && cb.failed) cb.failed(why && why.message ? why.message : String(why)); }, 0);
        }

        function redraw() { if (!frame && !disposed && stage && instance && worn !== null) frame = requestAnimationFrame(draw); }

        // Draws one picture, and says whether it had room for it.
        function paint(v) {
            var w = v.canvas.clientWidth, h = v.canvas.clientHeight, dpr = window.devicePixelRatio || 1;
            if (!w || !h) return false;
            var pw = Math.round(w * dpr), ph = Math.round(h * dpr);
            [canvas, v.canvas].forEach(function (c) {
                if (pw === c.width && ph === c.height) return;
                c.width = pw;
                c.height = ph;
            });
            // As far off as shows the whole controller, however it is turned
            // about its upright line (Fit, 96-103).
            var half = Math.tan(STRAIGHT_VIEW * Math.PI / 360);
            var away = Math.max(size[0] / 2 / half, size[2] / 2 / (half * h / w)) * 1.08 + size[1] / 2;
            var camera = { position: [0, -away, 0], look: STRAIGHT, up: UP, fieldOfView: STRAIGHT_VIEW };
            var fr = frameFor(camera, w, h, instance.items(mul(turnX(v.pitch), mul(turnZ(v.yaw), center))));
            if (fr) fr.lights = STRAIGHT_LIGHTS;
            stage.draw(fr);
            var ctx = v.canvas.getContext("2d");
            ctx.clearRect(0, 0, pw, ph);
            ctx.drawImage(canvas, 0, 0);
            return true;
        }

        function draw() {
            frame = 0;
            if (disposed || !stage || !instance) return;
            var drawn = views.filter(paint).length;
            if (told || !drawn) return;
            told = true;
            var err = stage.error();
            if (err) fail("graphics error 0x" + err.toString(16));
            else setTimeout(function () { if (!disposed && cb.ready) cb.ready(); }, 0);
        }

        // Brings the model into the look that is wanted: another bundle is
        // loaded, and another shell over the same one is painted on it.
        function next() {
            if (busy || disposed || failed || !stage || wanted === null || wanted === worn) return;
            busy = true;
            var now = wanted, same = model && bundleOf(worn) === bundleOf(now), passed = false;
            (same ? Promise.resolve(model) : bundle(now).then(function (b) {
                var m = buildModel(b, true);
                return stage ? stage.takeTextures(m).then(function () { return m; }) : null;
            })).then(function (m) {
                if (!m || !stage) return null;
                // The box offers the pictures of the newest look alone
                // (OfferBuilt, PageRoot.Shells.cs). A look that was replaced
                // before the page had its pictures is passed by, and the
                // controller keeps what it wears until the newer one is on.
                return stage.dress(m, shellOf(now), function (loaded) {
                    passed = !loaded && wanted !== now && !!shellOf(now);
                    return !disposed && !passed;
                }, true).then(function () { return m; });
            }).then(function (m) {
                busy = false;
                if (!m || disposed || !stage) return;
                if (m !== model) {
                    model = m;
                    instance = liveInstance(m);
                    var lo = m.bounds[0], hi = m.bounds[1];
                    center = translation(-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -(lo[2] + hi[2]) / 2);
                    size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
                }
                worn = now;
                if (!passed) redraw();
                next();
            }).catch(fail);
        }

        try {
            stage = makeStage(canvas, function () { fail("the graphics context was lost"); });
        } catch (e) {
            fail(e);
        }
        next();
        return {
            wear: function (k) {
                wanted = k;
                next();
            },
            turn: function (i, yaw, pitch) {
                views[i].yaw += yaw;
                views[i].pitch = Math.min(MOST_TILT, Math.max(-MOST_TILT, views[i].pitch + pitch));
                redraw();
            },
            putBack: function (i) {
                views[i].yaw = views[i].home;
                views[i].pitch = 0;
                redraw();
            },
            resize: redraw,
            dispose: function () {
                if (disposed) return;
                disposed = true;
                release();
            }
        };
    }

    // ---------------------------------------------------------------
    // Stills (Models3D/ControllerStill.cs, Common/StagePictures.cs)
    // ---------------------------------------------------------------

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

    // The piece of the drawing the box holds, made no larger than the room
    // a picture is given (StagePictures.Fit, StagePictures.cs 350-375).
    function cutOut(source, box) {
        var k = Math.min(1, BOX_W / box.width, BOX_H / box.height);
        var out = document.createElement("canvas");
        out.width = Math.max(1, Math.round(box.width * k));
        out.height = Math.max(1, Math.round(box.height * k));
        var ctx = out.getContext("2d");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(source, box.x, box.y, box.width, box.height, 0, 0, out.width, out.height);
        return out;
    }

    var stills = {};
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

    // A still for a line of the colorway list (ColorwayPictures.cs). A
    // colorway that is no shell has a bundle of its own, some megabytes of
    // it, and what was loaded for the line alone is let go again.
    function small(key, done, failed) {
        var held = !!bundles[key];
        still(key, function (s) {
            if (!held) delete bundles[key];
            if (done) done(s);
        }, failed);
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
            var v = liveView(canvas, key, {
                failed: function (why) { reject(new Error(why)); }
            }, function (box) {
                var picture = null, error = null;
                try {
                    if (box) picture = cutOut(canvas, box);
                    else error = new Error("the model drew nothing");
                } catch (e) {
                    error = e;
                }
                v.dispose();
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

    // ---------------------------------------------------------------
    // The pictures' legend, which the 3D view and the 2D view share
    // (Views/LegendColumn.cs, Views/TagLight.cs, and the wiring each
    // view's Annotations.cs builds alike)
    // ---------------------------------------------------------------

    // LegendColumn (LegendColumn.cs 32-52): a chip's height, its least height
    // in a low picture, where its border stands close around its words, the
    // room between two chips where the picture has it and the least there is,
    // and the room a column keeps to the picture's top and foot. A column
    // begins under the buttons in its corner, which reach down to
    // cornerBottom, 0 for none.
    var LEGEND = { chipHeight: 20, leastChipHeight: 18, gap: 6, leastGap: 2, edgeMargin: 8 };
    function legendTop(cornerBottom) { return Math.max(LEGEND.edgeMargin, cornerBottom + LEGEND.gap); }

    // Fit (54-80): how tall a column's chips are, and which of them show: all
    // of them where they have room at the least gap, else as many as fit, the
    // picked control's own first and the others from the top one down. picked
    // tells for each chip, from the top one down, whether its control is the
    // picked one. The thousandth keeps a picture of exactly the column's
    // height from missing it by a rounding.
    function legendFit(picked, height, cornerBottom) {
        var count = picked.length, shown = picked.map(function () { return false; });
        if (!count) return { chip: LEGEND.chipHeight, shown: shown };
        var room = height - LEGEND.edgeMargin - legendTop(cornerBottom) + 0.001;
        var left = Math.min(count, Math.max(0, Math.floor((room + LEGEND.leastGap) / (LEGEND.leastChipHeight + LEGEND.leastGap))));
        [true, false].forEach(function (own) {
            for (var i = 0; i < count && left > 0; i++) {
                if (picked[i] !== own) continue;
                shown[i] = true;
                left--;
            }
        });
        var chip = (room - (count - 1) * LEGEND.leastGap) / count;
        return { chip: Math.min(LEGEND.chipHeight, Math.max(LEGEND.leastChipHeight, chip)), shown: shown };
    }

    // Tops (82-119): the top of each chip of a column. anchors are the
    // heights its controls are drawn at, from the top one down, height the
    // picture's or how much of it the column may take, and chip how tall the
    // chips are.
    function legendTops(anchors, height, cornerBottom, chip) {
        var count = anchors ? anchors.length : 0;
        var tops = [];
        if (count === 0) return tops;
        var foot = height - LEGEND.edgeMargin, top = legendTop(cornerBottom);
        var gap = count > 1 ? Math.min(LEGEND.gap, Math.max(LEGEND.leastGap, (foot - top - count * chip) / (count - 1))) : LEGEND.gap;
        var previousBottom = top - gap;
        for (var i = 0; i < count; i++) {
            tops[i] = Math.max(anchors[i] - chip / 2, previousBottom + gap);
            previousBottom = tops[i] + chip;
        }
        if (tops[count - 1] + chip > foot) {
            tops[count - 1] = foot - chip;
            for (var j = count - 2; j >= 0; j--) tops[j] = Math.min(tops[j], tops[j + 1] - chip - gap);
            tops[0] = Math.max(tops[0], top);
        }
        return tops;
    }

    // HeightFor (121-127): the least height in which a whole column stands
    // under the buttons in its corner at the least gap.
    function legendHeightFor(count, cornerBottom) {
        return count ? legendTop(cornerBottom) + count * LEGEND.chipHeight + (count - 1) * LEGEND.leastGap + LEGEND.edgeMargin : 0;
    }

    // Order (137-173): which chip stands at each place, so that no two
    // leaders cross. anchors are the controls' points ({ x, y }) in the
    // order legendTops had their heights, ends where each chip's leader
    // meets its chip, tops the places, and chip how tall the chips are.
    function legendOrder(anchors, ends, tops, chip) {
        var count = anchors ? anchors.length : 0;
        var order = [];
        for (var i = 0; i < count; i++) order[i] = i;
        function end(place) { return { x: ends[order[place]], y: tops[place] + chip / 2 }; }
        for (var pass = 0; pass < count; pass++) {
            var traded = false;
            for (var k = 0; k + 1 < count; k++) {
                if (!legendCross(anchors[order[k]], end(k), anchors[order[k + 1]], end(k + 1))) continue;
                var t = order[k];
                order[k] = order[k + 1];
                order[k + 1] = t;
                traded = true;
            }
            if (!traded) break;
        }
        return order;
    }

    // LayoutAnnotationColumn (ControllerModel2DView.Annotations.cs 812-888,
    // ControllerModelView.Annotations.cs 849-925): a column's chips beside
    // their controls, clear of each other and of the corner's buttons, in an
    // order where no two leaders cross, each leader from its control to its
    // chip's near edge. A chip is { at: its control's point, row, el, leader }.
    // A column that reaches into the row of touch sensors at the picture's
    // foot (row, pad-mappings.js, placeTouch) ends above it. In a picture too
    // short for them all it shows the ones legendFit picks, where picked are
    // the targets of the picked control. Returns the least height of a
    // picture the whole column has room in, which does not depend on the
    // height the picture has.
    function legendLayoutColumn(chips, leftSide, w, hgt, corner, row, picked) {
        if (!chips.length) return 0;
        chips.sort(function (a, b) { return a.at.y - b.at.y; });
        var edge = LEGEND.edgeMargin;
        chips.forEach(function (c) { var cw = c.el.offsetWidth; c.end = leftSide ? edge + cw : w - edge - cw; });
        var foot = row && chips.some(function (c) { return leftSide ? c.end + LEGEND.gap > row.left : c.end - LEGEND.gap < row.right; }) ? row.height : 0;
        var whole = legendHeightFor(chips.length, corner) + foot;
        var fit = legendFit(chips.map(function (c) { return picked.indexOf(c.row.TargetSettingName) >= 0; }), hgt - foot, corner);
        chips = chips.filter(function (c, i) {
            c.el.hidden = !fit.shown[i];
            c.leader.style.display = fit.shown[i] ? "" : "none";
            return fit.shown[i];
        });
        // What a chip has over its least height is the room over and under
        // its words.
        var tall = fit.chip === LEGEND.chipHeight ? "" : fit.chip + "px", around = tall && (fit.chip - LEGEND.leastChipHeight) / 2 + "px";
        var anchors = chips.map(function (c) { return c.at; }), ends = chips.map(function (c) { return c.end; });
        var tops = legendTops(anchors.map(function (p) { return p.y; }), hgt - foot, corner, fit.chip);
        var order = legendOrder(anchors, ends, tops, fit.chip);
        for (var place = 0; place < chips.length; place++) {
            var chip = chips[order[place]];
            chip.el.style.height = tall;
            chip.el.style.paddingBlock = around;
            chip.el.style.top = tops[place] + "px";
            chip.el.style.left = leftSide ? edge + "px" : "";
            chip.el.style.right = leftSide ? "" : edge + "px";
            chip.leader.setAttribute("x1", chip.at.x);
            chip.leader.setAttribute("y1", chip.at.y);
            chip.leader.setAttribute("x2", ends[order[place]]);
            chip.leader.setAttribute("y2", tops[place] + fit.chip / 2);
        }
        return whole;
    }

    // Where the readout of a label the pointer is on stands
    // (PositionAnnotationDetailStrip): 10 above the picture's foot, or 10
    // above the row of touch sensors there.
    function legendDetailTop(hgt, height, row) { return Math.max(8, hgt - (row ? row.height : 0) - height - 10); }

    // CornerBottom (ControllerModelView.Annotations.cs 805-810,
    // ControllerModel2DView.Annotations.cs 776-781): how far down what
    // stands in the picture's upper corners reaches. On their own side these
    // are the view's buttons and the line of text under them, on the other
    // the page's view switch, which stands in the same band as the buttons. A
    // right-to-left language has the view's buttons at the left. Nothing
    // before the view is laid out.
    function legendCorner(tools, buttons) {
        function reach(el) { return el && el.offsetHeight > 0 ? 8 + el.offsetHeight : 0; }
        var own = reach(tools), other = reach(buttons);
        return tools && getComputedStyle(tools).direction === "rtl" ? { left: own, right: other } : { left: other, right: own };
    }

    // LegendHeight (ControllerModel2DView.Annotations.cs 782-799,
    // ControllerModelView.Annotations.cs 816-836): the least height in which
    // every chip stands clear of the corners and of the row at the foot. The
    // page sizes the picture by it (pad-mappings.js, sizePicture), and gives
    // it less while a picked control's bar needs the room, so nothing here
    // may depend on the height it gives. The layer keeps the number and says
    // when it changes.
    function legendNeeds(layer, need) {
        if (layer.boxNeeds === need) return;
        layer.boxNeeds = need;
        layer.dispatchEvent(new CustomEvent("legendneeds", { bubbles: true }));
    }

    // Cross (175-184).
    function legendCross(p1, p2, q1, q2) {
        function side(a, b, c) { return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); }
        var d1 = side(q1, q2, p1), d2 = side(q1, q2, p2);
        var d3 = side(p1, p2, q1), d4 = side(p1, p2, q2);
        return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
    }

    // TagLight (TagLight.cs 18-30): the steps of ember between dark and
    // lit, the level under which a control is at rest, and the share of
    // ember a tag takes as its control leaves rest.
    var TAG = { steps: 16, rest: 0.02, firstShare: 0.35 };

    // AnalogLevel (35-44): a trigger's pull and a stick axis's deflection
    // to either side, 0 at rest to 1, or null for a control that is on or
    // off.
    function tagAnalogLevel(pad, control) {
        function n(v) { return +v || 0; }
        switch (control) {
            case "LeftTrigger": return n(pad.LeftTrigger);
            case "RightTrigger": return n(pad.RightTrigger);
            case "LeftThumbAxisX": return Math.abs(n(pad.ThumbLX) - 0.5) * 2;
            case "LeftThumbAxisY": return Math.abs(n(pad.ThumbLY) - 0.5) * 2;
            case "RightThumbAxisX": return Math.abs(n(pad.ThumbRX) - 0.5) * 2;
            case "RightThumbAxisY": return Math.abs(n(pad.ThumbRY) - 0.5) * 2;
            default: return null;
        }
    }

    // StepOf (48-53). Math.Round rounds half to even.
    function tagStepOf(level) {
        if (!(level >= TAG.rest)) return 0;
        var share = TAG.firstShare + (1 - TAG.firstShare) * Math.min(1, level);
        return Math.max(1, Math.min(TAG.steps, roundEven(share * TAG.steps)));
    }

    function roundEven(v) {
        var f = Math.floor(v), d = v - f;
        if (d > 0.5) return f + 1;
        if (d < 0.5) return f;
        return f % 2 === 0 ? f : f + 1;
    }

    // A theme brush's color as [r, g, b] from the page's variables, which
    // hold #RRGGBB (shell/shell.css), or null.
    function themeBrushColor(name) {
        var v = "";
        try { v = getComputedStyle(document.documentElement).getPropertyValue("--" + name).trim(); } catch (e) { v = ""; }
        var m = /^#([0-9a-f]{6})$/i.exec(v);
        if (!m) return null;
        var n = parseInt(m[1], 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    // Mix and Part (56-64), the colors opaque.
    function tagMix(rest, lit, step) {
        var share = Math.max(0, Math.min(TAG.steps, step)) / TAG.steps;
        return "rgb(" + [0, 1, 2].map(function (k) { return roundEven(rest[k] + (lit[k] - rest[k]) * share); }).join(", ") + ")";
    }

    // Paint (69-89): a tag's edge and name for a step, the theme's own
    // brushes at rest and fully lit, and between them a mix of each one's
    // rest color and ember.
    function tagPaint(edge, name, step) {
        if (step <= 0) {
            edge.style.borderColor = "var(--SteelLineSoftBrush)";
            name.style.color = "var(--TextFillColorSecondaryBrush)";
            return;
        }
        var ember = themeBrushColor("EmberBrush"), line = themeBrushColor("SteelLineSoftBrush"), text = themeBrushColor("TextFillColorSecondaryBrush");
        if (step >= TAG.steps || !ember || !line || !text) {
            edge.style.borderColor = "var(--EmberBrush)";
            name.style.color = "var(--EmberBrush)";
            return;
        }
        edge.style.borderColor = tagMix(line, ember, step);
        name.style.color = tagMix(text, ember, step);
    }

    // PadForge's words for the wiring (Resources/Strings/Strings.resx, line
    // by key).
    var WIRE_WORDS = BoxWords({
        Mapping_AnyDevice: "(Any Device)",          // 5201
        Pad_Mapping_Kind_Toggle: "Toggle",          // 2423
        Pad_Mapping_Kind_RapidTrigger: "Rapid Trigger", // 2424
        Mapping_InvHalf: "Inverted Half",           // 2826
        Mapping_Inv: "Inverted",                    // 2824
        Mapping_Half: "Half"                        // 2825
    });

    function text(v) { return typeof v === "string" ? v : ""; }

    // A device id as Guid.TryParse reads it, in any of its forms: its 32
    // hex digits in lower case, or "" for text that is no id.
    function guidKey(v) {
        var hex = text(v).replace(/[{}()-]/g, "").toLowerCase();
        return /^[0-9a-f]{32}$/.test(hex) ? hex : "";
    }

    // ResolveAnnotationDevice (ControllerModel2DView.Annotations.cs
    // 326-354): a source's device name and kind. The stored label wins,
    // the slot's mapped devices fill the name and give the kind, and a
    // source with no device reads "(Any Device)", one the pad does not
    // list the start of its id.
    function wireDevice(pad, deviceGuid, storedLabel) {
        var out = { name: storedLabel || "", glyph: "\uE7FC", kind: "" };
        var guid = guidKey(deviceGuid);
        if (guid && pad) {
            var devices = Array.isArray(pad.MappedDevices) ? pad.MappedDevices : [];
            for (var i = 0; i < devices.length; i++) {
                var d = devices[i];
                if (!d || guidKey(d.InstanceGuid) !== guid) continue;
                out.glyph = d.TypeGlyph == null ? null : text(d.TypeGlyph);
                out.kind = text(d.TypeKey);
                if (!out.name) out.name = text(d.Name);
                break;
            }
        }
        if (!out.name) {
            var g = text(deviceGuid);
            out.name = !g ? WIRE_WORDS.Mapping_AnyDevice : (g.length > 8 ? g.substring(0, 8) + "\u2026" : g);
        }
        return out;
    }

    function wire(rows, pad, deviceGuid, storedLabel, sourceName) {
        var d = wireDevice(pad, deviceGuid, text(storedLabel).trim());
        rows.push({ deviceName: d.name, deviceGlyph: d.glyph, deviceKind: d.kind, sourceName: sourceName });
    }

    // StripLegacyPrefix (SourceCoercion.cs 1873-1887): I and H before an
    // axis say that it is inverted and that half of it counts. The names of
    // the IR pointer's inputs begin with an I of their own (1861-1865).
    function legacyPrefix(descriptor) {
        var d = text(descriptor);
        if (/^IH/i.test(d)) return { invert: true, half: true, input: d.slice(2) };
        if (/^I\D/i.test(d) && !/^IR (?:Pointer |Brightness|Offscreen)/i.test(d)) return { invert: true, half: false, input: d.slice(1) };
        if (/^H\D/i.test(d)) return { invert: false, half: true, input: d.slice(1) };
        return { invert: false, half: false, input: d };
    }

    // What stands before the name of an axis that is inverted or halved.
    function halfWords(invert, half) {
        return invert ? (half ? WIRE_WORDS.Mapping_InvHalf : WIRE_WORDS.Mapping_Inv) + " " : half ? WIRE_WORDS.Mapping_Half + " " : "";
    }

    // AppendAnnotationParamWire (439-452): a key's wire, under the
    // controller the key reads. A modifier recorded from an axis is the half
    // that was pushed.
    function paramWire(rows, pad, descriptor, readDevice, choice) {
        var read = legacyPrefix(descriptor);
        var name = text(choice && choice.DisplayName != null ? choice.DisplayName : read.input).trim();
        if (!name) return;
        name = halfWords(read.invert, read.half) + name;
        wire(rows, pad, readDevice, choice ? choice.DeviceLabel : null, name);
    }

    // AppendAnnotationSourceWires (405-437): one wire for each input a
    // source reads, by its kind.
    function sourceWires(rows, pad, src) {
        if (!src) return;
        if (src.UsesUpDownKeys === true) {
            paramWire(rows, pad, src.ParamUp, src.ParamUpReadDevice, src.ParamUpInputChoice);
            paramWire(rows, pad, src.ParamDown, src.ParamDownReadDevice, src.ParamDownInputChoice);
            return;
        }
        if (src.IsInvertOnHoldKind === true) {
            paramWire(rows, pad, src.ParamModifier, src.ParamModifierReadDevice, src.ParamModifierInputChoice);
            return;
        }
        var input = src.SelectedInput;
        var name = text(input && input.DisplayName != null ? input.DisplayName : src.Descriptor).trim();
        if (!name) return;
        name = halfWords(src.Invert === true, src.HalfAxis === true) + name;
        if (src.IsToggleKind === true) name = WIRE_WORDS.Pad_Mapping_Kind_Toggle + " " + name;
        else if (src.IsRapidTriggerKind === true) name = WIRE_WORDS.Pad_Mapping_Kind_RapidTrigger + " " + name;
        wire(rows, pad, src.DeviceGuid, src.DisplayDeviceLabel, name);
    }

    // BuildAnnotationWireRows (360-403): every source that feeds a row,
    // the primary first and the extras in order.
    function annotationWires(row, pad) {
        var rows = [];
        var primary = text(row.SourceDisplayText).trim();
        var kind = row.PrimaryKindSource;
        if (row.IsMapped === true && primary) {
            if (kind && kind.IsToggleKind === true) primary = WIRE_WORDS.Pad_Mapping_Kind_Toggle + " " + primary;
            else if (kind && kind.IsRapidTriggerKind === true) primary = WIRE_WORDS.Pad_Mapping_Kind_RapidTrigger + " " + primary;
            wire(rows, pad, row.PrimarySourceDeviceGuid, row.PrimarySourceDeviceLabel, primary);
        } else if (row.IsPrimaryDescriptor !== true) {
            sourceWires(rows, pad, kind);
        }
        (Array.isArray(row.ExtraSources) ? row.ExtraSources : []).forEach(function (src) { sourceWires(rows, pad, src); });
        return rows;
    }

    // BuildAnnotationDetailContent (481-586): the fan-in readout the chip's
    // hover shows. The sources stack at the left, each with its device's
    // kind and name, one arrow points from the stack's middle into the
    // output at the right, at most 12 sources and a "+N" tail. Sources are
    // cold, devices tertiary and the output ember. Long names wrap.
    var DETAIL_MAX_ROWS = 12;
    function annotationDetail(row, pad, maxContentWidth) {
        maxContentWidth = maxContentWidth || 480;
        var wires = annotationWires(row, pad);
        var target = text(row.TargetLabel).trim();
        var grid = document.createElement("div");
        grid.className = "legend-detail";
        grid.style.maxWidth = maxContentWidth + "px";
        if (!wires.length) {
            var bare = document.createElement("div");
            bare.className = "legend-detail-bare";
            bare.textContent = target;
            grid.appendChild(bare);
            return grid;
        }
        var outBudget = Math.min(200, Math.max(70, maxContentWidth * 0.35));
        var srcBudget = Math.max(80, maxContentWidth - outBudget - 60);
        var stack = document.createElement("div");
        stack.className = "legend-detail-sources";
        var shown = 0;
        wires.forEach(function (w) {
            if (shown >= DETAIL_MAX_ROWS) return;
            var line = document.createElement("div");
            line.className = "legend-detail-line";
            if (shown > 0) line.style.marginTop = "2px";
            var icon = window.BoxUI && window.BoxUI.kindIcon ? window.BoxUI.kindIcon(w.deviceGlyph, w.deviceKind, 10) : null;
            if (icon) {
                icon.classList.add("legend-detail-kind");
                line.appendChild(icon);
            }
            var words = document.createElement("span");
            words.className = "legend-detail-words";
            words.style.maxWidth = srcBudget + "px";
            var src = document.createElement("span");
            src.className = "legend-detail-source";
            src.textContent = w.sourceName;
            var sep = document.createElement("span");
            sep.className = "legend-detail-sep";
            sep.textContent = "  \u00b7  ";
            var dev = document.createElement("span");
            dev.className = "legend-detail-device";
            dev.textContent = w.deviceName;
            words.appendChild(src);
            words.appendChild(sep);
            words.appendChild(dev);
            line.appendChild(words);
            stack.appendChild(line);
            shown++;
        });
        if (shown < wires.length) {
            var tail = document.createElement("div");
            tail.className = "legend-detail-tail";
            tail.textContent = "+" + (wires.length - shown);
            stack.appendChild(tail);
        }
        var arrow = document.createElement("div");
        arrow.className = "legend-detail-arrow";
        arrow.textContent = "\u2192";
        var out = document.createElement("div");
        out.className = "legend-detail-output";
        out.style.maxWidth = outBudget + "px";
        out.textContent = target;
        grid.appendChild(stack);
        grid.appendChild(arrow);
        grid.appendChild(out);
        return grid;
    }

    window.BoxModel3D = {
        supported: supported, drawsIn3D: drawsIn3D, view: view, create: create, turntable: turntable, still: still, small: small,
        drawWidth: DRAW_W, drawHeight: DRAW_H,
        assetFolders: assetFolders, modelAppearanceIn: modelAppearanceIn,
        colorways: appearanceList, colorwayKey: colorwayKey, appearancesOf: appearancesOf, lookKey: lookKey,
        legend: { edgeMargin: LEGEND.edgeMargin, corner: legendCorner, layoutColumn: legendLayoutColumn, needs: legendNeeds, detailTop: legendDetailTop },
        tag: { analogLevel: tagAnalogLevel, stepOf: tagStepOf, paint: tagPaint },
        annotationDetail: annotationDetail,
        buttonRoles: ROLES.slice()
    };
})();
