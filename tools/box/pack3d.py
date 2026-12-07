"""Packs PadForge's 3D controller models into the files the page draws them
from.

Usage: python -I -B pack3d.py MODELS_DIR OUT_DIR

MODELS_DIR is PadForge.App/3DModels from a git archive of PadForge, and
PadForge.App/Models3D must sit beside it: the model classes are read from
there. Ten models are packed, under two licenses.

The DualShock 3, DualShock 4, DualSense, DualSense Edge, Xbox Series and
Switch 2 Pro come under CGTrader's Royalty Free license. The DualShock 4,
DualSense and Xbox Series are packed again in each other colorway their
classes list (Appearances, ControllerModelBase.cs 739-746), 30 more bundles,
so the page can draw the colorway a controller's page picks.

The Xbox 360, the Steam Deck, the Steam Controller (2015) and the Steam
Controller (2026) are under CC BY-NC-SA 4.0. PadForge's LICENSE credits the
first two meshes to Handheld Companion (lines 60-69), and says that PadForge
meshed the other two from the CAD files Valve published (lines 1612-1619).

Each bundle is built the way PadForge builds the model. Its constructor
(Models3D/ControllerModel*.cs, and ControllerModelBase's for every model)
is followed statement by statement: the meshes it loads, the order it puts
them in the scene, the buttons, clicks and stick quadrants it registers,
each part's material and resting material, the accent highlights, the
rider decals and which of them cover their host, the stick and trigger
pivots and travel, the touch surfaces and the model's scale. Every file
name, color, number and target name comes from the class's own line,
read here at pack time, so this file carries none of them. A line that no
longer holds what the pack expects stops the pack with its file and line.
OBJ files are read as HelixToolkit 2.27's ObjReader reads them, which is
how PadForge reads them (ControllerModelBase.cs 1137-1138).

Each model is written to OUT_DIR/KEY-HASH.bin, HASH being the start of the
SHA-256 of the bundle before it is deflated, and OUT_DIR/index.json maps
each key to its file, so a browser never keeps a bundle whose content has
changed. OUT_DIR/appearances.json lists, for each family whose class lists
its colorways, their ids and names in the class's order and the key each
is packed under. The same input packs to the same content and the same
names. The deflated bytes, and so each file's checksum, depend on the zlib
build of the Python that packs them. CGTrader's license lets a program carry
its models and does not let anyone hand them on as model files, so a bundle
is never an OBJ: it is the parsed geometry in one binary file, deflated and
then scrambled. OUT_DIR stays outside the repository.

A bundle is "BXS1", a 32-bit seed, and then the scrambled bytes: each
4-byte block XORed with the next value of a 32-bit xorshift generator
(13, 17, 5) started at the seed, a short tail with the low bytes of the
next value. Unscrambled, it is a zlib stream. Inflated, it is "BXM1", the
header's length as a 32-bit integer, the header as UTF-8 JSON padded to 4
bytes, and the body. All integers are little-endian. The header lists the
textures (their bytes in the body as PadForge stores them), the materials,
the meshes (float32 positions, normals and texture coordinates and uint32
triangle indices in the body), the groups with their parts, and the maps and
numbers the model class sets.
"""
import hashlib
import json
import math
import os
import struct
import sys
import zlib
from array import array

if sys.byteorder != "little" or array("I").itemsize != 4:
    sys.exit("pack3d.py writes its arrays as this machine stores them, which must be little-endian with 4-byte ints")

# key: (model folder, colorway folder or "" for one at the root,
#       trigger travel in degrees)
MODELS = {
    "ds3": ("DS3", "", 16),
    "ds4": ("DS4", "JetBlack", 16),
    "dualsense": ("DualSense", "White", 16),
    "dualsenseedge": ("DualSenseEdge", "Edge", 16),
    "xboxseries": ("XboxSeries", "Carbon", 12),
    # ZL and ZR are short digital paddles.
    "switch2pro": ("Switch2Pro", "", 8),
    # The four padforge-only models, painted (PAINTED below). Each trigger
    # travel is PadForge's: ControllerModelXbox360.cs 75,
    # ControllerModelSteamDeck.cs 72, ControllerModelSteamController.cs 279
    # and ControllerModelSteamController2.cs 53.
    "xbox360": ("XBOX360", "", 16),
    "steamdeck": ("SteamDeck", "", 14),
    "steamcontroller": ("SteamController", "", 16),
    "steamcontroller2": ("SteamController2", "", 14),
}
# One stick tilt for every model, the 14 degrees PadForge gives the
# DualSense, Xbox Series, Switch 2 Pro and Steam Deck. It tilts the DS3, DS4
# and Xbox 360 sticks 19 degrees and both Steam Controllers' 18
# (JoystickMaxAngleDeg in each class).
STICK_DEGREES = 14
PRESS_MM = 1.2

