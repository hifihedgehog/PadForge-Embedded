// Puts a controller's shell together on the graphics card: the page's part
// of PadForge's shells (Common/Shells/ShellComposer.cs). A shell is a small
// recipe over the picture of its family's own model: a color for each part
// of the controller, a picture laid on from the front, one laid on from
// the back, one in the layout of the model's own picture, and one in the
// layout of the picture of the signs, which takes that one's place. PadForge
// works the finished picture out in memory. The page draws it into a
// texture of the model's own graphics context, since that is where it is
// used, so a change in the builder shows at once.
//
// The numbers of a controller's parts (ShellDefinition.cs, ShellRegions):
// 1 shell, 2 back, 3 middle, 4 buttons, 5 dpad, 6 sticks, 7 bumpers,
// 8 triggers, 9 touchpad, 10 small, 11 guide, 12 grips, 13 rings, 14 signs,
// 15 letterA, 16 letterB, 17 letterX, 18 letterY, 19 mark, 20 backsigns,
// 21 arrows, 22 mute and 23 lightstrip.
//
// /models/shells.json (pack3d.py) names for each family the bundle a shell
// lies over, the pictures of that bundle it changes (ShellAtlas: the body's,
// the signs', the clear parts' and the stick modules'), and the files that
// say which part each place of them belongs to and how light it is there.
// A family without such a picture has a color for each part of its model
// instead. Its body takes a picture of its two halves, and so does each
// part that a picture from the front or the back names.
//
// A look is what the box sends of a shell (PageRoot.Shells.cs): { Key,
// Gloss, Colors: [[number, "#RRGGBB"], ...], Front, Back: { Url, On:
// [numbers] } or null, Layout: Url or null, Signs: Url or null }.
//
// BoxShellPaint.bases()      a promise of shells.json, {} when the box has none
// BoxShellPaint.base(family) its entry for a family in any spelling, or null
// BoxShellPaint.load(base, look)  a promise of the pictures a look needs
// BoxShellPaint.painter(gl)  { paint(job), halves(job), release() } for one
//                            context
// BoxShellPaint.liesOn(look, part)  whether a picture of the look lies there
// BoxShellPaint.atlases      the names of an entry's pictures
(function () {
    "use strict";

    var REGIONS = 31;          // 0 is no part, and a bit of a whole number stands for each
    var SHELL = 1, BACK = 2, TOUCHPAD = 9;

    // A family's pictures (ShellAtlas) with the files that go with each.
    // Pictures of a shell lie on the body's alone. A family whose signs are
    // printed into the body's picture has them cut out besides (signs), and
    // the files of the signs' picture go with those.
    var ATLASES = [
        ["body", "regions", "detail"],
        ["decal", "decalRegions", "decalDetail"],
        ["clear", "clearRegions", "clearDetail"],
        ["sticks", "sticksRegions", "sticksDetail"]
    ];

    var PICTURE_SIDE = 2048;       // ShellComposer.PictureSide

    // ---------------------------------------------------------------
    // The families' files
    // ---------------------------------------------------------------

    var asked = null;      // a promise of the list, null again after a failure
    var known = null;      // the list, once an answer or a failure came

    function bases() {
        if (!asked) {
            asked = fetch("/models/shells.json", { credentials: "same-origin", cache: "no-cache" }).then(function (r) {
                // A box whose models were packed without shells has no such file.
                if (r.status === 404) return {};
                if (!r.ok) throw new Error("the list of shells answered " + r.status);
                return r.json();
            }).then(function (v) {
                known = v && typeof v === "object" && !Array.isArray(v) ? v : {};
                return known;
            }).catch(function () {
                asked = null;
                known = {};
                return known;
            });
        }
        return asked;
    }

    // ShellRegions.FamilyKey: a family in its own spelling.
    function familyKey(family) {
        if (!known || family == null) return null;
        var wanted = String(family).toLowerCase();
        var keys = Object.keys(known);
        for (var i = 0; i < keys.length; i++) if (keys[i].toLowerCase() === wanted) return keys[i];
        return null;
    }

    function base(family) {
        var key = familyKey(family);
        return key === null ? null : known[key];
    }

    // ---------------------------------------------------------------
    // Pictures
    // ---------------------------------------------------------------

    // A picture's bytes as they are: no color profile applied, and the color
    // multiplied by the alpha, as the model's own pictures are taken
    // (viewer3d.js, takeTextures).
    function picture(url) {
        return fetch(url, { credentials: "same-origin" }).then(function (r) {
            if (!r.ok) throw new Error("a shell's picture answered " + r.status);
            return r.blob();
        }).then(function (blob) {
            return createImageBitmap(blob, { premultiplyAlpha: "premultiply", colorSpaceConversion: "none" });
        });
    }

    function close(loaded) {
        Object.keys(loaded || {}).forEach(function (k) { if (loaded[k] && loaded[k].close) loaded[k].close(); });
    }

    // A picture made smaller, or the picture itself when it is small enough
    // or this browser cannot do it.
    function resized(bmp, width, height) {
        if (bmp.width === width && bmp.height === height) return Promise.resolve(bmp);
        return createImageBitmap(bmp, { resizeWidth: width, resizeHeight: height, resizeQuality: "high" }).then(function (made) {
            bmp.close();
            return made;
        }, function () { return bmp; });
    }

    // Everything a look is painted with, under the names of the entry's
    // files and of the look's own pictures. One that does not come is an
    // error, and the model keeps its family's look: PadForge puts no shell
    // together that has a picture it cannot read.
    function load(entry, look) {
        var wants = {}, loaded = {};
        ATLASES.forEach(function (a) {
            if (!entry[a[0]] && !(a[0] === "decal" && entry.signs) || !entry[a[1]] || !entry[a[2]]) return;
            wants[a[1]] = "/models/" + encodeURIComponent(entry[a[1]]);
            wants[a[2]] = "/models/" + encodeURIComponent(entry[a[2]]);
        });
        if (entry.signs && !look.Signs) wants.signs = "/models/" + encodeURIComponent(entry.signs);
        if (look.Front && look.Front.Url) wants.front = look.Front.Url;
        if (look.Back && look.Back.Url) wants.back = look.Back.Url;
        if (look.Layout && wants.regions) wants.layout = look.Layout;
        if (look.Signs && wants.decalRegions) wants.printed = look.Signs;
        return Promise.all(Object.keys(wants).map(function (k) {
            return picture(wants[k]).then(function (bmp) { loaded[k] = bmp; });
        })).then(function () {
            return Promise.all(["front", "back", "layout", "printed"].map(function (k) {
                var bmp = loaded[k], like = k === "layout" ? loaded.regions : k === "printed" ? loaded.decalRegions : null;
                if (!bmp) return null;
                var share = Math.min(1, PICTURE_SIDE / Math.max(bmp.width, bmp.height));
                var width = Math.max(1, Math.round(bmp.width * share)), height = Math.max(1, Math.round(bmp.height * share));
                if (like && (bmp.width > like.width || bmp.height > like.height)) {
                    width = like.width;
                    height = like.height;
                }
                return resized(bmp, width, height).then(function (made) { loaded[k] = made; });
            }));
        }).then(function () { return loaded; }, function (e) {
            close(loaded);
            throw e;
        });
    }

    // ---------------------------------------------------------------
    // Drawing
    // ---------------------------------------------------------------

    var HEAD = "#version 300 es\n" +
        "precision highp float;\n" +
        "precision highp int;\n" +
        "precision highp sampler2D;\n";

    // The part a texel belongs to, its color and its light. A texture may be
    // smaller than the picture that is made, so a place is worked out for
    // each. A color whose fourth number is 0 is none: that part keeps the
    // family's own look.
    var PARTS = "uniform sampler2D uBase;\n" +
        "uniform sampler2D uRegions;\n" +
        "uniform sampler2D uDetail;\n" +
        "uniform vec4 uColors[" + REGIONS + "];\n" +
        "ivec2 placeIn(sampler2D t) { return ivec2(gl_FragCoord.xy) * textureSize(t, 0) / textureSize(uBase, 0); }\n" +
        "int partHere() { return int(texelFetch(uRegions, placeIn(uRegions), 0).r * 255.0 + 0.5); }\n" +
        "vec4 colorOf(int part) { return part > 0 && part < " + REGIONS + " ? uColors[part] : vec4(0.0); }\n" +
        "float lightHere() { return texelFetch(uDetail, placeIn(uDetail), 0).r * 255.0 / 128.0; }\n";

    // One triangle over the whole picture.
    var VS_WHOLE = HEAD +
        "void main() {\n" +
        "    vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));\n" +
        "    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);\n" +
        "}\n";

    // Every part in its color, lit as the real surface is, with the alpha of
    // the family's own picture.
    var FS_PARTS = HEAD + PARTS +
        "out vec4 outColor;\n" +
        "void main() {\n" +
        "    vec4 own = texelFetch(uBase, ivec2(gl_FragCoord.xy), 0);\n" +
        "    vec4 c = colorOf(partHere());\n" +
        "    outColor = c.a == 0.0 ? own : vec4(min(c.rgb * lightHere(), vec3(1.0)) * own.a, own.a);\n" +
        "}\n";

    // The meshes laid out flat, as their picture is, so that each texel
    // knows its place on the controller.
    var VS_LAID = HEAD +
        "layout(location = 0) in vec3 aPos;\n" +
        "layout(location = 2) in vec2 aUv;\n" +
        "uniform vec4 uBox;\n" +
        "out vec2 vPlace;\n" +
        "void main() {\n" +
        "    vPlace = vec2((aPos.x - uBox.x) / (uBox.y - uBox.x), (uBox.w - aPos.z) / (uBox.w - uBox.z));\n" +
        "    gl_Position = vec4(aUv * 2.0 - 1.0, 0.0, 1.0);\n" +
        "}\n";

    var FS_PLACE = HEAD +
        "in vec2 vPlace;\n" +
        "out uvec2 outPlace;\n" +
        "void main() { outPlace = floatBitsToUint(vPlace); }\n";

    // Every island of the parts' picture is carried on by four texels
    // (Regions.png), so that a texel at its edge has a color when the card
    // blends it with its neighbors. A texel of that edge lies in no mesh and
    // takes the place of the nearest one that does (ShellAtlasMap.Widen).
    var REACH = 5, AROUND = [];
    for (var dy = -REACH; dy <= REACH; dy++)
        for (var dx = -REACH; dx <= REACH; dx++)
            if ((dx || dy) && dx * dx + dy * dy <= REACH * REACH) AROUND.push([dx, dy]);
    AROUND.sort(function (a, b) { return a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1]; });

    // The picture from the front lies on the part's color, the one from the
    // back on both, and the light falls on all of it. A part without a color
    // of its own keeps the family's texel, which holds its light already.
    var FS_LAID = HEAD + PARTS +
        "uniform highp usampler2D uPlaces;\n" +
        "uniform sampler2D uFront;\n" +
        "uniform sampler2D uBack;\n" +
        "uniform int uOnFront;\n" +
        "uniform int uOnBack;\n" +
        "out vec4 outColor;\n" +
        "const ivec2 AROUND[" + AROUND.length + "] = ivec2[" + AROUND.length + "](" +
        AROUND.map(function (d) { return "ivec2(" + d[0] + "," + d[1] + ")"; }).join(",") + ");\n" +
        "void main() {\n" +
        "    int part = partHere();\n" +
        "    if (part <= 0 || part >= " + REGIONS + " || (((uOnFront | uOnBack) >> part) & 1) == 0) discard;\n" +
        "    ivec2 here = ivec2(gl_FragCoord.xy), size = textureSize(uPlaces, 0);\n" +
        "    uvec2 at = texelFetch(uPlaces, here, 0).rg;\n" +
        "    for (int i = 0; i < " + AROUND.length + " && at.x == 0xffffffffu; i++) {\n" +
        "        ivec2 near = here + AROUND[i];\n" +
        "        if (all(greaterThanEqual(near, ivec2(0))) && all(lessThan(near, size))) at = texelFetch(uPlaces, near, 0).rg;\n" +
        "    }\n" +
        "    vec2 place = at.x == 0xffffffffu ? vec2(0.0) : uintBitsToFloat(at);\n" +
        "    vec4 given = colorOf(part);\n" +
        "    vec3 c = given.a == 0.0 ? texelFetch(uBase, ivec2(gl_FragCoord.xy), 0).rgb : given.rgb;\n" +
        "    vec4 front = textureLod(uFront, place, 0.0) * float((uOnFront >> part) & 1);\n" +
        "    vec4 back = textureLod(uBack, vec2(1.0 - place.x, place.y), 0.0) * float((uOnBack >> part) & 1);\n" +
        "    c = front.rgb + c * (1.0 - front.a);\n" +
        "    c = back.rgb + c * (1.0 - back.a);\n" +
        "    outColor = vec4(given.a == 0.0 ? c : min(c * lightHere(), vec3(1.0)), 1.0);\n" +
        "}\n";

    // A picture in the layout of the model's own, over what is there.
    var FS_LAYOUT = HEAD + PARTS +
        "uniform sampler2D uPicture;\n" +
        "out vec4 outColor;\n" +
        "void main() {\n" +
        "    if (partHere() == 0) discard;\n" +
        "    outColor = texture(uPicture, gl_FragCoord.xy / vec2(textureSize(uBase, 0)));\n" +
        "}\n";

    // A picture at another size (ShellComposer.Scaled).
    var FS_SCALED = HEAD +
        "uniform sampler2D uPicture;\n" +
        "uniform vec2 uHalf;\n" +
        "out vec4 outColor;\n" +
        "void main() { outColor = textureLod(uPicture, gl_FragCoord.xy / uHalf, 0.0); }\n";

    // The finished signs of a family whose signs are printed into the
    // model's own picture, over everything.
    var FS_SIGNS = HEAD + PARTS +
        "uniform sampler2D uPicture;\n" +
        "out vec4 outColor;\n" +
        "void main() { outColor = texelFetch(uPicture, placeIn(uPicture), 0); }\n";

    // Two halves side by side (ShellComposer.ComposeHalves): what one sees
    // from the front is the left half and what one sees from the back the
    // right one, which runs from the body's right to its left. For the body
    // the front half is the part shell and the other one the part back. For
    // any other part both halves are that part. The pictures lie on them as
    // they do in an atlas.
    var FS_HALVES = HEAD +
        "uniform vec4 uColors[" + REGIONS + "];\n" +
        "uniform vec3 uOwn;\n" +
        "uniform vec2 uHalf;\n" +
        "uniform ivec2 uParts;\n" +
        "uniform sampler2D uFront;\n" +
        "uniform sampler2D uBack;\n" +
        "uniform int uOnFront;\n" +
        "uniform int uOnBack;\n" +
        "out vec4 outColor;\n" +
        "void main() {\n" +
        "    bool rear = gl_FragCoord.x > uHalf.x;\n" +
        "    int part = rear ? uParts.y : uParts.x;\n" +
        "    vec2 place = vec2(gl_FragCoord.x - (rear ? uHalf.x : 0.0), gl_FragCoord.y) / uHalf;\n" +
        "    if (rear) place.x = 1.0 - place.x;\n" +
        "    vec3 c = uColors[part].a == 0.0 ? uOwn : uColors[part].rgb;\n" +
        "    vec4 front = textureLod(uFront, place, 0.0) * float((uOnFront >> part) & 1);\n" +
        "    vec4 back = textureLod(uBack, vec2(1.0 - place.x, place.y), 0.0) * float((uOnBack >> part) & 1);\n" +
        "    c = front.rgb + c * (1.0 - front.a);\n" +
        "    outColor = vec4(back.rgb + c * (1.0 - back.a), 1.0);\n" +
        "}\n";

    var UNIFORMS = ["uBase", "uRegions", "uDetail", "uColors", "uPicture", "uFront", "uBack", "uBox", "uPlaces",
        "uOnFront", "uOnBack", "uOwn", "uHalf", "uParts"];

    function rgb(text) {
        var m = /^#([0-9a-f]{6})$/i.exec(text);
        if (!m) return null;
        var n = parseInt(m[1], 16);
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }

    // A look's colors by the parts' numbers, four numbers for each.
    function colorsOf(look) {
        var out = new Float32Array(4 * REGIONS);
        (Array.isArray(look.Colors) ? look.Colors : []).forEach(function (pair) {
            var at = pair[0], c = rgb(pair[1]);
            if (!(at > 0) || at >= REGIONS || !c) return;
            out.set([c[0], c[1], c[2], 1], 4 * at);
        });
        return out;
    }

    function bitsOf(numbers) {
        var bits = 0;
        (Array.isArray(numbers) ? numbers : []).forEach(function (n) { if (n > 0 && n <= 30) bits |= 1 << n; });
        return bits;
    }

    // Whether a look lays a picture on a part (ShellComposer.LiesOn).
    function liesOn(look, part) {
        return [look.Front, look.Back].some(function (p) { return !!p && !!p.Url && (bitsOf(p.On) >> part & 1) === 1; });
    }

    function painter(gl) {
        var programs = {}, vao = gl.createVertexArray(), released = false;

        function shader(type, source) {
            var s = gl.createShader(type);
            gl.shaderSource(s, source);
            gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost())
                throw new Error("a shell's shader did not compile: " + gl.getShaderInfoLog(s));
            return s;
        }

        function program(name, vs, fs) {
            if (programs[name]) return programs[name];
            var p = gl.createProgram(), v = shader(gl.VERTEX_SHADER, vs), f = shader(gl.FRAGMENT_SHADER, fs);
            gl.attachShader(p, v);
            gl.attachShader(p, f);
            gl.linkProgram(p);
            gl.deleteShader(v);
            gl.deleteShader(f);
            if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
                throw new Error("a shell's shaders did not link: " + gl.getProgramInfoLog(p));
            var at = { p: p };
            UNIFORMS.forEach(function (n) { at[n] = gl.getUniformLocation(p, n); });
            programs[name] = at;
            return at;
        }

        // A picture on the card, one number to a texel for the parts and the
        // light. A picture laid on is blended between its texels.
        function upload(bmp, plain) {
            var t = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            if (plain) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, bmp);
            else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
            var how = plain ? gl.NEAREST : gl.LINEAR;
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, how);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, how);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            return t;
        }

        function bind(unit, texture, at) {
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.uniform1i(at, unit);
        }

        // A new texture of width by height. passes draw into it.
        function drawn(levels, format, width, height, passes) {
            var t = gl.createTexture();
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texStorage2D(gl.TEXTURE_2D, levels, format, width, height);
            var depth = gl.createRenderbuffer();
            gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
            gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
            var frame = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
            var whole = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
            if (whole) {
                gl.viewport(0, 0, width, height);
                gl.disable(gl.CULL_FACE);
                gl.disable(gl.BLEND);
                gl.disable(gl.DEPTH_TEST);
                gl.depthMask(true);
                passes(width, height);
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.deleteFramebuffer(frame);
            gl.deleteRenderbuffer(depth);
            gl.disable(gl.BLEND);
            gl.disable(gl.DEPTH_TEST);
            gl.bindVertexArray(null);
            if (!whole && !gl.isContextLost()) {
                gl.deleteTexture(t);
                throw new Error("this device draws no shell into a picture of " + width + " by " + height);
            }
            return t;
        }

        // One finished picture of width by height, with its smaller sizes.
        function finished(width, height, passes) {
            var t = drawn(1 + Math.floor(Math.log2(Math.max(width, height))), gl.RGBA8, width, height, passes);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.generateMipmap(gl.TEXTURE_2D);
            return t;
        }

        // Where each texel of the body's picture lies on the controller, as
        // two floating numbers. All ones stand for a texel in no mesh.
        function placesOf(job, width, height) {
            var t = drawn(1, gl.RG32UI, width, height, function () {
                var at = program("place", VS_LAID, FS_PLACE);
                gl.useProgram(at.p);
                gl.uniform4fv(at.uBox, job.entry.box);
                gl.clearBufferuiv(gl.COLOR, 0, [0xffffffff, 0xffffffff, 0, 0]);
                // The first mesh at a texel keeps it.
                gl.enable(gl.DEPTH_TEST);
                gl.depthFunc(gl.LESS);
                gl.clearDepth(1);
                gl.clear(gl.DEPTH_BUFFER_BIT);
                job.meshes.forEach(function (m) {
                    gl.bindVertexArray(m.vao);
                    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
                });
            });
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            return t;
        }

        // The whole picture drawn once with a program, over the parts it
        // names.
        function whole(at, on) {
            gl.useProgram(at.p);
            bind(0, on.base, at.uBase);
            bind(1, on.regions, at.uRegions);
            bind(2, on.detail, at.uDetail);
            if (on.picture) bind(3, on.picture, at.uPicture);
            gl.uniform4fv(at.uColors, on.colors);
            gl.bindVertexArray(vao);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        // Paints a look. job is { entry, look, loaded (load's answer), own
        // ({ texture, width, height } of the model's own pictures under the
        // names of ATLASES), meshes ([{ vao, count }] of the parts that wear
        // the body's picture, the first one at a place first) }. The answer
        // holds a new texture with its smaller sizes made for each picture
        // that the look is painted into.
        function paint(job) {
            var out = {};
            if (released) return out;
            var on = {}, colors = colorsOf(job.look);
            Object.keys(job.loaded).forEach(function (k) { on[k] = upload(job.loaded[k], /(regions|detail)$/i.test(k)); });
            try {
                var body = job.own.body, signs = job.entry.signs ? on.printed ? "printed" : "signs" : null;
                var like = job.loaded.decalRegions, size = on.printed && { width: like.width, height: like.height };
                // A shell's own signs in the size of the family's.
                if (size && (job.loaded.printed.width !== size.width || job.loaded.printed.height !== size.height)) {
                    var small = on.printed;
                    on.small = small;
                    on.printed = finished(size.width, size.height, function (w, h) {
                        var at = program("scaled", VS_WHOLE, FS_SCALED);
                        gl.useProgram(at.p);
                        bind(0, small, at.uPicture);
                        gl.uniform2f(at.uHalf, w, h);
                        gl.bindVertexArray(vao);
                        gl.drawArrays(gl.TRIANGLES, 0, 3);
                    });
                }
                // Signs that are printed into the body's picture get their
                // colors first, as the picture of the signs does.
                if (signs && on[signs] && on.decalRegions && on.decalDetail)
                    on.over = finished(like.width, like.height, function () {
                        whole(program("parts", VS_WHOLE, FS_PARTS),
                            { base: on[signs], regions: on.decalRegions, detail: on.decalDetail, colors: colors });
                    });
                if (body && on.regions && on.detail) {
                    var front = on.front && job.look.Front ? bitsOf(job.look.Front.On) : 0;
                    var back = on.back && job.look.Back ? bitsOf(job.look.Back.On) : 0;
                    if (front || back) on.places = placesOf(job, body.width, body.height);
                    out.body = finished(body.width, body.height, function () {
                        var parts = { base: body.texture, regions: on.regions, detail: on.detail, colors: colors };
                        whole(program("parts", VS_WHOLE, FS_PARTS), parts);
                        if (front || back) {
                            var at = program("laid", VS_WHOLE, FS_LAID);
                            gl.useProgram(at.p);
                            bind(3, on.places, at.uPlaces);
                            // A side without a picture is never looked at.
                            bind(4, on.front || on.back, at.uFront);
                            bind(5, on.back || on.front, at.uBack);
                            gl.uniform1i(at.uOnFront, front);
                            gl.uniform1i(at.uOnBack, back);
                            whole(at, parts);
                        }
                        gl.enable(gl.BLEND);
                        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                        if (on.layout) whole(program("layout", VS_WHOLE, FS_LAYOUT), Object.assign({ picture: on.layout }, parts));
                        if (on.over) whole(program("signs", VS_WHOLE, FS_SIGNS), Object.assign({ picture: on.over }, parts));
                        gl.disable(gl.BLEND);
                    });
                }
                ATLASES.slice(1).forEach(function (a) {
                    var own = job.own[a[0]];
                    if (!own || !on[a[1]] || !on[a[2]]) return;
                    if (a[0] === "decal" && on.printed) own = { texture: on.printed, width: size.width, height: size.height };
                    out[a[0]] = finished(own.width, own.height, function () {
                        whole(program("parts", VS_WHOLE, FS_PARTS),
                            { base: own.texture, regions: on[a[1]], detail: on[a[2]], colors: colors });
                    });
                });
            } catch (e) {
                Object.keys(out).forEach(function (k) { gl.deleteTexture(out[k]); });
                throw e;
            } finally {
                Object.keys(on).forEach(function (k) { gl.deleteTexture(on[k]); });
            }
            return out;
        }

        // The picture of two halves for a part of a family without an atlas.
        // job is { entry, look, loaded, part (its number, 1 for the body), own
        // (the color it has by itself, three numbers from 0 to 1) }. Without
        // a picture on it one row will do.
        function halves(job) {
            if (released) return null;
            var parts = [job.part, job.part === SHELL ? BACK : job.part], these = 1 << parts[0] | 1 << parts[1];
            var front = job.loaded.front && job.look.Front ? bitsOf(job.look.Front.On) & these : 0;
            var back = job.loaded.back && job.look.Back ? bitsOf(job.look.Back.On) & these : 0;
            var half = PICTURE_SIDE / 2, box = job.entry.box, on = {}, height = 1;
            if (front || back) height = Math.min(PICTURE_SIDE, Math.max(1, Math.round(half * (box[3] - box[2]) / (box[1] - box[0]))));
            try {
                if (front) on.front = upload(job.loaded.front, false);
                if (back) on.back = upload(job.loaded.back, false);
                return finished(2 * half, height, function () {
                    var at = program("halves", VS_WHOLE, FS_HALVES);
                    gl.useProgram(at.p);
                    bind(0, on.front || on.back || null, at.uFront);
                    bind(1, on.back || on.front || null, at.uBack);
                    gl.uniform4fv(at.uColors, colorsOf(job.look));
                    gl.uniform3fv(at.uOwn, job.own);
                    gl.uniform2f(at.uHalf, half, height);
                    gl.uniform2i(at.uParts, parts[0], parts[1]);
                    gl.uniform1i(at.uOnFront, front);
                    gl.uniform1i(at.uOnBack, back);
                    gl.bindVertexArray(vao);
                    gl.drawArrays(gl.TRIANGLES, 0, 3);
                });
            } finally {
                Object.keys(on).forEach(function (k) { gl.deleteTexture(on[k]); });
            }
        }

        function release() {
            if (released) return;
            released = true;
            Object.keys(programs).forEach(function (k) { gl.deleteProgram(programs[k].p); });
            gl.deleteVertexArray(vao);
        }

        return { paint: paint, halves: halves, release: release };
    }

    window.BoxShellPaint = {
        bases: bases, base: base, load: load, close: close, painter: painter, colorsOf: colorsOf, liesOn: liesOn, SHELL: SHELL, BACK: BACK,
        TOUCHPAD: TOUCHPAD, halvesWidth: PICTURE_SIDE, atlases: ATLASES.map(function (a) { return a[0]; })
    };
})();
