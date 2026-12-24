// The raw wire map of every profile family whose mapping rows carry real
// control names: PadForge's Models2D/NintendoPreviewMap.cs at bb59658c8,
// whose line numbers the comments give. The pictures speak the preview
// element grammar ("ButtonA", "LeftThumbAxisXNeg") and a lettered slot's
// rows are RawBtn, RawAxis and RawPov, so a picture, a pick and a flash
// translate through here. The class keeps the Nintendo name in PadForge,
// and it serves the two Nintendo wires, the three Valve wires and SInput.
//
// window.BoxNintendoMap holds five of the class's members under lower camel
// case names: usesValveRoles, indexOf, toRaw, toPreview and artRole.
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

    function isValve(profileId) {                                                    // 237-238
        var f = familyOf(profileId);
        return f === Family.SteamDeck || f === Family.SteamController || f === Family.SteamController2;
    }

    function usesValveRoles(profileId) {                                             // 245-246
        return isValve(profileId) || familyOf(profileId) === Family.SInput;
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

    // 304-312
    function indexOf(profileId, previewName) {
        if (previewName == null || previewName === "") return -1;
        previewName = resolveAlias(profileId, previewName);
        var table = buttonTable(profileId);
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

    window.BoxNintendoMap = Object.freeze({
        usesValveRoles: usesValveRoles, indexOf: indexOf, toRaw: toRaw, toPreview: toPreview, artRole: artRole
    });
})();
