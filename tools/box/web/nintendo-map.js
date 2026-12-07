// The raw wire map of every profile family whose mapping rows carry real
// control names: PadForge's Models2D/NintendoPreviewMap.cs at bb59658c8,
// whose line numbers the comments give. The pictures speak the preview
// element grammar ("ButtonA", "LeftThumbAxisXNeg") and a lettered slot's
// rows are RawBtn, RawAxis and RawPov, so a picture, a pick and a flash
// translate through here. The class keeps the Nintendo name in PadForge,
// and it serves the two Nintendo wires, the three Valve wires and SInput.
//
// window.BoxNintendoMap holds the class's members under lower camel case
// names: familyOf, isLettered, isValve, usesValveRoles, isSInput,
// sameWireFamily, sameWireTables, buttonTable, axisTable, stickCount,
// triggerCount, buttonCount, indexOf, axisIndexOf, dPadIsHat, toRaw,
// translateRawTarget, toPreview, artRole, resolveAlias,
// gamepadPositions, rawForGamepadTarget and gamepadTargetsForRaw, and
// Family and GamepadInput, the class's two enums, as frozen name lists.
// A table is one array for the page's life, so sameWireTables can compare
// two by identity as the class does (265-267). Callers must not change
// the arrays.
(function () {
    "use strict";

    // Index = raw button number on the switch-pro wire (40-48).
    var PreviewBySwitchProBtn = [
        "ButtonB", "ButtonA", "ButtonY", "ButtonX",
        "LeftShoulder", "RightShoulder",
        "LeftTrigger", "RightTrigger",
        "ButtonBack", "ButtonStart",
        "LeftThumbButton", "RightThumbButton",
        "ButtonGuide", "ButtonShare"
    ];

    // Index = raw button number on the switch2-pro wire (52-63).
    var PreviewBySwitch2ProBtn = [
        "ButtonB", "ButtonA", "ButtonY", "ButtonX",
        "RightShoulder", "RightTrigger",
        "ButtonStart", "RightThumbButton",
        "DPadDown", "DPadRight", "DPadLeft", "DPadUp",
        "LeftShoulder", "LeftTrigger",
        "ButtonBack", "LeftThumbButton",
        "ButtonGuide", "ButtonShare",
        "RightPaddle", "LeftPaddle",
        "ButtonC"
    ];

    // Steam Deck (75-85).
    var PreviewByDeckBtn = [
        "ButtonA", "ButtonB", "ButtonX", "ButtonY",
        "LeftShoulder", "RightShoulder",
        "ButtonBack", "ButtonStart",
        "LeftThumbButton", "RightThumbButton",
        "ButtonGuide", "ButtonQuickAccess",
        "Paddle1", "Paddle2", "Paddle3", "Paddle4",
        "LeftTouchpadClick", "RightTouchpadClick",
        "LeftStickTouch", "RightStickTouch"
    ];

    // Steam Controller 2015 (92-101).
    var PreviewBySteamControllerBtn = [
        "ButtonA", "ButtonB", "ButtonX", "ButtonY",
        "LeftShoulder", "RightShoulder",
        "ButtonBack", "ButtonStart",
        "LeftThumbButton",
        "ButtonGuide",
        "LeftGrip", "RightGrip",
        "LeftTouchpadClick", "RightTouchpadClick"
    ];

    // Steam Controller 2026 (151-163).
    var PreviewBySteamController2Btn = [
        "ButtonA", "ButtonB", "ButtonX", "ButtonY",
        "LeftShoulder", "RightShoulder",
        "ButtonBack", "ButtonStart",
        "LeftThumbButton", "RightThumbButton",
        "ButtonGuide", "ButtonQuickAccess",
        "Paddle1", "Paddle2", "Paddle3", "Paddle4",
        "LeftTouchpadClick", "RightTouchpadClick",
        "DPadUp", "DPadDown", "DPadLeft", "DPadRight",
        "LeftStickTouch", "RightStickTouch",
        "LeftGripTouch", "RightGripTouch"
    ];

    // SInput, the wire's own bit order (174-185).
    var PreviewBySInputBtn = [
        "ButtonA", "ButtonB", "ButtonX", "ButtonY",
        "DPadUp", "DPadDown", "DPadLeft", "DPadRight",
        "LeftThumbButton", "RightThumbButton",
        "LeftShoulder", "RightShoulder",
        "Paddle2", "Paddle1",
        "ButtonStart", "ButtonBack",
        "ButtonGuide", "ButtonShare",
        "Paddle4", "Paddle3",
        "LeftTouchpadClick", "RightTouchpadClick"
    ];

    // Nintendo pads pack the two sticks at 0 to 3 (189-193).
    var PreviewByNintendoAxis = [
        "LeftThumbAxisX", "LeftThumbAxisY",
        "RightThumbAxisX", "RightThumbAxisY"
    ];

    // Valve pads and SInput interleave their triggers (200-204).
    var PreviewByValveAxis = [
        "LeftThumbAxisX", "LeftThumbAxisY", "LeftTrigger",
        "RightThumbAxisX", "RightThumbAxisY", "RightTrigger"
    ];

    [PreviewBySwitchProBtn, PreviewBySwitch2ProBtn, PreviewByDeckBtn, PreviewBySteamControllerBtn,
        PreviewBySteamController2Btn, PreviewBySInputBtn, PreviewByNintendoAxis, PreviewByValveAxis]
        .forEach(Object.freeze);

    // The wire families (208).
    var Family = Object.freeze({
        None: "None", SwitchPro: "SwitchPro", Switch2Pro: "Switch2Pro", SteamDeck: "SteamDeck",
        SteamController: "SteamController", SteamController2: "SteamController2", SInput: "SInput"
    });

    // Roles that share a wire slot with another role (117-123): the 2015
    // pad's right click is the right pad's click.
    var Aliases = {
        SteamController: { RightThumbButton: "RightTouchpadClick" }
    };

    function lower(s) { return String(s).toLowerCase(); }

    // String.StartsWith with OrdinalIgnoreCase (210-211).
    function starts(id, prefix) {
        return id != null && id !== "" && lower(id).indexOf(lower(prefix)) === 0;
    }

    function sameIgnoringCase(a, b) {
        return a != null && b != null && lower(a) === lower(b);
    }

    // Order matters: "steam-controller-2" starts with "steam-controller"
    // (216-230).
    function familyOf(profileId) {
        if (profileId == null || profileId === "") return Family.None;
        if (starts(profileId, "switch2-pro")) return Family.Switch2Pro;
        if (sameIgnoringCase(profileId, "switch-pro") || sameIgnoringCase(profileId, "switch-pro-usb"))
            return Family.SwitchPro;
        if (starts(profileId, "steam-deck")) return Family.SteamDeck;
        if (starts(profileId, "steam-controller-2")) return Family.SteamController2;
        if (starts(profileId, "steam-controller")) return Family.SteamController;
        if (starts(profileId, "sinput")) return Family.SInput;
        return Family.None;
    }

    // A capacitive stick top has no art of its own, so it flashes its
    // stick's cap (129-134).
    function artRole(role) {
        if (role === "LeftStickTouch") return "LeftThumbButton";
        if (role === "RightStickTouch") return "RightThumbButton";
        return role;
    }

    // 138-142
    function resolveAlias(profileId, previewName) {
        if (previewName == null) return previewName;
        var map = Aliases[familyOf(profileId)];
        return map && Object.prototype.hasOwnProperty.call(map, previewName) ? map[previewName] : previewName;
    }

    function isLettered(profileId) { return familyOf(profileId) !== Family.None; }   // 234

    function isValve(profileId) {                                                    // 237-238
        var f = familyOf(profileId);
        return f === Family.SteamDeck || f === Family.SteamController || f === Family.SteamController2;
    }

    function usesValveRoles(profileId) {                                             // 245-246
        return isValve(profileId) || familyOf(profileId) === Family.SInput;
    }

    function isSInput(profileId) { return familyOf(profileId) === Family.SInput; }  // 249

    function sameWireFamily(a, b) { return familyOf(a) === familyOf(b); }           // 256-257

    function sameWireTables(a, b) {                                                  // 265-267
        return buttonTable(a) === buttonTable(b) && axisTable(a) === axisTable(b);
    }

    // An unlettered or unknown id takes the original Pro Controller's table
    // (272-280).
    function buttonTable(profileId) {
        switch (familyOf(profileId)) {
            case Family.Switch2Pro: return PreviewBySwitch2ProBtn;
            case Family.SteamDeck: return PreviewByDeckBtn;
            case Family.SteamController: return PreviewBySteamControllerBtn;
            case Family.SteamController2: return PreviewBySteamController2Btn;
            case Family.SInput: return PreviewBySInputBtn;
            default: return PreviewBySwitchProBtn;
        }
    }

    function axisTable(profileId) {                                                  // 285-286
        return usesValveRoles(profileId) ? PreviewByValveAxis : PreviewByNintendoAxis;
    }

    function stickCount() { return 2; }                                              // 291

    function triggerCount(profileId) { return usesValveRoles(profileId) ? 2 : 0; }   // 295

    function buttonCount(profileId) { return buttonTable(profileId).length; }       // 299

    // 304-312
    function indexOf(profileId, previewName) {
        if (previewName == null || previewName === "") return -1;
        previewName = resolveAlias(profileId, previewName);
        var table = buttonTable(profileId);
        for (var i = 0; i < table.length; i++)
            if (table[i] === previewName) return i;
        return -1;
    }

    // 315-321
    function axisIndexOf(profileId, previewName) {
        var table = axisTable(profileId);
        for (var i = 0; i < table.length; i++)
            if (table[i] === previewName) return i;
        return -1;
    }

    function dPadIsHat(profileId) { return indexOf(profileId, "DPadUp") < 0; }      // 326-327

    function endsWithNeg(s) {
        return s.length >= 3 && s.lastIndexOf("Neg") === s.length - 3;
    }

    // 332-360
    function toRaw(previewName, profileId) {
        if (previewName == null || previewName === "") return null;
        var neg = endsWithNeg(previewName);
        var name = neg ? previewName.substring(0, previewName.length - 3) : previewName;
        var axes = axisTable(profileId);
        for (var i = 0; i < axes.length; i++)
            if (name === axes[i])
                return neg ? "RawAxis" + i + "Neg" : "RawAxis" + i;
        if (neg) return null;
        var table = buttonTable(profileId);
        name = resolveAlias(profileId, name);
        for (var j = 0; j < table.length; j++)
            if (name === table[j])
                return "RawBtn" + j;
        if (dPadIsHat(profileId) && name.indexOf("DPad") === 0)
            return "RawPov0" + name.substring(4);
        return null;
    }

    // 374-395
    function translateRawTarget(rawName, fromProfileId, toProfileId) {
        if (rawName == null || rawName === "") return rawName;
        if (sameWireFamily(fromProfileId, toProfileId)) return rawName;
        var isButton = rawName.indexOf("RawBtn") === 0;
        var isHat = rawName.indexOf("RawPov") === 0;
        var isAxis = rawName.indexOf("RawAxis") === 0;
        if (!isButton && !isHat && !isAxis) return rawName;
        var role = toPreview(rawName, fromProfileId);
        if (role == null) return null;
        return toRaw(role, toProfileId);
    }

    // int.TryParse with its default style: white space around, an optional
    // sign, decimal digits, and a value an Int32 holds. Null when it fails.
    var INTEGER = /^[\t\n\v\f\r ]*([+-]?)([0-9]+)[\t\n\v\f\r ]*$/;

    function tryParseInt(s) {
        var m = INTEGER.exec(s);
        if (!m) return null;
        var v = Number(m[1] + m[2]);
        return v >= -2147483648 && v <= 2147483647 ? v : null;
    }

    // 400-424
    function toPreview(rawName, profileId) {
        if (rawName == null || rawName === "") return null;
        if (rawName.indexOf("RawAxis") === 0) {
            var axes = axisTable(profileId);
            var neg = endsWithNeg(rawName);
            var i = tryParseInt(rawName.substring(7, rawName.length - (neg ? 3 : 0)));
            if (i !== null && i >= 0 && i < axes.length)
                return neg ? axes[i] + "Neg" : axes[i];
            return null;
        }
        if (rawName.indexOf("RawBtn") === 0) {
            var table = buttonTable(profileId);
            var j = tryParseInt(rawName.substring(6));
            if (j !== null && j >= 0 && j < table.length)
                return table[j];
            return null;
        }
        if (rawName.indexOf("RawPov0") === 0)
            return "DPad" + rawName.substring(7);
        return null;
    }

    // How a position of SDL's gamepad layout is read on a pad (428).
    var GamepadInput = Object.freeze({ Button: "Button", Axis: "Axis", Hat: "Hat" });

    // One position of SDL's gamepad layout and its roles on a lettered wire
    // (441-456).
    function position(target, input, index, nintendoRole, valveRole, valveAlternateRole) {
        return Object.freeze({
            target: target, input: input, index: index, nintendoRole: nintendoRole,
            valveRole: valveRole, valveAlternateRole: valveAlternateRole == null ? null : valveAlternateRole,
            roles: function (valve) {
                var out = [];
                if (!valve) {
                    if (nintendoRole != null) out.push(nintendoRole);
                    return out;
                }
                if (valveRole != null) out.push(valveRole);
                if (valveAlternateRole != null) out.push(valveAlternateRole);
                return out;
            }
        });
    }

    var B = GamepadInput.Button, A = GamepadInput.Axis, H = GamepadInput.Hat;

    // South button to south button: an Xbox pad's A lands on a Switch pad's
    // B (467-499).
    var gamepadPositions = Object.freeze([
        position("ButtonA", B, 0, "ButtonB", "ButtonA"),
        position("ButtonB", B, 1, "ButtonA", "ButtonB"),
        position("ButtonX", B, 2, "ButtonY", "ButtonX"),
        position("ButtonY", B, 3, "ButtonX", "ButtonY"),
        position("LeftShoulder", B, 4, "LeftShoulder", "LeftShoulder"),
        position("RightShoulder", B, 5, "RightShoulder", "RightShoulder"),
        position("ButtonBack", B, 6, "ButtonBack", "ButtonBack"),
        position("ButtonStart", B, 7, "ButtonStart", "ButtonStart"),
        position("LeftThumbButton", B, 8, "LeftThumbButton", "LeftThumbButton"),
        position("RightThumbButton", B, 9, "RightThumbButton", "RightThumbButton"),
        position("ButtonGuide", B, 10, "ButtonGuide", "ButtonGuide"),
        position("ButtonShare", B, 11, "ButtonShare", "ButtonQuickAccess", "ButtonShare"),
        position("ButtonMute", B, 11, "ButtonShare", "ButtonQuickAccess", "ButtonShare"),
        position("RightPaddle", B, 12, "RightPaddle", "Paddle1", "RightGrip"),
        position("LeftPaddle", B, 13, "LeftPaddle", "Paddle2", "LeftGrip"),
        position("RightFunction", B, 14, null, "Paddle3"),
        position("LeftFunction", B, 15, null, "Paddle4"),
        position(null, B, 17, "ButtonC", null),
        position("LeftThumbAxisX", A, 0, "LeftThumbAxisX", "LeftThumbAxisX"),
        position("LeftThumbAxisY", A, 1, "LeftThumbAxisY", "LeftThumbAxisY"),
        position("LeftTrigger", A, 2, "LeftTrigger", "LeftTrigger"),
        position("RightThumbAxisX", A, 3, "RightThumbAxisX", "RightThumbAxisX"),
        position("RightThumbAxisY", A, 4, "RightThumbAxisY", "RightThumbAxisY"),
        position("RightTrigger", A, 5, "RightTrigger", "RightTrigger"),
        position("DPadUp", H, 0, "DPadUp", "DPadUp"),
        position("DPadDown", H, 0, "DPadDown", "DPadDown"),
        position("DPadLeft", H, 0, "DPadLeft", "DPadLeft"),
        position("DPadRight", H, 0, "DPadRight", "DPadRight")
    ]);

    // 505-515
    function rawForGamepadTarget(gamepadTarget, profileId, valve) {
        if (gamepadTarget == null || gamepadTarget === "") return null;
        for (var i = 0; i < gamepadPositions.length; i++) {
            var p = gamepadPositions[i];
            if (p.target !== gamepadTarget) continue;
            var roles = p.roles(valve);
            for (var r = 0; r < roles.length; r++) {
                var raw = toRaw(roles[r], profileId);
                if (raw != null) return raw;
            }
        }
        return null;
    }

    // 520-532
    function gamepadTargetsForRaw(rawTarget, profileId, valve) {
        var targets = [];
        if (rawTarget == null || rawTarget === "") return targets;
        for (var i = 0; i < gamepadPositions.length; i++) {
            var p = gamepadPositions[i];
            if (p.target == null || targets.indexOf(p.target) >= 0) continue;
            if (rawForGamepadTarget(p.target, profileId, valve) === rawTarget)
                targets.push(p.target);
        }
        return targets;
    }

    window.BoxNintendoMap = Object.freeze({
        Family: Family, GamepadInput: GamepadInput,
        familyOf: familyOf, isLettered: isLettered, isValve: isValve, usesValveRoles: usesValveRoles,
        isSInput: isSInput, sameWireFamily: sameWireFamily, sameWireTables: sameWireTables,
        buttonTable: buttonTable, axisTable: axisTable, stickCount: stickCount, triggerCount: triggerCount,
        buttonCount: buttonCount, indexOf: indexOf, axisIndexOf: axisIndexOf, dPadIsHat: dPadIsHat,
        toRaw: toRaw, translateRawTarget: translateRawTarget, toPreview: toPreview, artRole: artRole,
        resolveAlias: resolveAlias, gamepadPositions: gamepadPositions,
        rawForGamepadTarget: rawForGamepadTarget, gamepadTargetsForRaw: gamepadTargetsForRaw
    });
})();
