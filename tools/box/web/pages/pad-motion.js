// Section 3 of the controller page, Motion & Touch: PadForge's section 3
// (Views/PadPage.xaml 8715-10639, bb59658c8), its groups in PadForge's
// order. The Gyro group (8777-9627): the Gyro card, its first rows beside
// or over the live horizon and rates, its More and its tray of feature
// lines. The Touchpad group (9635-10528): the Touchpad card, its mouse rows
// beside or over the live pad, its More and its tray. The Pointer group
// (10531-10635): the IR Pointer card. A group shows while the device picked
// under Driven by has the part (SyncTabVisibility, PadPage.xaml.cs
// 1093-1109 and 1348-1357), and the Gyro card's rate rows and lines while
// it has a gyroscope (1423-1435).
//
// The section reads PadForge's own PadViewModel as the box sends it, the
// slot's entry of Pads, through a Source of the section kit
// (pages/pad-kit.js). Every value the cards
// show is one of its members. The page computes nothing the box computes:
// the calibration line, the turn readings and the gestures' summaries all
// arrive as members. What it draws itself is what PadForge's views draw:
// the horizon, the rate bars and the pad with its fingers
// (Controls/LiveViews.cs).
//
// State that only steers the view stays in the page, started as PadForge
// starts it: which folds are open (CardFoldState, closed until opened) and
// the trails behind the fingers (TouchSurface._trail0 and _trail1, empty).
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key): every key the section's markup names, in the order it first
    // names it.
    var SW = BoxWords({
        Pad_Section_Motion: "Motion & Touch", // 5293
        Pad_Gyro_Header: "Gyro", // 3214
        Pad_Gyro_Subtitle: "Tune how this pad\u2019s motion sensor drives mouse and stick output. Calibrate on a flat surface to zero at-rest drift, then dial in sensitivity, smoothing, and engage rules to taste.", // 3215
        Pad_Scope_Device: "This device", // 1981
        Pad_ResetSection_Format: "Reset {0}", // 2087
        Pad_Gyro_Passthrough_Header: "Motion Passthrough", // 3342
        Pad_Gyro_ApplyToPassthrough_Tooltip: "Tuned runs the Gyro card\u2019s tuning (deadzone, sensitivity, smoothing, response curve, invert) on the motion the virtual controller reports to the game or emulator. Raw sends only the calibrated reading and lets the game apply its own sensitivity and smoothing. Calibration drift correction applies either way.", // 3343
        Pad_Gyro_Passthrough_Raw: "Raw", // 3344
        Pad_Gyro_Passthrough_Tuned: "Tuned", // 3345
        Pad_ResetGyroApplyToPassthrough: "Reset Passthrough Tuning", // 3348
        Pad_Gyro_Passthrough_RawLine: "The game reads the calibrated motion and applies its own sensitivity and smoothing.", // 3346
        Pad_Gyro_Passthrough_TunedLine: "The game reads the motion with the sensitivity, smoothing and curve set here.", // 3347
        Pad_Gyro_Calibration_Header: "Calibration", // 3216
        Settings_GyroCalibrate_Button: "Calibrate Gyro", // 3191
        Settings_GyroCalibrate_Tooltip: "Place the controller on a flat surface and click Calibrate Gyro to sample the at-rest reading for ~1.5 seconds. Subtracted from raw readings so gyro mappings don\u2019t drift the mouse / stick when the controller is still.", // 3192
        Settings_GyroResetCalibration_Button: "Reset Calibration", // 3196
        Settings_GyroResetCalibration_Tooltip: "Clears the at-rest gyro bias and the last-calibrated timestamp. The next polling cycle re-runs the 1.5-second auto-calibration on this device.", // 3197
        Settings_GyroSensitivityH: "Horizontal Sensitivity", // 3199
        Settings_GyroSensitivityH_Tooltip: "Scales the horizontal (Yaw + Roll) gyro contribution to the output. 1.0 leaves the rate as the engine sees it. Higher values amplify, lower values attenuate. Apply at the device level so every gyro binding on this controller inherits the same horizontal feel.", // 3200
        Pad_ResetGyroSensitivityH: "Reset Horizontal Sensitivity", // 3305
        Settings_GyroSensitivityV: "Vertical Sensitivity", // 3201
        Settings_GyroSensitivityV_Tooltip: "Scales the vertical (Pitch) gyro contribution to the output. Separate from horizontal so you can tune aim X and Y independently.", // 3202
        Pad_ResetGyroSensitivityV: "Reset Vertical Sensitivity", // 3306
        Dashboard_HeadTrackingAxisPitch: "Pitch", // 4742
        Dashboard_HeadTrackingAxisYaw: "Yaw", // 4741
        Dashboard_HeadTrackingAxisRoll: "Roll", // 4743
        Settings_GyroLiveAccel_Label: "Live Accelerometer", // 3198
        Common_More: "More", // 79
        Pad_More_GyroSensitivity: "Units, invert axes, Real-World Calibration", // 3217
        Settings_GyroSensitivityUnits: "Units", // 3209
        Settings_GyroSensitivityUnits_Tooltip: "Sensitivity unit display. Multiplier is the internal \u00d7 scale (1 = baseline). Degrees per Screen Turn is Steam-style: degrees of physical controller rotation per one full screen turn.", // 3210
        Pad_ResetGyroSensitivityUnits: "Reset Units", // 3307
        Settings_GyroInvertPitch: "Invert Pitch (Y)", // 3227
        Settings_GyroInvertPitch_Tooltip: "Flips the pitch axis. Applies after the gyro space projection, independently of any per-source invert flags on the mapping table.", // 3228
        Pad_ResetGyroInvertPitch: "Reset Invert Pitch", // 3308
        Settings_GyroInvertYaw: "Invert Yaw (X)", // 3229
        Settings_GyroInvertYaw_Tooltip: "Flips the yaw axis, and the horizontal blend while yaw is the dominant motion.", // 3230
        Pad_ResetGyroInvertYaw: "Reset Invert Yaw", // 3233
        Settings_GyroInvertRoll: "Invert Roll (X)", // 3231
        Settings_GyroInvertRoll_Tooltip: "Flips the roll axis, and the horizontal blend while roll is the dominant motion.", // 3232
        Pad_ResetGyroInvertRoll: "Reset Invert Roll", // 3234
        Settings_GyroRealWorldCalibration: "Real-World Calibration", // 3252
        Settings_GyroRealWorldCalibration_Tooltip: "In-game degrees per physical degree of controller rotation. 0 turns this off. 1.0 means a 90\u00b0 wrist rotation produces a 90\u00b0 camera turn. Calibrate once per game: rotate the pad a full turn and adjust until the in-game camera also rotates a full turn.", // 3253
        Pad_ResetGyroRealWorldCalibration: "Reset Real-World Calibration", // 3309
        Pad_Gyro_DegPerTurn_Format: "\u2248 {0}\u00b0 per turn", // 3218
        Pad_Gyro_Grip_Header: "Grip", // 3291
        Pad_Grip_FoldHint: "How the controller is held", // 3293
        Pad_Gyro_Grip_Subtitle: "How the controller is held. Rotates the gyro, the accelerometer, and gravity together, for mappings and for the motion the virtual controller reports. The D-pad follows the same frame, so Up is up in the hold.", // 3292
        Settings_MotionGrip: "Held As", // 3225
        Settings_MotionGrip_Tooltip: "How the controller is held. Pointing keeps the frame the driver delivers, a Wii Remote aimed at the screen. Sideways is the remote turned flat with its top edge to the left and the face still up, the NES-style hold. Wii Wheel is the top edge to the left with the face turned toward you, the wheel shell\u2019s hold. Upright is the remote pointed at the ceiling. Each rotates the gyro, the accelerometer, and gravity together, for mappings and for the motion the virtual controller reports. The D-pad follows the same frame, so Up is up in the hold.", // 3226
        Pad_ResetMotionGrip: "Reset Grip", // 3304
        Pad_Gyro_Engage_Header: "Engage", // 3281
        Pad_GyroEngage_FoldHint: "Aim Engage Button, Engage Mode, Gyro On, Re-Center, Easy Aim Threshold", // 3282
        Pad_Gyro_Engage_Subtitle: "Optional gates that limit when gyro is active. The Engage Stick\u2019s deflection and the aim engage button can each be configured. Gyro fires only while every configured gate is active.", // 3283
        Pad_Gyro_ResetEngage_All_Tooltip: "Reset Engage", // 3302
        Settings_GyroEasyAimThreshold: "Easy Aim Threshold", // 3211
        Settings_GyroEasyAimThreshold_Tooltip: "Deflection of the Engage Stick (0\u2013100%) below which gyro output is zeroed. 0 = always on. Steam\u2019s \u201cgyro engaged while aiming\u201d feel. Gyro fires only when the user pushes that stick past the threshold.", // 3212
        Pad_ResetGyroEasyAimThreshold: "Reset Easy Aim Threshold", // 3316
        Settings_GyroEngageStickSide: "Engage Stick", // 3267
        Settings_GyroEngageStickSide_Tooltip: "Which stick\u2019s deflection the Easy Aim threshold gates on. Right (the default) keeps existing profiles unchanged. Either gates on whichever stick moves farther.", // 3268
        Settings_GyroEngageStickSide_Right: "Right Stick", // 3269
        Settings_GyroEngageStickSide_Left: "Left Stick", // 3270
        Settings_GyroEngageStickSide_Either: "Either Stick", // 3271
        Pad_ResetGyroEngageStickSide: "Reset Engage Stick", // 3340
        Settings_GyroEngageStickDirection: "Engage Direction", // 3272
        Settings_GyroEngageStickDirection_Tooltip: "Which part of the engage stick the Easy Aim threshold gates on. Full (the default) uses the stick\u2019s total deflection and keeps existing profiles unchanged. X or Y gate on horizontal or vertical movement. The signed options gate on one direction only.", // 3273
        Settings_GyroEngageStickDirection_Full: "Full", // 3274
        Settings_GyroEngageStickDirection_X: "Horizontal (X)", // 3275
        Settings_GyroEngageStickDirection_Y: "Vertical (Y)", // 3276
        Settings_GyroEngageStickDirection_XNeg: "Left (X-)", // 3277
        Settings_GyroEngageStickDirection_XPos: "Right (X+)", // 3278
        Settings_GyroEngageStickDirection_YNeg: "Down (Y-)", // 3279
        Settings_GyroEngageStickDirection_YPos: "Up (Y+)", // 3280
        Pad_ResetGyroEngageStickDirection: "Reset Engage Direction", // 3341
        Settings_GyroAimEngageButton: "Aim Engage Button", // 3260
        Settings_GyroAimEngageButton_Tooltip: "Button that gates gyro output. Engage Mode sets how. Leave unset to disable the button gate. When both this and the Engage Stick deflection are configured, both must be active for gyro to fire.", // 3261
        Common_Unassigned: "Unassigned", // 126
        Pad_ResetGyroAimEngageButton: "Reset Aim Engage Button", // 3317
        Settings_GyroAimEngageMode: "Engage Mode", // 3262
        Settings_GyroAimEngageMode_Tooltip: "Hold: gyro fires while the engage button is held. Toggle: each press flips gyro on or off, and release does nothing. Release to Aim: gyro fires while the engage button is not held. Toggle is sticky across the polling tick and resets on profile switch.", // 3263
        Settings_GyroAimEngageMode_Hold: "Hold", // 3264
        Settings_GyroAimEngageMode_Toggle: "Toggle", // 3265
        Settings_GyroAimEngageMode_ReleaseToEngage: "Release to Aim", // 3266
        Pad_ResetGyroAimEngageMode: "Reset Engage Mode", // 3318
        Pad_GyroActivation_Layer: "Layer", // 3319
        Pad_GyroActivation_Layer_Tooltip: "The layer whose Gyro On setting the rows below show and change.", // 3320
        Pad_GyroActivation: "Gyro On", // 3321
        Pad_GyroActivation_Tooltip: "When the gyro works on this layer, on top of the engage button. A shift layer set to Same as Base follows Base.", // 3322
        Pad_ResetGyroActivation: "Reset Gyro On", // 3336
        Pad_GyroActivation_Buttons: "Gyro On Buttons", // 3328
        Pad_GyroActivation_Buttons_Tooltip: "The buttons Gyro On reads, on any controller of this slot.", // 3329
        Pad_ResetGyroActivationButtons: "Reset Gyro On Buttons", // 3337
        Pad_GyroActivation_Needs: "Needs", // 3330
        Pad_GyroActivation_Needs_Tooltip: "Whether one checked button is enough or every checked button must be held.", // 3331
        Pad_ResetGyroActivationNeeds: "Reset Needs", // 3338
        Pad_GyroRecenterOnEngage: "Re-Center When Gyro Turns On", // 3334
        Pad_GyroRecenterOnEngage_Tooltip: "Takes the controller\u2019s pose as the resting point each time the gyro turns on.", // 3335
        Pad_ResetGyroRecenterOnEngage: "Reset Re-Center When Gyro Turns On", // 3339
        Pad_Gyro_Response_Header: "Response Shaping", // 3219
        Pad_GyroResponse_FoldHint: "Deadzone, smoothing, Acceleration, Output Curve", // 3220
        Pad_Gyro_ResetResponse_All_Tooltip: "Reset Response Shaping", // 3301
        Settings_GyroDeadZone: "Deadzone", // 3203
        Settings_GyroDeadZone_Tooltip: "Minimum rotation rate (degrees per second) below which gyro output is treated as zero. Rejects at-rest hand tremor without snapping behavior. Rates past the threshold pass through with the threshold subtracted.", // 3204
        Pad_ResetGyroDeadZone: "Reset Deadzone", // 3310
        Settings_GyroTightening: "Tightening", // 3254
        Settings_GyroTightening_Tooltip: "Below this rotation rate, the input is fully replaced by the smoothing buffer\u2019s average. Drops hand tremor and microscopic drift. Default 3\u00b0/s.", // 3255
        Pad_ResetGyroTightening: "Reset Tightening", // 3311
        Settings_GyroSmoothingThreshold: "Smoothing Threshold", // 3256
        Settings_GyroSmoothingThreshold_Tooltip: "Above this rotation rate, the input passes through raw so fast turns retain precision. Between the tightening and smoothing thresholds, a linear ramp blends the two. Default 8\u00b0/s.", // 3257
        Pad_ResetGyroSmoothingThreshold: "Reset Smoothing Threshold", // 3312
        Settings_GyroSmoothingWindow: "Smoothing Window", // 3258
        Settings_GyroSmoothingWindow_Tooltip: "Length of the smoothing-buffer time window. Larger values smooth more heavily below the tightening threshold. Smaller values feel snappier. Default 50ms.", // 3259
        Common_Ms: "ms", // 121
        Pad_ResetGyroSmoothingWindow: "Reset Smoothing Window", // 3313
        Settings_GyroAcceleration: "Acceleration", // 3205
        Settings_GyroAcceleration_Tooltip: "Rate-dependent gain. 0 = off (linear scaling). Higher values let slow movements pass through unchanged while amplifying fast movements. Useful for combining precision aim with quick turns.", // 3206
        Pad_ResetGyroAcceleration: "Reset Acceleration", // 3314
        Settings_GyroOutputCurve: "Output Curve", // 3207
        Settings_GyroOutputCurve_Tooltip: "Reshapes the response. Linear = pass-through. Aggressive = x\u00b2 (slow stays slow, fast amplifies). Relaxed = \u221ax (slow amplifies, fast saturates). Composes with Acceleration.", // 3208
        Pad_ResetGyroOutputCurve: "Reset Output Curve", // 3315
        Pad_Gyro_Space_Header: "Reference Frame", // 3221
        Pad_GyroSpace_FoldHint: "Local, Player or World", // 3222
        Settings_GyroSpace_Tooltip: "How gyro motion is interpreted. Local uses the raw controller axes. Player projects horizontal motion onto the real-world vertical (gravity) so the same wrist twist always turns the camera, regardless of how you hold the pad. World additionally re-projects vertical motion onto world axes.", // 3224
        Settings_GyroSpace: "Space", // 3223
        Pad_ResetGyroSpace: "Reset Space", // 3303
        Pad_MotionSteer_Header: "Motion Steering", // 4154
        Pad_MotionSteering_FoldHint: "Lean deadzones, Controller Orientation", // 4156
        Pad_MotionSteer_Subtitle: "Settings for the Motion Lean input: tilt the controller like a wheel. Map \u201cMotion Lean\u201d to a stick axis under Mappings.", // 4157
        Pad_MotionSteer_Reset_All: "Reset Motion Steering", // 4158
        Pad_DegreeRange_Format: "{0}\u00b0 to {1}\u00b0", // 4155
        Pad_Steering_MotionInnerDz: "Lean Inner Deadzone", // 4135
        Pad_Steering_Reset_MotionInnerDz: "Reset Lean Inner Deadzone", // 4151
        Pad_Steering_MotionOuterDz: "Lean Outer Deadzone", // 4136
        Pad_Steering_Reset_MotionOuterDz: "Reset Lean Outer Deadzone", // 4152
        Pad_Steering_Orientation: "Controller Orientation", // 4137
        Pad_Steering_Orient_Forward: "Forward", // 4138
        Pad_Steering_Orient_Left: "Left", // 4139
        Pad_Steering_Orient_Right: "Right", // 4140
        Pad_Steering_Orient_Backward: "Backward", // 4141
        Pad_Steering_Reset_Orientation: "Reset Controller Orientation", // 4153
        Pad_GyroTilt_Header: "Gyro Tilt", // 3373
        Pad_GyroTilt_FoldHint: "Full Tilt Range, Tilt Deadzone", // 3374
        Pad_GyroTilt_Subtitle: "Envelope for the Gyro Tilt X / Gyro Tilt Y inputs: hold a tilt and the stick holds its deflection, like Steam\u2019s Joystick Deflection mode. Full deflection at the range you set here. Gyro Recenter re-zeroes the resting grip. Yaw (turning the controller flat) is invisible to gravity and does not move these inputs.", // 3375
        Pad_GyroTilt_Reset_All: "Reset Gyro Tilt", // 3382
        Pad_GyroTilt_Range: "Full Tilt Range", // 3376
        Pad_GyroTilt_Range_Tooltip: "Degrees of tilt from the resting grip that count as full stick deflection. Smaller = more sensitive. 25\u00b0 is the most common value in Steam configs.", // 3377
        Pad_GyroTilt_Reset_Range: "Reset Full Tilt Range", // 3380
        Pad_GyroTilt_Deadzone: "Tilt Deadzone", // 3378
        Pad_GyroTilt_Deadzone_Tooltip: "Degrees of tilt ignored around the resting grip, subtracted before scaling so there is no jump at the edge.", // 3379
        Pad_GyroTilt_Reset_Deadzone: "Reset Tilt Deadzone", // 3381
        Pad_Gyro_Simulation_Header: "Pitch and Roll Simulation", // 3240
        Pad_GyroSimulation_FoldHint: "Pitch and roll worked out from the accelerometer", // 3241
        Pad_Gyro_Simulation_Description: "This controller\u2019s gyro senses only turning left and right. With simulation on, PadForge derives pitch and roll from the accelerometer and sends them with the gyro\u2019s yaw to the mapping rows and the virtual controller\u2019s motion. An accelerometer can\u2019t tell a push from a tilt, so moving the controller sideways or forward without turning it reads as a brief rotation.", // 3242
        Settings_GyroSimulation: "Simulate Pitch and Roll", // 3243
        Settings_GyroSimulation_Tooltip: "Fills pitch and roll with rates derived from the accelerometer. Yaw stays the gyro\u2019s own reading. Off by default.", // 3244
        Pad_ResetGyroSimulation: "Reset Simulate Pitch and Roll", // 3245
        Pad_Gyro_ResetSimulation_All_Tooltip: "Reset Pitch and Roll Simulation", // 3249
        Settings_GyroSimulationSmoothing: "Simulation Smoothing", // 3246
        Settings_GyroSimulationSmoothing_Tooltip: "How long the accelerometer is averaged before pitch and roll are derived. Longer is steadier and slower to follow the controller. Shorter follows faster and shows more of the accelerometer\u2019s coarse steps. Default 100 ms.", // 3247
        Pad_ResetGyroSimulationSmoothing: "Reset Simulation Smoothing", // 3248
        Pad_Gyro_Compass_Header: "Compass", // 3235
        Pad_Compass_FoldHint: "Holds yaw to magnetic north", // 3236
        Pad_Gyro_Compass_Description: "This controller carries a magnetometer. Anchoring the yaw to magnetic north removes slow horizontal drift from gyro aiming. Calibrate first: press Calibrate, rotate the controller through all orientations in a figure-8 for a few seconds, then press again.", // 3237
        Settings_GyroCompassYaw: "Anchor Yaw to Compass", // 3238
        Settings_GyroCompassYaw_Tooltip: "Adds a small corrective rate that pulls the horizontal aim toward the magnetic heading, so drift cannot accumulate. Requires a stored magnetometer calibration. Samples disturbed by nearby metal or magnets are rejected automatically.", // 3239
        Pad_Gyro_MagCalibrate: "Calibrate Magnetometer", // 3250
        Pad_Gyro_MagCalibrate_Stop: "Finish Calibration", // 3251
        Pad_Touchpad_Header: "Touchpad", // 2915
        Pad_Touchpad_Subtitle: "Per-touchpad input. Gestures (swipes, taps, pinches, shapes) and continuous output modes (virtual stick / D-pad, mouse) become mapping sources you can bind to any output.", // 2916
        Pad_ResetTouchpadMouse: "Reset Mouse Output", // 3047
        Pad_Touchpad_SelectedTouchpad: "Touchpad Number", // 2917
        Pad_Touchpad_SelectedTouchpad_Tooltip: "Which touchpad on this controller the settings below apply to. Each touchpad keeps its own gestures, mouse feel, and pointer region.", // 2918
        Pad_Touchpad_Mouse_Header: "Mouse Output", // 2979
        Pad_Touchpad_Mouse_Subtitle: "Tunes cursor speed when a touchpad finger is mapped to mouse X/Y on a Keyboard / Mouse virtual controller. 1.0 is the default. Raise either axis for a faster cursor, lower for slower. Invert flips either axis.", // 2982
        Pad_Touchpad_MouseSensitivityX: "Mouse Sensitivity X", // 2983
        Pad_Touchpad_MouseSensitivityX_Tooltip: "Multiplier on horizontal touchpad \u2192 mouse delta. Below 1.0 slows the cursor. Above 1.0 speeds it up.", // 2984
        Pad_ResetTouchpadMouseSensitivityX: "Reset Mouse Sensitivity X", // 3061
        Pad_Touchpad_MouseSensitivityY: "Mouse Sensitivity Y", // 2985
        Pad_Touchpad_MouseSensitivityY_Tooltip: "Multiplier on vertical touchpad \u2192 mouse delta.", // 2986
        Pad_ResetTouchpadMouseSensitivityY: "Reset Mouse Sensitivity Y", // 3062
        Pad_Touchpad_MouseJitterReduction: "Jitter Reduction", // 3065
        Pad_Touchpad_MouseJitterReduction_Tooltip: "Damps resting-hand tremor without a dead zone, so tiny deliberate movements still register.", // 3080
        Pad_ResetTouchpadMouseJitterReduction: "Reset Jitter Reduction", // 3081
        Pad_More_TouchpadMouse: "Invert, Momentum, Response, Acceleration, fling", // 2980
        Pad_Touchpad_MouseInvertX: "Invert Mouse X", // 2987
        Pad_Touchpad_MouseInvertX_Tooltip: "Flip horizontal motion. Finger right moves the cursor left.", // 2988
        Pad_ResetTouchpadMouseInvertX: "Reset Invert Mouse X", // 3063
        Pad_Touchpad_MouseInvertY: "Invert Mouse Y", // 2989
        Pad_Touchpad_MouseInvertY_Tooltip: "Flip vertical motion. Finger down moves the cursor up.", // 2990
        Pad_ResetTouchpadMouseInvertY: "Reset Invert Mouse Y", // 3064
        Pad_Touchpad_MouseMomentum: "Momentum", // 3082
        Pad_Touchpad_MouseMomentum_Tooltip: "The cursor keeps traveling after you lift your finger and coasts to a stop, like a trackball.", // 3083
        Pad_ResetTouchpadMouseMomentum: "Reset Momentum", // 3084
        Pad_Touchpad_PointerResponse: "Response", // 3067
        Pad_Touchpad_PointerResponse_Tooltip: "How finger speed becomes cursor speed. Trackpad also moves the cursor slower than your finger at low speed, which is what makes fine positioning feel natural.", // 3068
        Pad_Touchpad_PointerResponse_Simple: "Simple", // 3069
        Pad_Touchpad_PointerResponse_Trackpad: "Trackpad", // 3070
        Pad_ResetTouchpadPointerResponse: "Reset Response", // 3075
        Pad_Touchpad_TrackpadThreshold: "Speed Threshold", // 3071
        Pad_Touchpad_TrackpadThreshold_Tooltip: "Finger speed (mm/s) where the cursor starts speeding up. Lower accelerates sooner.", // 3072
        Pad_ResetTouchpadTrackpadThreshold: "Reset Speed Threshold", // 3076
        Pad_Touchpad_TrackpadPadWidth: "Pad Width", // 3073
        Pad_Touchpad_TrackpadPadWidth_Tooltip: "Physical width of this touchpad in mm. Decides whether slow movement can reach the fine-control range at all, so set it near the real size of the pad.", // 3074
        Pad_ResetTouchpadTrackpadPadWidth: "Reset Pad Width", // 3077
        Pad_Touchpad_MouseAcceleration: "Acceleration", // 3066
        Pad_Touchpad_MouseAcceleration_Tooltip: "Fast drags cover more screen than slow ones over the same distance. 0 keeps the cursor speed flat.", // 3078
        Pad_ResetTouchpadMouseAcceleration: "Reset Acceleration", // 3079
        Pad_Touchpad_MouseMomentumDecay: "Momentum Glide", // 3085
        Pad_Touchpad_MouseMomentumDecay_Tooltip: "How far the cursor coasts. At the top of the range it keeps going until you touch the pad again.", // 3086
        Pad_ResetTouchpadMouseMomentumDecay: "Reset Momentum Glide", // 3087
        Pad_Touchpad_MomentumFlingGain: "Fling Boost", // 3387
        Pad_Touchpad_MomentumFlingGain_Tooltip: "Scales how fast a fling launches without changing drag speed. 1.00 launches at exactly the speed your finger was moving.", // 3388
        Pad_ResetTouchpadMomentumFlingGain: "Reset Fling Boost", // 3389
        Pad_Touchpad_MomentumMinLift: "Fling Threshold", // 3390
        Pad_Touchpad_MomentumMinLift_Tooltip: "How fast the finger must be moving at lift-off for the cursor to coast, in pad widths per second. Below it the cursor stops dead.", // 3391
        Pad_ResetTouchpadMomentumMinLift: "Reset Fling Threshold", // 3392
        Pad_Touchpad_MomentumMaxSpeed: "Max Fling Speed", // 3393
        Pad_Touchpad_MomentumMaxSpeed_Tooltip: "Caps how fast a fling can launch, in pad widths per second. 0 turns the cap off.", // 3394
        Pad_ResetTouchpadMomentumMaxSpeed: "Reset Max Fling Speed", // 3395
        Pad_Touchpad_MomentumStacking: "Stack Flings", // 3396
        Pad_Touchpad_MomentumStacking_Tooltip: "Each new swipe adds to the momentum already rolling instead of replacing it. A tap or a still lift stops everything. Speed is capped by Max Fling Speed, or a built-in ceiling when the cap is off.", // 3397
        Pad_ResetTouchpadMomentumStacking: "Reset Stack Flings", // 3398
        Pad_Touchpad_Stick_Header: "Stick / D-Pad Output", // 2964
        Pad_TouchpadStick_FoldHint: "Use the touchpad as a stick or D-pad", // 2965
        Pad_Touchpad_Stick_Subtitle: "Turn the touchpad into a virtual analog stick or D-pad. The output anchors where your finger first lands. Current position relative to that anchor drives the stick value and (optionally) latched D-pad direction bools.", // 2966
        Pad_Touchpad_StickEnabled: "Enable Stick / D-Pad Output", // 2967
        Pad_Touchpad_StickEnabled_Tooltip: "Surfaces Touchpad Stick X, Stick Y, and D-Pad descriptors in the mapping picker. Works alongside the existing touchpad-finger and touchpad-gesture sources, not instead of them.", // 2968
        Pad_ResetTouchpadStickEnabled: "Reset Enable Stick / D-Pad Output", // 3054
        Pad_ResetTouchpadStick: "Reset Stick / D-Pad Output", // 3046
        Pad_Touchpad_StickMaxRadius: "Max Radius", // 2969
        Pad_ResetTouchpadStickMaxRadius: "Reset Max Radius", // 3055
        Pad_Touchpad_StickInnerDeadzone: "Inner Deadzone", // 2970
        Pad_ResetTouchpadStickInnerDeadzone: "Reset Inner Deadzone", // 3056
        Pad_Touchpad_StickDPadMode_Label: "D-Pad Mode", // 2971
        Pad_Touchpad_StickDPadMode_Tooltip: "Off skips D-pad output. 4-Way emits one cardinal at a time. 8-Way emits two cardinals for diagonals (the same way physical D-pads report NE / NW / SE / SW).", // 2972
        Pad_Touchpad_StickDPadMode_Off: "Off", // 2973
        Pad_Touchpad_StickDPadMode_FourWay: "4-Way", // 2974
        Pad_Touchpad_StickDPadMode_EightWay: "8-Way", // 2975
        Pad_ResetTouchpadStickDPadMode: "Reset D-Pad Mode", // 3057
        Pad_Touchpad_StickDPadActivationThreshold: "D-Pad Activation", // 2976
        Pad_ResetTouchpadStickDPadActivationThreshold: "Reset D-Pad Activation", // 3058
        Pad_Touchpad_SyntheticPressure_Header: "Synthetic Pressure", // 3035
        Pad_SyntheticPressure_FoldHint: "Pressure for pads that report a touch as full", // 3036
        Pad_Touchpad_SyntheticPressure_Subtitle: "Simulates DualShock 2 / DualShock 3 pressure buttons on pads that report a touch as full pressure (DualShock 4, DualSense, Steam Controller 2015). While enabled, this device\u2019s Pressure mapping sources read no touch as 0%, a resting touch as the Touch Pressure Level, and a pad click as 100%.", // 3037
        Pad_Touchpad_SyntheticPressureEnabled: "Enable Synthetic Pressure", // 3038
        Pad_Touchpad_SyntheticPressureEnabled_Tooltip: "Shapes this device\u2019s Pressure mapping sources into three steps: no touch reads 0%, a resting touch reads the Touch Pressure Level, and clicking the pad reads 100%. Off by default, which keeps raw readings on pads with true analog pressure.", // 3039
        Pad_ResetTouchpadSyntheticPressureEnabled: "Reset Enable Synthetic Pressure", // 3100
        Pad_ResetTouchpadSyntheticPressure: "Reset Synthetic Pressure", // 3051
        Pad_Touchpad_SyntheticTouchLevel: "Touch Pressure Level", // 3040
        Pad_Touchpad_SyntheticTouchLevel_Tooltip: "How much pressure a resting (unclicked) touch reports. 50% leaves an even step up to a full pad click.", // 3041
        Pad_ResetTouchpadSyntheticTouchLevel: "Reset Touch Pressure Level", // 3101
        Pad_Touchpad_SwipeHaptics_Header: "Swipe Haptics", // 3021
        Pad_SwipeHaptics_FoldHint: "Ticks as your finger travels", // 3022
        Pad_Touchpad_SwipeHaptics_Subtitle: "Pulses the controller\u2019s haptics as your finger travels across this touchpad, like Steam Input\u2019s trackpad ticks. Steam Controllers and the Steam Deck tick the actuator under the pad. DualSense and DualShock 4 pulse the rumble motors.", // 3023
        Pad_Touchpad_SwipeHapticsEnabled: "Enable Swipe Haptics", // 3024
        Pad_Touchpad_SwipeHapticsEnabled_Tooltip: "Fires a short haptic tick each time the finger moves a set distance on this pad. Landing a finger or clicking the pad never ticks. Off by default.", // 3025
        Pad_ResetTouchpadSwipeHapticsEnabled: "Reset Enable Swipe Haptics", // 3096
        Pad_ResetTouchpadSwipeHaptics: "Reset Swipe Haptics", // 3049
        Pad_Touchpad_SwipeHapticsIntensity: "Pulse Intensity", // 3026
        Pad_Touchpad_SwipeHapticsIntensity_Tooltip: "Strength of each tick. At 100% a Steam Controller 2026 ticks as strongly as it does on its own. On a DualSense or DualShock 4, the tick shares the motors with game rumble, and the stronger of the two plays.", // 3027
        Pad_ResetTouchpadSwipeHapticsIntensity: "Reset Pulse Intensity", // 3097
        Pad_Touchpad_ClickHaptics_Header: "Click Haptics", // 3028
        Pad_ClickHaptics_FoldHint: "A click as the pad goes down and comes up", // 3029
        Pad_Touchpad_ClickHaptics_Subtitle: "Plays a click on the controller\u2019s haptics when this touchpad is pressed in and again when it is let go, like a button. The Steam Deck\u2019s and the Steam Controller 2026\u2019s pads give no click of their own while PadForge reads them, so this gives a press its feel back.", // 3030
        Pad_Touchpad_ClickHapticsEnabled: "Enable Click Haptics", // 3031
        Pad_Touchpad_ClickHapticsEnabled_Tooltip: "Plays one click when this pad is pressed in and one when it is let go. Off by default.", // 3032
        Pad_ResetTouchpadClickHapticsEnabled: "Reset Enable Click Haptics", // 3098
        Pad_ResetTouchpadClickHaptics: "Reset Click Haptics", // 3050
        Pad_Touchpad_ClickHapticsIntensity: "Click Intensity", // 3033
        Pad_Touchpad_ClickHapticsIntensity_Tooltip: "Strength of each click. At 100% a Steam Controller 2026 clicks as strongly as it does on its own. On a DualSense or DualShock 4, the click shares the motors with game rumble, and the stronger of the two plays.", // 3034
        Pad_ResetTouchpadClickHapticsIntensity: "Reset Click Intensity", // 3099
        Pad_Touchpad_Detection_Header: "Gesture Detection", // 2919
        Pad_GestureDetection_FoldHint: "Turns this touchpad\u2019s gestures on", // 2920
        Pad_Touchpad_GesturesEnabled: "Enable Gestures on This Touchpad", // 2921
        Pad_Touchpad_GesturesEnabled_Tooltip: "Master toggle for this touchpad. When off, no gesture descriptors fire for this touchpad. Existing finger / click / position mappings still work.", // 2922
        Pad_ResetTouchpadGesturesEnabled: "Reset Gestures Enabled", // 3104
        Pad_ResetTouchpadDetection: "Reset Gesture Detection", // 3044
        Pad_Touchpad_Mode_Label: "Recognize", // 2923
        Pad_Touchpad_Mode_Tooltip: "Which gesture catalog the engine evaluates against the live finger paths. \u201cBoth\u201d is the default.", // 2927
        Pad_Touchpad_Mode_InBoxOnly: "In-Box Only", // 2924
        Pad_Touchpad_Mode_CustomOnly: "Custom Only", // 2925
        Pad_Touchpad_Mode_Both: "Both", // 2926
        Pad_ResetTouchpadGestureMode: "Reset Recognize", // 3105
        Pad_Touchpad_CooldownMs_Label: "Cooldown", // 2928
        Pad_Touchpad_CooldownMs_Tooltip: "After a gesture fires, ignore new gestures on this touchpad for this many milliseconds. Prevents bounce-fires from rapid back-and-forth motion.", // 2929
        Pad_ResetTouchpadCooldownMs: "Reset Cooldown", // 3106
        Pad_Touchpad_InBox_Header: "In-Box Gestures", // 2930
        Pad_InBoxGestures_FoldHint: "Swipes, taps, pinches, shapes", // 2931
        Pad_ResetTouchpadInBox: "Reset In-Box Gestures", // 3045
        Pad_Touchpad_SectionGated_Hint: "Off until enabled: turn on \u201cEnable Gestures on This Touchpad\u201d under Gesture Detection (and set Recognize to include this catalog). Only then do these appear in the mapping and macro lists.", // 2940
        Pad_Touchpad_TouchSpots: "Touch Spots (Left / Right / Top / Multitouch)", // 2938
        Pad_Touchpad_TouchSpots_Tooltip: "Held buttons for where the touchpad is touched. One finger lands in Left, Right, or Top (the top quarter). Two or more fingers hold Multitouch. The left/right split sits at two fifths of the width, matching DS4Windows, and exactly one spot is held at a time.", // 2939
        Pad_ResetTouchpadTouchSpots: "Reset Touch Spots", // 3112
        Pad_Touchpad_FourWaySwipes: "4-Way Swipes (Up / Down / Left / Right)", // 2932
        Pad_ResetTouchpadFourWaySwipes: "Reset 4-Way Swipes", // 3107
        Pad_Touchpad_EightWaySwipes: "8-Way Swipes (Adds Diagonals)", // 2933
        Pad_ResetTouchpadEightWaySwipes: "Reset 8-Way Swipes", // 3108
        Pad_Touchpad_SwipeDistanceThreshold: "Swipe Distance (0..1)", // 2934
        Pad_ResetTouchpadSwipeDistance: "Reset Swipe Distance", // 3109
        Pad_Touchpad_SwipeTimeWindow: "Swipe Time Window", // 2935
        Pad_ResetTouchpadSwipeTimeWindow: "Reset Swipe Time Window", // 3110
        Pad_Touchpad_RadialZones: "Radial Zones (Weapon-Wheel Style)", // 2936
        Pad_Touchpad_RadialZones_Tooltip: "Slide outward from your finger\u2019s landing point into a wedge. Zone 0 anchors at the top and zones increase clockwise. Each zone\u2019s entry in the picker shows its direction in parentheses as degrees from the top: (0\u00b0) is up, (90\u00b0) is right, (180\u00b0) is down, (270\u00b0) is left. Only one zone is held at a time. Sliding into another releases the previous one, so you can cycle through zones in a single swipe.", // 2937
        Pad_ResetTouchpadRadialZones: "Reset Radial Zones", // 3111
        Pad_Touchpad_RadialZoneCount: "Zone Count", // 2941
        Pad_ResetTouchpadRadialZoneCount: "Reset Zone Count", // 3113
        Pad_Touchpad_RadialCenterDeadzone: "Center Deadzone (0..1)", // 2942
        Pad_ResetTouchpadRadialCenterDeadzone: "Reset Center Deadzone", // 3114
        Pad_Touchpad_Taps: "Tap / Double Tap / Triple Tap", // 2943
        Pad_ResetTouchpadTaps: "Reset Tap / Double Tap / Triple Tap", // 3115
        Pad_Touchpad_TapTimeWindow: "Tap Time Window", // 2944
        Pad_ResetTouchpadTapTimeWindow: "Reset Tap Time Window", // 3116
        Pad_Touchpad_MultiTapGap: "Multi-Tap Gap", // 2945
        Pad_ResetTouchpadMultiTapGap: "Reset Multi-Tap Gap", // 3117
        Pad_Touchpad_TapMaxMotion: "Tap Max Travel", // 2993
        Pad_Touchpad_TapMaxMotion_Tooltip: "How far a finger may move and still count as a tap, in pad widths. 0.04 is 4% of the pad.", // 2994
        Pad_ResetTouchpadTapMaxMotion: "Reset Tap Max Travel", // 2995
        Pad_Touchpad_LongPress: "Long Press", // 2946
        Pad_ResetTouchpadLongPress: "Reset Long Press", // 3118
        Pad_Touchpad_LongPressTimeWindow: "Long-Press Duration", // 2947
        Pad_ResetTouchpadLongPressTimeWindow: "Reset Long-Press Duration", // 3119
        Pad_Touchpad_LongPressMaxMotion: "Long-Press Max Travel", // 2996
        Pad_Touchpad_LongPressMaxMotion_Tooltip: "How far a finger may drift during a hold and still count as a long press rather than a swipe.", // 2997
        Pad_ResetTouchpadLongPressMaxMotion: "Reset Long-Press Max Travel", // 2998
        Pad_Touchpad_TwoFingerSwipes: "Two-Finger Swipes", // 2948
        Pad_ResetTouchpadTwoFingerSwipes: "Reset Two-Finger Swipes", // 3120
        Pad_Touchpad_TwoFingerAngle: "Two-Finger Angle", // 2999
        Pad_Touchpad_TwoFingerAngle_Tooltip: "Widest angle between the two fingers\u2019 directions that still counts as a two-finger swipe rather than a pinch or rotate.", // 3000
        Pad_ResetTouchpadTwoFingerSwipeAngularTolerance: "Reset Two-Finger Angle", // 3001
        Pad_Touchpad_PinchSpread: "Pinch / Spread", // 2949
        Pad_ResetTouchpadPinchSpread: "Reset Pinch / Spread", // 3121
        Pad_Touchpad_PinchThreshold: "Pinch Threshold", // 3002
        Pad_Touchpad_PinchThreshold_Tooltip: "How much the distance between two fingers must change before a pinch or spread fires.", // 3003
        Pad_ResetTouchpadPinchThreshold: "Reset Pinch Threshold", // 3004
        Pad_Touchpad_Rotate: "Rotate", // 2950
        Pad_ResetTouchpadRotate: "Reset Rotate", // 3122
        Pad_Touchpad_RotateThreshold: "Rotate Threshold", // 3005
        Pad_Touchpad_RotateThreshold_Tooltip: "How far two fingers must turn before a rotate fires.", // 3006
        Pad_ResetTouchpadRotateThresholdDegrees: "Reset Rotate Threshold", // 3007
        Pad_Touchpad_ThreeFinger: "Three-Finger Gestures", // 2951
        Pad_ResetTouchpadThreeFinger: "Reset Three-Finger Gestures", // 3123
        Pad_Touchpad_FourFinger: "Four-Finger Gestures", // 2952
        Pad_ResetTouchpadFourFinger: "Reset Four-Finger Gestures", // 3124
        Pad_Touchpad_FiveFinger: "Five-Finger Tap", // 2953
        Pad_ResetTouchpadFiveFinger: "Reset Five-Finger Tap", // 3125
        Pad_Touchpad_ShapeGestures: "Shape Gestures (Circle, Square, Triangle, Z, Checkmark)", // 2954
        Pad_ResetTouchpadShapeGestures: "Reset Shape Gestures", // 3126
        Pad_Touchpad_MatchThreshold: "Shape Match Threshold", // 2955
        Pad_ResetTouchpadMatchThreshold: "Reset Shape Match Threshold", // 3127
        Pad_Touchpad_Custom_Header: "Custom Gestures", // 2956
        Pad_CustomGestures_FoldHint: "Record your own", // 2957
        Pad_Touchpad_Custom_Empty: "No custom gestures recorded for this profile. Click Record New Gesture to capture one.", // 2959
        Common_Remove: "Remove", // 66
        Pad_Touchpad_RecordNew: "+ Record New Gesture", // 2958
        Pad_Pointer_Header: "IR Pointer", // 4299
        Pad_Pointer_Subtitle: "Aim this Wii Remote at the screen with its IR camera. Needs a sensor bar, or two infrared LEDs, above or below the display. Calibrate it as a light gun on the Devices page to aim at the exact spot. A calibrated remote ignores Sensor Bar Position and Vertical Offset.", // 4300
        Pad_TriggerMode: "Mode", // 1996
        Pad_Pointer_Mode_Tooltip: "How the aim drives the OS cursor. Mouse points absolutely. FPS Mouse turns the offset from screen center into smooth cursor velocity. The border modes confine the cursor to a 4:3 or 16:9 region and pin it to the border while you aim outside it.", // 4308
        Pad_Pointer_ModeTitle: "Pointer Mode", // 4307
        Pad_Pointer_Mode_FpsMouse: "FPS Mouse", // 4310
        Pad_ResetPointerMode: "Reset Pointer Mode", // 4316
        Pad_Pointer_FpsSpeed: "FPS Speed", // 4313
        Pad_Pointer_FpsSpeed_Tooltip: "Cursor speed at full deflection. 35 matches the Touchmote-lineage default.", // 4314
        Pad_ResetPointerFpsSpeed: "Reset FPS Speed", // 4317
        Pad_Pointer_ModeNote: "Modes shape the cursor only. IR Pointer X/Y mapped to sticks or buttons keeps reading the raw aim.", // 4315
        Pad_More_IrPointer: "Sensor Bar Position, Vertical Offset, Smoothing", // 2981
        Pad_Pointer_SensorBar: "Sensor Bar Position", // 4301
        Pad_Pointer_SensorBar_Centered: "Centered", // 4302
        Pad_Pointer_SensorBar_Above: "Above the Screen", // 4303
        Pad_Pointer_SensorBar_Below: "Below the Screen", // 4304
        Pad_ResetSensorBarPos: "Reset Sensor Bar Position", // 4879
        Pad_Pointer_Compensation: "Vertical Offset", // 4305
        Pad_ResetSensorBarComp: "Reset Vertical Offset", // 4880
        Pad_Pointer_Smoothing: "Smoothing", // 4306
        Pad_ResetIrSmoothing: "Reset Smoothing" // 4881
    });

    // Characters the markup writes as they stand: the multiplication sign
    // (PadPage.xaml 8876), the degree sign (9478) and a rate in degrees a
    // second (9347).
    var TIMES = String.fromCharCode(0xD7), DEGREE = String.fromCharCode(0xB0);
    var PER_SECOND = DEGREE + "/s";

    // The section kit (pages/pad-kit.js), which the pad sections share: the
    // Source every read, watch, write and command of the section goes
    // through and stops on close(), and the rows, values, switches, pickers,
    // resets and panels the cards are built from. What follows it here is
    // what Motion & Touch alone uses.
    var K = global.BoxPadKit;
    var svg = K.svg, el = K.el, clamp = K.clamp, roundEven = K.roundEven, format = K.format, list = K.list,
        Source = K.Source, numText = K.numText, fixed = K.fixed, parseTyped = K.parseTyped, show = K.show,
        rowLabel = K.rowLabel, unit = K.unit, description = K.description, stack = K.stack, chipSteel = K.chipSteel,
        bareGroup = K.bareGroup, cardBorder = K.cardBorder, commandButton = K.commandButton,
        resetButton = K.resetButton, settingReset = K.settingReset, resetAllButton = K.resetAllButton,
        valueEdit = K.valueEdit, switchCheck = K.switchCheck, tileGrid = K.tileGrid, partBody = K.partBody,
        moreRow = K.moreRow, foldTray = K.foldTray, foldCard = K.foldCard, deviceFacts = K.deviceFacts,
        fillsSlot = K.fillsSlot, fixedF = K.fixedF;

    // A double property a view draws from: the bound value, or the
    // property's default 0 where the box sent none (LiveViews.cs 38, 177,
    // 276).
    function num(v) { return K.numberOr(v, 0); }

    function text(v) { return v == null ? "" : String(v); }

    // Numbers in words

    // The custom format "0.#" (9933): the number to a tenth, a tenth of
    // none left off.
    function tenth(v) {
        var t = fixed(v, 1);
        return /\.0$/.test(t) ? t.slice(0, -2) : t;
    }

    // The live readings' custom format of three sections (PadPage.xaml
    // 8923, 8943): a sign before a number that is not zero, and the third
    // section's zero for a number that rounds to zero in the first or the
    // second. Each section rounds as a custom format does (the kit's fixed).
    function signed(v, digits) {
        if (typeof v !== "number") return "";
        if (!isFinite(v)) return numText(v);
        var t = fixed(Math.abs(v), digits);
        if (Number(t) === 0) return t;
        return (v > 0 ? "+" : "-") + t;
    }

    // FormatTextConverter (Converter/FoldSummaryConverters.cs 141-158): the
    // values in the format, or nothing until every value is there. A number
    // goes in as String.Format writes a double.
    function formatText(values, words) {
        if (typeof words !== "string" || words === "") return "";
        for (var i = 0; i < values.length; i++) if (values[i] == null) return "";
        return format(words, values.map(function (v) { return typeof v === "number" ? numText(v) : String(v); }));
    }

    // OptionTextConverter (FoldSummaryConverters.cs 80-98): the name the
    // list shows for the stored value, or the value itself where the list
    // holds no option with it.
    function optionText(stored, options) {
        if (typeof stored !== "string") return "";
        var o = list(options);
        for (var i = 0; i < o.length; i++) {
            if (o[i] && typeof o[i] === "object" && o[i].Value === stored) return o[i].Display == null ? "" : String(o[i].Display);
        }
        return stored;
    }

    // Shown while a member is true (BoolToVisibilityConverter), or with
    // invert while it is not.
    function showWhile(src, obj, prop, part, invert) {
        function sync() { show(part, (!!obj && obj[prop] === true) !== !!invert); }
        sync();
        src.watch(obj, prop, sync);
        return part;
    }

    // IsEnabled on a panel or a row (9928, 9837 and the like): what it
    // holds rests while test() is false, as WPF disables everything a
    // disabled element holds. A fieldset disables every control in it the
    // same way. It is no group for a screen reader, as a StackPanel is
    // none.
    function enableScope(src, obj, props, test) {
        var f = h("fieldset", "motion-enable");
        f.setAttribute("role", "presentation");
        function sync() { f.disabled = !test(); }
        sync();
        src.watch(obj, props, sync);
        return f;
    }

    // A plain Button (App.xaml 320-329) with words that run a command.
    function plainButton(src, cls, words, obj, command, arg) {
        var b = h("button", "ui-button" + (cls ? " " + cls : ""), words);
        b.type = "button";
        return commandButton(src, b, obj, command, arg);
    }

    // Values typed in place are the kit's valueEdit (DzValueEdit, PadPage.xaml
    // 8763, FieldValueEdit 468-508), but for a fraction typed as a percent
    // (FractionToPercentConverter, PadPage.xaml.cs 7051-7066, with
    // StringFormat {0:0.#}): the box shows the fraction times 100, and typed
    // text that reads as a finite number goes back over 100. Other text goes
    // nowhere and is not ringed, since the converter does nothing with it
    // rather than failing. A value that is no double leaves the text as it
    // was. o: { name (the AutomationProperties.Name, where the markup sets
    // one), tip }.
    function percentEdit(src, obj, prop, o) {
        var input = K.commaIsPoint(h("input", "field-value-edit"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("inputmode", "decimal");
        if (o.tip) input.title = o.tip;
        if (o.name) input.setAttribute("aria-label", o.name);
        var dirty = false;
        function shown(v) {
            if (typeof v !== "number") return;
            input.value = tenth(v * 100);
            dirty = false;
        }
        shown(obj[prop]);
        input.addEventListener("input", function () { dirty = true; });
        input.addEventListener("blur", function () {
            if (!dirty) return;
            var p = parseTyped(input.value, false);
            if (p === undefined) return;
            dirty = false;
            src.set(obj, prop, p / 100);
            src.settle(obj, prop, function (now) { if (!dirty) shown(now); });
        });
        src.watch(obj, prop, shown);
        return input;
    }

    // Slider
    // DzSlider (PadPage.xaml 8745-8752): the kit's slider over the shared
    // one, 0 to 100 unless the markup sets its range, every value on a tick,
    // a tenth apart unless the markup sets another, 60 at the least
    // (pad-motion.css). o: { min, max, tick, small, large, name, tip, int,
    // percent }: small and large the SmallChange and LargeChange the markup
    // sets, int for a member that is an int, percent for a fraction the
    // slider shows as a percent (FractionToPercentConverter).
    function dzSlider(src, obj, prop, o) {
        var s = { min: o.min == null ? 0 : o.min, max: o.max == null ? 100 : o.max, tick: o.tick == null ? 0.1 : o.tick,
            snap: true, small: o.small, large: o.large, label: o.name, tip: o.tip, cls: "dz-slider", int: o.int };
        return o.percent ? percentSlider(src, obj, prop, s) : K.uiSlider(src, obj, prop, s);
    }

    // The kit's slider (pad-kit.js, uiSlider) over a fraction the track
    // shows times 100, its value going back over 100. Only this section
    // binds a slider through FractionToPercentConverter (9931, 9941, 9978,
    // 10146, 10187).
    function percentSlider(src, obj, prop, o) {
        var input = h("input", "ui-slider " + o.cls);
        input.type = "range";
        input.min = String(o.min);
        input.max = String(o.max);
        input.step = String(o.tick);
        if (o.small != null) input.setAttribute("data-small-change", String(o.small));
        if (o.large != null) input.setAttribute("data-large-change", String(o.large));
        if (o.label) input.setAttribute("aria-label", o.label);
        if (o.tip) input.title = o.tip;
        var lastSent = null, holding = false, waits = false, out = [];
        function shown(v) {
            if (holding || typeof v !== "number") return;
            input.value = String(v * 100);
            lastSent = v;
        }
        function send() {
            waits = false;
            var n = parseFloat(input.value);
            if (!isFinite(n)) return;
            var v = n / 100;
            if (v === lastSent) return;
            lastSent = v;
            out.push(v);
            src.set(obj, prop, v);
        }
        input.addEventListener("pointerdown", function (e) { if (e.button === 0) holding = true; });
        input.addEventListener("input", function () { waits = true; src.frame(send); });
        // change comes when a drag ends and with each key.
        input.addEventListener("change", function () {
            holding = false;
            send();
            src.settle(obj, prop, shown, out);
        });
        // A press that moves the value nowhere raises no change. Chromium's
        // thumb takes the pointer and tells of its end with
        // lostpointercapture, Firefox and Safari tell of the release alone.
        // A drag back to where it began raises no change either, so a value
        // that still waits for its frame goes out here. An older answer from
        // the box could take its place before that.
        ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (t) {
            input.addEventListener(t, function () {
                if (!holding) return;
                holding = false;
                if (waits) send();
                src.settle(obj, prop, shown, out);
            });
        });
        shown(obj[prop]);
        src.watch(obj, prop, function (v) { if (!K.older(out, v)) shown(v); });
        return input;
    }

    // WPF-UI's CheckBox (wpfui src/Wpf.Ui/Controls/CheckBox/CheckBox.xaml
    // 29-224, PadForge's implicit style App.xaml 1185-1187), the shared
    // one (controls/controls.js). It writes the member as the binding
    // does, and a check the box sets is drawn in as a press draws it.
    function checkBox(src, obj, prop, words) {
        var lab = h("label", "ui-check");
        lab.setAttribute("data-ui", "CheckBox");
        var input = el("input", null, null, lab);
        input.type = "checkbox";
        el("span", "ui-check-text", words, lab);
        if (UI && UI.upgrade) UI.upgrade(lab);
        function shown(v) {
            input.checked = v === true;
            if (UI && UI.refresh) UI.refresh(input);
        }
        shown(obj[prop]);
        input.addEventListener("change", function () {
            src.set(obj, prop, input.checked);
            src.settle(obj, prop, shown);
        });
        src.watch(obj, prop, shown);
        return lab;
    }

    // ComboBox
    // The shared ComboBox over a select. The box it draws takes the select's
    // classes and style, so the markup's MinWidth, MaxWidth and Width go on
    // the select, and its AutomationProperties.Name as the select's
    // aria-label (o.name). The box shows the picked item's words as its
    // tooltip, so the markup's ToolTip stays on the select (o.tip).
    // HorizontalAlignment Left leaves the box as wide as what it shows
    // within them.

    // The markup's MaxWidth and ToolTip on a picker, and with o.fills the
    // room it fills: SettingRow.Fills on the picker (9066 and the like),
    // through the kit's fillsSlot.
    function pickerFits(select, o) {
        if (o.maxWidth) select.style.maxWidth = o.maxWidth + "px";
        if (o.tip) select.setAttribute("data-tip", o.tip);
        return o.fills ? fillsSlot(select, o.maxWidth) : select;
    }

    // ComboBoxItems in the markup, the kit's comboBox: items [{ text,
    // value }], each value its Tag (SelectedValuePath="Tag"), or by index
    // (SelectedIndex). o: { minWidth, maxWidth, name, tip, byIndex, fills }.
    function comboBox(src, obj, prop, items, o) {
        return pickerFits(K.comboBox(src, obj, prop, items, { minWidth: o.minWidth, label: o.name, byIndex: o.byIndex }), o);
    }

    // A ComboBox over a list the box sends (ItemsSource): each item's value
    // and words by the members SelectedValuePath and DisplayMemberPath name
    // (o.value and o.words), or the item itself, a number, in the words
    // o.words(item) gives it (SelectedItem). The pick is the item whose
    // value equals the member's, or none. The list is read again when the
    // box sends another. o.search(item) is the text TextSearch reads from
    // an item where it is not the words shown. o: { value, words, search,
    // width, minWidth, maxWidth, name, tip, fills }.
    function listCombo(src, obj, prop, listProp, o) {
        var select = h("select");
        select.setAttribute("data-ui", "ComboBox");
        if (o.width) select.style.width = o.width + "px";
        if (o.minWidth) select.style.minWidth = o.minWidth + "px";
        if (o.name) select.setAttribute("aria-label", o.name);
        var values = [];
        function valueOf(item) { return o.value ? (item && typeof item === "object" ? item[o.value] : undefined) : item; }
        function wordsOf(item) {
            if (typeof o.words === "function") return o.words(item);
            return item && typeof item === "object" ? text(item[o.words]) : text(item);
        }
        function pick() {
            var v = obj[prop], at = -1;
            for (var i = 0; i < values.length; i++) if (values[i] === v) { at = i; break; }
            select.selectedIndex = at;
            if (UI && UI.refresh) UI.refresh(select);
        }
        function fill() {
            select.textContent = "";
            values = [];
            list(obj[listProp]).forEach(function (item, i) {
                values.push(valueOf(item));
                var opt = el("option", null, wordsOf(item), select);
                opt.value = String(i);
                if (typeof o.search === "function") opt.setAttribute("data-search-text", o.search(item));
            });
            pick();
        }
        fill();
        select.addEventListener("change", function () {
            var i = select.selectedIndex;
            if (i < 0 || i >= values.length) return;
            src.set(obj, prop, values[i]);
            src.settle(obj, prop, pick);
        });
        src.watch(obj, listProp, fill);
        src.watch(obj, prop, pick);
        return pickerFits(select, o);
    }

    // A GyroLabeledOption or GyroActivationChoice list (PadViewModel.cs
    // 43-44, PadViewModel.GyroActivation.cs 42): Value and Display. Every such
    // picker in the section fills its row.
    function labeled(o) {
        o.value = "Value";
        o.words = "Display";
        o.fills = true;
        return o;
    }

    // Rows
    // The kit's SettingRow. Every row of this section is 44 at the least,
    // and the rows that are not Ends rows grow their slider and keep a
    // value column 80 wide (8726-8732). o: { ends }.
    function settingRow(o) {
        return K.settingRow(o && o.ends ? { ends: true, minHeight: 44 } : { grow: true, minHeight: 44, valueWidth: 80 });
    }

    // A row of a slider and its value (8867-8879 and the like): the label,
    // the slider, the value typed in place, its unit and the reset. o: {
    // label, sub (DzSubLabel), labelTip, sliderTip, boxTip, sliderName and
    // boxName (AutomationProperties.Name, where the markup sets one), prop,
    // min, max, tick, small, large, int, percent, format, unit, turn,
    // command, resetTip }. turn is the member that holds the value as
    // degrees per turn: with Units on Degrees per Screen Turn a box that
    // shows it and takes it stands in the first one's place, with its own
    // unit (8917-8922 and 8938-8942).
    function sliderRow(src, pad, obj, o) {
        var box = o.percent
            ? percentEdit(src, obj, o.prop, { name: o.boxName, tip: o.boxTip })
            : valueEdit(src, obj, o.prop, { int: o.int, format: o.format, label: o.boxName, tip: o.boxTip });
        var value = [box, o.unit ? unit(o.unit) : null], turn = [];
        if (o.turn) {
            value.forEach(function (part) { showWhile(src, pad, "GyroSensitivityInDegrees", part, true); });
            turn = [valueEdit(src, obj, o.turn), unit(DEGREE)];
            turn.forEach(function (part) { showWhile(src, pad, "GyroSensitivityInDegrees", part); });
        }
        var row = settingRow().add(
            rowLabel(o.sub ? "dz-sub-label" : "dz-label", o.label, o.labelTip),
            dzSlider(src, obj, o.prop, { min: o.min, max: o.max, tick: o.tick, small: o.small, large: o.large,
                name: o.sliderName, tip: o.sliderTip, int: o.int, percent: o.percent }));
        return row.add.apply(row, value.concat(turn, resetButton(src, pad, o.command, o.resetTip)));
    }

    // A row of a value typed in place with no slider (10239-10247, 10294-
    // 10308): the box stands at the label's 12 (Margin 0), GestureValueWidth
    // 56 at the least where o.gesture (8720-8725). o: { label, sub,
    // labelTip, boxTip, prop, int, format, unit, gesture, command, resetTip }.
    function boxRow(src, pad, o) {
        return settingRow().add(
            rowLabel(o.sub ? "dz-sub-label" : "dz-label", o.label, o.labelTip),
            valueEdit(src, pad, o.prop, { int: o.int, format: o.format, tip: o.boxTip,
                cls: "edit-lead" + (o.gesture ? " gesture-value" : "") }),
            o.unit ? unit(o.unit) : null,
            resetButton(src, pad, o.command, o.resetTip));
    }

    // A switch row (8970-8978 and the like): the label, the switch at the
    // row's end and the reset. o: { label, labelTip, tip, prop, command,
    // resetTip }.
    function switchRow(src, pad, o) {
        return settingRow({ ends: true }).add(
            rowLabel("ends-label", o.label, o.labelTip),
            switchCheck(src, pad, o.prop, o.label, o.tip),
            resetButton(src, pad, o.command, o.resetTip));
    }

    // A row of a picker (9063-9073 and the like): the label, the picker,
    // which gives way when the row is narrow (SettingRow.Fills), and the
    // reset where the markup has one.
    function pickerRow(src, pad, label, labelTip, picker, command, resetTip) {
        return settingRow().add(
            rowLabel("dz-label", label, labelTip),
            picker,
            command ? resetButton(src, pad, command, resetTip) : null);
    }

    // The settings a row's reach of 660 at the most, and the live view beside
    // them 412 at the least: what the Touchpad card's view takes, its pad 300,
    // 18, the letter 16, the number 44 and the well's 34 around them. The
    // panel's own least of 318 (Controls/PartBodyPanel.cs 99-108) leaves the
    // numbers of both cards no room, so a narrower card has its view under the
    // settings. The Gyro card takes the same width, so both change together.
    var BODY = { settingsWidth: function () { return 660; }, liveLeast: function () { return 412; } };

    // IsOn on a line (9552 and the like): its icon lit while the member is
    // true.
    function onWhile(src, fold, obj, prop) {
        function sync() { fold.setOn(!!obj && obj[prop] === true); }
        sync();
        src.watch(obj, prop, sync);
    }

    // A line's switch (9556-9565 and the like): a horizontal StackPanel of
    // the switch and its reset, at the line's end open or closed.
    function lineSwitch(parts) {
        var s = h("span", "fold-switch");
        parts.forEach(function (p) { s.appendChild(p); });
        return s;
    }

    // The glyphs of the section's heads and lines are Segoe icon glyphs,
    // which cannot ship. A head's glyph is drawn by the shared KindIcon
    // (controls/controls.js), and a line's by the Fluent symbol from
    // WPF-UI 4.3.0 that stands in for it (controls/symbols.js), picked by
    // drawing each glyph beside its candidates. A line draws its glyph
    // from Segoe Fluent Icons at 18 (ControllerIcons.xaml 886-889). size
    // is the height at which the stand-in inks as large as the glyph does:
    // 18 times the lesser of the two ratios of the glyph's ink to the
    // stand-in's, across and down, under 18 where the stand-in inks the
    // larger, as controls.js standInView sizes a KindIcon's stand-in. The
    // glyphs' ink is read from SegoeIcons.ttf, the stand-ins' from
    // symbols.js.
    var LINE_SYMBOLS = {
        E7AD: { symbol: "ArrowRotateClockwise24", size: 24 },  // Rotate (9552)
        E815: { symbol: "TapSingle24", size: 20.39 },          // Grip (9051)
        E7E8: { symbol: "Power24", size: 22.17 },              // Engage (9078)
        EAFC: { symbol: "ArrowTrending24", size: 21.61 },      // Response Shaping (9328)
        E809: { symbol: "Table24", size: 18.04 },              // Reference Frame (9432)
        E8B4: { symbol: "Orientation24", size: 20.21 },        // Gyro Tilt (9508)
        E774: { symbol: "Globe24", size: 21.63 },              // Compass Yaw (9591)
        EDA4: { symbol: "TapSingle24", size: 23.31 },          // Synthetic Pressure (10072)
        E877: { symbol: "PhoneVibrate24", size: 21.63 },       // Swipe Haptics (10123)
        E7C9: { symbol: "CursorClick24", size: 17.09 },        // Click Haptics (10164)
        F271: { symbol: "HandPoint24", size: 16.17 },          // Gesture Detection (10202)
        ED5F: { symbol: "SwipeRight24", size: 18.91 },         // In-box gestures (10253)
        F4A5: { symbol: "Sparkle24", size: 20.97 }             // Custom gestures (10481)
    };

    // A feature line whose glyph a stand-in draws: FoldCard with the
    // part-line class (ControllerIcons.xaml 849-987), its icon the
    // stand-in for code at its size.
    function glyphCard(src, code, o) {
        o.symbol = LINE_SYMBOLS[code].symbol;
        o.size = LINE_SYMBOLS[code].size;
        return foldCard(src, o);
    }

    // SteeringWheelGeometry (Resources/ControllerIcons.xaml 55), the line
    // drawn by a geometry at PadPage.xaml 9456: PadForge's own line drawing
    // (PadForge 6c86a1732). The touchpad's Stick / D-Pad Output line (9903)
    // draws TouchpadStickIconGeometry (57), an outline taken from Segoe
    // Fluent Icons' F108 (PadForge 1e6296568), which cannot ship. Joystick20
    // stands in for it, the nearest Fluent symbol, not the same shape. The
    // line draws the outline by a Path, Stretch Uniform in 17 by 17
    // (ControllerIcons.xaml 890-892), so its ink is 17 by 9.56, and
    // Joystick20 inks as tall at 11.95, by the rule above.
    var STEERING_WHEEL = "M5,12 A7,7 0 1 1 19,12 A7,7 0 1 1 5,12 Z M10.1,12 A1.9,1.9 0 1 1 13.9,12 " +
        "A1.9,1.9 0 1 1 10.1,12 Z M10.1,12 L5,12 M13.9,12 L19,12 M12,13.9 L12,19";

    // A part card's head (8791-8806, 9643-9652, 10537-10552): the part's
    // glyph (PartIconGlyph, ControllerIcons.xaml 747-755, at 24), the title
    // with the card's paragraph as its tooltip, the device chip 10 after it
    // and Reset All at the end. The glyph, given by its code, is drawn by
    // the shared KindIcon's stand-in for it.
    function cardHead(src, pad, glyph, title, titleTip, command, resetTip) {
        var head = h("div", "card-head");
        var mark = el("span", "part-icon-glyph", null, head);
        if (UI && UI.kindIcon) mark.appendChild(UI.kindIcon(glyph, null, 24));
        el("span", "hero-card-title", title, head).title = titleTip;
        var chip = chipSteel(SW.Pad_Scope_Device);
        chip.classList.add("card-head-chip");
        head.appendChild(chip);
        var reset = resetAllButton(src, pad, command, resetTip);
        reset.classList.add("card-head-end");
        head.appendChild(reset);
        return head;
    }

    // LiveWell (ControllerIcons.xaml 759-765): the well of a part's live
    // view.
    function liveWell() { return h("div", "live-well"); }

    // A list the box sends, drawn again whole when the box sends another,
    // its rows' watches dropped with the rows they belong to.
    function listRows(src, obj, prop, box, row) {
        var rows = null;
        function fill() {
            if (rows) rows.close();
            rows = new Source();
            box.textContent = "";
            list(obj[prop]).forEach(function (item) {
                if (item && typeof item === "object") row(rows, item);
            });
        }
        fill();
        src.watch(obj, prop, fill);
        src.offs.push(function () { if (rows) rows.close(); });
    }

    // The live views (Controls/LiveViews.cs)

    // GyroHorizon.Attitude (85-94): the roll and the pitch in degrees for
    // an accelerometer reading in g, or none when the reading is too weak
    // to be gravity.
    function attitude(ax, ay, az) {
        var len = Math.sqrt(ax * ax + ay * ay + az * az);
        if (!isFinite(len) || len < 0.2) return null;
        var gx = -ax / len, gy = -ay / len, gz = -az / len;
        return { roll: Math.atan2(gx, -gy) * 180 / Math.PI, pitch: Math.asin(clamp(gz, -1, 1)) * 180 / Math.PI };
    }

    // GyroHorizon (LiveViews.cs 24-163) at the markup's 132 by 112
    // (PadPage.xaml 8901-8905): a dial r = 50 around a middle 2 under the
    // view's, its ground and ladder turned against the roll and dropped by
    // the pitch, 60 degrees to the edge, under the rim, its five marks and
    // the controller's mark. A picture of numbers the readings beside it
    // give as text, so screen readers pass over it.
    var dialSeq = 0;
    function gyroHorizon(src, pad) {
        var w = 132, hgt = 112;
        var root = svg("svg", { "class": "gyro-horizon", width: w, height: hgt, viewBox: "0 0 " + w + " " + hgt,
            "aria-hidden": "true", focusable: "false" });
        var r = Math.min(w, hgt) / 2 - 6, cx = w / 2, cy = hgt / 2 + 2;
        var id = "motion-dial-" + (++dialSeq);
        svg("circle", { cx: cx, cy: cy, r: r }, svg("clipPath", { id: id }, svg("defs", null, root)));
        svg("circle", { "class": "gh-face", cx: cx, cy: cy, r: r }, root);
        var turned = svg("g", null, svg("g", { "clip-path": "url(#" + id + ")" }, root));
        var ground = svg("rect", { "class": "gh-ground", x: cx - 2 * r, width: 4 * r, height: 3 * r }, turned);
        var ladder = [[-12, 12], [-24, 7], [12, 12], [24, 7]].map(function (p) {
            return { dy: p[0], line: svg("line", { "class": "gh-ladder", x1: cx - p[1], x2: cx + p[1] }, turned) };
        });
        var horizon = svg("line", { "class": "gh-horizon", x1: cx - 2 * r, x2: cx + 2 * r }, turned);
        svg("circle", { "class": "gh-rim", cx: cx, cy: cy, r: r }, root);
        [-60, -30, 0, 30, 60].forEach(function (deg) {
            var a = (deg - 90) * Math.PI / 180, outer = r + 5, inner = r - 1;
            svg("line", { "class": "gh-tick", x1: cx + outer * Math.cos(a), y1: cy + outer * Math.sin(a),
                x2: cx + inner * Math.cos(a), y2: cy + inner * Math.sin(a) }, root);
        });
        svg("polyline", { "class": "gh-mark", points: [cx - 22, cy, cx - 9, cy, cx, cy + 6, cx + 9, cy, cx + 22, cy].join(" ") }, root);
        svg("circle", { "class": "gh-dot", cx: cx, cy: cy, r: 2.2 }, root);
        function draw() {
            var att = attitude(num(pad.AccelLiveX), num(pad.AccelLiveY), num(pad.AccelLiveZ));
            var roll = att ? att.roll : 0, pitch = att ? att.pitch : 0;
            var y = cy + clamp(pitch / 60, -1, 1) * r;
            turned.setAttribute("transform", "rotate(" + (-roll) + " " + cx + " " + cy + ")");
            ground.setAttribute("y", y);
            ladder.forEach(function (l) {
                l.line.setAttribute("y1", y + l.dy);
                l.line.setAttribute("y2", y + l.dy);
            });
            horizon.setAttribute("y1", y);
            horizon.setAttribute("y2", y);
        }
        draw();
        src.watch(pad, ["AccelLiveX", "AccelLiveY", "AccelLiveZ"], function () { src.frame(draw); });
        return root;
    }

    // CenterBar.Reach (LiveViews.cs 217-221): the part of half the bar a
    // rate fills, signed, the square root of the rate over the full scale,
    // 720 (LiveViews.cs 178-180).
    function reach(value) {
        if (typeof value !== "number" || !isFinite(value)) return 0;
        return (value > 0 ? 1 : value < 0 ? -1 : 0) * Math.sqrt(Math.min(1, Math.abs(value) / 720));
    }

    // CenterBar (173-245): 12 tall across its column, a track 6 tall with
    // corners 3, the rate's fill from the middle where it reaches half a
    // pixel, and the middle's mark 1 wide the bar's height.
    function centerBar(src, pad, prop) {
        var root = svg("svg", { "class": "center-bar", height: 12, "aria-hidden": "true", focusable: "false" });
        var track = svg("rect", { "class": "cb-track", x: 0, y: 3, height: 6, rx: 3, ry: 3 }, root);
        var fill = svg("rect", { "class": "cb-fill", y: 3, height: 6, rx: 3, ry: 3 }, root);
        var tick = svg("rect", { "class": "cb-tick", y: 0, width: 1, height: 12 }, root);
        var w = 0;
        function draw() {
            var on = w > 0, mid = w / 2, r = reach(pad[prop]) * mid;
            track.setAttribute("width", on ? w : 0);
            fill.setAttribute("x", r > 0 ? mid : mid + r);
            fill.setAttribute("width", on && Math.abs(r) >= 0.5 ? Math.abs(r) : 0);
            tick.setAttribute("x", roundEven(mid) - 0.5);
            tick.setAttribute("width", on ? 1 : 0);
        }
        var sizer = new ResizeObserver(function (entries) {
            w = entries[0].contentRect.width;
            draw();
        });
        sizer.observe(root);
        src.offs.push(function () { sizer.disconnect(); });
        src.watch(pad, prop, function () { src.frame(draw); });
        return root;
    }

    // TouchSurface.Outline (LiveViews.cs 318-338): a rectangle 6 in with
    // corners 12, or the PlayStation pad's tapered outline drawn for 196 by
    // 108 and scaled to the view.
    function outlinePath(w, hgt, tapered) {
        if (!tapered) {
            var r = 12, x0 = 6, y0 = 6, x1 = w - 6, y1 = hgt - 6;
            return ["M", x0 + r, y0, "L", x1 - r, y0, "A", r, r, 0, 0, 1, x1, y0 + r, "L", x1, y1 - r, "A", r, r, 0, 0, 1, x1 - r, y1,
                "L", x0 + r, y1, "A", r, r, 0, 0, 1, x0, y1 - r, "L", x0, y0 + r, "A", r, r, 0, 0, 1, x0 + r, y0, "Z"].join(" ");
        }
        var sx = w / 196, sy = hgt / 108;
        function p(x, y) { return (x * sx) + "," + (y * sy); }
        return "M" + p(12, 6) + " L" + p(184, 6) + " Q" + p(190, 6) + " " + p(189, 12) + " L" + p(182, 92) +
            " Q" + p(181, 102) + " " + p(171, 102) + " L" + p(25, 102) + " Q" + p(15, 102) + " " + p(14, 92) +
            " L" + p(7, 12) + " Q" + p(6, 6) + " " + p(12, 6) + " Z";
    }

    // TouchSurface.Follow (LiveViews.cs 352-363): a finger's trail, at most
    // 8 points, each clamped to the pad, dropped once the finger is lifted.
    // A point the trail already ends on adds nothing.
    function follow(trail, down, x, y) {
        if (!down) {
            trail.length = 0;
            return;
        }
        var p = [clamp(x, 0, 1), clamp(y, 0, 1)], last = trail[trail.length - 1];
        if (last && last[0] === p[0] && last[1] === p[1]) return;
        trail.push(p);
        if (trail.length > 8) trail.shift();
    }

    // TouchSurface (LiveViews.cs 254-429) at the markup's 300 by 164
    // (PadPage.xaml 9725-9730): the pad inside its edge, the dashed line
    // down its middle, and each finger on it with a trail behind it. The
    // six values arrive one at a time, so a point is taken once they all
    // have, before the frame is drawn, and a finger that went down since
    // starts a new trail (LiveViews.cs 365-390). Screen readers pass over it.
    function touchSurface(src, pad) {
        var w = 300, hgt = 164;
        var root = svg("svg", { "class": "touch-surface", width: w, height: hgt, viewBox: "0 0 " + w + " " + hgt,
            "aria-hidden": "true", focusable: "false" });
        var px = 6, py = 6, pw = w - 12, ph = hgt - 12;
        var outline = svg("path", { "class": "ts-pad" }, root);
        svg("line", { "class": "ts-split", x1: px + pw / 2, y1: py, x2: px + pw / 2, y2: py + ph }, root);
        var fingers = svg("g", null, root);
        var trails = [[], []], landed = [false, false];
        function drawOutline() { outline.setAttribute("d", outlinePath(w, hgt, pad.DeviceTouchTapered === true)); }
        function at(p) { return [px + 10 + p[0] * (pw - 20), py + 10 + p[1] * (ph - 20)]; }
        function drawFingers() {
            fingers.textContent = "";
            trails.forEach(function (trail) {
                if (!trail.length) return;
                for (var i = 1; i < trail.length; i++) {
                    var a = at(trail[i - 1]), b = at(trail[i]);
                    svg("line", { "class": "ts-trail", x1: a[0], y1: a[1], x2: b[0], y2: b[1],
                        opacity: 0.08 + 0.28 * i / trail.length }, fingers);
                }
                var tip = at(trail[trail.length - 1]);
                svg("circle", { "class": "ts-finger", cx: tip[0], cy: tip[1], r: 13, opacity: 0.18 }, fingers);
                svg("circle", { "class": "ts-finger", cx: tip[0], cy: tip[1], r: 7.5 }, fingers);
            });
        }
        function sample() {
            if (landed[0]) trails[0].length = 0;
            if (landed[1]) trails[1].length = 0;
            landed[0] = landed[1] = false;
            follow(trails[0], pad.DeviceTouchDown0 === true, num(pad.DeviceTouchX0), num(pad.DeviceTouchY0));
            follow(trails[1], pad.DeviceTouchDown1 === true, num(pad.DeviceTouchX1), num(pad.DeviceTouchY1));
            drawFingers();
        }
        drawOutline();
        sample();
        src.watch(pad, "DeviceTouchTapered", drawOutline);
        src.watch(pad, ["DeviceTouchX0", "DeviceTouchY0", "DeviceTouchDown0", "DeviceTouchX1", "DeviceTouchY1", "DeviceTouchDown1"],
            function (v, prop) {
                if (prop === "DeviceTouchDown0" && v === true) landed[0] = true;
                if (prop === "DeviceTouchDown1" && v === true) landed[1] = true;
                src.frame(sample);
            });
        return root;
    }

    // A number read live (LiveNumber, PadPage.xaml 424-432): in tabular
    // figures in the cold color at the right of its room.
    function liveNumber(src, pad, prop, words, cls) {
        var n = h("span", "live-number" + (cls ? " " + cls : ""));
        function draw() { n.textContent = words(pad[prop]); }
        draw();
        src.watch(pad, prop, function () { src.frame(draw); });
        return n;
    }

    // The Gyro group (8777-9627)

    // Motion Passthrough (8809-8847): Raw or Tuned in a group named for the
    // row, at most 320, and what the game reads under the row, 182 in,
    // where the row's control starts. Each choice's two-way binding writes
    // its own member, the one picked true and the one the group clears
    // false (8822, 8826, PadViewModel.cs 4260-4283).
    function passthroughRows(src, pad) {
        var col = stack();
        var group = bareGroup(SW.Pad_Gyro_Passthrough_Header);
        group.setAttribute("role", "radiogroup");
        group.setAttribute("data-fills", "");
        group.style.setProperty("--MaxWidth", "320px");
        var track = el("div", "segment-track", null, group);
        track.title = SW.Pad_Gyro_ApplyToPassthrough_Tooltip;
        var raw = el("button", "segment", SW.Pad_Gyro_Passthrough_Raw, track);
        var tuned = el("button", "segment", SW.Pad_Gyro_Passthrough_Tuned, track);
        [raw, tuned].forEach(function (b) {
            b.type = "button";
            b.setAttribute("role", "radio");
        });
        var line = h("div", "passthrough-line");
        function draw() {
            raw.setAttribute("aria-checked", pad.GyroPassthroughRaw === true ? "true" : "false");
            tuned.setAttribute("aria-checked", pad.GyroApplyTuningToPassthrough === true ? "true" : "false");
            line.textContent = pad.GyroApplyTuningToPassthrough === true ? SW.Pad_Gyro_Passthrough_TunedLine : SW.Pad_Gyro_Passthrough_RawLine;
        }
        function choose(pickRaw) {
            if ((pickRaw ? pad.GyroPassthroughRaw : pad.GyroApplyTuningToPassthrough) === true) return;
            src.set(pad, "GyroPassthroughRaw", pickRaw);
            src.set(pad, "GyroApplyTuningToPassthrough", !pickRaw);
            src.settle(pad, "GyroApplyTuningToPassthrough", draw);
        }
        raw.addEventListener("click", function () { choose(true); });
        tuned.addEventListener("click", function () { choose(false); });
        draw();
        src.watch(pad, ["GyroPassthroughRaw", "GyroApplyTuningToPassthrough"], draw);
        col.appendChild(settingRow().add(
            rowLabel("dz-label", SW.Pad_Gyro_Passthrough_Header),
            group,
            resetButton(src, pad, "ResetGyroApplyToPassthroughCommand", SW.Pad_ResetGyroApplyToPassthrough)));
        col.appendChild(line);
        return col;
    }

    // Calibration (8848-8865): Calibrate Gyro and Reset Calibration on a
    // WrapPanel that takes the row, and the last calibration's line under
    // it, 182 in.
    function calibrationRows(src, pad) {
        var col = stack();
        var wrap = h("div", "calibrate-wrap");
        wrap.setAttribute("data-fills", "");
        var calibrate = plainButton(src, "calibrate-gyro", SW.Settings_GyroCalibrate_Button, pad, "GyroCalibrateCommand");
        calibrate.title = SW.Settings_GyroCalibrate_Tooltip;
        wrap.appendChild(calibrate);
        // The ResetAllButton look with the plain button's height, sides and
        // size (8856-8860).
        var reset = resetAllButton(src, pad, "GyroResetCalibrationCommand", SW.Settings_GyroResetCalibration_Tooltip);
        reset.textContent = SW.Settings_GyroResetCalibration_Button;
        reset.classList.add("reset-calibration");
        wrap.appendChild(reset);
        col.appendChild(settingRow().add(rowLabel("dz-label", SW.Pad_Gyro_Calibration_Header), wrap));
        var line = el("div", "calibration-line", null, col);
        function draw() { line.textContent = text(pad.GyroCalibrationLabel); }
        draw();
        src.watch(pad, "GyroCalibrationLabel", draw);
        return col;
    }

    // A box's number as its binding's StringFormat writes it: f2, f1 and
    // f0 for the custom formats "0.00", "0.0" and "0" (the gyro's boxes,
    // 8874-9579, and the live touch readings, 9734 and 9738), F2, F1 and
    // F0 for the standard formats F2, F1 and F0 (the touchpad's boxes,
    // 9688-10473), through the kit's fixed and fixedF.
    function f2(v) { return fixed(v, 2); }
    function f1(v) { return fixed(v, 1); }
    function f0(v) { return fixed(v, 0); }
    function F2(v) { return fixedF(v, 2); }
    function F1(v) { return fixedF(v, 1); }
    function F0(v) { return fixedF(v, 0); }

    // Horizontal and Vertical Sensitivity (8904-8946).
    function sensitivityRows(src, pad) {
        var col = stack();
        col.appendChild(sliderRow(src, pad, pad, {
            label: SW.Settings_GyroSensitivityH, labelTip: SW.Settings_GyroSensitivityH_Tooltip,
            sliderTip: SW.Settings_GyroSensitivityH_Tooltip, prop: "GyroSensitivityH", min: 0.1, max: 10, tick: 0.05, small: 0.1, large: 1,
            format: f2, unit: TIMES, turn: "GyroSensitivityH_DegPerTurn",
            command: "ResetGyroSensitivityHCommand", resetTip: SW.Pad_ResetGyroSensitivityH
        }));
        col.appendChild(sliderRow(src, pad, pad, {
            label: SW.Settings_GyroSensitivityV, labelTip: SW.Settings_GyroSensitivityV_Tooltip,
            sliderTip: SW.Settings_GyroSensitivityV_Tooltip, prop: "GyroSensitivityV", min: 0.1, max: 10, tick: 0.05, small: 0.1, large: 1,
            format: f2, unit: TIMES, turn: "GyroSensitivityV_DegPerTurn",
            command: "ResetGyroSensitivityVCommand", resetTip: SW.Pad_ResetGyroSensitivityV
        }));
        return col;
    }

    // The turn rates (GyroRatesLive, 8907-8936): each axis's name, its bar
    // and its rate, rows 26 tall.
    var RATES = [
        ["Dashboard_HeadTrackingAxisPitch", "GyroLiveRatePitch"],
        ["Dashboard_HeadTrackingAxisYaw", "GyroLiveRateYaw"],
        ["Dashboard_HeadTrackingAxisRoll", "GyroLiveRateRoll"]
    ];

    function gyroRates(src, pad) {
        var grid = h("div", "gyro-rates");
        RATES.forEach(function (r) {
            el("span", "rate-label", SW[r[0]], grid);
            grid.appendChild(centerBar(src, pad, r[1]));
            grid.appendChild(liveNumber(src, pad, r[1], function (v) {
                return typeof v === "number" ? signed(v, 1) + PER_SECOND : "";
            }, "rate-number"));
        });
        return grid;
    }

    // The accelerometer the horizon is drawn from, in g (8937-8945): the
    // label and each axis two spaces apart. Where the line has no room the
    // axes go under the label together, and an axis is never broken.
    function accelLine(src, pad) {
        var line = h("div", "live-accel", SW.Settings_GyroLiveAccel_Label + "  ");
        var axes = el("span", "live-axes", null, line);
        var parts = ["X", "Y", "Z"].map(function (letter, i) {
            if (i) axes.appendChild(document.createTextNode("  "));
            return el("span", "live-axis", null, axes);
        });
        function axis(letter, v) { return typeof v === "number" ? letter + " " + signed(v, 2) + " g" : ""; }
        function draw() {
            parts[0].textContent = axis("X", pad.AccelLiveX);
            parts[1].textContent = axis("Y", pad.AccelLiveY);
            parts[2].textContent = axis("Z", pad.AccelLiveZ);
        }
        draw();
        src.watch(pad, ["AccelLiveX", "AccelLiveY", "AccelLiveZ"], function () { src.frame(draw); });
        return line;
    }

    // The Gyro card's live view (8895-8948): the horizon, and beside it,
    // 18 after, the rates on a device with a gyroscope and the
    // accelerometer's line.
    function gyroLive(src, pad, rate) {
        var well = liveWell();
        var grid = el("div", "gyro-live", null, well);
        grid.appendChild(gyroHorizon(src, pad));
        var side = el("div", "gyro-readings", null, grid);
        if (rate) side.appendChild(gyroRates(src, pad));
        side.appendChild(accelLine(src, pad));
        return well;
    }

    // The degrees of turn a full turn in the game takes (9017-9038), read
    // and not typed, at the label's 12.
    function turnRow(src, pad, label, prop) {
        var t = h("span", "dz-value-text edit-lead");
        function draw() { t.textContent = formatText([pad[prop]], SW.Pad_Gyro_DegPerTurn_Format); }
        draw();
        src.watch(pad, prop, draw);
        return settingRow().add(rowLabel("dz-label", label), t);
    }

    // More (8950-9040): the units, the axes' inverts, the real-world
    // calibration and the turn readings.
    function gyroMore(src, pad) {
        var more = moreRow("Pad.Motion.Sensitivity.More", SW.Common_More, SW.Pad_More_GyroSensitivity, false);
        var col = more.body;
        col.appendChild(pickerRow(src, pad, SW.Settings_GyroSensitivityUnits, SW.Settings_GyroSensitivityUnits_Tooltip,
            listCombo(src, pad, "GyroSensitivityUnits", "GyroSensitivityUnitsOptions",
                labeled({ minWidth: 120, maxWidth: 200, tip: SW.Settings_GyroSensitivityUnits_Tooltip })),
            "ResetGyroSensitivityUnitsCommand", SW.Pad_ResetGyroSensitivityUnits));
        [["Pitch", "Settings_GyroInvertPitch"], ["Yaw", "Settings_GyroInvertYaw"], ["Roll", "Settings_GyroInvertRoll"]].forEach(function (a) {
            col.appendChild(switchRow(src, pad, {
                label: SW[a[1]], tip: SW[a[1] + "_Tooltip"], prop: "GyroInvert" + a[0],
                command: "ResetGyroInvert" + a[0] + "Command", resetTip: SW["Pad_ResetGyroInvert" + a[0]]
            }));
        });
        col.appendChild(sliderRow(src, pad, pad, {
            label: SW.Settings_GyroRealWorldCalibration, labelTip: SW.Settings_GyroRealWorldCalibration_Tooltip,
            sliderTip: SW.Settings_GyroRealWorldCalibration_Tooltip, prop: "GyroRealWorldCalibration", min: 0, max: 2, tick: 0.01, small: 0.01, large: 0.1,
            format: f2, unit: TIMES, command: "ResetGyroRealWorldCalibrationCommand", resetTip: SW.Pad_ResetGyroRealWorldCalibration
        }));
        col.appendChild(turnRow(src, pad, SW.Settings_GyroSensitivityH, "GyroSensitivityH_DegPerTurn"));
        col.appendChild(turnRow(src, pad, SW.Settings_GyroSensitivityV, "GyroSensitivityV_DegPerTurn"));
        return more;
    }

    // Grip (9051-9075): its line ends with the grip that is set.
    function gripFold(src, pad) {
        var fold = glyphCard(src, "E815", {
            key: "Pad.Motion.Grip", header: SW.Pad_Gyro_Grip_Header, hint: SW.Pad_Grip_FoldHint,
            description: SW.Pad_Gyro_Grip_Subtitle
        });
        fold.body.appendChild(pickerRow(src, pad, SW.Settings_MotionGrip, SW.Settings_MotionGrip_Tooltip,
            listCombo(src, pad, "MotionGrip", "MotionGripOptions",
                labeled({ minWidth: 120, maxWidth: 260, tip: SW.Settings_MotionGrip_Tooltip })),
            "ResetMotionGripCommand", SW.Pad_ResetMotionGrip));
        function summary() { fold.setSummary(optionText(pad.MotionGrip, pad.MotionGripOptions)); }
        summary();
        src.watch(pad, ["MotionGrip", "MotionGripOptions"], summary);
        return fold;
    }

    // The record button's glyph (9177-9184): Segoe MDL2's Record or Stop
    // in ember (PadViewModel.cs 4484), drawn by the stand-ins at the size
    // that gives the same ink at the button's 14: E7C8's is 0.625 of the em
    // and E71A's 0.875 (segmdl2.ttf), each stand-in's 0.832 of its box. The
    // glyph sets no size and takes the button's, which EmberIconButtonHot
    // (App.xaml 798) gets through EmberIconButton (666) from WPF-UI's
    // DefaultUiButtonStyle: ControlContentThemeFontSize, 14 (wpfui
    // src/Wpf.Ui/Controls/Button/Button.xaml 232,
    // src/Wpf.Ui/Resources/Variables.xaml 17).
    var RECORD_GLYPHS = {};
    RECORD_GLYPHS[String.fromCharCode(0xE7C8)] = { symbol: "Record24", size: 10.5 };
    RECORD_GLYPHS[String.fromCharCode(0xE71A)] = { symbol: "RecordStop24", size: 14.7 };

    // What the picker's box reads while its list has no item for the saved
    // input (InputWordsConverter, Converter/InputWordsConverter.cs 16-23): the
    // input in words, which the box makes with PadForge's own resolver
    // (model/InputWords.cs), or Unassigned with none saved.
    function inputWords(words) {
        return typeof words === "string" && words !== "" ? words : SW.Common_Unassigned;
    }

    // Aim Engage Button (9151-9192): the slot's inputs by DisplayName, each
    // device's under its name (SlotAvailableInputsView, grouped on
    // DeviceLabel, PadViewModel.cs 1514-1530), in a box that takes the row
    // up to 260, the saved input in words over it while the list has no
    // item for it (PickerWords, PadPage.xaml 434-451), Record 4 after it,
    // the reset, and the picked input's device under the row, 182 in. The
    // input picked is GyroAimEngageSelectedInput, which the box sends as a
    // mention of the list's entry. A pick writes the entry. The picker does
    // not offer the inputs the page leaves out, nor those the slot's device
    // filter hides (padforge.pad.leftOutInput and pickerFilter in
    // pages/pad.js).
    function engageButtonRows(src, pad) {
        var col = stack();
        var select = h("select", "motion-input-picker");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("data-tip", SW.Settings_GyroAimEngageButton_Tooltip);
        select.setAttribute("aria-label", SW.Settings_GyroAimEngageButton);
        function choose() {
            var c = pad.GyroAimEngageSelectedInput;
            var want = c && typeof c === "object" && c.$id !== undefined ? String(c.$id) : null, at = -1;
            for (var i = 0; i < select.options.length; i++) {
                if (select.options[i].value === want) { at = i; break; }
            }
            if (select.selectedIndex !== at) select.selectedIndex = at;
            if (UI && UI.refresh) UI.refresh(select);
        }
        function fill() {
            select.textContent = "";
            var groups = Object.create(null);
            var leftOut = global.padforge && global.padforge.pad && global.padforge.pad.leftOutInput;
            var filter = global.padforge.pad.pickerFilter, now = filter.of(pad);
            list(pad.SlotAvailableInputs).forEach(function (c) {
                if (!c || typeof c !== "object" || c.$id === undefined || (leftOut && leftOut(c))) return;
                if (!filter.matches(c, now)) return;
                var label = text(c.DeviceLabel);
                var g = groups[label];
                if (!g) {
                    g = groups[label] = el("optgroup", null, null, select);
                    g.label = label;
                }
                el("option", null, text(c.DisplayName), g).value = String(c.$id);
            });
            choose();
        }
        fill();
        select.addEventListener("change", function () {
            var c = list(pad.SlotAvailableInputs).filter(function (x) {
                return !!x && typeof x === "object" && String(x.$id) === select.value;
            })[0];
            if (!c) return;
            src.set(pad, "GyroAimEngageSelectedInput", c);
            src.settle(pad, "GyroAimEngageSelectedInput", choose);
        });
        K.endsRecording(src, select, pad, "GyroAimEngageSelectedInput");
        src.watch(pad, "SlotAvailableInputs", fill);
        src.offs.push(global.padforge.pad.pickerFilter.follow(pad, fill));
        src.watch(pad, "GyroAimEngageSelectedInput", choose);

        var grid = h("div", "picker-grid");
        grid.setAttribute("data-fills", "");
        grid.style.setProperty("--MaxWidth", "260px");
        grid.appendChild(select);
        var words = el("span", "picker-words", null, grid);

        // EmberIconButtonHot (App.xaml 666-800), its tooltip the box's
        // words for it (PadViewModel.cs 4487-4489).
        var record = h("button", "ui-button icon icon-hot motion-record");
        record.setAttribute("data-records", "");
        record.type = "button";
        var drawn = null;
        function drawRecord() {
            var g = RECORD_GLYPHS[pad.GyroAimEngageRecordButtonIcon] || null;
            if (g !== drawn) {
                drawn = g;
                record.textContent = "";
                if (g && UI && UI.symbol) {
                    var s = UI.symbol(g.symbol, g.size);
                    s.classList.add("motion-record-glyph");
                    record.appendChild(s);
                }
            }
            var tip = pad.GyroAimEngageRecordButtonText;
            if (typeof tip === "string" && tip) record.title = tip;
            else record.removeAttribute("title");
        }
        drawRecord();
        src.watch(pad, ["GyroAimEngageRecordButtonIcon", "GyroAimEngageRecordButtonText"], drawRecord);
        commandButton(src, record, pad, "GyroAimEngageRecordCommand");

        // Record is the row's value, which is what follows the part that
        // fills (SettingRow.cs 36-43, 212-224).
        col.appendChild(settingRow().add(
            rowLabel("dz-label", SW.Settings_GyroAimEngageButton, SW.Settings_GyroAimEngageButton_Tooltip),
            grid, record,
            resetButton(src, pad, "ResetGyroAimEngageButtonCommand", SW.Pad_ResetGyroAimEngageButton)));
        var device = el("div", "device-line", null, col);
        function drawWords() {
            var c = pad.GyroAimEngageSelectedInput, picked = !!c && typeof c === "object";
            show(words, !picked);
            words.textContent = picked ? "" : inputWords(pad.GyroAimEngageButtonWords);
            show(device, picked);
            device.textContent = picked ? text(c.DeviceLabel) : "";
        }
        drawWords();
        src.watch(pad, ["GyroAimEngageSelectedInput", "GyroAimEngageButtonWords"], drawWords);
        return col;
    }

    // Gyro On Buttons (9242-9298): the buttons as a list of check boxes,
    // 160 tall and 260 wide at the most, 6 over and under, that scrolls,
    // its check boxes 16 clear of its bar. The list fills its row up to
    // 260 and stands at its own width at the left of that room. The label
    // stands 12 down and the reset 6 down, on the list's first check box.
    function activationButtonsRow(src, pad) {
        var box = h("div", "check-list");
        box.setAttribute("role", "group");
        box.setAttribute("aria-label", SW.Pad_GyroActivation_Buttons);
        box.title = SW.Pad_GyroActivation_Buttons_Tooltip;
        var items = el("div", "check-list-items", null, box);
        listRows(src, pad, "GyroActivationButtons", items, function (rows, item) {
            items.appendChild(checkBox(rows, item, "IsOn", text(item.DisplayName)));
        });
        // The keys a ListBox takes from its check boxes (OnKeyDown, wpf
        // ListBox.cs). Its items take no focus, so Home and End scroll the
        // list to its ends and the focus stays on its check box
        // (NavigateToStartInternal, ItemsControl.cs). Page Up and Page Down
        // look for an item to give the focus to, find none that takes it,
        // and only bring the check box with the focus into view
        // (NavigateByPage and FocusItem). Only an item's own letters are
        // searched for, so the letters do nothing (OnTextInput).
        box.addEventListener("keydown", function (e) {
            if (e.altKey || e.metaKey) return;
            if (e.key === "Home") box.scrollTop = 0;
            else if (e.key === "End") box.scrollTop = box.scrollHeight;
            else if (e.key === "PageUp" || e.key === "PageDown") {
                e.target.closest(".ui-check").scrollIntoView({ block: "nearest", inline: "nearest" });
            } else return;
            e.preventDefault();
        });
        var row = settingRow().add(
            rowLabel("dz-label", SW.Pad_GyroActivation_Buttons, SW.Pad_GyroActivation_Buttons_Tooltip),
            fillsSlot(box, 260),
            resetButton(src, pad, "ResetGyroActivationButtonsCommand", SW.Pad_ResetGyroActivationButtons));
        row.classList.add("top-row");
        return showWhile(src, pad, "GyroActivationUsesButtons", row);
    }

    // Engage (9078-9325): the gates that limit when the gyro is on.
    function engageFold(src, pad) {
        var fold = glyphCard(src, "E7E8", {
            key: "Pad.Motion.Engage", header: SW.Pad_Gyro_Engage_Header, hint: SW.Pad_GyroEngage_FoldHint,
            description: SW.Pad_Gyro_Engage_Subtitle,
            action: resetAllButton(src, pad, "ResetGyroEngageCardCommand", SW.Pad_Gyro_ResetEngage_All_Tooltip)
        });
        var col = fold.body;
        col.appendChild(sliderRow(src, pad, pad, {
            label: SW.Settings_GyroEasyAimThreshold, labelTip: SW.Settings_GyroEasyAimThreshold_Tooltip,
            sliderTip: SW.Settings_GyroEasyAimThreshold_Tooltip, prop: "GyroEasyAimStickThreshold", min: 0, max: 100, tick: 1, small: 1, large: 10,
            format: f0, unit: "%", command: "ResetGyroEasyAimStickThresholdCommand", resetTip: SW.Pad_ResetGyroEasyAimThreshold
        }));
        col.appendChild(pickerRow(src, pad, SW.Settings_GyroEngageStickSide, SW.Settings_GyroEngageStickSide_Tooltip,
            comboBox(src, pad, "GyroEngageStickSide", [
                { text: SW.Settings_GyroEngageStickSide_Right, value: "Right" },
                { text: SW.Settings_GyroEngageStickSide_Left, value: "Left" },
                { text: SW.Settings_GyroEngageStickSide_Either, value: "Either" }
            ], { fills: true, minWidth: 120, maxWidth: 260, tip: SW.Settings_GyroEngageStickSide_Tooltip }),
            "ResetGyroEngageStickSideCommand", SW.Pad_ResetGyroEngageStickSide));
        col.appendChild(pickerRow(src, pad, SW.Settings_GyroEngageStickDirection, SW.Settings_GyroEngageStickDirection_Tooltip,
            comboBox(src, pad, "GyroEngageStickDirection", ["Full", "X", "Y", "XNeg", "XPos", "YNeg", "YPos"].map(function (t) {
                return { text: SW["Settings_GyroEngageStickDirection_" + t], value: t };
            }), { fills: true, minWidth: 120, maxWidth: 260, tip: SW.Settings_GyroEngageStickDirection_Tooltip }),
            "ResetGyroEngageStickDirectionCommand", SW.Pad_ResetGyroEngageStickDirection));
        col.appendChild(engageButtonRows(src, pad));
        col.appendChild(pickerRow(src, pad, SW.Settings_GyroAimEngageMode, SW.Settings_GyroAimEngageMode_Tooltip,
            comboBox(src, pad, "GyroAimEngageMode", ["Hold", "Toggle", "ReleaseToEngage"].map(function (t) {
                return { text: SW["Settings_GyroAimEngageMode_" + t], value: t };
            }), { fills: true, minWidth: 120, maxWidth: 260, tip: SW.Settings_GyroAimEngageMode_Tooltip }),
            "ResetGyroAimEngageModeCommand", SW.Pad_ResetGyroAimEngageMode));
        // The Layer picker only chooses which layer the rows under it show,
        // so it has no reset (9214-9229).
        col.appendChild(showWhile(src, pad, "HasShiftLayers", pickerRow(src, pad, SW.Pad_GyroActivation_Layer, SW.Pad_GyroActivation_Layer_Tooltip,
            listCombo(src, pad, "GyroActivationLayer", "SwitchLayerChoices", {
                value: "LayerMask", words: "LayerName", fills: true, minWidth: 120, maxWidth: 260,
                name: SW.Pad_GyroActivation_Layer, tip: SW.Pad_GyroActivation_Layer_Tooltip
            }))));
        col.appendChild(pickerRow(src, pad, SW.Pad_GyroActivation, SW.Pad_GyroActivation_Tooltip,
            listCombo(src, pad, "GyroActivationMode", "GyroActivationModeChoices",
                labeled({ minWidth: 120, maxWidth: 260, name: SW.Pad_GyroActivation, tip: SW.Pad_GyroActivation_Tooltip })),
            "ResetGyroActivationLayerCommand", SW.Pad_ResetGyroActivation));
        col.appendChild(activationButtonsRow(src, pad));
        col.appendChild(showWhile(src, pad, "GyroActivationUsesButtons", pickerRow(src, pad, SW.Pad_GyroActivation_Needs,
            SW.Pad_GyroActivation_Needs_Tooltip,
            listCombo(src, pad, "GyroActivationNeeds", "GyroActivationNeedsChoices",
                labeled({ minWidth: 120, maxWidth: 260, name: SW.Pad_GyroActivation_Needs, tip: SW.Pad_GyroActivation_Needs_Tooltip })),
            "ResetGyroActivationNeedsCommand", SW.Pad_ResetGyroActivationNeeds)));
        col.appendChild(switchRow(src, pad, {
            label: SW.Pad_GyroRecenterOnEngage, labelTip: SW.Pad_GyroRecenterOnEngage_Tooltip,
            tip: SW.Pad_GyroRecenterOnEngage_Tooltip, prop: "GyroRecenterOnEngage",
            command: "ResetGyroRecenterOnEngageCommand", resetTip: SW.Pad_ResetGyroRecenterOnEngage
        }));
        return fold;
    }

    // Response Shaping (9328-9423).
    function responseFold(src, pad) {
        var fold = glyphCard(src, "EAFC", {
            key: "Pad.Motion.Response", header: SW.Pad_Gyro_Response_Header, hint: SW.Pad_GyroResponse_FoldHint,
            action: resetAllButton(src, pad, "ResetGyroResponseCardCommand", SW.Pad_Gyro_ResetResponse_All_Tooltip)
        });
        var col = fold.body;
        [
            ["Settings_GyroDeadZone", "GyroDeadZoneDegPerSec", "ResetGyroDeadZoneCommand", "Pad_ResetGyroDeadZone"],
            ["Settings_GyroTightening", "GyroTighteningThresholdDegPerSec", "ResetGyroTighteningCommand", "Pad_ResetGyroTightening"],
            ["Settings_GyroSmoothingThreshold", "GyroSmoothingThresholdDegPerSec", "ResetGyroSmoothingThresholdCommand",
                "Pad_ResetGyroSmoothingThreshold"]
        ].forEach(function (r) {
            col.appendChild(sliderRow(src, pad, pad, {
                label: SW[r[0]], labelTip: SW[r[0] + "_Tooltip"], sliderTip: SW[r[0] + "_Tooltip"], prop: r[1], min: 0, max: 30,
                small: 0.5, large: 5, format: f1, unit: PER_SECOND, command: r[2], resetTip: SW[r[3]]
            }));
        });
        col.appendChild(sliderRow(src, pad, pad, {
            label: SW.Settings_GyroSmoothingWindow, labelTip: SW.Settings_GyroSmoothingWindow_Tooltip,
            sliderTip: SW.Settings_GyroSmoothingWindow_Tooltip, prop: "GyroSmoothingWindowMs", min: 10, max: 200, tick: 1, small: 5, large: 20,
            format: f0, unit: SW.Common_Ms, command: "ResetGyroSmoothingWindowCommand", resetTip: SW.Pad_ResetGyroSmoothingWindow
        }));
        col.appendChild(sliderRow(src, pad, pad, {
            label: SW.Settings_GyroAcceleration, labelTip: SW.Settings_GyroAcceleration_Tooltip,
            sliderTip: SW.Settings_GyroAcceleration_Tooltip, prop: "GyroAcceleration", min: 0, max: 5, tick: 0.05, small: 0.05, large: 0.5,
            format: f2, command: "ResetGyroAccelerationCommand", resetTip: SW.Pad_ResetGyroAcceleration
        }));
        col.appendChild(pickerRow(src, pad, SW.Settings_GyroOutputCurve, SW.Settings_GyroOutputCurve_Tooltip,
            listCombo(src, pad, "GyroOutputCurve", "GyroOutputCurveOptions",
                labeled({ minWidth: 120, maxWidth: 200, tip: SW.Settings_GyroOutputCurve_Tooltip })),
            "ResetGyroOutputCurveCommand", SW.Pad_ResetGyroOutputCurve));
        return fold;
    }

    // Reference Frame (9432-9449).
    function spaceFold(src, pad) {
        var fold = glyphCard(src, "E809", {
            key: "Pad.Motion.Space", header: SW.Pad_Gyro_Space_Header, hint: SW.Pad_GyroSpace_FoldHint,
            description: SW.Settings_GyroSpace_Tooltip
        });
        fold.body.appendChild(pickerRow(src, pad, SW.Settings_GyroSpace, SW.Settings_GyroSpace_Tooltip,
            listCombo(src, pad, "GyroSpace", "GyroSpaceOptions",
                labeled({ minWidth: 120, maxWidth: 200, tip: SW.Settings_GyroSpace_Tooltip })),
            "ResetGyroSpaceCommand", SW.Pad_ResetGyroSpace));
        return fold;
    }

    // Motion Steering (9456-9500): its line ends with its two deadzones.
    function steeringFold(src, pad) {
        var fold = foldCard(src, {
            key: "Pad.Motion.Steering", header: SW.Pad_MotionSteer_Header, hint: SW.Pad_MotionSteering_FoldHint,
            description: SW.Pad_MotionSteer_Subtitle, d: STEERING_WHEEL, stroked: true,
            action: resetAllButton(src, pad, "ResetMotionSteerAllCommand", SW.Pad_MotionSteer_Reset_All)
        });
        var col = fold.body;
        col.appendChild(sliderRow(src, pad, pad, {
            label: SW.Pad_Steering_MotionInnerDz, prop: "MotionSteerInnerDz", min: 0, max: 179, unit: DEGREE, format: K.upTo2,
            command: "ResetMotionSteerInnerCommand", resetTip: SW.Pad_Steering_Reset_MotionInnerDz
        }));
        col.appendChild(sliderRow(src, pad, pad, {
            label: SW.Pad_Steering_MotionOuterDz, prop: "MotionSteerOuterDz", min: 0, max: 179, unit: DEGREE, format: K.upTo2,
            command: "ResetMotionSteerOuterCommand", resetTip: SW.Pad_Steering_Reset_MotionOuterDz
        }));
        col.appendChild(pickerRow(src, pad, SW.Pad_Steering_Orientation, null,
            comboBox(src, pad, "MotionSteerOrientIndex", [
                { text: SW.Pad_Steering_Orient_Forward }, { text: SW.Pad_Steering_Orient_Left },
                { text: SW.Pad_Steering_Orient_Right }, { text: SW.Pad_Steering_Orient_Backward }
            ], { byIndex: true, fills: true, minWidth: 120, maxWidth: 200 }),
            "ResetMotionSteerOrientCommand", SW.Pad_Steering_Reset_Orientation));
        function summary() { fold.setSummary(formatText([pad.MotionSteerInnerDz, pad.MotionSteerOuterDz], SW.Pad_DegreeRange_Format)); }
        summary();
        src.watch(pad, ["MotionSteerInnerDz", "MotionSteerOuterDz"], summary);
        return fold;
    }

    // Gyro Tilt (9508-9543): its line ends with its range.
    function tiltFold(src, pad) {
        var fold = glyphCard(src, "E8B4", {
            key: "Pad.Motion.Tilt", header: SW.Pad_GyroTilt_Header, hint: SW.Pad_GyroTilt_FoldHint,
            description: SW.Pad_GyroTilt_Subtitle,
            action: resetAllButton(src, pad, "ResetGyroTiltAllCommand", SW.Pad_GyroTilt_Reset_All)
        });
        var col = fold.body;
        col.appendChild(sliderRow(src, pad, pad, {
            label: SW.Pad_GyroTilt_Range, labelTip: SW.Pad_GyroTilt_Range_Tooltip, sliderTip: SW.Pad_GyroTilt_Range_Tooltip,
            prop: "GyroTiltRangeDeg", min: 1, max: 90, unit: DEGREE, format: K.upTo2, command: "ResetGyroTiltRangeCommand", resetTip: SW.Pad_GyroTilt_Reset_Range
        }));
        col.appendChild(sliderRow(src, pad, pad, {
            label: SW.Pad_GyroTilt_Deadzone, labelTip: SW.Pad_GyroTilt_Deadzone_Tooltip, sliderTip: SW.Pad_GyroTilt_Deadzone_Tooltip,
            prop: "GyroTiltInnerDz", min: 0, max: 89, unit: DEGREE, format: K.upTo2, command: "ResetGyroTiltInnerCommand",
            resetTip: SW.Pad_GyroTilt_Reset_Deadzone
        }));
        function summary() { fold.setSummary(typeof pad.GyroTiltRangeDeg === "number" ? f0(pad.GyroTiltRangeDeg) + DEGREE : ""); }
        summary();
        src.watch(pad, "GyroTiltRangeDeg", summary);
        return fold;
    }

    // Pitch and Roll Simulation (9552-9586), on a device whose gyroscope
    // lacks axes its accelerometer can give.
    function simulationFold(src, pad) {
        var fold = glyphCard(src, "E7AD", {
            key: "Pad.Motion.Simulation", header: SW.Pad_Gyro_Simulation_Header, hint: SW.Pad_GyroSimulation_FoldHint,
            description: SW.Pad_Gyro_Simulation_Description,
            sw: lineSwitch([
                switchCheck(src, pad, "GyroSimulation", SW.Settings_GyroSimulation, SW.Settings_GyroSimulation_Tooltip),
                resetButton(src, pad, "ResetGyroSimulationCommand", SW.Pad_ResetGyroSimulation)
            ]),
            action: resetAllButton(src, pad, "ResetGyroSimulationCardCommand", SW.Pad_Gyro_ResetSimulation_All_Tooltip)
        });
        onWhile(src, fold, pad, "GyroSimulation");
        fold.body.appendChild(sliderRow(src, pad, pad, {
            label: SW.Settings_GyroSimulationSmoothing, labelTip: SW.Settings_GyroSimulationSmoothing_Tooltip,
            sliderTip: SW.Settings_GyroSimulationSmoothing_Tooltip, prop: "GyroSimulationSmoothingMs", min: 20, max: 250, tick: 1, small: 5, large: 20,
            format: f0, unit: SW.Common_Ms, command: "ResetGyroSimulationSmoothingCommand", resetTip: SW.Pad_ResetGyroSimulationSmoothing
        }));
        return fold;
    }

    // Compass Yaw (9591-9621), on a Switch 2 controller with a
    // magnetometer: its switch, the calibration's button, Stop while it
    // runs, and beside it how the last one ended (9659-9675).
    function compassFold(src, pad) {
        var fold = glyphCard(src, "E774", {
            key: "Pad.Motion.Compass", header: SW.Pad_Gyro_Compass_Header, hint: SW.Pad_Compass_FoldHint,
            description: SW.Pad_Gyro_Compass_Description,
            sw: lineSwitch([
                switchCheck(src, pad, "GyroCompassYaw", SW.Settings_GyroCompassYaw, SW.Settings_GyroCompassYaw_Tooltip),
                settingReset(src, pad, "ResetGyroCompassYawCommand", SW.Settings_GyroCompassYaw)
            ])
        });
        onWhile(src, fold, pad, "GyroCompassYaw");
        var line = el("div", "mag-line", null, fold.body);
        var b = plainButton(src, "mag-calibrate", "", pad, "MagCalibrateCommand");
        line.appendChild(b);
        function draw() { b.textContent = pad.MagCalibrating === true ? SW.Pad_Gyro_MagCalibrate_Stop : SW.Pad_Gyro_MagCalibrate; }
        draw();
        src.watch(pad, "MagCalibrating", draw);
        var ended = el("span", "mag-ended", null, line);
        function result() { ended.textContent = text(pad.MagCalibrationLabel); }
        result();
        src.watch(pad, "MagCalibrationLabel", result);
        return fold;
    }

    // The group: the Gyro card (8789-9624). On a device with an
    // accelerometer and no gyroscope the rate rows and lines do not show,
    // and the horizon does (PadPage.xaml.cs 1423-1435). Simulation shows
    // on a device whose gyroscope lacks axes (1421-1422), Compass Yaw on
    // one with a magnetometer (1416-1417).
    function gyroGroup(src, pad, fact) {
        var rate = fact("hasGyroRate");
        var group = bareGroup(SW.Pad_Gyro_Header, "TabGyro");
        var card = group.appendChild(cardBorder());
        card.appendChild(cardHead(src, pad, "E7AD", SW.Pad_Gyro_Header, SW.Pad_Gyro_Subtitle, "ResetGyroCardCommand",
            format(SW.Pad_ResetSection_Format, [SW.Pad_Gyro_Header])));
        var settings = stack();
        if (rate) {
            settings.appendChild(passthroughRows(src, pad));
            settings.appendChild(calibrationRows(src, pad));
            settings.appendChild(sensitivityRows(src, pad));
        }
        card.appendChild(partBody(src, settings, gyroLive(src, pad, rate), BODY));
        if (rate) card.appendChild(gyroMore(src, pad));
        var tray = card.appendChild(foldTray());
        tray.appendChild(gripFold(src, pad));
        if (rate) {
            tray.appendChild(engageFold(src, pad));
            tray.appendChild(responseFold(src, pad));
            tray.appendChild(spaceFold(src, pad));
        }
        tray.appendChild(steeringFold(src, pad));
        tray.appendChild(tiltFold(src, pad));
        if (fact("simulatesGyro")) tray.appendChild(simulationFold(src, pad));
        if (fact("hasS2Mag")) tray.appendChild(compassFold(src, pad));
        return group;
    }

    // The Touchpad group (9635-10528)

    // The touchpad picked, on a device with more than one (9656-9676): the
    // label and the pads, 0-based in the box and 1-based on the screen
    // (OneBasedIndexConverter.cs 16-17). The items are numbers
    // (PadViewModel.Touchpad.cs 77-80) under a template with no TextPath,
    // so TextSearch reads each one's ToString, 0-based (wpf TextSearch.cs
    // 563-600).
    function touchpadPick(src, pad) {
        var line = h("div", "touchpad-pick");
        line.appendChild(rowLabel("touchpad-pick-label", SW.Pad_Touchpad_SelectedTouchpad, SW.Pad_Touchpad_SelectedTouchpad_Tooltip));
        line.appendChild(listCombo(src, pad, "SelectedTouchpadIndex", "TouchpadIndexOptions", {
            width: 120, tip: SW.Pad_Touchpad_SelectedTouchpad_Tooltip,
            words: function (i) { return String(typeof i === "number" && i % 1 === 0 ? i + 1 : 0); },
            search: function (i) { return String(i); }
        }));
        return showWhile(src, pad, "HasMultipleTouchpads", line);
    }

    // The touchpad's mouse rows (9655-9718).
    function touchpadSettings(src, pad) {
        var col = stack();
        col.appendChild(touchpadPick(src, pad));
        el("div", "stat-label touchpad-mouse-label", SW.Pad_Touchpad_Mouse_Header, col).title = SW.Pad_Touchpad_Mouse_Subtitle;
        ["X", "Y"].forEach(function (a) {
            col.appendChild(sliderRow(src, pad, pad, {
                label: SW["Pad_Touchpad_MouseSensitivity" + a], sliderTip: SW["Pad_Touchpad_MouseSensitivity" + a + "_Tooltip"],
                boxTip: SW["Pad_Touchpad_MouseSensitivity" + a + "_Tooltip"], prop: "TouchpadMouseSensitivity" + a,
                min: 0.05, max: 10, tick: 0.05, format: F2, unit: TIMES, command: "ResetTouchpadMouseSensitivity" + a + "Command",
                resetTip: SW["Pad_ResetTouchpadMouseSensitivity" + a]
            }));
        });
        col.appendChild(switchRow(src, pad, {
            label: SW.Pad_Touchpad_MouseJitterReduction, tip: SW.Pad_Touchpad_MouseJitterReduction_Tooltip,
            prop: "TouchpadMouseJitterReduction", command: "ResetTouchpadMouseJitterReductionCommand",
            resetTip: SW.Pad_ResetTouchpadMouseJitterReduction
        }));
        return col;
    }

    // The Touchpad card's live view (9719-9742): the pad, and beside it,
    // 18 after, the first finger's place, each axis's letter 16 wide.
    function touchpadLive(src, pad) {
        var well = liveWell();
        var grid = el("div", "touch-live", null, well);
        grid.appendChild(touchSurface(src, pad));
        var side = el("div", "touch-readings", null, grid);
        [["X", "DeviceTouchX0"], ["Y", "DeviceTouchY0"]].forEach(function (a) {
            var line = el("div", "touch-reading", null, side);
            el("span", "touch-axis", a[0], line);
            line.appendChild(liveNumber(src, pad, a[1], f2, "edit-lead"));
        });
        return well;
    }

    // More (9746-9900): the inverts, momentum and the pointer's response.
    // Trackpad Threshold and Pad Width show for the trackpad response and
    // Acceleration for the simple one. The momentum rows rest while
    // Momentum is off.
    function touchpadMore(src, pad) {
        var more = moreRow("Pad.Touch.Mouse.More", SW.Common_More, SW.Pad_More_TouchpadMouse, false);
        var col = more.body;
        ["X", "Y"].forEach(function (a) {
            col.appendChild(switchRow(src, pad, {
                label: SW["Pad_Touchpad_MouseInvert" + a], tip: SW["Pad_Touchpad_MouseInvert" + a + "_Tooltip"],
                prop: "TouchpadMouseInvert" + a, command: "ResetTouchpadMouseInvert" + a + "Command",
                resetTip: SW["Pad_ResetTouchpadMouseInvert" + a]
            }));
        });
        col.appendChild(switchRow(src, pad, {
            label: SW.Pad_Touchpad_MouseMomentum, tip: SW.Pad_Touchpad_MouseMomentum_Tooltip, prop: "TouchpadMouseMomentum",
            command: "ResetTouchpadMouseMomentumCommand", resetTip: SW.Pad_ResetTouchpadMouseMomentum
        }));
        col.appendChild(pickerRow(src, pad, SW.Pad_Touchpad_PointerResponse, SW.Pad_Touchpad_PointerResponse_Tooltip,
            comboBox(src, pad, "TouchpadPointerResponse", [
                { text: SW.Pad_Touchpad_PointerResponse_Simple, value: "Simple" },
                { text: SW.Pad_Touchpad_PointerResponse_Trackpad, value: "Trackpad" }
            ], { minWidth: 150, tip: SW.Pad_Touchpad_PointerResponse_Tooltip }),
            "ResetTouchpadPointerResponseCommand", SW.Pad_ResetTouchpadPointerResponse));
        col.appendChild(showWhile(src, pad, "TouchpadPointerResponseIsTrackpad", sliderRow(src, pad, pad, {
            label: SW.Pad_Touchpad_TrackpadThreshold, labelTip: SW.Pad_Touchpad_TrackpadThreshold_Tooltip,
            sliderTip: SW.Pad_Touchpad_TrackpadThreshold_Tooltip, boxTip: SW.Pad_Touchpad_TrackpadThreshold_Tooltip,
            prop: "TouchpadTrackpadThreshold", min: 20, max: 600, tick: 10, format: F0,
            command: "ResetTouchpadTrackpadThresholdCommand", resetTip: SW.Pad_ResetTouchpadTrackpadThreshold
        })));
        col.appendChild(showWhile(src, pad, "TouchpadPointerResponseIsTrackpad", sliderRow(src, pad, pad, {
            label: SW.Pad_Touchpad_TrackpadPadWidth, labelTip: SW.Pad_Touchpad_TrackpadPadWidth_Tooltip,
            sliderTip: SW.Pad_Touchpad_TrackpadPadWidth_Tooltip, boxTip: SW.Pad_Touchpad_TrackpadPadWidth_Tooltip,
            prop: "TouchpadTrackpadPadWidthMm", min: 20, max: 150, tick: 1, format: F0,
            command: "ResetTouchpadTrackpadPadWidthCommand", resetTip: SW.Pad_ResetTouchpadTrackpadPadWidth
        })));
        col.appendChild(showWhile(src, pad, "TouchpadPointerResponseIsSimple", sliderRow(src, pad, pad, {
            label: SW.Pad_Touchpad_MouseAcceleration, labelTip: SW.Pad_Touchpad_MouseAcceleration_Tooltip,
            sliderTip: SW.Pad_Touchpad_MouseAcceleration_Tooltip, boxTip: SW.Pad_Touchpad_MouseAcceleration_Tooltip,
            prop: "TouchpadMouseAcceleration", min: 0, max: 5, tick: 0.1, format: F2,
            command: "ResetTouchpadMouseAccelerationCommand", resetTip: SW.Pad_ResetTouchpadMouseAcceleration
        })));
        function momentum(row) {
            var scope = enableScope(src, pad, "TouchpadMouseMomentum", function () { return pad.TouchpadMouseMomentum === true; });
            scope.appendChild(row);
            col.appendChild(scope);
        }
        momentum(sliderRow(src, pad, pad, {
            label: SW.Pad_Touchpad_MouseMomentumDecay, sliderTip: SW.Pad_Touchpad_MouseMomentumDecay_Tooltip,
            boxTip: SW.Pad_Touchpad_MouseMomentumDecay_Tooltip, prop: "TouchpadMouseMomentumDecay", min: 0.8, max: 1, tick: 0.01,
            format: F2, command: "ResetTouchpadMouseMomentumDecayCommand", resetTip: SW.Pad_ResetTouchpadMouseMomentumDecay
        }));
        momentum(sliderRow(src, pad, pad, {
            label: SW.Pad_Touchpad_MomentumFlingGain, labelTip: SW.Pad_Touchpad_MomentumFlingGain_Tooltip,
            sliderTip: SW.Pad_Touchpad_MomentumFlingGain_Tooltip, prop: "TouchpadMomentumFlingGain", min: 0.1, max: 5, tick: 0.1,
            format: F2, command: "ResetTouchpadMomentumFlingGainCommand", resetTip: SW.Pad_ResetTouchpadMomentumFlingGain
        }));
        momentum(sliderRow(src, pad, pad, {
            label: SW.Pad_Touchpad_MomentumMinLift, labelTip: SW.Pad_Touchpad_MomentumMinLift_Tooltip,
            sliderTip: SW.Pad_Touchpad_MomentumMinLift_Tooltip, prop: "TouchpadMomentumMinLift", min: 0, max: 2, tick: 0.01,
            format: F2, command: "ResetTouchpadMomentumMinLiftCommand", resetTip: SW.Pad_ResetTouchpadMomentumMinLift
        }));
        momentum(sliderRow(src, pad, pad, {
            label: SW.Pad_Touchpad_MomentumMaxSpeed, labelTip: SW.Pad_Touchpad_MomentumMaxSpeed_Tooltip,
            sliderTip: SW.Pad_Touchpad_MomentumMaxSpeed_Tooltip, prop: "TouchpadMomentumMaxSpeed", min: 0, max: 30, tick: 1,
            format: F1, command: "ResetTouchpadMomentumMaxSpeedCommand", resetTip: SW.Pad_ResetTouchpadMomentumMaxSpeed
        }));
        momentum(switchRow(src, pad, {
            label: SW.Pad_Touchpad_MomentumStacking, tip: SW.Pad_Touchpad_MomentumStacking_Tooltip, prop: "TouchpadMomentumStacking",
            command: "ResetTouchpadMomentumStackingCommand", resetTip: SW.Pad_ResetTouchpadMomentumStacking
        }));
        return more;
    }

    // Stick / D-Pad Output (9903-9988): its rows rest while the output is
    // off, and D-Pad Activation also while D-Pad Mode is Off. Its fractions
    // show as percents (FractionToPercentConverter).
    function stickFold(src, pad) {
        var fold = foldCard(src, {
            key: "Pad.Touch.Stick", header: SW.Pad_Touchpad_Stick_Header, hint: SW.Pad_TouchpadStick_FoldHint,
            description: SW.Pad_Touchpad_Stick_Subtitle, symbol: "Joystick20", size: 11.95,
            sw: lineSwitch([
                switchCheck(src, pad, "TouchpadEnableJoystickOutput", SW.Pad_Touchpad_StickEnabled, SW.Pad_Touchpad_StickEnabled_Tooltip),
                resetButton(src, pad, "ResetTouchpadEnableJoystickOutputCommand", SW.Pad_ResetTouchpadStickEnabled)
            ]),
            action: resetAllButton(src, pad, "ResetTouchpadJoystickCardCommand", SW.Pad_ResetTouchpadStick)
        });
        onWhile(src, fold, pad, "TouchpadEnableJoystickOutput");
        var scope = enableScope(src, pad, "TouchpadEnableJoystickOutput", function () { return pad.TouchpadEnableJoystickOutput === true; });
        fold.body.appendChild(scope);
        scope.appendChild(sliderRow(src, pad, pad, {
            label: SW.Pad_Touchpad_StickMaxRadius, prop: "TouchpadJoystickMaxRadius", min: 5, max: 50, percent: true, unit: "%",
            command: "ResetTouchpadJoystickMaxRadiusCommand", resetTip: SW.Pad_ResetTouchpadStickMaxRadius
        }));
        scope.appendChild(sliderRow(src, pad, pad, {
            label: SW.Pad_Touchpad_StickInnerDeadzone, prop: "TouchpadJoystickInnerDeadzone", min: 0, max: 10, percent: true, unit: "%",
            command: "ResetTouchpadJoystickInnerDeadzoneCommand", resetTip: SW.Pad_ResetTouchpadStickInnerDeadzone
        }));
        scope.appendChild(pickerRow(src, pad, SW.Pad_Touchpad_StickDPadMode_Label, null,
            comboBox(src, pad, "TouchpadJoystickDPadMode", [
                { text: SW.Pad_Touchpad_StickDPadMode_Off, value: "Off" },
                { text: SW.Pad_Touchpad_StickDPadMode_FourWay, value: "FourWay" },
                { text: SW.Pad_Touchpad_StickDPadMode_EightWay, value: "EightWay" }
            ], { fills: true, minWidth: 120, maxWidth: 120, tip: SW.Pad_Touchpad_StickDPadMode_Tooltip }),
            "ResetTouchpadJoystickDPadModeCommand", SW.Pad_ResetTouchpadStickDPadMode));
        var dpad = enableScope(src, pad, "TouchpadJoystickDPadMode", function () { return pad.TouchpadJoystickDPadMode !== "Off"; });
        dpad.appendChild(sliderRow(src, pad, pad, {
            label: SW.Pad_Touchpad_StickDPadActivationThreshold, sub: true, prop: "TouchpadJoystickDPadActivationThreshold",
            min: 5, max: 50, percent: true, unit: "%", command: "ResetTouchpadJoystickDPadActivationThresholdCommand",
            resetTip: SW.Pad_ResetTouchpadStickDPadActivationThreshold
        }));
        scope.appendChild(dpad);
        return fold;
    }

    // Left out: the Absolute Pointer fold (9999-10059), which sets the
    // part of the PC's screen the pad places the pointer in.

    // Synthetic Pressure (10072-10111): its two settings are the picked
    // device's own (DeviceSlotConfig.cs 274-296), reached through
    // DeviceConfig, and its resets are the entry's.
    function pressureFold(src, pad) {
        var cfg = pad.DeviceConfig && typeof pad.DeviceConfig === "object" ? pad.DeviceConfig : null;
        var fold = glyphCard(src, "EDA4", {
            key: "Pad.Touch.Pressure", header: SW.Pad_Touchpad_SyntheticPressure_Header, hint: SW.Pad_SyntheticPressure_FoldHint,
            description: SW.Pad_Touchpad_SyntheticPressure_Subtitle,
            sw: lineSwitch([
                switchCheck(src, cfg || {}, "TouchpadSyntheticPressure", SW.Pad_Touchpad_SyntheticPressureEnabled,
                    SW.Pad_Touchpad_SyntheticPressureEnabled_Tooltip),
                resetButton(src, pad, "ResetTouchpadSyntheticPressureEnabledCommand", SW.Pad_ResetTouchpadSyntheticPressureEnabled)
            ]),
            action: resetAllButton(src, pad, "ResetTouchpadSyntheticPressureCardCommand", SW.Pad_ResetTouchpadSyntheticPressure)
        });
        onWhile(src, fold, cfg, "TouchpadSyntheticPressure");
        var scope = enableScope(src, cfg, "TouchpadSyntheticPressure", function () { return !!cfg && cfg.TouchpadSyntheticPressure === true; });
        fold.body.appendChild(scope);
        scope.appendChild(sliderRow(src, pad, cfg || {}, {
            label: SW.Pad_Touchpad_SyntheticTouchLevel, sliderTip: SW.Pad_Touchpad_SyntheticTouchLevel_Tooltip,
            boxTip: SW.Pad_Touchpad_SyntheticTouchLevel_Tooltip, prop: "TouchpadSyntheticTouchPercent", min: 0, max: 100, int: true,
            unit: "%", command: "ResetTouchpadSyntheticTouchPercentCommand", resetTip: SW.Pad_ResetTouchpadSyntheticTouchLevel
        }));
        return fold;
    }

    // Swipe Haptics and Click Haptics (10123-10199), on a device whose
    // touchpad has haptics PadForge drives: the switch, and the intensity,
    // which rests while it is off. o: { key, name (the strings' and
    // members' middle), glyph }.
    function hapticsFold(src, pad, o) {
        var n = o.name, on = "Touchpad" + n + "Enabled";
        var fold = glyphCard(src, o.glyph, {
            key: o.key, header: SW["Pad_Touchpad_" + n + "_Header"], hint: SW["Pad_" + n + "_FoldHint"],
            description: SW["Pad_Touchpad_" + n + "_Subtitle"],
            sw: lineSwitch([
                switchCheck(src, pad, on, SW["Pad_Touchpad_" + n + "Enabled"], SW["Pad_Touchpad_" + n + "Enabled_Tooltip"]),
                resetButton(src, pad, "ResetTouchpad" + n + "EnabledCommand", SW["Pad_ResetTouchpad" + n + "Enabled"])
            ]),
            action: resetAllButton(src, pad, "ResetTouchpad" + n + "CardCommand", SW["Pad_ResetTouchpad" + n])
        });
        onWhile(src, fold, pad, on);
        var scope = enableScope(src, pad, on, function () { return pad[on] === true; });
        fold.body.appendChild(scope);
        var tip = SW["Pad_Touchpad_" + n + "Intensity_Tooltip"];
        scope.appendChild(sliderRow(src, pad, pad, {
            label: SW["Pad_Touchpad_" + n + "Intensity"], sliderTip: tip, boxTip: tip, prop: "Touchpad" + n + "Intensity",
            min: 5, max: 100, percent: true, unit: "%", command: "ResetTouchpad" + n + "IntensityCommand",
            resetTip: SW["Pad_ResetTouchpad" + n + "Intensity"]
        }));
        return showWhile(src, pad, "SelectedDeviceHasTouchpadPulse", fold);
    }

    // Gesture Detection (10202-10250): the gestures' switch, which catalog
    // they come from and the cooldown, which rest while it is off.
    function detectionFold(src, pad) {
        var fold = glyphCard(src, "F271", {
            key: "Pad.Touch.Gestures", header: SW.Pad_Touchpad_Detection_Header, hint: SW.Pad_GestureDetection_FoldHint,
            sw: lineSwitch([
                switchCheck(src, pad, "TouchpadGesturesEnabled", SW.Pad_Touchpad_GesturesEnabled, SW.Pad_Touchpad_GesturesEnabled_Tooltip),
                resetButton(src, pad, "ResetTouchpadGesturesEnabledCommand", SW.Pad_ResetTouchpadGesturesEnabled)
            ]),
            action: resetAllButton(src, pad, "ResetTouchpadDetectionCardCommand", SW.Pad_ResetTouchpadDetection)
        });
        onWhile(src, fold, pad, "TouchpadGesturesEnabled");
        var scope = enableScope(src, pad, "TouchpadGesturesEnabled", function () { return pad.TouchpadGesturesEnabled === true; });
        fold.body.appendChild(scope);
        scope.appendChild(pickerRow(src, pad, SW.Pad_Touchpad_Mode_Label, null,
            comboBox(src, pad, "TouchpadGestureMode", [
                { text: SW.Pad_Touchpad_Mode_InBoxOnly, value: "InBoxOnly" },
                { text: SW.Pad_Touchpad_Mode_CustomOnly, value: "CustomOnly" },
                { text: SW.Pad_Touchpad_Mode_Both, value: "Both" }
            ], { fills: true, minWidth: 120, maxWidth: 180, tip: SW.Pad_Touchpad_Mode_Tooltip }),
            "ResetTouchpadGestureModeCommand", SW.Pad_ResetTouchpadGestureMode));
        scope.appendChild(boxRow(src, pad, {
            label: SW.Pad_Touchpad_CooldownMs_Label, boxTip: SW.Pad_Touchpad_CooldownMs_Tooltip, prop: "TouchpadCooldownMs", int: true,
            unit: SW.Common_Ms, command: "ResetTouchpadCooldownMsCommand", resetTip: SW.Pad_ResetTouchpadCooldownMs
        }));
        return fold;
    }

    // Why a gated catalog rests (10264-10270, 10486-10488): shown while it
    // does.
    function gatedHint(src, pad, prop) {
        return showWhile(src, pad, prop, description(SW.Pad_Touchpad_SectionGated_Hint), true);
    }

    // In-box gestures (10253-10478): the catalog's kinds and their limits,
    // which rest, with the line's Reset All, while the catalog is off.
    function inBoxFold(src, pad) {
        var reset = resetAllButton(src, pad, "ResetTouchpadInBoxCardCommand", SW.Pad_ResetTouchpadInBox);
        var fold = glyphCard(src, "ED5F", {
            key: "Pad.Touch.InBox", header: SW.Pad_Touchpad_InBox_Header, hint: SW.Pad_InBoxGestures_FoldHint,
            action: reset
        });
        function rest() { reset.setEnabled(pad.TouchpadInBoxSectionEnabled === true); }
        rest();
        src.watch(pad, "TouchpadInBoxSectionEnabled", rest);
        var scope = enableScope(src, pad, "TouchpadInBoxSectionEnabled", function () { return pad.TouchpadInBoxSectionEnabled === true; });
        fold.body.appendChild(scope);
        scope.appendChild(gatedHint(src, pad, "TouchpadInBoxSectionEnabled"));
        function sw(label, prop, command, resetKey, tip) {
            scope.appendChild(switchRow(src, pad, {
                label: SW[label], tip: tip ? SW[tip] : null, prop: prop, command: command, resetTip: SW[resetKey]
            }));
        }
        function value(label, prop, command, resetKey, o) {
            scope.appendChild(boxRow(src, pad, {
                label: SW[label], sub: true, gesture: true, labelTip: o.tip ? SW[o.tip] : null, boxTip: o.tip ? SW[o.tip] : null,
                prop: prop, int: o.int, format: o.format, unit: o.unit, command: command, resetTip: SW[resetKey]
            }));
        }
        sw("Pad_Touchpad_TouchSpots", "TouchpadEnableTouchSpots", "ResetTouchpadEnableTouchSpotsCommand", "Pad_ResetTouchpadTouchSpots",
            "Pad_Touchpad_TouchSpots_Tooltip");
        sw("Pad_Touchpad_FourWaySwipes", "TouchpadEnableFourWaySwipes", "ResetTouchpadEnableFourWaySwipesCommand",
            "Pad_ResetTouchpadFourWaySwipes");
        sw("Pad_Touchpad_EightWaySwipes", "TouchpadEnableEightWaySwipes", "ResetTouchpadEnableEightWaySwipesCommand",
            "Pad_ResetTouchpadEightWaySwipes");
        value("Pad_Touchpad_SwipeDistanceThreshold", "TouchpadSwipeDistanceThreshold", "ResetTouchpadSwipeDistanceThresholdCommand",
            "Pad_ResetTouchpadSwipeDistance", { format: F2 });
        value("Pad_Touchpad_SwipeTimeWindow", "TouchpadSwipeTimeWindowMs", "ResetTouchpadSwipeTimeWindowMsCommand",
            "Pad_ResetTouchpadSwipeTimeWindow", { int: true, unit: SW.Common_Ms });
        sw("Pad_Touchpad_RadialZones", "TouchpadEnableRadialZones", "ResetTouchpadEnableRadialZonesCommand", "Pad_ResetTouchpadRadialZones",
            "Pad_Touchpad_RadialZones_Tooltip");
        scope.appendChild(settingRow().add(
            rowLabel("dz-sub-label", SW.Pad_Touchpad_RadialZoneCount),
            listCombo(src, pad, "TouchpadRadialZoneCount", "TouchpadRadialZoneCountOptions", {
                fills: true, minWidth: 120, maxWidth: 120, words: function (n) { return numText(n); }
            }),
            resetButton(src, pad, "ResetTouchpadRadialZoneCountCommand", SW.Pad_ResetTouchpadRadialZoneCount)));
        value("Pad_Touchpad_RadialCenterDeadzone", "TouchpadRadialCenterDeadzone", "ResetTouchpadRadialCenterDeadzoneCommand",
            "Pad_ResetTouchpadRadialCenterDeadzone", { format: F2 });
        sw("Pad_Touchpad_Taps", "TouchpadEnableTaps", "ResetTouchpadEnableTapsCommand", "Pad_ResetTouchpadTaps");
        value("Pad_Touchpad_TapTimeWindow", "TouchpadTapTimeWindowMs", "ResetTouchpadTapTimeWindowMsCommand",
            "Pad_ResetTouchpadTapTimeWindow", { int: true, unit: SW.Common_Ms });
        value("Pad_Touchpad_MultiTapGap", "TouchpadMultiTapGapMs", "ResetTouchpadMultiTapGapMsCommand",
            "Pad_ResetTouchpadMultiTapGap", { int: true, unit: SW.Common_Ms });
        value("Pad_Touchpad_TapMaxMotion", "TouchpadTapMaxMotion", "ResetTouchpadTapMaxMotionCommand",
            "Pad_ResetTouchpadTapMaxMotion", { format: F2, unit: TIMES, tip: "Pad_Touchpad_TapMaxMotion_Tooltip" });
        sw("Pad_Touchpad_LongPress", "TouchpadEnableLongPress", "ResetTouchpadEnableLongPressCommand", "Pad_ResetTouchpadLongPress");
        value("Pad_Touchpad_LongPressTimeWindow", "TouchpadLongPressTimeWindowMs", "ResetTouchpadLongPressTimeWindowMsCommand",
            "Pad_ResetTouchpadLongPressTimeWindow", { int: true, unit: SW.Common_Ms });
        value("Pad_Touchpad_LongPressMaxMotion", "TouchpadLongPressMaxMotion", "ResetTouchpadLongPressMaxMotionCommand",
            "Pad_ResetTouchpadLongPressMaxMotion", { format: F2, unit: TIMES, tip: "Pad_Touchpad_LongPressMaxMotion_Tooltip" });
        sw("Pad_Touchpad_TwoFingerSwipes", "TouchpadEnableTwoFingerSwipes", "ResetTouchpadEnableTwoFingerSwipesCommand",
            "Pad_ResetTouchpadTwoFingerSwipes");
        value("Pad_Touchpad_TwoFingerAngle", "TouchpadTwoFingerSwipeAngularTolerance", "ResetTouchpadTwoFingerSwipeAngularToleranceCommand",
            "Pad_ResetTouchpadTwoFingerSwipeAngularTolerance", { format: F2, unit: DEGREE, tip: "Pad_Touchpad_TwoFingerAngle_Tooltip" });
        sw("Pad_Touchpad_PinchSpread", "TouchpadEnablePinchSpread", "ResetTouchpadEnablePinchSpreadCommand", "Pad_ResetTouchpadPinchSpread");
        value("Pad_Touchpad_PinchThreshold", "TouchpadPinchThreshold", "ResetTouchpadPinchThresholdCommand",
            "Pad_ResetTouchpadPinchThreshold", { format: F2, unit: TIMES, tip: "Pad_Touchpad_PinchThreshold_Tooltip" });
        sw("Pad_Touchpad_Rotate", "TouchpadEnableRotate", "ResetTouchpadEnableRotateCommand", "Pad_ResetTouchpadRotate");
        value("Pad_Touchpad_RotateThreshold", "TouchpadRotateThresholdDegrees", "ResetTouchpadRotateThresholdDegreesCommand",
            "Pad_ResetTouchpadRotateThresholdDegrees", { format: F2, unit: DEGREE, tip: "Pad_Touchpad_RotateThreshold_Tooltip" });
        sw("Pad_Touchpad_ThreeFinger", "TouchpadEnableThreeFingerGestures", "ResetTouchpadEnableThreeFingerGesturesCommand",
            "Pad_ResetTouchpadThreeFinger");
        sw("Pad_Touchpad_FourFinger", "TouchpadEnableFourFingerGestures", "ResetTouchpadEnableFourFingerGesturesCommand",
            "Pad_ResetTouchpadFourFinger");
        sw("Pad_Touchpad_FiveFinger", "TouchpadEnableFiveFingerGestures", "ResetTouchpadEnableFiveFingerGesturesCommand",
            "Pad_ResetTouchpadFiveFinger");
        sw("Pad_Touchpad_ShapeGestures", "TouchpadEnableShapeGestures", "ResetTouchpadEnableShapeGesturesCommand",
            "Pad_ResetTouchpadShapeGestures");
        value("Pad_Touchpad_MatchThreshold", "TouchpadGestureMatchThreshold", "ResetTouchpadGestureMatchThresholdCommand",
            "Pad_ResetTouchpadMatchThreshold", { format: F2 });
        return fold;
    }

    // Custom gestures (10481-10522): the recorded gestures, each with its
    // name, its summary and Remove, then Record New, all resting while the
    // catalog is off.
    function customFold(src, pad) {
        var fold = glyphCard(src, "F4A5", {
            key: "Pad.Touch.Custom", header: SW.Pad_Touchpad_Custom_Header, hint: SW.Pad_CustomGestures_FoldHint
        });
        var scope = enableScope(src, pad, "TouchpadCustomSectionEnabled", function () { return pad.TouchpadCustomSectionEnabled === true; });
        fold.body.appendChild(scope);
        scope.appendChild(gatedHint(src, pad, "TouchpadCustomSectionEnabled"));
        scope.appendChild(showWhile(src, pad, "HasNoCustomTouchpadGestures", description(SW.Pad_Touchpad_Custom_Empty)));
        var gestures = el("div", "custom-gestures", null, scope);
        listRows(src, pad, "CustomTouchpadGestures", gestures, function (rows, item) {
            var row = el("div", "custom-gesture", null, gestures);
            var name = el("span", "custom-gesture-name", null, row);
            var summary = el("span", "custom-gesture-summary", null, row);
            function draw() {
                name.textContent = text(item.Name);
                summary.textContent = text(item.Summary);
            }
            draw();
            rows.watch(item, ["Name", "Summary"], draw);
            row.appendChild(plainButton(rows, "custom-gesture-remove", SW.Common_Remove, pad, "DeleteTouchpadGestureCommand", item));
        });
        scope.appendChild(plainButton(src, "record-gesture", SW.Pad_Touchpad_RecordNew, pad, "RecordTouchpadGestureCommand"));
        return fold;
    }

    // The group: the Touchpad card (9641-10525).
    function touchpadGroup(src, pad) {
        var group = bareGroup(SW.Pad_Touchpad_Header, "TabTouchpad");
        var card = group.appendChild(cardBorder());
        card.appendChild(cardHead(src, pad, "EFA5", SW.Pad_Touchpad_Header, SW.Pad_Touchpad_Subtitle,
            "ResetTouchpadMouseCardCommand", SW.Pad_ResetTouchpadMouse));
        card.appendChild(partBody(src, touchpadSettings(src, pad), touchpadLive(src, pad), BODY));
        card.appendChild(touchpadMore(src, pad));
        var tray = card.appendChild(foldTray());
        tray.appendChild(stickFold(src, pad));
        tray.appendChild(pressureFold(src, pad));
        tray.appendChild(hapticsFold(src, pad, { key: "Pad.Touch.SwipeHaptics", name: "SwipeHaptics", glyph: "E877" }));
        tray.appendChild(hapticsFold(src, pad, { key: "Pad.Touch.ClickHaptics", name: "ClickHaptics", glyph: "E7C9" }));
        tray.appendChild(detectionFold(src, pad));
        tray.appendChild(inBoxFold(src, pad));
        tray.appendChild(customFold(src, pad));
        return group;
    }

    // The Pointer group (10531-10635)

    // The IR Pointer card (10535-10633): the mode, FPS Speed for the FPS
    // mouse, the note and More.
    function pointerGroup(src, pad) {
        var group = bareGroup(SW.Pad_Pointer_Header, "TabPointer");
        var card = group.appendChild(cardBorder());
        card.appendChild(cardHead(src, pad, "E962", SW.Pad_Pointer_Header, SW.Pad_Pointer_Subtitle, "ResetIrPointerCardCommand",
            format(SW.Pad_ResetSection_Format, [SW.Pad_Pointer_Header])));
        // The mode (10553-10567). Left out: Mouse, 4:3 Border and 16:9
        // Border (10560, 10562 and 10563), which place the cursor on the
        // PC's screen. The box holds FPS Mouse alone, whatever a setting
        // brought from a PC says, and both resets give it (the box's slice
        // of PadViewModel.cs 6990 and 6998). The tooltip keeps PadForge's
        // words.
        card.appendChild(pickerRow(src, pad, SW.Pad_TriggerMode, SW.Pad_Pointer_Mode_Tooltip,
            comboBox(src, pad, "PointerMode", [
                { text: SW.Pad_Pointer_Mode_FpsMouse, value: "FpsMouse" }
            ], { fills: true, minWidth: 120, maxWidth: 240, name: SW.Pad_Pointer_ModeTitle, tip: SW.Pad_Pointer_Mode_Tooltip }),
            "ResetPointerModeCommand", SW.Pad_ResetPointerMode));
        // Shown for the FPS mouse alone (10569-10588).
        var fps = card.appendChild(sliderRow(src, pad, pad, {
            label: SW.Pad_Pointer_FpsSpeed, sub: true, labelTip: SW.Pad_Pointer_FpsSpeed_Tooltip, boxName: SW.Pad_Pointer_FpsSpeed,
            prop: "PointerFpsSpeed",
            min: 5, max: 100, tick: 1, int: true, command: "ResetPointerFpsSpeedCommand", resetTip: SW.Pad_ResetPointerFpsSpeed
        }));
        function fpsShown() { show(fps, pad.PointerMode === "FpsMouse"); }
        fpsShown();
        src.watch(pad, "PointerMode", fpsShown);
        card.appendChild(description(SW.Pad_Pointer_ModeNote)).classList.add("pointer-note");
        var more = moreRow("Pad.Motion.Pointer.More", SW.Common_More, SW.Pad_More_IrPointer, true);
        card.appendChild(more);
        more.body.appendChild(pickerRow(src, pad, SW.Pad_Pointer_SensorBar, null,
            comboBox(src, pad, "IrSensorBarPos", [
                { text: SW.Pad_Pointer_SensorBar_Centered }, { text: SW.Pad_Pointer_SensorBar_Above },
                { text: SW.Pad_Pointer_SensorBar_Below }
            ], { byIndex: true, fills: true, minWidth: 120, maxWidth: 240, name: SW.Pad_Pointer_SensorBar }),
            "ResetIrSensorBarPosCommand", SW.Pad_ResetSensorBarPos));
        more.body.appendChild(sliderRow(src, pad, pad, {
            label: SW.Pad_Pointer_Compensation, sliderName: SW.Pad_Pointer_Compensation, boxName: SW.Pad_Pointer_Compensation,
            prop: "IrSensorBarCompPercent", min: 0, max: 50, tick: 1, int: true, unit: "%",
            command: "ResetIrSensorBarCompCommand", resetTip: SW.Pad_ResetSensorBarComp
        }));
        more.body.appendChild(sliderRow(src, pad, pad, {
            label: SW.Pad_Pointer_Smoothing, sliderName: SW.Pad_Pointer_Smoothing, boxName: SW.Pad_Pointer_Smoothing,
            prop: "IrSmoothingPercent", min: 0, max: 100, tick: 1, int: true, unit: "%",
            command: "ResetIrSmoothingCommand", resetTip: SW.Pad_ResetIrSmoothing
        }));
        return group;
    }

    // The section (PadPage.xaml 8717-8769)

    // The facts the section reads of what SyncTabVisibility works out about
    // the device picked in Driven by (the kit's deviceFacts, PadPage.xaml.cs
    // 1017-1240): hasGyro (1098), hasGyroRate (1099), hasIrPointer (1101),
    // hasS2Mag (1105-1106), simulatesGyro (1107-1108) and hasTouchpad
    // (1109).

    // The groups that show (PadPage.xaml.cs 1348-1357), two to a row while
    // each has 600, a group alone taking the row (TileGridPanel,
    // PadPage.xaml 8769). A group that does not show is not built: the facts
    // that pick the groups draw the section again whole when they change.
    function build(src, root, pad) {
        var fact = deviceFacts(pad);
        var tiles = tileGrid(src, el("div", "motion-tiles", null, root), { min: 600, gap: 16, rowGap: 0, balance: true });
        if (fact("hasGyro")) tiles.appendChild(gyroGroup(src, pad, fact));
        if (fact("hasTouchpad")) tiles.appendChild(touchpadGroup(src, pad));
        if (fact("hasIrPointer")) tiles.appendChild(pointerGroup(src, pad));
        tiles.relayout();
    }

    // The section shown: its root, the entry it shows and the Source of
    // what it drew. The facts and the picked device's settings draw it
    // again whole when they change, which happens when a device is picked.
    var shown = null;

    function redraw() {
        if (!shown) return;
        if (shown.src) shown.src.close();
        var src = shown.src = new Source();
        shown.root.textContent = "";
        build(src, shown.root, shown.pad);
        if (UI && UI.upgrade) UI.upgrade(shown.root);
    }

    function unmount() {
        if (!shown) return;
        if (shown.src) shown.src.close();
        shown.watch.close();
        shown = null;
    }

    function mount(host, pad) {
        unmount();
        if (!pad || typeof pad !== "object") {
            // No state yet: the section's frame and title, as pages/pad.js
            // draws a section with none.
            var frame = h("div", "pad-section-frame");
            frame.appendChild(h("h2", "pad-section-title", SW.Pad_Section_Motion));
            host.appendChild(frame);
            return;
        }
        // The section's ScrollViewer (8718): 36 at its sides, its name for a
        // screen reader, and the tiles' 24 over and under (8769). pad.css
        // gives the scroll bar's gutter as --pad-gutter.
        var root = h("div", "motion-section pad-kit");
        root.setAttribute("role", "region");
        root.setAttribute("aria-label", SW.Pad_Section_Motion);
        host.appendChild(root);
        shown = { root: root, pad: pad, src: null, watch: new Source() };
        shown.watch.watch(pad, ["SelectedDeviceCaps", "DeviceConfig"], function () { shown.watch.frame(redraw); });
        redraw();
    }

    global.padforge = global.padforge || {};
    if (global.padforge.pad && global.padforge.pad.section) global.padforge.pad.section(3, { mount: mount, unmount: unmount });
})(window);