# The control each part file is, by the name PadForge's layouts and the
# page's poses give it. The Switch 2 Pro files are named by the label on
# the button, so B1 is A there too.
BUTTONS = {
    "B1": "ButtonA", "B2": "ButtonB", "B3": "ButtonX", "B4": "ButtonY",
    "L1": "LeftShoulder", "R1": "RightShoulder",
    "Back": "ButtonBack", "Start": "ButtonStart", "Special": "ButtonGuide",
    "DPadUp": "DPadUp", "DPadDown": "DPadDown", "DPadLeft": "DPadLeft", "DPadRight": "DPadRight",
    "Share": "ButtonShare", "Capture": "ButtonShare", "CButton": "ButtonC",
    "GL": "LeftPaddle", "GR": "RightPaddle",
    "LeftBackButton": "LeftPaddle", "RightBackButton": "RightPaddle",
    "LeftFnButton": "LeftFunction", "RightFnButton": "RightFunction",
    "Touchpad": "TouchpadClick", "Screen": "TouchpadClick", "MuteButton": "ButtonMute",
}
# Shoulder buttons go down into the shell and back paddles forward. Every
# other button goes in from the face, along +Y.
PRESS = {
    "L1": (0, 0, -1), "R1": (0, 0, -1),
    "GL": (0, -1, 0), "GR": (0, -1, 0),
    "LeftBackButton": (0, -1, 0), "RightBackButton": (0, -1, 0),
}
STICKS = {
    "Joystick-Left-Ring": ("L", None), "LeftStickClick": ("L", "LeftThumbButton"),
    "Joystick-Right-Ring": ("R", None), "RightStickClick": ("R", "RightThumbButton"),
}
TRIGGERS = {"Shoulder-Left-Trigger": "L", "Shoulder-Right-Trigger": "R"}
# Overlay parts that ride a part whose name is not in their own.
RIDER_OF = {
    "Decal-Fn-Left": "LeftFnButton", "Decal-Fn-Right": "RightFnButton",
    "DPadUpArrow": "DPadUp", "DPadDownArrow": "DPadDown",
    "DPadLeftArrow": "DPadLeft", "DPadRightArrow": "DPadRight",
}
# Every file in a model's folder is drawn, as PadForge draws every part it
# loads. The motors are parts too: PadForge loads MotorLeft and MotorRight
# for every model that has them and adds both to the scene
# (ControllerModelBase.cs 508-509, 553-556). On the Xbox 360 and the
# DualShock 4 they are the lower ends of the grips. On the others they are
# small boxes inside the shell.
#
# Parts with a flat color of their own: the Switch 2 Pro's player lights,
# the first lit, and the dark fill behind its seams.
FLAT = {
    "LED1": ("lit", (1.0, 0.42, 0.17)),
    "LED2": ("led", (0.17, 0.19, 0.22)), "LED3": ("led", (0.17, 0.19, 0.22)),
    "LED4": ("led", (0.17, 0.19, 0.22)),
    "WellFill": ("seam", (0.05, 0.06, 0.07)), "InnerLiner": ("seam", (0.05, 0.06, 0.07)),
}
# Flat parts of one textured model where the others take the body
# texture: the Switch 2 Pro paints its motors in its stick color, #3A3B3D
# (ControllerModelSwitch2Pro.cs 56, 59, 185-188).
FLAT_IN = {
    "switch2pro": {
        "MotorLeft": ("motor", (0.2275, 0.2314, 0.2392)),
        "MotorRight": ("motor", (0.2275, 0.2314, 0.2392)),
    },
}

# The files every PadForge model may carry and take their control from
# BUTTONS (ButtonFileMap, ControllerModelBase.cs 466-483). The stick clicks
# there are in STICKS. A painted model takes only these from BUTTONS, so
# the DualShock 4's Screen entry never reaches the Steam Deck's screen.
STANDARD = ("B1", "B2", "B3", "B4", "L1", "R1", "Back", "Start", "Special",
            "DPadUp", "DPadDown", "DPadLeft", "DPadRight")

# The four padforge-only models, in PadForge's flat colors. No image of theirs
# is read. Each entry has:
#   colors   each color by name, as hex, or as hex and an alpha out of 255
#            for see-through plastic, which draws in the clear layer
#   paint    each part file's color. "*" is every file not named.
#   buttons  the control a file is, for files STANDARD and STICKS lack
#   sticks   stick pieces STICKS lacks: (side, the stick's click)
#   pads     the files whose front faces make each trackpad, left then
#            right, fitted as PadForge fits them (face_fit below)
#   press    a press other than PRESS's or +Y: a direction, "pad0" or
#            "pad1" for into that trackpad's fitted face, or "facing" for
#            into the part's own face. One of those words with a fraction,
#            as ("pad0", 0.5), goes that fraction of the full depth.
#   rides    file: (the part it rides, its draw layer). Layer 1 is a
#            glyph, which turns dark on a lit control as the decals do.
#   ghost    the see-through stick on the 2015 pad's right trackpad
# Every file in the folder must have a color, and every file the tables
# name must be in the folder, or the pack stops. PadForge's own test fails
# a Valve model with a part left in the loader's default yellow
# (EveryValveModelConstructs, ExtendedPreviewRoutingTests.cs 96-106).
PAINTED = {
    # ControllerModelXbox360.cs. The colors are at 34-41, and the
    # see-through ones take alpha 150 (48-52). Each face button is a clear
    # cap, B1Button to B4Button in green, red, blue and yellow (113-120),
    # over a solid of the same color, B1 to B4 (126-133), and both are the
    # button (107-110). The guide button is silver (134-135) and the light
    # in it clear green (122-123). The body, the motors and the lower halves
    # of the bumpers are white (144-149), and every other part is black
    # (152-154).
    "xbox360": {
        "colors": {
            "white": "#D4D4D4", "black": "#707477", "silver": "#CEDAE1",
            "green": "#7cb63b", "red": "#ff5f4b", "blue": "#6ac4f6", "yellow": "#faa51f",
            "clear green": ("#7cb63b", 150), "clear red": ("#ff5f4b", 150),
            "clear blue": ("#6ac4f6", 150), "clear yellow": ("#faa51f", 150),
        },
        "paint": {
            "MainBody": "white", "LeftShoulderBottom": "white", "RightShoulderBottom": "white",
            "MotorLeft": "white", "MotorRight": "white",
            "B1": "green", "B2": "red", "B3": "blue", "B4": "yellow",
            "B1Button": "clear green", "B2Button": "clear red",
            "B3Button": "clear blue", "B4Button": "clear yellow",
            "Special": "silver", "SpecialLED": "clear green",
            "*": "black",
        },
        # The light sits 0.22 mm behind the guide button's face, so it rides
        # the button. Standing still, it would stand out of a pressed one.
        # PadForge leaves it out of the button's highlight, and here it
        # lights with the button.
        "rides": {
            "B1Button": ("B1", 2), "B2Button": ("B2", 2), "B3Button": ("B3", 2), "B4Button": ("B4", 2),
            "SpecialLED": ("Special", 2),
        },
    },
    # ControllerModelSteamDeck.cs. The palette is at 41-43 and 194-197.
    # PaintEverything (192-221) gives the main body the shell color, the
    # stick rings, trackpads and rear buttons the recess, the triggers,
    # bumpers, Quick Access, D-pad and face buttons the panel, and the stick
    # clicks the surface, which the stick stems take too (LoadStem, 253-260).
    # The cosmetic parts are never controls (113-118): the leftover shell in
    # the body color, the screen, the power and volume buttons in the
    # accent, and the stick wells (128-131). The glyphs ride their keys
    # (164-175).
    "steamdeck": {
        "colors": {
            "body": "#202224", "accent": "#26272A", "screen": "#0C0D10",
            "shell": "#202224", "panel": "#2E2F31", "surface": "#3A3B3D", "recess": "#26272A",
            "well": "#08090A", "glyph": "#D4D4D4",
        },
        "paint": {
            "MainBody": "shell", "MainBodyLeftOver": "body", "Screen": "screen",
            "PowerButton": "accent", "VolumeUp": "accent", "VolumeDown": "accent",
            "LeftStickWell": "well", "RightStickWell": "well",
            "Joystick-Left-Ring": "recess", "Joystick-Right-Ring": "recess",
            "LeftPadTouch": "recess", "RightPadTouch": "recess",
            "L4": "recess", "L5": "recess", "R4": "recess", "R5": "recess",
            "MotorLeft": "recess", "MotorRight": "recess",
            "Shoulder-Left-Trigger": "panel", "Shoulder-Right-Trigger": "panel",
            "L1": "panel", "R1": "panel", "OEM1": "panel",
            "DPadUp": "panel", "DPadDown": "panel", "DPadLeft": "panel", "DPadRight": "panel",
            "B1": "panel", "B2": "panel", "B3": "panel", "B4": "panel",
            "Back": "panel", "Start": "panel", "Special": "panel",
            "LeftStickClick": "surface", "RightStickClick": "surface",
            "LeftStickTouch": "surface", "RightStickTouch": "surface",
            "B1-Symbol": "glyph", "B2-Symbol": "glyph", "B3-Symbol": "glyph", "B4-Symbol": "glyph",
            "BackIcon": "glyph", "StartIcon": "glyph", "SteamText": "glyph", "ThreeDots": "glyph",
        },
        # Quick Access (79-80), the trackpad clicks (83-89) and the rear
        # buttons: R4 is Paddle1, L4 Paddle2, R5 Paddle3 and L5 Paddle4
        # (97-111).
        "buttons": {
            "OEM1": "ButtonQuickAccess",
            "LeftPadTouch": "LeftTouchpadClick", "RightPadTouch": "RightTouchpadClick",
            "R4": "Paddle1", "L4": "Paddle2", "R5": "Paddle3", "L5": "Paddle4",
        },
        # The stems tilt and light with the stick's click (152-153).
        "sticks": {"LeftStickTouch": ("L", "LeftThumbButton"), "RightStickTouch": ("R", "RightThumbButton")},
        # One mesh a pad (ControllerModelBase.cs 182-186).
        "pads": (("LeftPadTouch",), ("RightPadTouch",)),
        # The rear buttons sit on the back, as the six's paddles do.
        "press": {
            "LeftPadTouch": "pad0", "RightPadTouch": "pad1",
            "L4": (0, -1, 0), "L5": (0, -1, 0), "R4": (0, -1, 0), "R5": (0, -1, 0),
        },
        "rides": {
            "B1-Symbol": ("B1", 1), "B2-Symbol": ("B2", 1), "B3-Symbol": ("B3", 1), "B4-Symbol": ("B4", 1),
            "BackIcon": ("Back", 1), "StartIcon": ("Start", 1),
            "SteamText": ("Special", 1), "ThreeDots": ("OEM1", 1),
        },
    },
    # ControllerModelSteamController.cs. PaintEverything (399-434) gives
    # the main body and the grips the body color, the triggers and bumpers
    # the shell, both trackpads and every quarter of them the surface, the
    # stick click, Back and Start the recess, and the stick cap, the Steam
    # button and the face buttons the disc. The glyphs ride their buttons
    # (359-371): A, B, X and Y in the Xbox 360's green, red, blue and
    # yellow, the Start and Back icons in #D4D4D4, and the Steam button's
    # label film in the recess color.
    "steamcontroller": {
        "colors": {
            "body": "#202224", "shell": "#26272A", "surface": "#3A3B3D", "recess": "#2E2F31", "disc": "#1A1B1D",
            "green": "#7cb63b", "red": "#ff5f4b", "blue": "#6ac4f6", "yellow": "#faa51f", "glyph": "#D4D4D4",
            # The ghost stick, 0x55 8F A0 B4 in ARGB (161).
            "ghost": ("#8FA0B4", 0x55),
        },
        "paint": {
            "MainBody": "body", "LeftGrip": "body", "RightGrip": "body",
            "Shoulder-Left-Trigger": "shell", "Shoulder-Right-Trigger": "shell", "L1": "shell", "R1": "shell",
            "LeftPadTouch": "surface", "RightPadTouch": "surface",
            "DPadUp": "surface", "DPadDown": "surface", "DPadLeft": "surface", "DPadRight": "surface",
            "RightPadUp": "surface", "RightPadDown": "surface", "RightPadLeft": "surface", "RightPadRight": "surface",
            "LeftStickClick": "recess", "Back": "recess", "Start": "recess", "SpecialIcon": "recess",
            "Joystick-Left-Ring": "disc", "Special": "disc",
            "B1": "disc", "B2": "disc", "B3": "disc", "B4": "disc",
            "B1-Symbol": "green", "B2-Symbol": "red", "B3-Symbol": "blue", "B4-Symbol": "yellow",
            "StartIcon": "glyph", "BackIcon": "glyph",
        },
        # The trackpad clicks (287-293) and the grips (329-335). The left
        # pad's quarters are the D-pad, by STANDARD. The right pad's
        # quarters carry only the right stick's directions (314-327), which
        # the ghost stick shows, so they stay put.
        "buttons": {
            "LeftPadTouch": "LeftTouchpadClick", "RightPadTouch": "RightTouchpadClick",
            "LeftGrip": "LeftGrip", "RightGrip": "RightGrip",
        },
        # Each pad is a center disc and four quarters, and its face is
        # fitted over all five (53-66).
        "pads": (("LeftPadTouch", "DPadUp", "DPadDown", "DPadLeft", "DPadRight"),
                 ("RightPadTouch", "RightPadUp", "RightPadDown", "RightPadLeft", "RightPadRight")),
        # Each center disc sits over a floor the quarters make about 1.3 mm
        # below the disc's rim, and the disc's dished top dips up to 0.33 mm
        # below its rim, so a full press would sink the disc's middle out of
        # sight. The discs go in half as far. The grips are wings of the
        # rear cover (32-36).
        "press": {
            "LeftPadTouch": ("pad0", 0.5),
            "DPadUp": "pad0", "DPadDown": "pad0", "DPadLeft": "pad0", "DPadRight": "pad0",
            "RightPadTouch": ("pad1", 0.5),
            "LeftGrip": (0, -1, 0), "RightGrip": (0, -1, 0),
        },
        "rides": {
            "B1-Symbol": ("B1", 1), "B2-Symbol": ("B2", 1), "B3-Symbol": ("B3", 1), "B4-Symbol": ("B4", 1),
            "StartIcon": ("Start", 1), "BackIcon": ("Back", 1),
            # The film is the whole face of the button (366-370), so it
            # lights with the button instead of turning dark on it.
            "SpecialIcon": ("Special", 0),
        },
        # The pad has one stick. Its right trackpad is the right stick, and
        # PadForge stands a see-through stick on it (74-205, 339-349). Its
        # base is one button under two names, the pad's click and the right
        # stick's (199-200). The base takes the pad's click, the name the
        # padforge's Route.cs gives that button on this pad (ResolveAlias).
        "ghost": {"pad": 1, "disc": "RightPadTouch", "click": "RightTouchpadClick"},
    },
    # ControllerModelSteamController2.cs. PaintEverything (125-152) gives
    # the main body the body color, the stick rings, Back, Start and Quick
    # Access the recess, the triggers, bumpers and rear buttons the shell,
    # the trackpads with their faces, the stick clicks and the D-pad the
    # surface, and the face buttons and the Steam button the disc. Valve's
    # CAD has no glyphs (122-124).
    "steamcontroller2": {
        "colors": {"body": "#202224", "shell": "#26272A", "surface": "#3A3B3D", "recess": "#2E2F31", "disc": "#1A1B1D"},
        "paint": {
            "MainBody": "body",
            "Joystick-Left-Ring": "recess", "Joystick-Right-Ring": "recess",
            "Back": "recess", "Start": "recess", "ThreeDots": "recess",
            "Shoulder-Left-Trigger": "shell", "Shoulder-Right-Trigger": "shell", "L1": "shell", "R1": "shell",
            "L4": "shell", "L5": "shell", "R4": "shell", "R5": "shell",
            "LeftPadTouch": "surface", "LeftPadFace": "surface", "RightPadTouch": "surface", "RightPadFace": "surface",
            "LeftStickClick": "surface", "RightStickClick": "surface",
            "DPadUp": "surface", "DPadDown": "surface", "DPadLeft": "surface", "DPadRight": "surface",
            "B1": "disc", "B2": "disc", "B3": "disc", "B4": "disc", "Special": "disc",
        },
        # Each pad and its face are one click (61-81), ThreeDots is Quick
        # Access (89-91), and the rear buttons are R4 Paddle1, L4 Paddle2,
        # R5 Paddle3 and L5 Paddle4 (93-107).
        "buttons": {
            "LeftPadTouch": "LeftTouchpadClick", "LeftPadFace": "LeftTouchpadClick",
            "RightPadTouch": "RightTouchpadClick", "RightPadFace": "RightTouchpadClick",
            "ThreeDots": "ButtonQuickAccess",
            "R4": "Paddle1", "L4": "Paddle2", "R5": "Paddle3", "L5": "Paddle4",
        },
        # Each pad's face is fitted over the face alone (166-167).
        "pads": (("LeftPadFace",), ("RightPadFace",)),
        # The rear buttons face the middle of the pad and its back, so each
        # goes in along its own face.
        "press": {
            "LeftPadTouch": "pad0", "LeftPadFace": "pad0", "RightPadTouch": "pad1", "RightPadFace": "pad1",
            "L4": "facing", "L5": "facing", "R4": "facing", "R5": "facing",
        },
    },
}

# The see-through stick PadForge stands on the 2015 pad's right trackpad
# (ControllerModelSteamController.cs 95-205): its profile from the pad's
# face out, as (radius, height) in head radii (131-143), the head's radius
# 0.43 of the pad's (130), the base being the first four points and the
# head the rest (154-156), swept in 44 steps (167). Its pivot is 19 mm
# behind the top of the head (202).
GHOST_PROFILE = ((1.06, 0.00), (0.78, 0.12), (0.57, 0.30), (0.54, 0.52), (0.97, 0.62),
                 (1.00, 0.86), (0.94, 0.96), (0.80, 1.00), (0.45, 0.96), (0.00, 0.94))
GHOST_HEAD = 0.43
GHOST_SPLIT = 3
GHOST_STEPS = 44
GHOST_PIVOT_MM = 19.0


def parse_obj(path):
    """Positions, normals, texture coordinates and triangles of one OBJ
    file, with each distinct corner made one vertex. Faces of more than
    three corners are cut into fans. The texture's V runs down, as the
    image's rows do."""
    vs, vts, vns = [], [], []
    keys, pos, nrm, uv, tri = {}, [], [], [], []
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            if line.startswith("v "):
                p = line.split()
                vs.append((float(p[1]), float(p[2]), float(p[3])))
            elif line.startswith("vt "):
                p = line.split()
                vts.append((float(p[1]), 1.0 - float(p[2]) if len(p) > 2 else 1.0))
            elif line.startswith("vn "):
                p = line.split()
                vns.append((float(p[1]), float(p[2]), float(p[3])))
            elif line.startswith("f "):
                corners = []
                for c in line.split()[1:]:
                    k = c.split("/")
                    vi = int(k[0])
                    ti = int(k[1]) if len(k) > 1 and k[1] else 0
                    ni = int(k[2]) if len(k) > 2 and k[2] else 0
                    # Negative indices count back from the end.
                    vi = vi - 1 if vi > 0 else len(vs) + vi
                    ti = ti - 1 if ti > 0 else (len(vts) + ti if ti < 0 else -1)
                    ni = ni - 1 if ni > 0 else (len(vns) + ni if ni < 0 else -1)
                    key = (vi, ti, ni)
                    if key not in keys:
                        keys[key] = len(pos)
                        pos.append(vs[vi])
                        uv.append(vts[ti] if ti >= 0 else (0.0, 0.0))
                        nrm.append(vns[ni] if ni >= 0 else None)
                    corners.append(keys[key])
                for i in range(1, len(corners) - 1):
                    tri.append((corners[0], corners[i], corners[i + 1]))
    if any(n is None for n in nrm):
        fill_normals(pos, nrm, tri)
    return pos, nrm, uv, tri


def fill_normals(pos, nrm, tri):
    """Area-weighted vertex normals for the vertices the file gave none."""
    acc = [[0.0, 0.0, 0.0] for _ in pos]
    for a, b, c in tri:
        ax, ay, az = pos[a]
        ux, uy, uz = pos[b][0] - ax, pos[b][1] - ay, pos[b][2] - az
        vx, vy, vz = pos[c][0] - ax, pos[c][1] - ay, pos[c][2] - az
        n = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
        for i in (a, b, c):
            acc[i][0] += n[0]
            acc[i][1] += n[1]
            acc[i][2] += n[2]
    for i, n in enumerate(nrm):
        if n is None:
            x, y, z = acc[i]
            d = (x * x + y * y + z * z) ** 0.5 or 1.0
            nrm[i] = (x / d, y / d, z / d)


def bounds(pos):
    lo = [min(p[i] for p in pos) for i in range(3)]
    hi = [max(p[i] for p in pos) for i in range(3)]
    return lo, hi


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def unit(a):
    d = math.sqrt(dot(a, a))
    return (a[0] / d, a[1] / d, a[2] / d) if d > 1e-12 else (0.0, 0.0, 0.0)


def rgb(code):
    """A "#RRGGBB" color as three fractions."""
    return [round(int(code[i:i + 2], 16) / 255, 4) for i in (1, 3, 5)]


def convex_hull(points):
    """The convex hull of 2D points, counterclockwise, by the monotone
    chain. Points on an edge are dropped."""
    pts = sorted(points)
    if len(pts) < 3:
        return pts

    def turn(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    hull = []
    for run in (pts, pts[::-1]):
        start = len(hull)
        for q in run:
            while len(hull) >= start + 2 and turn(hull[-2], hull[-1], q) <= 0:
                hull.pop()
            hull.append(q)
        hull.pop()
    return hull


def face_fit(key, meshes):
    """A trackpad's front face, measured as PadForge measures one
    (MeasureTouchSurface, ControllerModelBase.cs 208-355). A rough outward
    normal is the area-weighted normal of the triangles facing -Y
    (239-247). The face is the triangles facing along it whose centers lie
    within 5 mm of the frontmost (249-268), and its normal is their
    area-weighted one (259-270). The face's height is its points' farthest
    reach along that normal (280-286). Its radius is the mean distance of
    the points' hull from the center of their smallest enclosing rectangle
    when the hull fills less than 0.85 of that rectangle, which a round pad
    does (288-333). A pad that is not round gets half its width along the
    controller's X instead (335-348), as PadForge's ghost stick takes it
    (ControllerModelSteamController.cs 103)."""
    faces = []
    for pos, _, _, tri in meshes:
        for i, j, k in tri:
            t = (pos[i], pos[j], pos[k])
            n = cross(sub(t[1], t[0]), sub(t[2], t[0]))
            size = math.sqrt(dot(n, n))
            faces.append((unit(n), size / 2, t))

    def center(t):
        return tuple((t[0][i] + t[1][i] + t[2][i]) / 3 for i in range(3))

    rough = (0.0, 0.0, 0.0)
    for n, area, _ in faces:
        if n[1] < -0.5:
            rough = (rough[0] + n[0] * area, rough[1] + n[1] * area, rough[2] + n[2] * area)
    rough = unit(rough)
    ahead = [dot(center(t), rough) for n, _, t in faces if dot(n, rough) > 0.5]
    if not ahead:
        sys.exit("%s: a trackpad has no face toward -Y" % key)
    front = max(ahead)
    normal, pts = (0.0, 0.0, 0.0), []
    for n, area, t in faces:
        if dot(n, rough) <= 0.5 or dot(center(t), rough) < front - 5.0:
            continue
        normal = (normal[0] + n[0] * area, normal[1] + n[1] * area, normal[2] + n[2] * area)
        pts.extend(t)
    normal = unit(normal)
    base_u = unit(cross((0.0, 0.0, 1.0), normal))
    base_v = unit(cross(normal, base_u))
    height = max(dot(p, normal) for p in pts)

    hull = convex_hull([(dot(p, base_u), dot(p, base_v)) for p in pts])
    best = None
    for i in range(len(hull)):
        ex, ey = hull[(i + 1) % len(hull)][0] - hull[i][0], hull[(i + 1) % len(hull)][1] - hull[i][1]
        length = math.hypot(ex, ey)
        if length < 1e-9:
            continue
        ax = (ex / length, ey / length)
        us = [q[0] * ax[0] + q[1] * ax[1] for q in hull]
        vs = [q[0] * -ax[1] + q[1] * ax[0] for q in hull]
        area = (max(us) - min(us)) * (max(vs) - min(vs))
        if best is None or area < best[0]:
            best = (area, ax, (max(us) - min(us)) / 2, (max(vs) - min(vs)) / 2,
                    (max(us) + min(us)) / 2, (max(vs) + min(vs)) / 2)
    if best is None:
        sys.exit("%s: a trackpad's face has no extent" % key)
    area, ax, half_u, half_v, mid_u, mid_v = best
    hull_area = abs(sum(hull[i][0] * hull[(i + 1) % len(hull)][1] - hull[(i + 1) % len(hull)][0] * hull[i][1]
                        for i in range(len(hull)))) / 2
    radius = 0.0
    if area > 0 and hull_area / area < 0.85:
        radius = sum(math.hypot(q[0] * ax[0] + q[1] * ax[1] - mid_u, q[0] * -ax[1] + q[1] * ax[0] - mid_v)
                     for q in hull) / len(hull)
    axis_u = unit(tuple(base_u[i] * ax[0] + base_v[i] * ax[1] for i in range(3)))
    axis_v = unit(tuple(base_u[i] * -ax[1] + base_v[i] * ax[0] for i in range(3)))
    if abs(axis_u[0]) < abs(axis_v[0]):
        half_u, half_v = half_v, half_u
    return {"normal": normal, "height": height, "radius": radius if radius > 0 else half_u}


def facing(key, stem, mesh):
    """The way a part's face looks: the area-weighted normal of its
    triangles as the file winds them. Only a part that is one open face
    has one, so a closed solid stops the pack."""
    pos, _, _, tri = mesh
    total, s = 0.0, (0.0, 0.0, 0.0)
    for a, b, c in tri:
        n = cross(sub(pos[b], pos[a]), sub(pos[c], pos[a]))
        total += math.sqrt(dot(n, n))
        s = (s[0] + n[0], s[1] + n[1], s[2] + n[2])
    if math.sqrt(dot(s, s)) < 0.5 * total:
        sys.exit("%s: %s has no one face to press along" % (key, stem))
    return unit(s)


def revolve(base, axis, profile, steps):
    """A surface swept about the axis through base: each profile point is
    (radius, height), the height running along the axis. Each quad has
    four corners of its own, so it shades flat. A profile point on the
    axis turns its quads into triangles."""
    side = cross(axis, (0.0, 0.0, 1.0))
    if math.sqrt(dot(side, side)) < 1e-6:
        side = cross(axis, (1.0, 0.0, 0.0))
    side = unit(side)
    other = unit(cross(axis, side))

    def at(step, k):
        a = 2 * math.pi * (step % steps) / steps
        r, h = profile[k]
        return tuple(base[i] + axis[i] * h + (side[i] * math.cos(a) + other[i] * math.sin(a)) * r for i in range(3))

    pos, tri = [], []
    for k in range(len(profile) - 1):
        for step in range(steps):
            p0, p1, p2, p3 = at(step, k), at(step + 1, k), at(step + 1, k + 1), at(step, k + 1)
            n = len(pos)
            if profile[k][0] < 1e-9:
                pos += [p0, p2, p3]
                tri.append((n, n + 1, n + 2))
            elif profile[k + 1][0] < 1e-9:
                pos += [p0, p1, p2]
                tri.append((n, n + 1, n + 2))
            else:
                pos += [p0, p1, p2, p3]
                tri += [(n, n + 1, n + 2), (n + 2, n + 3, n)]
    return pos, tri


def textures_in(folder):
    """The folder's images by role: the decal sheet, the clear plastic's
    sheet, the Edge's stick module sheet, and the body's, which is the
    one image left."""
    found = {}
    for name in sorted(os.listdir(folder)):
        stem, ext = os.path.splitext(name)
        if ext.lower() not in (".jpg", ".jpeg", ".png"):
            continue
        role = {"Decal": "decal", "Transparent": "clear", "StickModule": "stick"}.get(stem, "body")
        if role in found:
            sys.exit("%s: two images for the %s: %s and %s" % (folder, role, found[role], name))
        found[role] = name
    if "body" not in found:
        sys.exit("%s: no body image" % folder)
    return found


def store(part, pos, nrm, uv, tri, blobs, offset):
    """Appends a part's arrays to the body and records where each starts.
    Returns the body's new length."""
    arrays = (
        array("f", [c for p in pos for c in p]).tobytes(),
        array("f", [c for p in nrm for c in p]).tobytes(),
        array("f", [c for p in uv for c in p]).tobytes(),
        array("I", [i for t in tri for i in t]).tobytes(),
    )
    part["vertices"] = len(pos)
    part["indices"] = 3 * len(tri)
    part["at"] = []
    for a in arrays:
        part["at"].append(offset)
        blobs.append(a)
        offset += len(a)
    return offset


def rule_pivots(names):
    """The pivots the parts' own bounds give."""
    # A stick turns about a point behind its cap, on the cap's axis: the
    # cap's center moved into the shell by 0.9 of the cap's width. A
    # trigger hangs behind its bumper, its free end toward the back shell
    # (+Y), and turns about the X axis through a point a tenth of its
    # depth from the bumper side and nine tenths up its height. Of the
    # points on a grid of tenths, that one keeps all twelve triggers of the
    # six models inside their rest bounds at full pull, with the least
    # travel at the bumper-side edge. A pull turns the free end toward the
    # grips (-Z).
    #
    # The rule holds for the four padforge-only models too, so their pivots
    # are its own. Their caps face -Y within 2 degrees, so the pivot stays
    # on each cap's axis, 16.4 to 18.8 mm behind its face. PadForge's sit
    # 15.7 to 22.1 mm behind, apart from the 2026 Steam Controller's at 8.2
    # mm (ControllerModelSteamController2.cs 47-48), the rear edge of the
    # click mesh, which ControllerModelSteamDeck.cs 53-60 found swung the
    # cap like a hinged lid. At full pull none of their eight triggers rises
    # above its rest top or reaches behind its rest back. PadForge's 2026
    # pivot (ControllerModelSteamController2.cs 51-52) lifts its trigger 4.6
    # mm above the rest top, and its 2015 pivot
    # (ControllerModelSteamController.cs 277-278) sits 12.9 mm in front of
    # the trigger, which doubles the drop of the free end, 8.3 mm against
    # the rule's 4.2.
    pivots = {}
    for side, ring in (("L", "Joystick-Left-Ring"), ("R", "Joystick-Right-Ring")):
        if ring in names:
            lo, hi = names[ring]["bounds"]
            c = [(lo[i] + hi[i]) / 2 for i in range(3)]
            pivots["stick" + side] = [c[0], c[1] + 0.9 * (hi[0] - lo[0]), c[2]]
    for side, trig in (("L", "Shoulder-Left-Trigger"), ("R", "Shoulder-Right-Trigger")):
        if trig in names:
            lo, hi = names[trig]["bounds"]
            pivots["trigger" + side] = [(lo[0] + hi[0]) / 2, lo[1] + 0.1 * (hi[1] - lo[1]),
                                        lo[2] + 0.9 * (hi[2] - lo[2])]
    return pivots


def pack(key, folder, trigger_degrees, out_dir):
    if key in PAINTED:
        return pack_painted(key, folder, trigger_degrees, out_dir)
    images = textures_in(folder)
    stems = sorted(os.path.splitext(n)[0] for n in os.listdir(folder) if n.lower().endswith(".obj"))
    texture_list, materials, by_material = [], [], {}

    def texture(role):
        name = images[role]
        for i, t in enumerate(texture_list):
            if t["file"] == name:
                return i
        texture_list.append({"file": name, "type": "image/png" if name.lower().endswith(".png") else "image/jpeg"})
        return len(texture_list) - 1

    def material(name, **m):
        if name not in by_material:
            by_material[name] = len(materials)
            materials.append(dict(name=name, **m))
        return by_material[name]

    body = material("body", texture=texture("body"), gloss=0.25, shine=24)
    decal = material("decal", texture=texture("decal"), blend=True) if "decal" in images else None
    if "clear" in images:
        clear = material("clear", texture=texture("clear"), blend=True, gloss=0.6, shine=40)
    else:
        # A colorway with no clear sheet draws its clear plastic from the
        # body's at 30 percent.
        clear = material("clear", texture=body_texture_index(materials, body), alpha=0.3, blend=True, gloss=0.6, shine=40)
    stick = material("stick", texture=texture("stick"), gloss=0.2, shine=16) if "stick" in images else body

    parts, blobs, offset = [], [], 0
    names = {}
    for stem in stems:
        pos, nrm, uv, tri = parse_obj(os.path.join(folder, stem + ".obj"))
        if not tri:
            continue
        lo, hi = bounds(pos)
        part = {"name": stem, "bounds": [lo, hi], "layer": 0, "material": body}
        flat = FLAT.get(stem) or FLAT_IN.get(key, {}).get(stem)
        if flat:
            kind, color = flat
            part["material"] = material(kind, color=list(color), gloss=0.3, shine=24)
        if stem in BUTTONS:
            part["target"] = BUTTONS[stem]
            part["press"] = list(PRESS.get(stem, (0, 1, 0)))
        if stem in STICKS:
            part["stick"], click = STICKS[stem]
            if click:
                part["target"] = click
            if stick != body:
                part["material"] = stick
        if stem in TRIGGERS:
            part["trigger"] = TRIGGERS[stem]
        if stem in ("LeftFnButton", "RightFnButton", "StickHousingL", "StickHousingR") and stick != body:
            part["material"] = stick
        # The glyphs and labels are decal art: their texture coordinates
        # address the decal sheet. Those that sit on a control ride it.
        if stem == "Decal" and decal is not None:
            part["material"], part["layer"] = decal, 1
        elif stem.startswith("Decal-") and decal is not None:
            part["material"], part["layer"] = decal, 1
            part["rides"] = RIDER_OF.get(stem, stem[len("Decal-"):])
        elif (stem.endswith("-Symbol") or stem in RIDER_OF) and decal is not None:
            part["material"], part["layer"] = decal, 1
            part["rides"] = RIDER_OF.get(stem, stem[:-len("-Symbol")])
        elif stem == "Transparent" or (stem == "MuteButton" and "clear" in images):
            part["material"], part["layer"] = clear, 2
        elif stem.startswith("Transparent-"):
            part["material"], part["layer"] = clear, 2
            part["rides"] = stem[len("Transparent-"):]
        offset = store(part, pos, nrm, uv, tri, blobs, offset)
        names[stem] = part
        parts.append(part)

    for part in parts:
        rides = part.get("rides")
        if rides is not None and rides not in names:
            sys.exit("%s: %s rides %s, which is not a part" % (key, part["name"], rides))

    pivots = rule_pivots(names)

    for t in texture_list:
        with open(os.path.join(folder, t["file"]), "rb") as f:
            data = f.read()
        t["at"], t["bytes"] = offset, len(data)
        del t["file"]
        blobs.append(data)
        offset += len(data)
        pad = (-offset) % 4
        blobs.append(b"\0" * pad)
        offset += pad

    return write_bundle(key, texture_list, materials, parts, names, pivots, trigger_degrees, blobs, out_dir)


def pack_painted(key, folder, trigger_degrees, out_dir):
    """A test-only model in PadForge's flat colors (PAINTED)."""
    spec = PAINTED[key]
    paint = spec["paint"]
    buttons = spec.get("buttons", {})
    sticks = spec.get("sticks", {})
    pads = spec.get("pads", ())
    presses = spec.get("press", {})
    rides = spec.get("rides", {})
    ghost = spec.get("ghost")
    stems = sorted(os.path.splitext(n)[0] for n in os.listdir(folder) if n.lower().endswith(".obj"))

    named = (set(paint) - {"*"}) | set(buttons) | set(sticks) | set(presses) | set(rides)
    named |= {host for host, _ in rides.values()} | {stem for pad in pads for stem in pad}
    if ghost:
        named.add(ghost["disc"])
    missing = sorted(named - set(stems))
    if missing:
        sys.exit("%s: the tables name files the folder lacks: %s" % (key, ", ".join(missing)))
    unpainted = [stem for stem in stems if stem not in paint and "*" not in paint]
    if unpainted:
        sys.exit("%s: no color for %s" % (key, ", ".join(unpainted)))
    loose = sorted(stem for stem in presses
                   if stem not in STANDARD and stem not in buttons)
    if loose:
        sys.exit("%s: a press for files that are no button: %s" % (key, ", ".join(loose)))

    materials, by_material = [], {}

    def material(name):
        if name not in spec["colors"]:
            sys.exit("%s: no color named %s" % (key, name))
        if name not in by_material:
            value = spec["colors"][name]
            code, alpha = value if isinstance(value, tuple) else (value, 255)
            # Opaque parts take the shine of the Switch 2 Pro's flat parts,
            # see-through ones the clear plastic's.
            if alpha < 255:
                m = dict(name=name, color=rgb(code), alpha=round(alpha / 255, 4), blend=True, gloss=0.6, shine=40)
            else:
                m = dict(name=name, color=rgb(code), gloss=0.3, shine=24)
            by_material[name] = len(materials)
            materials.append(m)
        return by_material[name]

    meshes = {}
    for stem in stems:
        mesh = parse_obj(os.path.join(folder, stem + ".obj"))
        if mesh[3]:
            meshes[stem] = mesh
    faces = [face_fit(key, [meshes[stem] for stem in pad]) for pad in pads]

    def press_of(stem):
        how = presses.get(stem)
        if how is None:
            return list(PRESS.get(stem, (0, 1, 0)))
        if isinstance(how, str):
            kind, depth = how, 1.0
        elif isinstance(how[0], str):
            kind, depth = how
        else:
            return list(how)
        if kind in ("pad0", "pad1"):
            n = faces[int(kind[3])]["normal"]
        elif kind == "facing":
            n = facing(key, stem, meshes[stem])
        else:
            sys.exit("%s: %s has a press named %s, which is not one" % (key, stem, kind))
        # The page sinks a button by its press times the bundle's pressMm.
        # Adding 0.0 turns a -0.0 into 0.0.
        return [round(-c * depth, 4) + 0.0 for c in n]

    parts, blobs, offset = [], [], 0
    names = {}
    for stem in stems:
        if stem not in meshes:
            continue
        pos, nrm, uv, tri = meshes[stem]
        lo, hi = bounds(pos)
        index = material(paint.get(stem, paint.get("*")))
        part = {"name": stem, "bounds": [lo, hi], "layer": 2 if "alpha" in materials[index] else 0,
                "material": index}
        target = BUTTONS[stem] if stem in STANDARD else buttons.get(stem)
        if target:
            part["target"] = target
            part["press"] = press_of(stem)
        if stem in STICKS or stem in sticks:
            part["stick"], click = STICKS.get(stem) or sticks[stem]
            if click:
                part["target"] = click
        if stem in TRIGGERS:
            part["trigger"] = TRIGGERS[stem]
        if stem in rides:
            part["rides"], part["layer"] = rides[stem]
        offset = store(part, pos, nrm, uv, tri, blobs, offset)
        names[stem] = part
        parts.append(part)

    for part in parts:
        host = part.get("rides")
        if host is None:
            continue
        if host not in names or "rides" in names[host]:
            sys.exit("%s: %s rides %s, which is not a part that rides nothing" % (key, part["name"], host))
        if "target" in part or "stick" in part or "trigger" in part:
            sys.exit("%s: %s rides %s and is a control as well" % (key, part["name"], host))

    pivots = rule_pivots(names)

    if ghost:
        # Stood on the trackpad's own center, the middle of the center
        # disc's bounds, at the height of the fitted face, square to it
        # (ControllerModelSteamController.cs 103-115). The base carries
        # the click and the head the directions (147-200), and both tilt
        # with the stick, as every piece of a stick does
        # (ControllerModelView.xaml.cs 823-838).
        face = faces[ghost["pad"]]
        up = face["normal"]
        dlo, dhi = names[ghost["disc"]]["bounds"]
        disc = [(dlo[i] + dhi[i]) / 2 for i in range(3)]
        lift = face["height"] - dot(disc, up)
        foot = [disc[i] + up[i] * lift for i in range(3)]
        head = face["radius"] * GHOST_HEAD
        profile = [(r * head, h * head) for r, h in GHOST_PROFILE]
        for name, piece, click in (("RightStickGhostBase", profile[:GHOST_SPLIT + 1], ghost["click"]),
                                   ("RightStickGhostHead", profile[GHOST_SPLIT:], None)):
            pos, tri = revolve(foot, up, piece, GHOST_STEPS)
            nrm = [None] * len(pos)
            fill_normals(pos, nrm, tri)
            lo, hi = bounds(pos)
            index = material("ghost")
            part = {"name": name, "bounds": [lo, hi], "layer": 2 if "alpha" in materials[index] else 0,
                    "material": index, "stick": "R"}
            if click:
                part["target"] = click
            offset = store(part, pos, nrm, [(0.0, 0.0)] * len(pos), tri, blobs, offset)
            names[name] = part
            parts.append(part)
        pivots["stickR"] = [foot[i] + up[i] * (head - GHOST_PIVOT_MM) for i in range(3)]

    return write_bundle(key, [], materials, parts, names, pivots, trigger_degrees, blobs, out_dir)


def write_bundle(key, texture_list, materials, parts, names, pivots, trigger_degrees, blobs, out_dir):
    lo = [min(p["bounds"][0][i] for p in parts) for i in range(3)]
    hi = [max(p["bounds"][1][i] for p in parts) for i in range(3)]
    header = {
        "key": key, "bounds": [lo, hi], "textures": texture_list, "materials": materials, "parts": parts,
        "pivots": pivots, "stickDegrees": STICK_DEGREES, "triggerDegrees": trigger_degrees, "pressMm": PRESS_MM,
    }
    head = json.dumps(header, separators=(",", ":")).encode("utf-8")
    head += b" " * ((-len(head)) % 4)
    plain = b"BXM1" + struct.pack("<I", len(head)) + head + b"".join(blobs)
    packed = zlib.compress(plain, 9)
    seed = struct.unpack("<I", os.urandom(4))[0] or 0x9E3779B9
    out = bytearray(b"BXS1" + struct.pack("<I", seed))
    out += scramble(packed, seed)
    file_name = "%s-%s.bin" % (key, hashlib.sha256(out).hexdigest()[:12])
    with open(os.path.join(out_dir, file_name), "wb") as f:
        f.write(out)

    faces = {}
    for stem in ("B1", "B2", "B3", "B4"):
        if stem in names:
            blo, bhi = names[stem]["bounds"]
            faces[BUTTONS[stem]] = "x %.1f z %.1f" % ((blo[0] + bhi[0]) / 2, (blo[2] + bhi[2]) / 2)
    print("%-14s %3d parts, %7d vertices, %7d triangles, %5.1f MB packed from %5.1f MB; faces %s; pivots %s"
          % (key, len(parts), sum(p["vertices"] for p in parts), sum(p["indices"] for p in parts) // 3,
             len(out) / 1e6, len(plain) / 1e6, faces,
             {k: [round(v, 1) for v in p] for k, p in pivots.items()}))
    return file_name


def body_texture_index(materials, body):
    return materials[body]["texture"]


def scramble(data, seed):
    """XOR with the xorshift32 stream from seed, 4 bytes a step."""
    n = len(data)
    words = n // 4
    x = seed
    stream = bytearray(4 * words + 4)
    for i in range(words + 1):
        x ^= (x << 13) & 0xFFFFFFFF
        x ^= x >> 17
        x ^= (x << 5) & 0xFFFFFFFF
        struct.pack_into("<I", stream, 4 * i, x)
    a = int.from_bytes(data, "little")
    b = int.from_bytes(bytes(stream[:n]), "little")
    return (a ^ b).to_bytes(n, "little")


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    models_dir, out_dir = sys.argv[1], sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)
    files = {}
    for key, (model, colorway, trigger_degrees) in MODELS.items():
        folder = os.path.join(models_dir, model, colorway) if colorway else os.path.join(models_dir, model)
        files[key] = pack(key, folder, trigger_degrees, out_dir)
    with open(os.path.join(out_dir, "index.json"), "w", encoding="utf-8") as f:
        json.dump(files, f, indent=1, sort_keys=True)


if __name__ == "__main__":
    main()
