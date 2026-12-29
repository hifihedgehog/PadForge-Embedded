// Section 2 of the controller page, Rumble & Haptics: PadForge's section 2
// (Views/PadPage.xaml 6602-8714, bb59658c8), its groups in PadForge's order
// (Sections.cs 66), each a tile of one TileGridPanel (6627): Force Feedback
// (6632-7382), Impulse Triggers (7390-7690), Adaptive Triggers (7693-8128),
// Wheel (8130-8530) and Bass Shakers (8533-8714).
//
// The section reads PadForge's own objects as the box sends them: the
// slot's entry of Pads, a PadViewModel, its DeviceConfig, a
// DeviceSlotConfig, and the items of its RumbleAudioVoices. Every value the
// cards show is one of those objects' properties, read through the one
// Source below. What SyncTabVisibility works out about the device picked
// in Driven by (PadPage.xaml.cs 969-1420) arrives as the entry's
// SelectedDeviceCaps. A group or row shows once the box sends what it
// binds, and where PadForge shows it.
//
// State that only steers the view stays in the page, started as PadForge
// starts it: which folds are open (CardFoldState, closed until opened).
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var RW = BoxWords({
        Common_Apply: "Apply", // 4290
        Common_Cancel: "Cancel", // 63
        Common_Hz: "Hz", // 125
        Common_More: "More", // 79
        Common_None: "None", // 120
        Common_Off: "Off", // 78
        Common_On: "On", // 77
        Common_Start: "Start", // 106
        Common_Stop: "Stop", // 105
        Common_To: "to", // 6123
        Common_Unassigned: "Unassigned", // 126
        Instr_Out: "Output", // 431
        Instr_Raw: "Raw", // 430
        Pad_AT_Feedback: "Feedback", // 1998
        Pad_AT_Feedback_Tooltip: "Constant resistance from the start position to fully pressed. Strength sets how hard the trigger pushes back.", // 2008
        Pad_AT_Frequency: "Frequency (Hz)", // 2006
        Pad_AT_LoadGameCubePreset_Tooltip: "Fills Range and Strength with values that match the physical click-feel of a real GameCube trigger (start ~56%, end ~63%, max force). Tweak the sliders afterward if you want a different feel.", // 2014
        Pad_AT_MultiPosFeedback: "Multiple-Position Feedback", // 2001
        Pad_AT_MultiPosFeedback_Tooltip: "Ratcheting resistance. Discrete force bumps across the start-to-end range. Pulling the trigger feels like clicking through detents instead of pushing through one continuous wall.", // 2011
        Pad_AT_MultiPosVibration: "Multiple-Position Vibration", // 2003
        Pad_AT_MultiPosVibration_Tooltip: "Stuttering vibration. Short buzz bursts spaced across the start-to-end range. Pulling the trigger feels like crossing distinct vibration zones, not one continuous buzz.", // 2013
        Pad_AT_Off: "Off", // 1997
        Pad_AT_Off_Tooltip: "No resistance. Trigger feels normal.", // 2007
        Pad_AT_Range: "Range", // 2004
        Pad_AT_Slope: "Slope Feedback", // 2002
        Pad_AT_Slope_Tooltip: "Resistance ramps from light at the start position to full at the end position. Past the end position the trigger holds at peak strength.", // 2012
        Pad_AT_Strength: "Strength", // 2005
        Pad_AT_Vibration: "Vibration", // 2000
        Pad_AT_Vibration_Tooltip: "Continuous buzz once you cross the start position. Frequency sets the pulse rate. Strength sets the intensity.", // 2010
        Pad_AT_Weapon: "Weapon", // 1999
        Pad_AT_Weapon_Tooltip: "Gun-trigger feel. Pull through a soft zone to the end position, then a firm click. Use start/end to set the click point and strength for the click force.", // 2009
        Pad_AdaptiveTriggers_Header: "Adaptive Triggers", // 1971
        Pad_AdaptiveTriggers_Subtitle: "Configure trigger feedback effects on the assigned physical DualSense. Trigger effects from a game or a game mod are forwarded automatically. Settings here add a user-configured layer that runs when neither is writing.", // 1972
        Pad_AudioRumble_FoldHint: "Rumble from the bass in system audio", // 4026
        Pad_AudioTriggerRumble_Cutoff: "Bass Cutoff (Hz)", // 1961
        Pad_AudioTriggerRumble_Description: "Drive the trigger motors from system audio bass.", // 1958
        Pad_AudioTriggerRumble_FoldHint: "Trigger rumble from audio bass", // 1957
        Pad_AudioTriggerRumble_Header: "Audio Bass Trigger Rumble", // 1956
        Pad_AudioTriggerRumble_LeftTrigger: "Left Trigger", // 1962
        Pad_AudioTriggerRumble_Level: "Level", // 1964
        Pad_AudioTriggerRumble_RightTrigger: "Right Trigger", // 1963
        Pad_AudioTriggerRumble_Sensitivity: "Sensitivity", // 1960
        Pad_AudioTriggerRumble_Toggle: "Drive Trigger Motors from Audio", // 1959
        Pad_Centering: "Centering", // 4209
        Pad_Centering_Angle: "Angle", // 4232
        Pad_Centering_Assist: "Power Assist", // 4249
        Pad_Centering_Assist_Tooltip: "How much the power steering takes off as cornering builds. More is lighter steering away from center.", // 4250
        Pad_Centering_Chart: "Steering Torque", // 4231
        Pad_Centering_Damping: "Damping", // 4251
        Pad_Centering_Damping_Tooltip: "How strongly the wheel resists quick turns. 100% is what brings it back without swinging past center.", // 4252
        Pad_Centering_FixedSpeed: "Fixed Speed", // 4261
        Pad_Centering_FixedSpeed_Tooltip: "The speed the car is taken to drive at when Speed is Fixed, and while no game sends one.", // 4262
        Pad_Centering_Friction: "Friction", // 4253
        Pad_Centering_Friction_Tooltip: "A steady drag that resists turning either way.", // 4254
        Pad_Centering_FromGame: "From the Game", // 4225
        Pad_Centering_Grip: "Grip", // 4255
        Pad_Centering_Grip_Dry: "Dry", // 4257
        Pad_Centering_Grip_Ice: "Ice", // 4260
        Pad_Centering_Grip_Snow: "Snow", // 4259
        Pad_Centering_Grip_Tooltip: "The road\u2019s grip. The steering goes light where the front tires run out of it.", // 4256
        Pad_Centering_Grip_Wet: "Wet", // 4258
        Pad_Centering_Linearity: "Linearity", // 4240
        Pad_Centering_Linearity_Tooltip: "The torque\u2019s slope between 0.10 and 0.15 g against its slope at center. Lower means the steering goes light sooner.", // 4241
        Pad_Centering_Mode: "Mode", // 4212
        Pad_Centering_Mode_Tooltip: "Spring pulls the wheel to center with one strength. Vehicle works out the torque a car\u2019s steering gives at its speed, from a tire model.", // 4213
        Pad_Centering_Mode_Vehicle: "Vehicle", // 4215
        Pad_Centering_OnCenterFeel: "On-Center Feel", // 4236
        Pad_Centering_OnCenterFeel_Tooltip: "How fast the torque builds with cornering near center, in N\u00b7m per g up to 0.05 g. More feels more planted.", // 4237
        Pad_Centering_OnCenter_Tooltip: "How strongly the steering holds its center at low speed. 100% is the car\u2019s own.", // 4248
        Pad_Centering_PeakOver: "This car asks more torque than the wheel has, so the top of the curve is cut off.", // 4245
        Pad_Centering_PeakTorque: "Peak Torque", // 4242
        Pad_Centering_PeakTorque_Tooltip: "The most torque the car asks of the wheel, beside the most the wheel gives.", // 4243
        Pad_Centering_ReleaseTest: "Release Test", // 4268
        Pad_Centering_ReleaseTest_Desc: "Measures this wheel and sets damping so it returns without overshoot", // 4269
        Pad_Centering_Speed: "Speed", // 4223
        Pad_Centering_Speed_Fixed: "Fixed", // 4226
        Pad_Centering_Speed_Tooltip: "From the Game reads the car\u2019s speed from the game\u2019s telemetry, and uses Fixed Speed while no game sends one. Fixed uses Fixed Speed at all times.", // 4224
        Pad_Centering_Subtitle: "Brings the wheel back to center, as a plain spring or as a car\u2019s steering does.", // 4210
        Pad_Centering_Torque: "Torque", // 4233
        Pad_Centering_TorqueStiffness: "Torque Stiffness", // 4238
        Pad_Centering_TorqueStiffness_Tooltip: "How fast the torque builds as the wheel leaves center, in N\u00b7m per degree.", // 4239
        Pad_Centering_Vehicle: "Vehicle", // 4216
        Pad_Centering_Vehicle_Tooltip: "The car whose steering the wheel takes. Each is a published vehicle model.", // 4217
        Pad_Centering_Weight: "Steering Weight", // 4227
        Pad_Centering_Weight_Tooltip: "How heavy the steering is. 100% is the car\u2019s own.", // 4228
        Pad_Centering_WheelLimit_Format: "Wheel limit {0} N\u00b7m", // 4234
        Pad_Centering_WheelRange: "Wheel Range", // 4229
        Pad_Centering_WheelRange_Tooltip: "How far this wheel turns from lock to lock. Set it to the wheel\u2019s own setting.", // 4230
        Pad_Centering_WheelTorque: "Wheel Torque", // 4263
        Pad_Centering_WheelTorque_Tooltip: "The most torque this wheel gives. PadForge fills it in where the wheel\u2019s maker publishes it. A figure above the wheel\u2019s own makes every force weaker.", // 4264
        Pad_ConstantForce_Description: "Apply a continuous force to this device until you toggle off. Game-driven force from any source overrides while it\u2019s active and resumes when the game stops.", // 3701
        Pad_ConstantForce_Position: "Drag inside the grid to set direction and strength.", // 3703
        Pad_ConstantForce_Toggle: "Apply Constant Force", // 3702
        Pad_ConstantForce_X: "X", // 3704
        Pad_ConstantForce_Y: "Y", // 3705
        Pad_ConstantTriggerForce_Description: "Apply a continuous force to each trigger motor until you toggle off. Game-driven trigger force from any source overrides while it\u2019s active and resumes when the game stops.", // 1950
        Pad_ConstantTriggerForce_Left: "Left Trigger", // 1952
        Pad_ConstantTriggerForce_Right: "Right Trigger", // 1953
        Pad_ConstantTriggerForce_Toggle: "Apply Constant Trigger Force", // 1951
        Pad_Falcon_BraceButton: "Brace Button", // 6199
        Pad_Falcon_BraceButton_Tooltip: "While this grip button is held, the aim slows to 30 percent for fine adjustments.", // 6200
        Pad_Falcon_Button1: "Button 1", // 6191
        Pad_Falcon_Button2: "Button 2", // 6192
        Pad_Falcon_Button3: "Button 3", // 6193
        Pad_Falcon_Button4: "Button 4", // 6194
        Pad_Falcon_Description: "PadForge computes every force on the Falcon\u2019s handle about a thousand times a second, from where the handle is and what the game plays. These settings belong to this slot.", // 6181
        Pad_Falcon_Feel: "Feel", // 6183
        Pad_Falcon_Feel_Aim: "Aim", // 6186
        Pad_Falcon_Feel_Joystick: "Joystick", // 6185
        Pad_Falcon_Feel_Tooltip: "Joystick: the handle\u2019s position is the stick, and a spring pulls it back to center. Aim: the handle\u2019s motion moves the stick, and holding the handle against the wall at its edge keeps turning.", // 6184
        Pad_Falcon_ForceCap: "Force Limit", // 6206
        Pad_Falcon_ForceCap_Tooltip: "The most force the Falcon puts on the handle, from 1 to 8 newtons.", // 6207
        Pad_Falcon_Gravity: "Gravity Compensation", // 6203
        Pad_Falcon_Gravity_Tooltip: "How much of the handle\u2019s own weight the Falcon holds up, in percent of standard gravity.", // 6204
        Pad_Falcon_Header: "Novint Falcon", // 6179
        Pad_Falcon_Kick: "Kick Strength", // 6195
        Pad_Falcon_KickButton: "Kick Button", // 6189
        Pad_Falcon_KickButton_Tooltip: "While this grip button is held, and for a quarter second after, the game\u2019s rumble kicks the handle toward you. Rumble at other times shakes the handle.", // 6190
        Pad_Falcon_NewtonsUnit: "N", // 6208
        Pad_Falcon_PreloadButton: "Preload Button", // 6201
        Pad_Falcon_PreloadButton_Tooltip: "While this grip button is held, a steady 1.6 N push loads the handle, which smooths small corrections.", // 6202
        Pad_Falcon_ResetAll: "Reset Novint Falcon", // 6182
        Pad_Falcon_ResetForceCap: "Reset Force Limit", // 6209
        Pad_Falcon_ResetGravity: "Reset Gravity Compensation", // 6205
        Pad_Falcon_ResetKick: "Reset Kick Strength", // 6196
        Pad_Falcon_ResetShake: "Reset Shake Strength", // 6198
        Pad_Falcon_ResetSpring: "Reset Centering Spring", // 6188
        Pad_Falcon_Shake: "Shake Strength", // 6197
        Pad_Falcon_Spring: "Centering Spring", // 6187
        Pad_ForceFeedback_Header: "Force Feedback", // 1979
        Pad_ForceFeedback_Subtitle: "Tunes how PadForge scales force feedback events from the game and how it routes them to the physical controller\u2019s rumble motors or haptic actuators. Audio Rumble adds a system audio-driven layer on top.", // 1980
        Pad_ImpulseTriggers_AtTranslate: "Translate Adaptive Trigger Vibrations", // 1912
        Pad_ImpulseTriggers_AtTranslate_Tooltip: "When a game drives this slot as a virtual DualSense, a game mod sends trigger effects, or a macro plays an Adaptive Trigger Effect, the vibration-style adaptive trigger effects play on this controller\u2019s impulse trigger motors. Resistance-style effects have no vibration equivalent and are ignored.", // 1913
        Pad_ImpulseTriggers_Header: "Impulse Triggers", // 1905
        Pad_ImpulseTriggers_LeftTrigger: "Left Trigger", // 1909
        Pad_ImpulseTriggers_MotorActivity: "Trigger Motor Activity", // 1919
        Pad_ImpulseTriggers_RightTrigger: "Right Trigger", // 1910
        Pad_ImpulseTriggers_Subtitle: "Forwards per-trigger motor commands (Xbox Impulse Triggers) from the virtual controller to the assigned physical Xbox One, Elite, or Series controller. Game-driven trigger rumble passes through automatically. The controls below scale the magnitude per trigger.", // 1907
        Pad_ImpulseTriggers_SwapTriggers: "Swap Left and Right Trigger Motors", // 1911
        Pad_ImpulseTriggers_TestLeftTrigger: "Test Left Trigger", // 1917
        Pad_ImpulseTriggers_TestRightTrigger: "Test Right Trigger", // 1918
        Pad_LeftMotorLabel: "Left Motor", // 3692
        Pad_LeftTrigger: "Left Trigger", // 1994
        Pad_More_BassShakers: "Output device, channels, gain, minimum output, response curve, a tone for each motor", // 5298
        Pad_More_Falcon: "Kick, shake, brace, preload, gravity", // 6180
        Pad_More_ForceFeedback: "Per-motor gain, trigger rumble, Steering Angle Rumble, Constant Force", // 3690
        Pad_More_ImpulseTriggers: "Per-trigger gain, motor swap, adaptive trigger vibrations, Constant Trigger Force", // 1906
        Pad_MotorActivity: "Motor Activity", // 3698
        Pad_OverallGain: "Overall Gain", // 3691
        Pad_ResetAudioCutoff: "Reset Bass Cutoff", // 3737
        Pad_ResetAudioLeftMotor: "Reset Left Motor", // 3738
        Pad_ResetAudioLeftTrigger: "Reset Left Trigger", // 1968
        Pad_ResetAudioRightMotor: "Reset Right Motor", // 3739
        Pad_ResetAudioRightTrigger: "Reset Right Trigger", // 1969
        Pad_ResetAudioRumble: "Reset Audio Rumble", // 2086
        Pad_ResetAudioSensitivity: "Reset Sensitivity", // 3736
        Pad_ResetAudioTriggerCutoff: "Reset Bass Cutoff", // 1967
        Pad_ResetAudioTriggerRumble: "Reset Audio Trigger Rumble", // 1965
        Pad_ResetAudioTriggerSensitivity: "Reset Sensitivity", // 1966
        Pad_ResetAutocenter: "Reset Auto Centering Strength", // 4206
        Pad_ResetCentering: "Reset Centering", // 4211
        Pad_ResetConstantForceX: "Reset Constant Force X", // 3706
        Pad_ResetConstantForceY: "Reset Constant Force Y", // 3707
        Pad_ResetConstantTriggerLeft: "Reset Left Trigger", // 1954
        Pad_ResetConstantTriggerRight: "Reset Right Trigger", // 1955
        Pad_ResetForceFeedback: "Reset Force Feedback", // 2085
        Pad_ResetFrequency: "Reset Frequency", // 3745
        Pad_ResetImpulseLeft: "Reset Left Trigger", // 1923
        Pad_ResetImpulseOverallGain: "Reset Overall Gain", // 1922
        Pad_ResetImpulseRight: "Reset Right Trigger", // 1924
        Pad_ResetImpulseTriggers: "Reset Impulse Triggers", // 1921
        Pad_ResetLeftMotor: "Reset Left Motor", // 3734
        Pad_ResetLeftTrigger: "Reset Left Trigger", // 3742
        Pad_ResetOverallGain: "Reset Overall Gain", // 3733
        Pad_ResetRange: "Reset Range", // 3730
        Pad_ResetRightMotor: "Reset Right Motor", // 3735
        Pad_ResetRightTrigger: "Reset Right Trigger", // 3743
        Pad_ResetRotationRange: "Reset Rotation Range", // 4205
        Pad_ResetRpmLeds: "Reset RPM Shift LEDs", // 4207
        Pad_ResetSection_Format: "Reset {0}", // 2087
        Pad_ResetStrength: "Reset Strength", // 3744
        Pad_ResetTriggerRouteActivator: "Reset Activator", // 1945
        Pad_ResetTriggerRouteActivatorMode: "Reset Activator Mode", // 1949
        Pad_ResetTriggerRouteMode: "Reset Mode", // 1947
        Pad_ResetTriggerRouteScale: "Reset Scale", // 1948
        Pad_ResetTriggerRouteSource: "Reset Source", // 1946
        Pad_ResetTriggerRouting: "Reset Trigger Routing", // 1928
        Pad_ResetWheel: "Reset Wheel", // 4204
        Pad_RightMotorLabel: "Right Motor", // 3693
        Pad_RightTrigger: "Right Trigger", // 1995
        Pad_RumbleAudio_Card_Desc: "Works with Xbox, DualShock 3, DualShock 4 / DualSense, and Nintendo Switch Pro virtual controllers, plus Extended virtual controllers with force feedback, such as racing wheels. It also works with the Steam Deck Controller (Composite), the SInput Gamepad and the Joypad-OS Steam Input Gamepad. Game feedback and Test Rumble play through the audio output. Macro rumble stays on the controller.", // 5299
        Pad_RumbleAudio_ChannelMode: "Channel Mode", // 5311
        Pad_RumbleAudio_ChannelMode_Tooltip: "Mono plays every voice on all speaker channels. Controller Stereo splits them like the controller: low motor and left trigger on the left channel, high motor and right trigger on the right.", // 5312
        Pad_RumbleAudio_CheckShakers: "Check the Shakers", // 5334
        Pad_RumbleAudio_Enable: "Route Rumble to an Audio Output", // 5301
        Pad_RumbleAudio_Enable_Tooltip: "Plays the game rumble and force feedback this virtual controller receives as low-frequency tones on the selected audio output. Turning it off keeps every setting.", // 5302
        Pad_RumbleAudio_Frequency: "Frequency", // 5327
        Pad_RumbleAudio_Frequency_Tooltip: "Tone frequency for this channel, 20 to 120 Hz. Run the frequency sweep to find where your shaker responds strongest.", // 5324
        Pad_RumbleAudio_Gain_Tooltip: "Loudness of this channel before master gain.", // 5325
        Pad_RumbleAudio_Header: "Bass Shakers", // 5296
        Pad_RumbleAudio_MasterGain: "Master Gain", // 5316
        Pad_RumbleAudio_MasterGain_Tooltip: "Overall loudness applied after each voice\u2019s own gain. Keep headroom so the four voices do not clip when they play together.", // 5317
        Pad_RumbleAudio_MinimumOutput: "Minimum Output", // 5386
        Pad_RumbleAudio_MinimumOutput_Tooltip: "Each tone starts at this strength as soon as its motor gets any rumble. Raise it until weak rumble moves the shaker. No tone plays louder than the gains you set, so full rumble stays as it is. 0% is off.", // 5387
        Pad_RumbleAudio_Mode_Mono: "Mono (All Channels)", // 5313
        Pad_RumbleAudio_Mode_Stereo: "Controller Stereo", // 5314
        Pad_RumbleAudio_OutputDevice: "Output Device", // 5304
        Pad_RumbleAudio_OutputDevice_Tooltip: "The playback device that receives the rumble tones. System Default follows the Windows default playback device. If the selected device disappears, audio stays off until it returns.", // 5305
        Pad_RumbleAudio_ResetCard_Tooltip: "Reset Rumble to Audio", // 5300
        Pad_RumbleAudio_ResetChannelMode: "Reset Channel Mode", // 5315
        Pad_RumbleAudio_ResetEnable: "Reset Rumble Routing", // 5303
        Pad_RumbleAudio_ResetMasterGain: "Reset Master Gain", // 5318
        Pad_RumbleAudio_ResetMinimumOutput: "Reset Minimum Output", // 5389
        Pad_RumbleAudio_ResetOutputDevice: "Reset Output Device", // 5306
        Pad_RumbleAudio_ResetResponseCurve: "Reset Response Curve", // 5392
        Pad_RumbleAudio_ResponseCurve: "Response Curve", // 5390
        Pad_RumbleAudio_ResponseCurve_Tooltip: "How each tone grows from the weakest rumble to the strongest. 1 is a straight line. Lower values make weak and medium rumble stronger and leave full rumble as it is.", // 5391
        Pad_RumbleAudio_StopTest: "Stop", // 5337
        Pad_RumbleAudio_StopTest_Tooltip: "Stops the test tone or sweep.", // 5338
        Pad_RumbleAudio_Subtitle: "Plays game rumble as low tones through bass shakers or a subwoofer.", // 5297
        Pad_RumbleAudio_Sweep: "Frequency Sweep", // 5335
        Pad_RumbleAudio_Sweep_Tooltip: "Sweeps a tone from 20 to 120 Hz over eight seconds on the low motor routing. Note where your shaker responds strongest and set the voice frequencies there.", // 5336
        Pad_RumbleAudio_Test: "Test", // 5328
        Pad_RumbleAudio_TestMinimumOutput_Tooltip: "Plays the weakest rumble on the low motor\u2019s tone for 1.5 seconds.", // 5388
        Pad_RumbleAudio_Test_Tooltip: "Plays this channel\u2019s tone for 1.5 seconds at its set gain.", // 5329
        Pad_RumbleAudio_VoiceEnable_Tooltip: "Plays this feedback channel as a tone. Gain and frequency stay set while it is off.", // 5323
        Pad_RumbleAudio_VoiceGain: "Gain", // 5326
        Pad_Scope_Controller: "Whole controller", // 1982
        Pad_Scope_Device: "This device", // 1981
        Pad_Section_Rumble: "Rumble & Haptics", // 5292
        Pad_SteeringAngleRumble_Axis: "Virtual Axis", // 5785
        Pad_SteeringAngleRumble_Deadzone: "Center Deadzone", // 5792
        Pad_SteeringAngleRumble_Description: "Adds continuous rumble as the selected virtual stick axis moves away from center. Uses the mapped output from all assigned sources. With Split by Direction, negative movement drives the left motor and positive movement the right. Left Motor or Right Motor puts both directions on that one motor. For Xbox and PlayStation output with rumble devices. It skips wheels, other devices with constant force feedback, and Fanatec pedals.", // 5783
        Pad_SteeringAngleRumble_Enable: "Enable Steering Angle Rumble", // 5784
        Pad_SteeringAngleRumble_LX: "Left Stick X", // 5786
        Pad_SteeringAngleRumble_LY: "Left Stick Y", // 5787
        Pad_SteeringAngleRumble_Motor: "Motor", // 5790
        Pad_SteeringAngleRumble_MotorSplit: "Split by Direction", // 5791
        Pad_SteeringAngleRumble_RX: "Right Stick X", // 5788
        Pad_SteeringAngleRumble_RY: "Right Stick Y", // 5789
        Pad_SteeringAngleRumble_ResetDeadzone: "Reset Center Deadzone (2%)", // 5794
        Pad_SteeringAngleRumble_ResetEnable: "Reset Enable Steering Angle Rumble", // 5795
        Pad_SteeringAngleRumble_ResetStrength: "Reset Strength (50%)", // 5793
        Pad_SwapMotors: "Swap Left and Right Motors", // 3694
        Pad_TestLeftMotor: "Click to test left motor", // 2391
        Pad_TestRightMotor: "Click to test right motor", // 2392
        Pad_TestRumble: "Test Rumble", // 3697
        Pad_TriggerMode: "Mode", // 1996
        Pad_TriggerRouting_Activator: "Activator", // 1942
        Pad_TriggerRouting_ActivatorMode: "Activator Mode", // 1943
        Pad_TriggerRouting_ActivatorMode_AlwaysOn: "Always On", // 1944
        Pad_TriggerRouting_Description: "Route the main rumble motors into the trigger channel, one trigger at a time. Works with XInput rumble and force feedback. An activator can gate it so the trigger only buzzes while you hold a button.", // 1927
        Pad_TriggerRouting_FoldHint: "Sends the main motors\u2019 rumble to the triggers", // 1926
        Pad_TriggerRouting_Header: "Trigger Routing", // 1925
        Pad_TriggerRouting_LeftTrigger: "Left Trigger", // 1929
        Pad_TriggerRouting_Mode: "Mode", // 1937
        Pad_TriggerRouting_Mode_Duplicate: "Duplicate (Keep Main Motor)", // 1939
        Pad_TriggerRouting_Mode_Off: "Off", // 1938
        Pad_TriggerRouting_Mode_Redirect: "Redirect (Silence Main Motor)", // 1940
        Pad_TriggerRouting_RightTrigger: "Right Trigger", // 1930
        Pad_TriggerRouting_Scale: "Scale", // 1941
        Pad_TriggerRouting_Source: "Source", // 1931
        Pad_TriggerRouting_Source_MainLeft: "Left Motor", // 1933
        Pad_TriggerRouting_Source_MainRight: "Right Motor", // 1934
        Pad_TriggerRouting_Source_MaxOfBoth: "Max of Both Motors", // 1935
        Pad_TriggerRouting_Source_None: "None (Off)", // 1932
        Pad_TriggerRouting_Source_SumOfBoth: "Sum of Both Motors", // 1936
        Pad_TriggerRumbleFold: "Fold Trigger Rumble into Main Motors", // 3695
        Pad_TriggerRumbleFold_Tooltip: "This controller has no trigger motors, so games that use Xbox impulse triggers would go unfelt. Fold each trigger channel into the main motor on the same side instead.", // 3696
        Pad_Wheel: "Wheel", // 4203
        Pad_Wheel_Autocenter: "Auto Centering Strength", // 4121
        Pad_Wheel_RotationRange: "Rotation Range", // 4118
        Pad_Wheel_RpmLeds: "RPM Shift LEDs", // 4122
        Pad_Wheel_SetRotationRange: "Set Rotation Range", // 4119
        Pad_Wheel_SetRotationRangeTooltip: "Clear this to leave the range to the wheel and its own software. PadForge then sends the wheel no range.", // 4120
        Pad_Wheel_Subtitle: "Steering range and shift lights for force feedback wheels.", // 4208
        ReleaseTest_After: "After", // 4275
        ReleaseTest_Before: "Before", // 4274
        ReleaseTest_Inertia: "Inertia", // 4285
        ReleaseTest_RunAgain: "Run Again", // 4289
        Settings_AudioRumble: "Audio Rumble", // 4025
        Settings_AudioRumbleDesc: "Drive controller rumble from system audio bass frequencies.", // 4027
        Settings_AudioRumble_Cutoff: "Bass Cutoff (Hz)", // 4030
        Settings_AudioRumble_Enable: "Enable Audio Rumble", // 4028
        Settings_AudioRumble_LeftMotor: "Left Motor", // 4031
        Settings_AudioRumble_Level: "Level", // 4033
        Settings_AudioRumble_RightMotor: "Right Motor", // 4032
        Settings_AudioRumble_Sensitivity: "Sensitivity", // 4029
        Settings_GyroAimEngageMode_Hold: "Hold", // 3264
        Pad_GyroActivation_Release: "While Not Held", // 3326
        Settings_GyroAimEngageMode_Toggle: "Toggle", // 3265
        Pad_ImpulseTriggers_Subtitle_Flydigi: "Plays per-trigger motor commands (Xbox Impulse Triggers) from the virtual controller as a vibration in this controller\u2019s triggers. Game-driven trigger rumble passes through automatically. The controls below scale the magnitude per trigger.", // 1908
        Pad_AdaptiveTriggers_Subtitle_Flydigi: "Configure trigger feedback effects on this controller\u2019s force triggers. Trigger effects from a game on a virtual DualSense or from a game mod play automatically. Settings here add a user-configured layer that runs when neither is writing.", // 1973
        Pad_AdaptiveTriggers_Subtitle_FlydigiVibration: "Configure trigger feedback effects on this controller. Its triggers vibrate and do not resist, so each effect plays as a vibration that follows what the effect does: a burst where a trigger breaks, a build-up and a release for a bow. Trigger effects from a game on a virtual DualSense or from a game mod play automatically. Settings here add a user-configured layer that runs when neither is writing.", // 1974
        Pad_AdaptiveTriggers_Subtitle_Grips: "Configure trigger feedback effects on this controller. Its triggers have no motors, so the grip on the same side plays each effect: a knock where a trigger breaks, small ticks while you pull against resistance, a vibration at its own frequency. Trigger effects from a game on a virtual DualSense or from a game mod play automatically. Settings here add a user-configured layer that runs when neither is writing.", // 2031
        Pad_AT_GripStrength: "Trigger Effect Strength", // 2063
        Pad_AT_GripStrength_Tooltip: "How strongly the grips play trigger effects, a game\u2019s as well as the ones set here. At 0% they play none.", // 2064
        Pad_SteadyRumble: "Steady Rumble", // 3757
        Pad_SteadyRumble_Tooltip: "The grips play a game\u2019s rumble as steady tones, together with its haptics. With this off, the controller\u2019s own rumble plays, and it silences the haptics on a grip whose motor stands still." // 3758
    });
    // The section kit (pages/pad-kit.js), each part under its own name.
    // pad-kit.css draws them under the section's root, which has the class
    // pad-kit.
    var K = global.BoxPadKit;
    var svg = K.svg, el = K.el, clamp = K.clamp, roundEven = K.roundEven, format = K.format, Source = K.Source,
        fixedF = K.fixedF, parseTyped = K.parseTyped, sent = K.sent, sentAll = K.sentAll,
        show = K.show, deviceFacts = K.deviceFacts, list = K.list, numberOr = K.numberOr,
        rowLabel = K.rowLabel, unit = K.unit, stack = K.stack, chipSteel = K.chipSteel,
        commandButton = K.commandButton, resetButton = K.resetButton, settingReset = K.settingReset,
        resetAllButton = K.resetAllButton, valueEdit = K.valueEdit, uiSlider = K.uiSlider,
        switchCheck = K.switchCheck, comboBox = K.comboBox, cardBorder = K.cardBorder, bareGroup = K.bareGroup,
        settingRow = K.settingRow, tileGrid = K.tileGrid, partBody = K.partBody, moreRow = K.moreRow,
        foldTray = K.foldTray, foldCard = K.foldCard;

    // This section's own parts

    // The section's row styles (PadPage.xaml 6609-6625): DzLabel 170 wide,
    // 12 before the control, and DzSubLabel 154 wide, 16 in, in
    // SubRowTextBrush, for a row under a switch.
    function label(words, tip) { return rowLabel("dz-label", words, tip); }
    function subLabel(words, tip) { return rowLabel("dz-label dz-sub-label", words, tip); }

    // DzSlider (PadPage.xaml 51-58): 0 to 100 unless the markup sets other
    // ends, 280 at the most, giving way in a narrow row, every value on a
    // tenth unless the markup sets another tick. A slider bound to an int
    // member writes its value rounded as the binding converts it (int).
    // o: { min, max, tick, small, large, tip, int, convert, convertBack },
    // small and large the SmallChange and LargeChange the markup sets, and
    // convert and convertBack the binding's converter where it has one.
    function dzSlider(src, obj, prop, words, o) {
        o = o || {};
        return uiSlider(src, obj, prop, {
            min: o.min == null ? 0 : o.min, max: o.max == null ? 100 : o.max,
            tick: o.tick == null ? 0.1 : o.tick, snap: true, int: !!o.int, small: o.small, large: o.large,
            label: words, tip: o.tip, cls: "dz-slider", convert: o.convert, convertBack: o.convertBack
        });
    }

    // A ComboBox in a row, MinWidth wide at the least (220 or 260 in the
    // markup), its tooltip the markup's. items: [{ text, value }].
    // o: { minWidth, label, tip, byIndex, group }. group is the markup's
    // ComboBoxWidthBehavior.WidthGroup, which the Trigger Routing pickers
    // set with SizeToItems (7202): the shared ComboBox sizes the box to its
    // widest item and gives each member of the group the group's widest
    // (controls/controls.js, widthGroup).
    function combo(src, obj, prop, items, o) {
        var select = comboBox(src, obj, prop, items, { minWidth: o.minWidth, label: o.label, byIndex: o.byIndex });
        // The ComboBox's own ToolTip, which the shared ComboBox shows on its
        // box (controls/controls.js, data-tip).
        if (o.tip) select.setAttribute("data-tip", o.tip);
        if (o.group) {
            select.setAttribute("data-size-to-items", "");
            select.setAttribute("data-width-group", o.group);
        }
        select.setEnabled = function (on) {
            select.disabled = !on;
            if (UI && UI.refresh) UI.refresh(select);
        };
        return select;
    }

    // ComboBoxItems in order, each its words: the list a SelectedIndex
    // binding picks from.
    function indexItems(keys) {
        return keys.map(function (k, i) { return { text: RW[k], value: i }; });
    }

    // ComboBoxItems each with a Tag, the value a SelectedValue binding
    // with SelectedValuePath="Tag" writes. pairs: [[key, tag]].
    function tagItems(pairs) {
        return pairs.map(function (p) { return { text: RW[p[0]], value: p[1] }; });
    }

    // StringFormat=P0 in English ("n%", "-n%"): the value rounded to
    // hundredths as F2 rounds it (the kit's fixedF), its hundredths the
    // whole percent (dotnet/runtime Number.Formatting.cs 490-506,
    // Number.Formatting.Common.cs 261-275).
    function percentText(v) {
        if (typeof v !== "number" || !isFinite(v)) return "";
        var n = parseInt(fixedF(Math.abs(v), 2).replace(".", ""), 10);
        return (v < 0 || (v === 0 && 1 / v < 0) ? "-" : "") + n + "%";
    }

    // A row's reset. o: { reset, resetTip }, a command with its tooltip,
    // { setting }, the name ResetSettingCommand takes, or { own }, a command
    // of the entry's own whose button is named for the row.
    function rowReset(src, obj, o) {
        return o.setting ? settingReset(src, obj, "ResetSettingCommand", o.label, o.setting)
            : o.own ? settingReset(src, obj, o.own, o.label) : resetButton(src, obj, o.reset, o.resetTip);
    }

    // A slider row (SettingRow MinHeight 44): the label, the slider, the
    // value typed in place, its unit and the row's reset (rowReset). o: {
    // label, tip, sliderTip, prop, min, max, tick, small, large, int, unit,
    // format, reset, resetTip, setting, own, sub }.
    function sliderRow(src, obj, o) {
        var slider = dzSlider(src, obj, o.prop, o.label, { min: o.min, max: o.max, tick: o.tick, small: o.small,
            large: o.large, tip: o.sliderTip, int: o.int });
        var edit = valueEdit(src, obj, o.prop, { int: !!o.int, format: o.format, label: o.label });
        var reset = rowReset(src, obj, o);
        var row = settingRow({ minHeight: 44 }).add((o.sub ? subLabel : label)(o.label, o.tip), slider, edit,
            o.unit ? unit(o.unit) : null, reset);
        return enabling(row, [slider, edit, reset]);
    }

    // A row's IsEnabled (SettingRow IsEnabled, as 7109-7157 bind it): its
    // controls rest while it is off, and a part with a rule of its own
    // keeps it (setEnabled on each). A label has no look of its own at
    // rest (TextBlock).
    function enabling(row, parts) {
        row.setEnabled = function (on) {
            parts.forEach(function (p) { if (p && p.setEnabled) p.setEnabled(on); });
        };
        return row;
    }

    // WPF-UI's ProgressBar (wpfui ProgressBar.xaml 10-58, the level meters
    // set no style of their own): the track 1 in, ProgressBarBackground
    // inside ProgressBarBorderBrush, corners 1.5, and the indicator 1 in
    // with corners 2 in the bar's color, EmberHotBrush as the meters set
    // it (7163). Its height is the markup's, 10.
    function levelBar(name) {
        var bar = h("div", "level-bar");
        bar.setAttribute("role", "progressbar");
        if (name) bar.setAttribute("aria-label", name);
        bar.setAttribute("aria-valuemin", "0");
        bar.setAttribute("aria-valuemax", "1");
        var fill = el("div", "level-fill", null, bar);
        bar.draw = function (v) {
            var t = clamp(numberOr(v, 0), 0, 1);
            fill.style.setProperty("--share", String(t));
            bar.setAttribute("aria-valuenow", String(t));
        };
        bar.draw(0);
        return bar;
    }

    // A card's first rows with its live view beside them or under them
    // (PartBodyPanel at its own widths, Controls/PartBodyPanel.cs 34-52):
    // side by side in a body at least 900 wide, the settings 660 at the
    // most (SettingRow.DefaultReach, SettingRow.cs 86) and the view 318 at
    // the least.
    function liveBody(src, settings, live) {
        return partBody(src, settings, live, {
            settingsWidth: function () { return 660; }, liveLeast: function () { return 318; }
        });
    }

    // A switch row (SettingRow Ends, MinHeight 44): the label taking the
    // room left, the switch at the end and the reset after it.
    function switchRow(src, obj, o) {
        var sw = switchCheck(src, obj, o.prop, o.label, o.switchTip);
        var reset = rowReset(src, obj, o);
        return enabling(settingRow({ ends: true, minHeight: 44 }).add(rowLabel("ends-label", o.label, o.tip), sw, reset),
            [sw, reset]);
    }

    // A combo row (SettingRow MinHeight 44).
    function comboRow(src, obj, o) {
        var pick = combo(src, obj, o.prop, o.items, { minWidth: o.minWidth || 220, label: o.label, tip: o.comboTip,
            byIndex: o.byIndex, group: o.group });
        var reset = rowReset(src, obj, o);
        return enabling(settingRow({ minHeight: 44 }).add((o.sub ? subLabel : label)(o.label, o.tip), pick, reset),
            [pick, reset]);
    }

    // Whether a row shows: a bool member, as BoolToVisibilityConverter
    // reads it (true shows).
    function showWhile(src, obj, prop, e) {
        function sync() { show(e, obj[prop] === true); }
        sync();
        src.watch(obj, prop, sync);
        return e;
    }

    // A card's head (6650-6661, 6784-6797): the part's glyph (PartIconGlyph,
    // ControllerIcons.xaml 747-755) drawn by the shared KindIcon, which
    // draws a Segoe MDL2 glyph by its stand-in (controls/controls.js), the
    // title with the card's paragraph as its tooltip, the device chip
    // 10 after it, and Reset All docked at the end (QuietResetButton,
    // App.xaml 741), gap the least room before it (its markup margin).
    // A card whose markup draws its own mark in the glyph's place passes it
    // as mark, and one whose chip names the whole controller passes its
    // words as scope. o: { glyph, mark, title, tip, scope, command,
    // resetTip, gap }.
    function cardHead(src, pad, o) {
        var head = h("div", "card-head");
        if (o.mark) head.appendChild(o.mark);
        else {
            var mark = el("span", "part-icon-glyph", null, head);
            if (UI && UI.kindIcon) mark.appendChild(UI.kindIcon(o.glyph, null, 24));
        }
        var title = el("span", "hero-card-title", o.title, head);
        if (o.tip) title.title = o.tip;
        var chip = chipSteel(o.scope || RW.Pad_Scope_Device);
        chip.classList.add("card-head-chip");
        head.appendChild(chip);
        var room = el("span", "card-head-room", null, head);
        room.style.minWidth = (o.gap || 0) + "px";
        var reset = resetAllButton(src, pad, o.command, o.resetTip);
        head.appendChild(reset);
        return head;
    }

    // The mark of the trigger cards (7420-7428, Adaptive Triggers' the
    // same): ZackslyTriggerOuterBodyGeometry (Resources/ControllerIcons.xaml
    // 47), after Zacksly's "Xbox Series Button Icons and Controls" (CC BY
    // 3.0), with two arrows beside it, each filled ember, on a 512 square
    // drawn 26 across (Viewbox Uniform), 1 in and 13 before the title.
    var TRIGGER_BODY = "M404.07,376.92a30.76,30.76,0,0,1-1.95-2.73c-60.72-96.54-25.86-219-17.11-245.72.92-2.79," +
        "15.68-30.76-13.66-35.17-2.54-.38-5-1.09-7.57-1.09H139.45a26.66,26.66,0,0,0-25,17.14c-17.16,45.89-14.79,123-" +
        "14.45,131.94,0,.58.06,1.15.11,1.72C112.4,382.06,233.75,414.53,254.94,419.15a26.82,26.82,0,0,0,5.79.64H385.27a" +
        "26.56,26.56,0,0,0,10.48-2.11C424.22,405.38,408.31,382.29,404.07,376.92Z";
    var TRIGGER_ARROWS = "M445,180 L475,200 L445,220 L455,220 L485,200 L455,180 Z M445,280 L475,300 L445,320 L455,320 " +
        "L485,300 L455,280 Z";

    function triggerMark() {
        var s = svg("svg", { width: 26, height: 26, viewBox: "0 0 512 512", "class": "trigger-mark",
            "aria-hidden": "true", focusable: "false" });
        svg("path", { d: TRIGGER_BODY }, s);
        svg("path", { d: TRIGGER_ARROWS }, s);
        return s;
    }

    // ActivityBar (App.xaml 1254-1275): a track 6 tall on the field fill
    // inside a soft hairline, corners 3, the indicator 1 in with corners
    // 2, in the bar's color, ember unless set. ActivityBarOver (PadPage.xaml
    // 256-268) draws no track, so it lies over another bar. A ProgressBar
    // from 0 to 1: the indicator takes the value's share of the track,
    // the value held to the bar's ends. cls: "raw" (ColdDeepBrush),
    // "over" or "hot" (EmberHotBrush, the level meters). name and help
    // are the bar's name and help text for a screen reader.
    function activityBar(cls, name, help) {
        var bar = h("div", "activity-bar" + (cls ? " " + cls : ""));
        bar.setAttribute("role", "progressbar");
        if (name) bar.setAttribute("aria-label", name);
        if (help) bar.setAttribute("aria-description", help);
        bar.setAttribute("aria-valuemin", "0");
        bar.setAttribute("aria-valuemax", "1");
        var fill = el("div", "activity-fill", null, bar);
        bar.draw = function (v) {
            var t = clamp(numberOr(v, 0), 0, 1);
            fill.style.setProperty("--share", String(t));
            bar.setAttribute("aria-valuenow", String(t));
        };
        bar.draw(0);
        return bar;
    }

    // QuietPlainButton (App.xaml 947-958) as a row's Test button sets it
    // (6906-6912): words 13 in the secondary color on no fill, 30 tall at
    // the least, 10 at its sides, docked at the row's end.
    function quietTest(words, tip) {
        var b = h("button", "ui-button quiet-plain row-test", words);
        b.type = "button";
        b.setAttribute("data-dock", "right");
        if (tip) {
            b.title = tip;
            b.setAttribute("aria-label", tip);
        }
        return b;
    }

    // A test button that runs a method of the box's by name, as the
    // markup's Click handler calls the view model's (PadPage.xaml.cs
    // 4307-4317). The box names the methods it runs in the entry's
    // $commands, so the button rests until it does.
    function methodButton(src, b, obj, method) {
        return commandButton(src, b, obj, method);
    }

    // A command whose CanExecute is the device being online
    // (PadViewModel.cs 8682-8713): the button rests while the box says
    // the device is offline.
    function onlineButton(src, b, pad, command) {
        commandButton(src, b, pad, command);
        function sync() { b.setEnabled(pad.IsDeviceOnline === true); }
        sync();
        src.watch(pad, "IsDeviceOnline", sync);
        return b;
    }

    // The Force Feedback group (PadPage.xaml 6632-7382)

    // The Falcon card (6648-6773): what it binds on the entry.
    var FALCON = ["FalconFeel", "FalconIsJoystick", "FalconIsAim", "FalconSpring", "FalconForceCap", "FalconKickButton",
        "FalconKick", "FalconShake", "FalconBraceButton", "FalconPreloadButton", "FalconGravity"];

    // A Falcon button picker's items (6706-6710): None, then the handle's
    // four buttons.
    var FALCON_BUTTONS = ["Common_None", "Pad_Falcon_Button1", "Pad_Falcon_Button2", "Pad_Falcon_Button3",
        "Pad_Falcon_Button4"];

    function falconButtonRow(src, pad, prop, words, tip) {
        return comboRow(src, pad, { label: words, prop: prop, items: indexItems(FALCON_BUTTONS), byIndex: true,
            minWidth: 220, comboTip: tip, setting: prop });
    }

    // Novint Falcon (6644-6773), shown for a Falcon row (SyncFalconCard,
    // PadPage.xaml.cs 963-967). Its values are whole numbers
    // (PadViewModel.cs 4918-4964).
    function falconCard(src, pad) {
        var card = cardBorder();
        card.classList.add("falcon-card");
        card.appendChild(cardHead(src, pad, {
            glyph: String.fromCharCode(0xE7FC), title: RW.Pad_Falcon_Header, tip: RW.Pad_Falcon_Description,
            command: "ResetFalconAllCommand", resetTip: RW.Pad_Falcon_ResetAll, gap: 12
        }));

        // Feel (6663-6672).
        card.appendChild(comboRow(src, pad, { label: RW.Pad_Falcon_Feel, prop: "FalconFeel",
            items: indexItems(["Pad_Falcon_Feel_Joystick", "Pad_Falcon_Feel_Aim"]), byIndex: true, minWidth: 220,
            comboTip: RW.Pad_Falcon_Feel_Tooltip, setting: "FalconFeel" }));

        // The centering spring, the Joystick feel's (6674-6682).
        card.appendChild(showWhile(src, pad, "FalconIsJoystick", sliderRow(src, pad, { label: RW.Pad_Falcon_Spring,
            prop: "FalconSpring", min: 0, max: 200, int: true, unit: "%", reset: "ResetFalconSpringCommand",
            resetTip: RW.Pad_Falcon_ResetSpring })));

        // The force limit in newtons, whole ones (6684-6693).
        card.appendChild(sliderRow(src, pad, { label: RW.Pad_Falcon_ForceCap, prop: "FalconForceCap", min: 1, max: 8,
            tick: 1, int: true, sliderTip: RW.Pad_Falcon_ForceCap_Tooltip, unit: RW.Pad_Falcon_NewtonsUnit,
            reset: "ResetFalconForceCapCommand", resetTip: RW.Pad_Falcon_ResetForceCap }));

        // More (6695-6771).
        var more = moreRow("Pad.Rumble.Falcon.More", RW.Common_More, RW.Pad_More_Falcon);
        var body = more.body;
        body.appendChild(falconButtonRow(src, pad, "FalconKickButton", RW.Pad_Falcon_KickButton,
            RW.Pad_Falcon_KickButton_Tooltip));
        body.appendChild(sliderRow(src, pad, { label: RW.Pad_Falcon_Kick, prop: "FalconKick", min: 0, max: 200, int: true,
            unit: "%", reset: "ResetFalconKickCommand", resetTip: RW.Pad_Falcon_ResetKick }));
        body.appendChild(sliderRow(src, pad, { label: RW.Pad_Falcon_Shake, prop: "FalconShake", min: 0, max: 200,
            int: true, unit: "%", reset: "ResetFalconShakeCommand", resetTip: RW.Pad_Falcon_ResetShake }));
        // Brace and Preload, the Aim feel's buttons (6733-6759).
        var aim = stack();
        aim.appendChild(falconButtonRow(src, pad, "FalconBraceButton", RW.Pad_Falcon_BraceButton,
            RW.Pad_Falcon_BraceButton_Tooltip));
        aim.appendChild(falconButtonRow(src, pad, "FalconPreloadButton", RW.Pad_Falcon_PreloadButton,
            RW.Pad_Falcon_PreloadButton_Tooltip));
        body.appendChild(showWhile(src, pad, "FalconIsAim", aim));
        body.appendChild(sliderRow(src, pad, { label: RW.Pad_Falcon_Gravity, prop: "FalconGravity", min: 0, max: 200,
            int: true, sliderTip: RW.Pad_Falcon_Gravity_Tooltip, unit: "%", reset: "ResetFalconGravityCommand",
            resetTip: RW.Pad_Falcon_ResetGravity }));
        card.appendChild(more);
        return card;
    }

    // What the Force Feedback card binds on the entry (6782-7086). The two
    // features under More come with it, each once the box sends its own.
    var FORCE = ["ForceOverallGain", "LeftMotorStrength", "RightMotorStrength", "SwapMotors", "TriggerRumbleFold"];
    var MOTOR_LIVE = ["RawLeftMotorDisplay", "RawRightMotorDisplay", "DeviceLeftMotorDisplay", "DeviceRightMotorDisplay"];
    var STEERING_RUMBLE = ["SteeringAngleRumbleEnabled", "SteeringAngleRumbleAxis", "SteeringAngleRumbleMotor",
        "SteeringAngleRumbleStrength", "SteeringAngleRumbleDeadzone"];
    var CONSTANT_FORCE = ["ConstantForceEnabled", "ConstantForceX", "ConstantForceY"];

    // A motor's line in Motor Activity (6830-6879): its name 13 in the
    // tertiary color, the game's pull in a cold bar with what reaches the
    // device in an ember bar over it, and what reaches the device as a live
    // number. The bars' tooltip gives both (6834-6842).
    function motorLine(src, pad, grid, row, words, raw, out) {
        var name = el("span", "motor-name", words, grid);
        name.style.gridRow = String(row);
        var bars = el("div", "motor-bars", null, grid);
        bars.style.gridRow = String(row);
        var cold = activityBar("raw", words, RW.Instr_Raw);
        var ember = activityBar("over", words, RW.Instr_Out);
        bars.appendChild(cold);
        bars.appendChild(ember);
        var number = el("span", "live-number", null, grid);
        number.style.gridRow = String(row);
        function draw() {
            cold.draw(pad[raw]);
            ember.draw(pad[out]);
            number.textContent = percentText(pad[out]);
            // Five runs, which the markup's line breaks set a space apart
            // (6835-6841).
            bars.title = [RW.Instr_Raw, percentText(pad[raw]), "  ", RW.Instr_Out, percentText(pad[out])].join(" ");
        }
        draw();
        src.watch(pad, [raw, out], function () { src.frame(draw); });
    }

    // The live view (6812-6885): Motor Activity over the two motors' lines,
    // and Test Rumble at its right.
    function motorWell(src, pad) {
        var well = h("div", "live-well motor-well");
        var lines = el("div", "motor-lines", null, well);
        el("span", "stat-label motor-title", RW.Pad_MotorActivity, lines);
        motorLine(src, pad, lines, 2, RW.Pad_LeftMotorLabel, "RawLeftMotorDisplay", "DeviceLeftMotorDisplay");
        motorLine(src, pad, lines, 3, RW.Pad_RightMotorLabel, "RawRightMotorDisplay", "DeviceRightMotorDisplay");
        var test = h("button", "ui-button motor-test", RW.Pad_TestRumble);
        test.type = "button";
        well.appendChild(onlineButton(src, test, pad, "TestRumbleCommand"));
        return well;
    }

    // A motor's gain and its Test (6895-6931). Test fires the motor alone
    // (LeftMotor_Click and RightMotor_Click, PadPage.xaml.cs 4307-4317).
    function motorRow(src, pad, words, prop, reset, resetTip, method, testTip) {
        var row = sliderRow(src, pad, { label: words, prop: prop, int: true, unit: "%", reset: reset, resetTip: resetTip });
        row.add(methodButton(src, quietTest(RW.Pad_RumbleAudio_Test, testTip), pad, method));
        return row;
    }

    // The Constant Force grid (7020-7062): a disc to drag in, its quarter
    // lines dashed and its center lines solid, the ring, and the force as a
    // line from the center to a dot. Positions go through
    // SignedNormToCanvasConverter (Converter/SignedNormToCanvasConverter.cs
    // 23-54): (v + 1) / 2 of the side less half the dot, held to the side.
    function canvasPos(v, dim, dot) {
        if (typeof v !== "number" || !isFinite(v)) return 0;
        var half = dot / 2;
        return clamp((clamp(v, -1, 1) + 1) * 0.5 * dim - half, -half, dim - half);
    }

    function constantForceGrid(src, pad) {
        var border = h("div", "constant-force-pad");
        var plot = svg("svg", { width: 200, height: 200, viewBox: "0 0 200 200", "class": "constant-force-plot" });
        border.appendChild(plot);
        svg("ellipse", { cx: 100, cy: 100, rx: 100, ry: 100, "class": "cf-disc" }, plot);
        [[50, 0, 50, 200], [150, 0, 150, 200], [0, 50, 200, 50], [0, 150, 200, 150]].forEach(function (p) {
            svg("line", { x1: p[0], y1: p[1], x2: p[2], y2: p[3], "class": "cf-quarter" }, plot);
        });
        svg("line", { x1: 100, y1: 0, x2: 100, y2: 200, "class": "cf-center" }, plot);
        svg("line", { x1: 0, y1: 100, x2: 200, y2: 100, "class": "cf-center" }, plot);
        svg("ellipse", { cx: 100, cy: 100, rx: 98, ry: 98, "class": "cf-ring" }, plot);
        var force = svg("line", { x1: 100, y1: 100, x2: 100, y2: 100, "class": "cf-force" }, plot);
        var dot = svg("ellipse", { rx: 6.5, ry: 6.5, "class": "cf-dot" }, plot);
        function draw() {
            force.setAttribute("x2", canvasPos(pad.ConstantForceX, 200, 0));
            force.setAttribute("y2", canvasPos(pad.ConstantForceY, 200, 0));
            dot.setAttribute("cx", canvasPos(pad.ConstantForceX, 200, 13) + 6.5);
            dot.setAttribute("cy", canvasPos(pad.ConstantForceY, 200, 13) + 6.5);
        }
        draw();
        src.watch(pad, ["ConstantForceX", "ConstantForceY"], function () { src.frame(draw); });

        // The drag (PadPage.xaml.cs 4328-4372): the pointer held in the
        // border, 4 in for its padding, across the 200 of the drawing to
        // -1 and 1 on each axis. Nothing is written while the force is off.
        var held = false, pending = null;
        function apply(e) {
            if (pad.ConstantForceEnabled !== true) return;
            var r = border.getBoundingClientRect();
            var x = (e.clientX - r.left - 4) / 200 * 2 - 1, y = (e.clientY - r.top - 4) / 200 * 2 - 1;
            pending = [clamp(x, -1, 1), clamp(y, -1, 1)];
            src.frame(send);
        }
        function send() {
            if (!pending) return;
            src.set(pad, "ConstantForceX", pending[0]);
            src.set(pad, "ConstantForceY", pending[1]);
            pending = null;
        }
        border.addEventListener("pointerdown", function (e) {
            if (e.button !== 0) return;
            held = true;
            border.setPointerCapture(e.pointerId);
            apply(e);
            e.preventDefault();
        });
        border.addEventListener("pointermove", function (e) { if (held) apply(e); });
        function release(e) {
            if (!held) return;
            held = false;
            if (border.hasPointerCapture(e.pointerId)) border.releasePointerCapture(e.pointerId);
        }
        border.addEventListener("pointerup", release);
        border.addEventListener("lostpointercapture", function () { held = false; });
        return border;
    }

    // Constant Force (7007-7084): its switch, and under it while it is on
    // the grid, what it does, and the two numbers the drag sets, to two
    // places (StringFormat=F2).
    function constantForceRows(src, pad) {
        var col = stack("constant-force-rows");
        col.appendChild(switchRow(src, pad, { label: RW.Pad_ConstantForce_Toggle, tip: RW.Pad_ConstantForce_Description,
            prop: "ConstantForceEnabled", switchTip: RW.Pad_ConstantForce_Description, setting: "ConstantForceEnabled" }));
        var on = stack();
        var line = el("div", "constant-force-line", null, on);
        line.appendChild(constantForceGrid(src, pad));
        el("div", "card-description constant-force-words", RW.Pad_ConstantForce_Position, line);
        function two(v) { return fixedF(v, 2); }
        on.appendChild(sliderRow(src, pad, { label: RW.Pad_ConstantForce_X, prop: "ConstantForceX", min: -1, max: 1,
            tick: 0.01, small: 0.01, large: 0.1, format: two, sub: true, reset: "ResetConstantForceXCommand",
            resetTip: RW.Pad_ResetConstantForceX }));
        on.appendChild(sliderRow(src, pad, { label: RW.Pad_ConstantForce_Y, prop: "ConstantForceY", min: -1, max: 1,
            tick: 0.01, small: 0.01, large: 0.1, format: two, sub: true, reset: "ResetConstantForceYCommand",
            resetTip: RW.Pad_ResetConstantForceY }));
        col.appendChild(showWhile(src, pad, "ConstantForceEnabled", on));
        return col;
    }

    // Steering Angle Rumble (6953-7005): its switch, and its settings under
    // it while it is on.
    function steeringRumbleRows(src, pad) {
        var col = stack("steering-rumble-rows");
        col.appendChild(switchRow(src, pad, { label: RW.Pad_SteeringAngleRumble_Enable,
            tip: RW.Pad_SteeringAngleRumble_Description, prop: "SteeringAngleRumbleEnabled",
            switchTip: RW.Pad_SteeringAngleRumble_Description, reset: "ResetSteeringAngleRumbleEnabledCommand",
            resetTip: RW.Pad_SteeringAngleRumble_ResetEnable }));
        var on = stack();
        on.appendChild(settingRow({ minHeight: 44 }).add(
            subLabel(RW.Pad_SteeringAngleRumble_Axis),
            combo(src, pad, "SteeringAngleRumbleAxis", indexItems(["Pad_SteeringAngleRumble_LX",
                "Pad_SteeringAngleRumble_LY", "Pad_SteeringAngleRumble_RX", "Pad_SteeringAngleRumble_RY"]),
                { minWidth: 220, label: RW.Pad_SteeringAngleRumble_Axis, byIndex: true }),
            settingReset(src, pad, "ResetSteeringAngleRumbleAxisCommand", RW.Pad_SteeringAngleRumble_Axis)));
        on.appendChild(settingRow({ minHeight: 44 }).add(
            subLabel(RW.Pad_SteeringAngleRumble_Motor),
            combo(src, pad, "SteeringAngleRumbleMotor", indexItems(["Pad_SteeringAngleRumble_MotorSplit",
                "Pad_LeftMotorLabel", "Pad_RightMotorLabel"]),
                { minWidth: 220, label: RW.Pad_SteeringAngleRumble_Motor, byIndex: true }),
            settingReset(src, pad, "ResetSteeringAngleRumbleMotorCommand", RW.Pad_SteeringAngleRumble_Motor)));
        on.appendChild(sliderRow(src, pad, { label: RW.Pad_AT_Strength, prop: "SteeringAngleRumbleStrength", min: 0,
            max: 100, int: true, unit: "%", sub: true, reset: "ResetSteeringAngleRumbleStrengthCommand",
            resetTip: RW.Pad_SteeringAngleRumble_ResetStrength }));
        on.appendChild(sliderRow(src, pad, { label: RW.Pad_SteeringAngleRumble_Deadzone,
            prop: "SteeringAngleRumbleDeadzone", min: 0, max: 25, int: true, unit: "%", sub: true,
            reset: "ResetSteeringAngleRumbleDeadzoneCommand", resetTip: RW.Pad_SteeringAngleRumble_ResetDeadzone }));
        col.appendChild(showWhile(src, pad, "SteeringAngleRumbleEnabled", on));
        return col;
    }

    // The sizes at which the Fluent stand-ins of a feature line's glyphs
    // draw the glyph's ink (FoldCard's data-size, controls/controls.js,
    // drawIcon). The line draws E767 and E72A in Segoe Fluent Icons at 18
    // (ControllerIcons.xaml 884-889), whose ink there is 18 by 15.17 and 18
    // by 16.88 (SegoeIcons.ttf). Speaker224's ink is 0.832 by 0.750 of its
    // box, and the page draws it at 20.22 wherever it stands for E767, which
    // inks E767's 15.17 down and 16.82 across. ArrowRight24's is 0.749
    // across, so at 24 it is 18 across.
    var SPEAKER_SIZE = "20.22", ARROW_SIZE = "24";

    // A sound-driven line in a card's tray (7088-7166 under Force Feedback,
    // 7603-7679 under Impulse Triggers): a FoldCard with E767 for its icon,
    // its own switch with that switch's reset, lit while the switch is on
    // (IsOn), Reset All in its head, and its rows under it, which rest
    // while the switch is off (IsEnabled). Sensitivity goes to a tenth (F1)
    // and the cutoff to a whole hertz (F0), and each motor's share is a
    // whole percent. The level meter's row comes once the box sends the
    // meter, as long as the sliders over it, 280 at the most. o: { key,
    // header, hint, description, on, onWords, resetAll, resetAllTip, rows,
    // level, levelWords }, rows the four rows' [words, member, reset
    // command, its tooltip] in the markup's order.
    function audioLine(src, pad, o) {
        var sw = h("span", "fold-switch");
        sw.appendChild(switchCheck(src, pad, o.on, o.onWords));
        sw.appendChild(settingReset(src, pad, "ResetSettingCommand", o.onWords, o.on));
        var line = foldCard(src, {
            key: o.key, header: o.header, hint: o.hint, description: o.description, symbol: "Speaker224", sw: sw,
            action: resetAllButton(src, pad, o.resetAll, o.resetAllTip)
        });
        line.setAttribute("data-size", SPEAKER_SIZE);
        var r = o.rows, rows = [
            sliderRow(src, pad, { label: r[0][0], prop: r[0][1], min: 1, max: 60, tick: 0.1,
                format: function (v) { return fixedF(v, 1); }, reset: r[0][2], resetTip: r[0][3] }),
            sliderRow(src, pad, { label: r[1][0], prop: r[1][1], min: 20, max: 2000, tick: 1,
                format: function (v) { return fixedF(v, 0); }, reset: r[1][2], resetTip: r[1][3] }),
            sliderRow(src, pad, { label: r[2][0], prop: r[2][1], int: true, unit: "%", reset: r[2][2],
                resetTip: r[2][3] }),
            sliderRow(src, pad, { label: r[3][0], prop: r[3][1], int: true, unit: "%", reset: r[3][2],
                resetTip: r[3][3] })
        ];
        if (sent(pad, o.level)) rows.push(levelRow(src, pad, o.level, o.levelWords));
        rows.forEach(function (row) { line.body.appendChild(row); });
        function rest() {
            var on = pad[o.on] === true;
            line.setOn(on);
            rows.forEach(function (row) { row.setEnabled(on); });
        }
        rest();
        src.watch(pad, o.on, rest);
        return line;
    }

    // Audio Rumble (7088-7166), Force Feedback's.
    var AUDIO_RUMBLE = ["AudioRumbleEnabled", "AudioRumbleSensitivity", "AudioRumbleCutoffHz", "AudioRumbleLeftMotor",
        "AudioRumbleRightMotor"];

    function audioRumbleLine(src, pad) {
        return audioLine(src, pad, {
            key: "Pad.Rumble.Audio", header: RW.Settings_AudioRumble, hint: RW.Pad_AudioRumble_FoldHint,
            description: RW.Settings_AudioRumbleDesc, on: "AudioRumbleEnabled", onWords: RW.Settings_AudioRumble_Enable,
            resetAll: "ResetAudioRumbleAllCommand", resetAllTip: RW.Pad_ResetAudioRumble,
            rows: [
                [RW.Settings_AudioRumble_Sensitivity, "AudioRumbleSensitivity", "ResetAudioSensitivityCommand",
                    RW.Pad_ResetAudioSensitivity],
                [RW.Settings_AudioRumble_Cutoff, "AudioRumbleCutoffHz", "ResetAudioCutoffCommand", RW.Pad_ResetAudioCutoff],
                [RW.Settings_AudioRumble_LeftMotor, "AudioRumbleLeftMotor", "ResetAudioLeftMotorCommand",
                    RW.Pad_ResetAudioLeftMotor],
                [RW.Settings_AudioRumble_RightMotor, "AudioRumbleRightMotor", "ResetAudioRightMotorCommand",
                    RW.Pad_ResetAudioRightMotor]
            ],
            level: "AudioRumbleLevelMeter", levelWords: RW.Settings_AudioRumble_Level
        });
    }

    // A level meter's row (7152-7164, 7666-7676): the label, and the meter
    // standing where the sliders over it stand, as long as they are, 280
    // at the most (SettingRow.Fills), 4 under the row over it.
    function levelRow(src, pad, prop, words) {
        var meter = levelBar(words);
        meter.setAttribute("data-fills", "");
        var row = settingRow({}).add(label(words), meter);
        row.classList.add("level-row");
        function draw() { meter.draw(pad[prop]); }
        draw();
        src.watch(pad, prop, function () { src.frame(draw); });
        return enabling(row, []);
    }

    // The trigger routing members (PadViewModel.cs 4560-4809), each side's.
    function routeMembers(side) {
        var p = side + "TriggerRoute";
        return [p + "Source", p + "Mode", p + "Scale", p + "Activator", p + "ActivatorMode", p + "ActivatorSelectedInput",
            p + "ActivatorRecordButtonIcon", p + "ActivatorRecordButtonText"];
    }

    // The picker of a trigger's activator (7232-7255, 7323-7346): the
    // slot's inputs by DisplayName, each device's under its name
    // (SlotAvailableInputsView, grouped on DeviceLabel, PadViewModel.cs
    // 1514-1530), in the order the devices first come, 260 at the least and
    // 4 in. The input picked is the side's ActivatorSelectedInput, which the
    // box finds in the list (PadViewModel.cs 4617-4647) and sends as a
    // mention of that entry. A pick writes the entry. Over it while no
    // input is picked, the saved input in words (PickerWords, 434-451).
    // The picker does not offer the inputs the page leaves out, nor those the
    // slot's device filter hides (padforge.pad.leftOutInput and pickerFilter
    // in pages/pad.js).
    function routePicker(src, pad, side) {
        var selected = side + "TriggerRouteActivatorSelectedInput";
        var select = h("select", "route-picker");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", RW.Pad_TriggerRouting_Activator);
        function choose() {
            var c = pad[selected];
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
                var name = c.DeviceLabel == null ? "" : String(c.DeviceLabel);
                var g = groups[name];
                if (!g) {
                    g = groups[name] = el("optgroup", null, null, select);
                    g.label = name;
                }
                el("option", null, c.DisplayName == null ? "" : String(c.DisplayName), g).value = String(c.$id);
            });
            choose();
        }
        fill();
        select.addEventListener("change", function () {
            var c = list(pad.SlotAvailableInputs).filter(function (x) {
                return !!x && typeof x === "object" && String(x.$id) === select.value;
            })[0];
            if (!c) return;
            src.set(pad, selected, c);
            src.settle(pad, selected, choose);
        });
        K.endsRecording(src, select, pad, selected);
        src.watch(pad, "SlotAvailableInputs", fill);
        src.offs.push(global.padforge.pad.pickerFilter.follow(pad, fill));
        src.watch(pad, selected, choose);
        return select;
    }

    // What the picker's box reads while its list has no item for the saved
    // input (InputWordsConverter, Converter/InputWordsConverter.cs 16-23): the
    // input in words, which the box makes with PadForge's own resolver
    // (model/InputWords.cs), or Unassigned with none saved.
    function inputWords(words) {
        return typeof words === "string" && words !== "" ? words : RW.Common_Unassigned;
    }

    // Record (7256-7260, 7347-7351): EmberIconButtonHot with the box's glyph
    // in ember, Record while it waits and Stop while it records
    // (PadViewModel.cs 4649-4652), the box's words its tooltip. The glyphs
    // are Segoe MDL2's, drawn by their Fluent stand-ins at the size that
    // gives the same ink: E7C8's is 0.625 of the em and E71A's
    // 0.875 (segmdl2.ttf), each stand-in's 0.832 of its box, at the
    // button's 14.
    var RECORD_GLYPHS = {};
    RECORD_GLYPHS[String.fromCharCode(0xE7C8)] = { symbol: "Record24", size: 10.5 };
    RECORD_GLYPHS[String.fromCharCode(0xE71A)] = { symbol: "RecordStop24", size: 14.7 };

    function recordButton(src, pad, side) {
        var icon = side + "TriggerRouteActivatorRecordButtonIcon", text = side + "TriggerRouteActivatorRecordButtonText";
        var b = h("button", "ui-button icon icon-hot route-record");
        b.type = "button";
        b.setAttribute("data-records", "");
        var drawn = null;
        function draw() {
            var g = RECORD_GLYPHS[pad[icon]] || null;
            if (g !== drawn) {
                drawn = g;
                b.textContent = "";
                if (g && UI && UI.symbol) {
                    var s = UI.symbol(g.symbol, g.size);
                    s.classList.add("route-record-glyph");
                    b.appendChild(s);
                }
            }
            var words = pad[text];
            if (typeof words === "string" && words) {
                b.title = words;
                b.setAttribute("aria-label", words);
            } else {
                b.removeAttribute("title");
                b.removeAttribute("aria-label");
            }
        }
        draw();
        src.watch(pad, [icon, text], draw);
        return commandButton(src, b, pad, side + "TriggerRouteActivatorRecordCommand");
    }

    // A trigger's rows (7194-7280, 7285-7373): a group named for the
    // trigger, its title, then Source, Mode, Scale, the activator with the
    // picked input's device under it, and the activator's mode. The
    // pickers of names write the item's Tag (SelectedValuePath). Both
    // triggers' six pickers are one width group, TriggerRoutingCombos
    // (7202, 7215, 7272, 7293, 7306, 7363).
    function routeRows(src, pad, side) {
        var p = side + "TriggerRoute", name = side === "Left" ? RW.Pad_TriggerRouting_LeftTrigger
            : RW.Pad_TriggerRouting_RightTrigger;
        var group = bareGroup(name);
        var col = el("div", "stack-panel", null, group);
        var title = el("div", "card-subsection-title route-title", name, col);
        if (side === "Right") title.classList.add("second");
        col.appendChild(comboRow(src, pad, { label: RW.Pad_TriggerRouting_Source, prop: p + "Source", minWidth: 260,
            group: "TriggerRoutingCombos",
            items: tagItems([["Pad_TriggerRouting_Source_None", "None"], ["Pad_TriggerRouting_Source_MainLeft", "MainLeft"],
                ["Pad_TriggerRouting_Source_MainRight", "MainRight"], ["Pad_TriggerRouting_Source_MaxOfBoth", "MaxOfBoth"],
                ["Pad_TriggerRouting_Source_SumOfBoth", "SumOfBoth"]]),
            reset: "Reset" + side + "TriggerRouteSourceCommand", resetTip: RW.Pad_ResetTriggerRouteSource }));
        col.appendChild(comboRow(src, pad, { label: RW.Pad_TriggerRouting_Mode, prop: p + "Mode", minWidth: 260,
            group: "TriggerRoutingCombos",
            items: tagItems([["Pad_TriggerRouting_Mode_Off", "Off"], ["Pad_TriggerRouting_Mode_Duplicate", "Duplicate"],
                ["Pad_TriggerRouting_Mode_Redirect", "Redirect"]]),
            reset: "Reset" + side + "TriggerRouteModeCommand", resetTip: RW.Pad_ResetTriggerRouteMode }));
        col.appendChild(sliderRow(src, pad, { label: RW.Pad_TriggerRouting_Scale, prop: p + "Scale", min: 0, max: 200,
            small: 1, large: 10, int: true, unit: "%", reset: "Reset" + side + "TriggerRouteScaleCommand",
            resetTip: RW.Pad_ResetTriggerRouteScale }));

        var grid = h("div", "picker-grid");
        grid.appendChild(routePicker(src, pad, side));
        var words = el("span", "picker-words", null, grid);
        col.appendChild(settingRow({ minHeight: 44 }).add(
            label(RW.Pad_TriggerRouting_Activator), grid, recordButton(src, pad, side),
            resetButton(src, pad, "Reset" + side + "TriggerRouteActivatorCommand", RW.Pad_ResetTriggerRouteActivator)));
        var device = el("div", "route-device-line", null, col);
        function drawWords() {
            var c = pad[p + "ActivatorSelectedInput"], picked = !!c && typeof c === "object";
            show(words, !picked);
            words.textContent = picked ? "" : inputWords(pad[p + "ActivatorWords"]);
            show(device, picked);
            device.textContent = picked && c.DeviceLabel != null ? String(c.DeviceLabel) : "";
        }
        drawWords();
        src.watch(pad, [p + "ActivatorSelectedInput", p + "ActivatorWords"], drawWords);

        col.appendChild(comboRow(src, pad, { label: RW.Pad_TriggerRouting_ActivatorMode, prop: p + "ActivatorMode",
            minWidth: 260, group: "TriggerRoutingCombos", items: tagItems([["Settings_GyroAimEngageMode_Hold", "Hold"],
                ["Settings_GyroAimEngageMode_Toggle", "Toggle"],
                ["Pad_GyroActivation_Release", "ReleaseToEngage"],
                ["Pad_TriggerRouting_ActivatorMode_AlwaysOn", "AlwaysOn"]]),
            reset: "Reset" + side + "TriggerRouteActivatorModeCommand", resetTip: RW.Pad_ResetTriggerRouteActivatorMode }));
        return group;
    }

    // Trigger Routing (7168-7375): a line in the tray, lit while either
    // trigger takes rumble from a source (IsTriggerRoutingOn), which its
    // value says, On or Off (OnOffTextConverter), and the two triggers'
    // rows under it. Its icon is E72A, a straight arrow, drawn by its
    // Fluent stand-in, ArrowRight24.
    function triggerRoutingLine(src, pad) {
        var line = foldCard(src, {
            key: "Pad.Rumble.TriggerRouting", header: RW.Pad_TriggerRouting_Header, hint: RW.Pad_TriggerRouting_FoldHint,
            description: RW.Pad_TriggerRouting_Description, symbol: "ArrowRight24",
            action: resetAllButton(src, pad, "ResetTriggerRouteCardCommand", RW.Pad_ResetTriggerRouting)
        });
        line.setAttribute("data-size", ARROW_SIZE);
        line.body.appendChild(routeRows(src, pad, "Left"));
        line.body.appendChild(routeRows(src, pad, "Right"));
        function summary() {
            var on = pad.IsTriggerRoutingOn === true;
            line.setOn(on);
            line.setSummary(on ? RW.Common_On : RW.Common_Off);
        }
        summary();
        src.watch(pad, "IsTriggerRoutingOn", summary);
        return line;
    }

    // The Force Feedback card (6775-7378).
    function forceCard(src, pad, fact) {
        var card = cardBorder();
        card.classList.add("force-card");
        card.appendChild(cardHead(src, pad, {
            glyph: String.fromCharCode(0xE877), title: RW.Pad_ForceFeedback_Header, tip: RW.Pad_ForceFeedback_Subtitle,
            command: "ResetForceAllCommand", resetTip: RW.Pad_ResetForceFeedback
        }));

        // Overall Gain, and the motors' live activity beside it or under it
        // (6799-6886).
        var settings = stack();
        settings.appendChild(sliderRow(src, pad, { label: RW.Pad_OverallGain, prop: "ForceOverallGain", int: true, unit: "%",
            reset: "ResetOverallGainCommand", resetTip: RW.Pad_ResetOverallGain }));
        card.appendChild(sentAll(pad, MOTOR_LIVE) ? liveBody(src, settings, motorWell(src, pad)) : settings);

        // More (6888-7086), with the tray under it.
        var more = moreRow("Pad.Rumble.ForceFeedback.More", RW.Common_More, RW.Pad_More_ForceFeedback, false);
        var body = more.body;
        body.appendChild(motorRow(src, pad, RW.Pad_LeftMotorLabel, "LeftMotorStrength", "ResetLeftMotorCommand",
            RW.Pad_ResetLeftMotor, "FireTestLeftMotor", RW.Pad_TestLeftMotor));
        body.appendChild(motorRow(src, pad, RW.Pad_RightMotorLabel, "RightMotorStrength", "ResetRightMotorCommand",
            RW.Pad_ResetRightMotor, "FireTestRightMotor", RW.Pad_TestRightMotor));
        // The trigger rumble fold, for a device with rumble motors and no
        // trigger motors (PadPage.xaml.cs 1403-1405).
        var fold = switchRow(src, pad, { label: RW.Pad_TriggerRumbleFold, prop: "TriggerRumbleFold",
            switchTip: RW.Pad_TriggerRumbleFold_Tooltip, setting: "TriggerRumbleFold" });
        show(fold, fact("hasRumble") && !fact("hasImpulseTriggers"));
        body.appendChild(fold);
        // Swap Motors, hidden for a haptic mouse, keyboard or the Razer
        // Sensa row (PadPage.xaml.cs 1411-1412).
        var swap = switchRow(src, pad, { label: RW.Pad_SwapMotors, prop: "SwapMotors", setting: "SwapMotors" });
        show(swap, !fact("hasPeripheralHaptics"));
        body.appendChild(swap);
        // Steady Rumble (6963-6969), on a 2026 Steam Controller alone: its
        // grips play the rumble in one stream with a game's haptics, which
        // its own rumble cuts off.
        var cfg = pad.DeviceConfig;
        if (cfg && typeof cfg === "object" && sent(cfg, "SteadyGripRumble"))
            body.appendChild(showWhile(src, pad, "SelectedDeviceHasSampledGrips", switchRow(src, cfg, { label: RW.Pad_SteadyRumble,
                prop: "SteadyGripRumble", switchTip: RW.Pad_SteadyRumble_Tooltip, own: "ResetSteadyGripRumbleCommand" })));
        if (sentAll(pad, STEERING_RUMBLE)) body.appendChild(steeringRumbleRows(src, pad));
        if (sentAll(pad, CONSTANT_FORCE)) body.appendChild(constantForceRows(src, pad));
        card.appendChild(more);

        // The tray (7087-7376).
        var tray = foldTray();
        if (sentAll(pad, AUDIO_RUMBLE)) tray.appendChild(audioRumbleLine(src, pad));
        var routes = routeMembers("Left").concat(routeMembers("Right"), ["IsTriggerRoutingOn", "SlotAvailableInputs"]);
        if (sentAll(pad, routes)) tray.appendChild(triggerRoutingLine(src, pad));
        if (tray.children.length) card.appendChild(tray);
        else more.removeAttribute("data-foot");
        return card;
    }

    // The group (6632-7382), shown for a device with force feedback
    // (PadPage.xaml.cs 1242): where the rumble goes for a haptic
    // peripheral (1258-1264), the Falcon's card for a Falcon row, and the
    // Force Feedback card.
    function forceGroup(src, pad, fact) {
        if (!fact("hasForceFeedback") || !sentAll(pad, FORCE)) return null;
        var group = bareGroup(RW.Pad_ForceFeedback_Header, "TabForceFeedback");
        var col = el("div", "stack-panel", null, group);
        var caps = pad.SelectedDeviceCaps, route = caps && typeof caps.peripheralHapticsRoute === "string"
            ? caps.peripheralHapticsRoute : "";
        var routeLine = el("div", "peripheral-route", route, col);
        show(routeLine, route !== "");
        if (fact("falconRow") && sentAll(pad, FALCON)) col.appendChild(falconCard(src, pad));
        col.appendChild(forceCard(src, pad, fact));
        return group;
    }

    // The Impulse Triggers group (PadPage.xaml 7384-7685)

    // What the card binds on the entry (7417-7600). Constant Trigger Force,
    // the live view and the audio line come with it, each once the box
    // sends its own.
    var IMPULSE = ["ImpulseOverallGain", "ImpulseLeftStrength", "ImpulseRightStrength", "ImpulseSwapTriggers",
        "AtVibrationToImpulse"];
    var IMPULSE_LIVE = ["DeviceLeftTriggerMotorDisplay", "DeviceRightTriggerMotorDisplay"];
    var CONSTANT_TRIGGER = ["ConstantTriggerForceEnabled", "ConstantTriggerForceLeft", "ConstantTriggerForceRight"];
    var AUDIO_TRIGGERS = ["AudioRumbleTriggersEnabled", "AudioRumbleTriggersSensitivity", "AudioRumbleTriggersCutoffHz",
        "AudioRumbleLeftTrigger", "AudioRumbleRightTrigger"];

    // FlydigiApexModel by name, as the box sends it in SelectedDeviceCaps
    // (PadPage.xaml.cs 1202, PadForge.Engine/Flydigi/FlydigiApexProtocol.cs 7-17):
    // None unless it sends another.
    function flydigiModel(pad) {
        var c = pad.SelectedDeviceCaps;
        return c && typeof c === "object" && typeof c.flydigiModel === "string" ? c.flydigiModel : "None";
    }

    // A game mod's line over a trigger card (7399-7408, 7697): ember words,
    // wrapped, 12 over the card, shown while the box's text is not empty
    // (StringToVisibilityConverter).
    function gameModLine(src, pad, prop) {
        var line = h("div", "game-mod-line");
        function sync() {
            var words = typeof pad[prop] === "string" ? pad[prop] : "";
            line.textContent = words;
            show(line, words !== "");
        }
        sync();
        src.watch(pad, prop, sync);
        return line;
    }

    // A trigger motor's line in Motor Activity (7472-7493): its name 13 in
    // the tertiary color, what reaches the motor in an ember bar whose
    // tooltip gives it as a whole percent (StringFormat=P0), and the same
    // as a live number.
    function impulseLine(src, pad, grid, row, words, prop) {
        var name = el("span", "motor-name", words, grid);
        name.style.gridRow = String(row);
        var bars = el("div", "motor-bars", null, grid);
        bars.style.gridRow = String(row);
        var bar = activityBar(null, words);
        bars.appendChild(bar);
        var number = el("span", "live-number", null, grid);
        number.style.gridRow = String(row);
        function draw() {
            var v = pad[prop];
            bar.draw(v);
            number.textContent = percentText(v);
            bars.title = percentText(v);
        }
        draw();
        src.watch(pad, prop, function () { src.frame(draw); });
    }

    // The live view (7454-7496): Motor Activity over the two trigger
    // motors' lines. The well's second column holds nothing here.
    function impulseWell(src, pad) {
        var well = h("div", "live-well motor-well");
        var lines = el("div", "motor-lines", null, well);
        el("span", "stat-label motor-title", RW.Pad_ImpulseTriggers_MotorActivity, lines);
        impulseLine(src, pad, lines, 2, RW.Pad_ImpulseTriggers_LeftTrigger, "DeviceLeftTriggerMotorDisplay");
        impulseLine(src, pad, lines, 3, RW.Pad_ImpulseTriggers_RightTrigger, "DeviceRightTriggerMotorDisplay");
        return well;
    }

    // A trigger motor's gain and its Test (7506-7542). Test runs the box's
    // command, which waits on the device being online (PadViewModel.cs
    // 8703-8713).
    function impulseRow(src, pad, side) {
        var left = side === "Left";
        var row = sliderRow(src, pad, {
            label: left ? RW.Pad_ImpulseTriggers_LeftTrigger : RW.Pad_ImpulseTriggers_RightTrigger,
            prop: "Impulse" + side + "Strength", int: true, unit: "%", reset: "ResetImpulse" + side + "Command",
            resetTip: left ? RW.Pad_ResetImpulseLeft : RW.Pad_ResetImpulseRight
        });
        var tip = left ? RW.Pad_ImpulseTriggers_TestLeftTrigger : RW.Pad_ImpulseTriggers_TestRightTrigger;
        row.add(onlineButton(src, quietTest(RW.Pad_RumbleAudio_Test, tip), pad, "Test" + side + "ImpulseTriggerCommand"));
        return row;
    }

    // Constant Trigger Force (7563-7598): its switch, what it does the
    // tooltip of the switch and of its label, and under it while it is on
    // the force on each trigger, 0 to 1 by hundredths, to two places (F2).
    function constantTriggerRows(src, pad) {
        var col = stack("constant-trigger-rows");
        col.appendChild(switchRow(src, pad, { label: RW.Pad_ConstantTriggerForce_Toggle,
            tip: RW.Pad_ConstantTriggerForce_Description, prop: "ConstantTriggerForceEnabled",
            switchTip: RW.Pad_ConstantTriggerForce_Description, setting: "ConstantTriggerForceEnabled" }));
        var on = stack();
        function two(v) { return fixedF(v, 2); }
        on.appendChild(sliderRow(src, pad, { label: RW.Pad_ConstantTriggerForce_Left, prop: "ConstantTriggerForceLeft",
            min: 0, max: 1, tick: 0.01, small: 0.01, large: 0.1, format: two, sub: true, reset: "ResetConstantTriggerLeftCommand",
            resetTip: RW.Pad_ResetConstantTriggerLeft }));
        on.appendChild(sliderRow(src, pad, { label: RW.Pad_ConstantTriggerForce_Right, prop: "ConstantTriggerForceRight",
            min: 0, max: 1, tick: 0.01, small: 0.01, large: 0.1, format: two, sub: true, reset: "ResetConstantTriggerRightCommand",
            resetTip: RW.Pad_ResetConstantTriggerRight }));
        col.appendChild(showWhile(src, pad, "ConstantTriggerForceEnabled", on));
        return col;
    }

    // Audio Trigger Rumble (7601-7680), the card's tray of one line.
    function audioTriggersLine(src, pad) {
        return audioLine(src, pad, {
            key: "Pad.Rumble.AudioTriggers", header: RW.Pad_AudioTriggerRumble_Header,
            hint: RW.Pad_AudioTriggerRumble_FoldHint, description: RW.Pad_AudioTriggerRumble_Description,
            on: "AudioRumbleTriggersEnabled", onWords: RW.Pad_AudioTriggerRumble_Toggle,
            resetAll: "ResetAudioTriggerRumbleAllCommand", resetAllTip: RW.Pad_ResetAudioTriggerRumble,
            rows: [
                [RW.Pad_AudioTriggerRumble_Sensitivity, "AudioRumbleTriggersSensitivity",
                    "ResetAudioTriggerSensitivityCommand", RW.Pad_ResetAudioTriggerSensitivity],
                [RW.Pad_AudioTriggerRumble_Cutoff, "AudioRumbleTriggersCutoffHz", "ResetAudioTriggerCutoffCommand",
                    RW.Pad_ResetAudioTriggerCutoff],
                [RW.Pad_AudioTriggerRumble_LeftTrigger, "AudioRumbleLeftTrigger", "ResetAudioLeftTriggerCommand",
                    RW.Pad_ResetAudioLeftTrigger],
                [RW.Pad_AudioTriggerRumble_RightTrigger, "AudioRumbleRightTrigger", "ResetAudioRightTriggerCommand",
                    RW.Pad_ResetAudioRightTrigger]
            ],
            level: "AudioRumbleTriggersLevelMeter", levelWords: RW.Pad_AudioTriggerRumble_Level
        });
    }

    // The Impulse Triggers card (7417-7682). Its title's tooltip says what
    // the card drives, which is other words on a Flydigi pad, and a Flydigi
    // pad has no Translate Adaptive Trigger Vibrations row
    // (PadPage.xaml.cs 1274-1284).
    function impulseCard(src, pad, flydigi) {
        var card = cardBorder();
        card.classList.add("impulse-card");
        card.appendChild(cardHead(src, pad, {
            mark: triggerMark(), title: RW.Pad_ImpulseTriggers_Header,
            tip: flydigi ? RW.Pad_ImpulseTriggers_Subtitle_Flydigi : RW.Pad_ImpulseTriggers_Subtitle,
            command: "ResetImpulseAllCommand", resetTip: RW.Pad_ResetImpulseTriggers
        }));

        // Overall Gain, and the trigger motors' live activity beside it or
        // under it (7440-7497).
        var settings = stack();
        settings.appendChild(sliderRow(src, pad, { label: RW.Pad_OverallGain, prop: "ImpulseOverallGain", int: true,
            unit: "%", reset: "ResetImpulseOverallGainCommand", resetTip: RW.Pad_ResetImpulseOverallGain }));
        card.appendChild(sentAll(pad, IMPULSE_LIVE) ? liveBody(src, settings, impulseWell(src, pad)) : settings);

        // More (7500-7600), with the tray under it.
        var more = moreRow("Pad.Rumble.ImpulseTriggers.More", RW.Common_More, RW.Pad_More_ImpulseTriggers, false);
        var body = more.body;
        body.appendChild(impulseRow(src, pad, "Left"));
        body.appendChild(impulseRow(src, pad, "Right"));
        body.appendChild(switchRow(src, pad, { label: RW.Pad_ImpulseTriggers_SwapTriggers, prop: "ImpulseSwapTriggers",
            setting: "ImpulseSwapTriggers" }));
        var translate = switchRow(src, pad, { label: RW.Pad_ImpulseTriggers_AtTranslate, prop: "AtVibrationToImpulse",
            switchTip: RW.Pad_ImpulseTriggers_AtTranslate_Tooltip, setting: "AtVibrationToImpulse" });
        show(translate, !flydigi);
        body.appendChild(translate);
        if (sentAll(pad, CONSTANT_TRIGGER)) body.appendChild(constantTriggerRows(src, pad));
        card.appendChild(more);

        // The tray (7601-7680).
        if (sentAll(pad, AUDIO_TRIGGERS)) {
            var tray = foldTray();
            tray.appendChild(audioTriggersLine(src, pad));
            card.appendChild(tray);
        } else more.removeAttribute("data-foot");
        return card;
    }

    // The group (7390-7685), shown for a device with trigger motors
    // (PadPage.xaml.cs 1350-1351): a game mod's line, Translate's
    // (GameModImpulseLine) or, on a Flydigi pad, the Adaptive Triggers
    // group's (GameModTriggersLine, 1285-1288), and the card.
    function impulseGroup(src, pad, fact) {
        if (!fact("hasImpulseTriggers") || !sentAll(pad, IMPULSE)) return null;
        var flydigi = flydigiModel(pad) !== "None";
        var group = bareGroup(RW.Pad_ImpulseTriggers_Header, "TabImpulseTriggers");
        var col = el("div", "stack-panel", null, group);
        if (!flydigi && sent(pad, "GameModImpulseLine")) col.appendChild(gameModLine(src, pad, "GameModImpulseLine"));
        if (flydigi && sent(pad, "GameModTriggersLine")) col.appendChild(gameModLine(src, pad, "GameModTriggersLine"));
        col.appendChild(impulseCard(src, pad, flydigi));
        return group;
    }

    // The Adaptive Triggers group (PadPage.xaml 7691-8120)

    // What the group binds on the slot's DeviceConfig, a DeviceSlotConfig
    // (ViewModels/DeviceSlotConfig.cs 116-206), for each trigger.
    var ADAPTIVE = ["LeftTriggerMode", "LeftStartPosition", "LeftEndPosition", "LeftStrength", "LeftFrequency",
        "RightTriggerMode", "RightStartPosition", "RightEndPosition", "RightStrength", "RightFrequency"];

    // The mode cards in the markup's order (PadPage.xaml 7747-7854): each
    // AdaptiveTriggerMode by name, as the box sends one, and the key of its
    // words, whose tooltip's key ends in _Tooltip.
    var AT_MODES = [["Off", "Pad_AT_Off"], ["Feedback", "Pad_AT_Feedback"], ["Weapon", "Pad_AT_Weapon"],
        ["Vibration", "Pad_AT_Vibration"], ["MultiplePositionFeedback", "Pad_AT_MultiPosFeedback"],
        ["SlopeFeedback", "Pad_AT_Slope"], ["MultiplePositionVibration", "Pad_AT_MultiPosVibration"]];

    // BytePercentConverter (Converter/BytePercentConverter.cs): a byte, 0
    // to 255, shown as a whole percent of that range, and a percent slid or
    // typed back as the nearest byte, held to 0 to 100 first. Math.Round
    // takes a half to the even neighbor.
    function toPercent(b) { return roundEven(b * 100 / 255); }
    function toByte(p) { return isNaN(p) ? 0 : roundEven(clamp(p, 0, 100) * 255 / 100); }

    // The percent typed into a box, as ConvertBack reads it: double.TryParse
    // with NumberStyles.Float in English (the kit's parseTyped), where a
    // number too large to hold is infinity, and so are "Infinity",
    // "+Infinity" and "-Infinity" in either case of their letters, between
    // any white space String.Trim takes off (dotnet runtime 591ede8,
    // Number.Parsing.cs 948-1028). Undefined for NaN, which ConvertBack
    // refuses, and for text that is no number.
    var FLOAT_SHAPE = /^[\t\n\v\f\r ]*[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[\t\n\v\f\r ]*$/;
    function trimWide(text) {
        function white(c) {
            return c === 0x20 || (c >= 0x09 && c <= 0x0D) || c === 0x85 || c === 0xA0 || c === 0x1680 ||
                (c >= 0x2000 && c <= 0x200A) || c === 0x2028 || c === 0x2029 || c === 0x202F || c === 0x205F ||
                c === 0x3000;
        }
        var a = 0, b = text.length;
        while (a < b && white(text.charCodeAt(a))) a++;
        while (b > a && white(text.charCodeAt(b - 1))) b--;
        return text.slice(a, b);
    }
    function typedPercent(text) {
        var v = parseTyped(text, false);
        if (v !== undefined) return v;
        if (FLOAT_SHAPE.test(text)) return Number(text.replace(/^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/g, ""));
        var word = trimWide(text).replace(/[a-z]/g, function (c) { return c.toUpperCase(); });
        if (word === "INFINITY" || word === "+INFINITY") return Infinity;
        if (word === "-INFINITY") return -Infinity;
        return undefined;
    }

    // EntranceFade (App.xaml 1636-1665): as it loads, a part comes in from
    // nothing and 6 low over 150, CubicEase EaseOut, whether it shows then
    // or not, as a storyboard runs on the clock.
    function entranceFade(e) {
        if (!e.animate) return;
        e.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }],
            { duration: 150, easing: "cubic-bezier(0.3333, 1, 0.6667, 1)" });
    }

    // TriggerEffectGraph (Views/Controls/TriggerEffectGraph.xaml and
    // TriggerEffectGraph.xaml.cs, whose lines the comments below cite),
    // compact as every one in the group is: corners 6 and 5 by 4 inside, on
    // ControlFillColorDefaultBrush in a ControlStrokeColorDefault line,
    // around a plot of one trigger's effect from let go at the left to
    // pulled all the way at the right, with no mode label. read() gives
    // { mode, start, end, strength, frequency, live, marker } as they
    // stand: the mode by name, the bytes, the trigger's pull from 0 to 1,
    // and whether its marker shows. draw() draws the plot again, mark() the
    // marker alone, and the plot is drawn again when its size changes.
    var graphCount = 0;
    function triggerGraph(src, read, cls) {
        var box = h("div", "at-graph" + (cls ? " " + cls : ""));
        var plot = svg("svg", { "class": "at-graph-plot", "aria-hidden": "true", focusable: "false" }, box);
        var fillId = "at-graph-fill-" + (++graphCount), marker = null, w = 0, tall = 0, plotH = 0;

        function shape(tag, attrs, cls2) {
            if (cls2) attrs["class"] = cls2;
            return svg(tag, attrs, plot);
        }
        // DrawFilledRect (326-339): corners 2, in EmberFillBrush.
        function rect(x0, x1, strH) {
            if (x1 <= x0) return;
            shape("rect", { x: x0, y: plotH - strH, width: x1 - x0, height: strH, rx: 2, ry: 2,
                fill: "url(#" + fillId + ")" }, "at-graph-fill");
        }
        // DrawClickMarker (341-355): the click point, 4 over the fill.
        function click(x, strH) {
            shape("line", { x1: x, y1: plotH - strH - 4, x2: x, y2: plotH }, "at-graph-click");
        }
        // ClampZone (451): the firmware's tenth a byte falls in.
        function zone(p) { return clamp(Math.floor(p * 10 / 256), 0, 9); }
        // The zones from the start's to the end's, every other one from the
        // first (357-375, 406-424).
        function eachZone(v, fn) {
            var a = zone(v.start), b = zone(v.end);
            if (b < a) { var t = a; a = b; b = t; }
            for (var i = a; i <= b; i++) {
                if (((i - a) & 1) !== 0) continue;
                fn(w * i / 10, w * (i + 1) / 10);
            }
        }
        // DrawWave (426-449): 12 points a cycle about the fill's middle.
        function wave(x0, x1, strH, cycles) {
            if (x1 <= x0) return;
            var n = Math.max(2, cycles * 12), midY = plotH - strH / 2, amp = strH / 2, pts = [];
            for (var s = 0; s <= n; s++) {
                var t = s / n;
                pts.push((x0 + t * (x1 - x0)) + "," + (midY - amp * Math.sin(t * cycles * 2 * Math.PI)));
            }
            shape("polyline", { points: pts.join(" ") }, "at-graph-wave");
        }
        // DrawEffectProfile (232-282).
        function profile(v) {
            if (v.mode === "Off" || v.strength === 0) return;
            if ((v.mode === "Vibration" || v.mode === "MultiplePositionVibration") && v.frequency === 0) return;
            var startX = v.start / 255 * w, endX = v.end / 255 * w;
            if (endX < startX) { var t = startX; startX = endX; endX = t; }
            var strH = Math.max(2, v.strength / 255 * (plotH - 6));
            switch (v.mode) {
                case "Feedback":
                    rect(startX, w, strH);
                    break;
                case "Weapon":
                    rect(startX, endX, strH);
                    click(endX, strH);
                    break;
                case "Vibration":
                    wave(startX, w, strH, Math.max(4, Math.min(20, 4 + Math.floor(v.frequency / 4))));
                    break;
                case "MultiplePositionFeedback":
                    if (endX > startX) eachZone(v, function (zx0, zx1) { rect(zx0 + 1, zx1 - 1, strH); });
                    break;
                case "SlopeFeedback":
                    // DrawSlopeRamp (377-394): up from the start to the
                    // end, then held at the top.
                    if (endX <= startX) endX = Math.min(w, startX + 1);
                    shape("polygon", { points: startX + "," + plotH + " " + endX + "," + (plotH - strH) + " " +
                        w + "," + (plotH - strH) + " " + w + "," + plotH, fill: "url(#" + fillId + ")" }, "at-graph-fill");
                    break;
                case "MultiplePositionVibration":
                    var cycles = Math.max(2, Math.min(6, 2 + Math.floor(v.frequency / 8)));
                    eachZone(v, function (zx0, zx1) { wave(zx0 + 1, zx1 - 1, strH, cycles); });
                    break;
            }
        }

        // Redraw (181-230): the track 2 tall with corners 1 along the foot,
        // ticks 4 tall at the nine inner tenths, the effect, and the marker
        // last, over every shape.
        box.draw = function () {
            plot.textContent = "";
            marker = null;
            var r = plot.getBoundingClientRect();
            w = r.width;
            tall = r.height;
            if (w <= 0 || tall <= 0) return;
            plotH = Math.max(1, tall);
            var grad = svg("linearGradient", { id: fillId, x1: 0, y1: 0.5, x2: 1, y2: 0.5 }, svg("defs", null, plot));
            svg("stop", { offset: 0, "class": "at-fill-deep" }, grad);
            svg("stop", { offset: 0.5, "class": "at-fill-mid" }, grad);
            svg("stop", { offset: 1, "class": "at-fill-light" }, grad);
            shape("rect", { x: 0, y: plotH - 1, width: w, height: 2, rx: 1, ry: 1 }, "at-graph-track");
            for (var i = 1; i < 10; i++) {
                var x = w * i / 10;
                shape("line", { x1: x, y1: plotH - 4, x2: x, y2: plotH }, "at-graph-tick");
            }
            profile(read());
            box.mark();
        };

        // UpdateLiveMarker (290-320): a cold line 1.5 wide at the trigger's
        // pull, from 1 down to the foot, while the graph shows it, the pull
        // is known and the plot has a width and a height.
        box.mark = function () {
            var v = read();
            if (!v.marker || !(v.live >= 0) || w <= 0 || tall <= 0) {
                if (marker) marker.setAttribute("display", "none");
                return;
            }
            if (!marker) marker = shape("line", {}, "at-graph-live");
            var x = clamp(v.live, 0, 1) * w;
            marker.removeAttribute("display");
            marker.setAttribute("x1", x);
            marker.setAttribute("x2", x);
            marker.setAttribute("y1", 1);
            marker.setAttribute("y2", plotH);
        };

        var sizer = new ResizeObserver(function () { box.draw(); });
        sizer.observe(plot);
        src.offs.push(function () { sizer.disconnect(); });
        entranceFade(box);
        return box;
    }

    // What a trigger's graph shows: its settings, or for a card that binds
    // none, the graph's own defaults (TriggerEffectGraph.xaml.cs 53-71),
    // and the trigger's pull (DeviceLeftTrigger, PadViewModel.cs 9209).
    function graphValues(pad, cfg, side, mode, bound, marker) {
        return {
            mode: mode,
            start: bound ? numberOr(cfg[side + "StartPosition"], 0) : 0,
            end: bound ? numberOr(cfg[side + "EndPosition"], 255) : 255,
            strength: bound ? numberOr(cfg[side + "Strength"], 0) : 0,
            frequency: bound ? numberOr(cfg[side + "Frequency"], 0) : 0,
            live: numberOr(pad["Device" + side + "Trigger"], -1),
            marker: marker
        };
    }

    // A trigger's mode picker (AtModePicker, PadPage.xaml 562-627, as
    // 7741-7855 sets it): a box 34 tall, 140 to 220 wide, filling its row,
    // that names the trigger's effect by the pick's TextSearch.Text, with a
    // chevron. Open, the seven mode cards stand in three columns on the
    // flyout surface 4 under the box, each the mode's name over its
    // effect's graph on the trigger's own settings, the picked card's with
    // the trigger's pull on it. The cards are made each time the list
    // opens, and what they watch stops when it closes.
    function modePicker(src, pad, cfg, side) {
        var prop = side + "TriggerMode";
        var select = comboBox(src, cfg, prop, AT_MODES.map(function (m) { return { text: RW[m[1]], value: m[0] }; }),
            { label: RW["Pad_" + side + "Trigger"] });
        select.className = "at-mode-picker";
        select.setAttribute("data-tip", RW.Pad_TriggerMode);
        select.setAttribute("data-columns", "3");
        select.setAttribute("data-box-words", "");
        select.setAttribute("data-popup-class", "at-mode-popup");
        select.setAttribute("data-popup-animation", "fade");
        select.setAttribute("data-drop-gap", "4");
        for (var i = 0; i < select.options.length; i++) {
            select.options[i].className = "at-mode-card";
            select.options[i].title = RW[AT_MODES[i][1] + "_Tooltip"];
        }
        var cards = null, graphs = [];
        function stopCards() {
            if (cards) cards.close();
            cards = null;
            graphs = [];
        }
        function drawAll() { graphs.forEach(function (g) { g.draw(); }); }
        function markAll() { graphs.forEach(function (g) { g.mark(); }); }
        // The card (PadPage.xaml 7751-7757 and the like): AtModeCardName
        // over the graph, 40 tall and 6 under the name.
        select.boxItemView = function (o, at) {
            if (at === 0) {
                stopCards();
                cards = new Source();
                cards.watch(cfg, [side + "StartPosition", side + "EndPosition", side + "Strength", side + "Frequency"],
                    function () { cards.frame(drawAll); });
                cards.watch(cfg, prop, function () { cards.frame(markAll); });
                cards.watch(pad, "Device" + side + "Trigger", function () { cards.frame(markAll); });
            }
            var mode = AT_MODES[at][0];
            var view = h("div", "at-card");
            el("div", "at-card-name", o.textContent, view);
            var g = triggerGraph(cards, function () {
                return graphValues(pad, cfg, side, mode, mode !== "Off", cfg[prop] === mode);
            }, "at-card-graph");
            graphs.push(g);
            view.appendChild(g);
            return view;
        };
        select.addEventListener("dropdownclosed", stopCards);
        src.offs.push(stopCards);
        // The template's chevron (PadPage.xaml 606-609), a path on a 10
        // square, in the place of the shared box's glyph once the page has
        // made the box.
        src.frame(function () {
            var box = select.boxCombo && select.boxCombo.box;
            var slot = box && box.querySelector(".ui-combo-chevron");
            if (!slot) return;
            slot.textContent = "";
            var mark = svg("svg", { width: 10, height: 10, viewBox: "0 0 10 10", "class": "at-mode-chevron",
                "aria-hidden": "true", focusable: "false" }, slot);
            svg("path", { d: "M 1,3 L 5,7 L 9,3" }, mark);
        });
        return select;
    }

    // A trigger's row (PadPage.xaml 7739-7878): its name, its mode picker,
    // the effect's graph 125 by 36 and 10 after the picker while the
    // trigger has an effect (AtModeGraph, 630-636), its reset, and GameCube
    // docked at the end. GameCube fills Range and Strength with a GameCube
    // trigger's click whatever the mode (DeviceSlotConfig.cs 1710-1726).
    function triggerRow(src, pad, cfg, side) {
        var prop = side + "TriggerMode";
        var beside = triggerGraph(src, function () {
            return graphValues(pad, cfg, side, cfg[prop], true, true);
        }, "at-beside-graph");
        function sync() {
            show(beside, cfg[prop] !== "Off");
            beside.draw();
        }
        sync();
        src.watch(cfg, prop, function () { src.frame(sync); });
        src.watch(cfg, [side + "StartPosition", side + "EndPosition", side + "Strength", side + "Frequency"],
            function () { src.frame(beside.draw); });
        src.watch(pad, "Device" + side + "Trigger", function () { src.frame(beside.mark); });

        var gameCube = h("button", "ui-button quiet-plain", "GameCube");
        gameCube.type = "button";
        gameCube.setAttribute("data-dock", "right");
        gameCube.setAttribute("aria-label", "GameCube, " + RW["Pad_" + side + "Trigger"]);
        gameCube.title = RW.Pad_AT_LoadGameCubePreset_Tooltip;
        commandButton(src, gameCube, cfg, "Apply" + side + "GameCubePresetCommand");

        return settingRow({ minHeight: 44 }).add(label(RW["Pad_" + side + "Trigger"]),
            K.fillsSlot(modePicker(src, pad, cfg, side), 220), beside,
            resetButton(src, cfg, "Reset" + side + "TriggerCommand", RW["Pad_Reset" + side + "Trigger"]), gameCube);
    }

    // A byte typed as a percent (DzValueEdit with BytePercentConverter,
    // PadPage.xaml 7898, 7901 and 7911): the box shows the byte's whole
    // percent, and text it reads as a number goes back as the byte.
    function byteEdit(src, cfg, prop, name, cls) {
        return valueEdit(src, cfg, prop, { label: name, cls: cls, format: function (b) { return String(toPercent(b)); },
            convertBack: function (text) {
                var p = typedPercent(text);
                return p === undefined ? undefined : toByte(p);
            } });
    }

    // A trigger's settings (PadPage.xaml 7880-7924), under its row while it
    // has an effect: Range on two thumbs with both ends typed beside it,
    // Strength and Frequency (Hz). Range and Strength show the bytes as
    // percents.
    function triggerSettings(src, cfg, side) {
        var panel = stack();
        var start = side + "StartPosition", end = side + "EndPosition";

        // Range (PadPage.xaml 7891-7904). Its thumbs write each end as it
        // moves, here once a frame, and the box's ends show again a moment
        // after a drag or a key ends (Source.settle), and not while a write
        // is still on its way. A dragged end lands on the whole percent its
        // byte shows as, as the binding shows it again (reflect).
        var pending = {}, out = [];
        function flush() {
            var sentNow = pending;
            pending = {};
            Object.keys(sentNow).forEach(function (p) {
                out.push(p + " " + sentNow[p]);
                src.set(cfg, p, sentNow[p]);
            });
        }
        function queue(p, v) {
            pending[p] = v;
            src.frame(flush);
        }
        var range = K.rangeSlider({
            min: 0, max: 100, label: RW.Pad_AT_Range, toWord: RW.Common_To,
            onLower: function (v) { queue(start, toByte(v)); },
            onUpper: function (v) { queue(end, toByte(v)); },
            done: function () { src.settle(cfg, start, drawRange, out); },
            reflect: function (v) { return toPercent(toByte(v)); }
        });
        function drawRange() {
            if (out.length || Object.keys(pending).length) return;
            range.set(toPercent(numberOr(cfg[start], 0)), toPercent(numberOr(cfg[end], 0)));
        }
        drawRange();
        src.offs.push(range.stop);
        src.watch(cfg, [start, end], function (v, p) {
            if (!K.older(out, p + " " + v)) src.frame(drawRange);
        });
        range.el.classList.add("at-range");
        var to = h("span", "at-range-to", RW.Common_To);
        panel.appendChild(settingRow({ minHeight: 44 }).add(subLabel(RW.Pad_AT_Range), range.el,
            byteEdit(src, cfg, start, RW.Pad_AT_Range), to,
            byteEdit(src, cfg, end, RW.Pad_AT_Range + ", " + RW.Common_To, "edit-lead"), unit("%"),
            resetButton(src, cfg, "Reset" + side + "RangeCommand", RW.Pad_ResetRange)));

        // Strength (PadPage.xaml 7906-7914), slid and typed as a percent.
        panel.appendChild(settingRow({ minHeight: 44 }).add(subLabel(RW.Pad_AT_Strength),
            dzSlider(src, cfg, side + "Strength", RW.Pad_AT_Strength, { tick: 1, convert: toPercent, convertBack: toByte }),
            byteEdit(src, cfg, side + "Strength", RW.Pad_AT_Strength), unit("%"),
            resetButton(src, cfg, "Reset" + side + "StrengthCommand", RW.Pad_ResetStrength)));

        // Frequency (PadPage.xaml 7916-7923), the byte as it is.
        panel.appendChild(settingRow({ minHeight: 44 }).add(subLabel(RW.Pad_AT_Frequency),
            dzSlider(src, cfg, side + "Frequency", RW.Pad_AT_Frequency, { max: 255, tick: 1, int: true }),
            valueEdit(src, cfg, side + "Frequency", { int: true, lo: 0, hi: 255, label: RW.Pad_AT_Frequency }),
            resetButton(src, cfg, "Reset" + side + "FrequencyCommand", RW.Pad_ResetFrequency)));

        // Collapsed while the trigger is Off (PadPage.xaml 7881-7889).
        function sync() { show(panel, cfg[side + "TriggerMode"] !== "Off"); }
        sync();
        src.watch(cfg, side + "TriggerMode", sync);
        return panel;
    }

    // The card (PadPage.xaml 7705-8118): the trigger mark, the title, whose
    // tooltip says what the card drives (PadPage.xaml.cs 1292-1297), the
    // device chip and Reset All for both triggers, how strongly a
    // 2026 Steam Controller's grips play the effects, then each trigger's row
    // and settings.
    function adaptiveCard(src, pad, cfg, fact) {
        var card = cardBorder();
        card.classList.add("adaptive-card");
        var model = flydigiModel(pad);
        card.appendChild(cardHead(src, cfg, {
            mark: triggerMark(), title: RW.Pad_AdaptiveTriggers_Header,
            tip: fact("gripsPlayTriggers") ? RW.Pad_AdaptiveTriggers_Subtitle_Grips
                : model === "Apex6Pro" ? RW.Pad_AdaptiveTriggers_Subtitle_FlydigiVibration
                : model !== "None" ? RW.Pad_AdaptiveTriggers_Subtitle_Flydigi : RW.Pad_AdaptiveTriggers_Subtitle,
            command: "ResetAdaptiveTriggersCommand",
            resetTip: format(RW.Pad_ResetSection_Format, [RW.Pad_AdaptiveTriggers_Header])
        }));
        // Trigger Effect Strength (7756-7766), on a 2026 Steam Controller, whose
        // grips play every trigger effect.
        if (sent(cfg, "GripTriggerStrength"))
            card.appendChild(showWhile(src, pad, "SelectedDeviceHasSampledGrips", sliderRow(src, cfg, { label: RW.Pad_AT_GripStrength,
                tip: RW.Pad_AT_GripStrength_Tooltip, prop: "GripTriggerStrength", min: 0, max: 100, int: true, unit: "%",
                own: "ResetGripTriggerStrengthCommand" })));
        ["Left", "Right"].forEach(function (side) {
            card.appendChild(triggerRow(src, pad, cfg, side));
            card.appendChild(triggerSettings(src, cfg, side));
        });
        return card;
    }

    // The group (PadPage.xaml 7691-8120), shown for a DualSense, a
    // DualSense Edge, a Flydigi pad or a 2026 Steam Controller
    // (PadPage.xaml.cs 1017, 1159, 1205 and
    // 1266-1267): a game mod's line (PadPage.xaml 7697-7699) and the card.
    function adaptiveGroup(src, pad, fact) {
        var cfg = pad.DeviceConfig;
        if (!(fact("hasAdaptiveTriggers") || fact("gripsPlayTriggers")) || !cfg || typeof cfg !== "object" || !sentAll(cfg, ADAPTIVE)) return null;
        var group = bareGroup(RW.Pad_AdaptiveTriggers_Header, "TabAdaptiveTriggers");
        var col = el("div", "stack-panel", null, group);
        if (sent(pad, "GameModTriggersLine")) col.appendChild(gameModLine(src, pad, "GameModTriggersLine"));
        col.appendChild(adaptiveCard(src, pad, cfg, fact));
        return group;
    }

    // The Wheel group (PadPage.xaml 8122-8528)

    // What the Wheel card binds on the entry (8133-8189).
    var WHEEL = ["WheelRotationRangeEnabled", "WheelRotationRange", "WheelRangeMinimum", "WheelRangeMaximum", "WheelRpmLeds"];
    // What the Centering card binds (8197-8489). Its chart's lines are the
    // box's samples of CenteringPreview (model/CenteringChart.cs).
    var CENTERING = ["CenteringMode", "CenteringModeSpringLabel", "CenteringVehicleAvailable", "CenteringStrengthShown",
        "WheelAutoCenter", "CenteringIsVehicle", "CenteringVehicleOptions", "CenteringVehicle", "CenteringSpeedSource",
        "CenteringSpeedText", "CenteringSpeedIsLive", "CenteringSpeedUnit", "CenteringWeight", "CenteringWheelRangeShown",
        "CenteringWheelRange", "CenteringStatusText", "CenteringHasStatus", "CenteringSpeedLegend",
        "CenteringReferenceLegend", "CenteringLiveShown", "CenteringAngleText", "CenteringTorqueText", "CenteringLiveAngle",
        "CenteringLiveTorque", "CenteringChartLines", "CenteringChartName", "CenteringOnCenterFeelText",
        "CenteringStiffnessText", "CenteringLinearityText", "CenteringPeakText", "CenteringPeakOfText",
        "CenteringPeakOverLimit", "CenteringMoreHint", "CenteringOnCenter", "CenteringAssist", "CenteringDamping",
        "CenteringFrictionShown", "CenteringFrictionNm", "CenteringGrip", "CenteringFixedSpeedShown",
        "CenteringFixedSpeedMost", "CenteringWheelTorqueNm"];

    // A string member's text, or none.
    function words(v) { return typeof v === "string" ? v : ""; }

    // The two cards' marks (8136-8142, 8200-8206): a path on a 24 square
    // drawn 26 across (Viewbox), stroked ember 1.8 with round caps, 1 in
    // and 13 before the title. The Centering card's joins are round too.
    var WHEEL_MARK = "M2,12 A10,10 0 1 1 22,12 A10,10 0 1 1 2,12 Z M9.4,12 A2.6,2.6 0 1 1 14.6,12 A2.6,2.6 0 1 1 9.4,12 Z " +
        "M9.4,12 L2.2,12 M14.6,12 L21.8,12 M12,14.6 L12,21.8";
    var CENTERING_MARK = "M12,3 L12,21 M2,12 L8.5,12 M6,9.5 L8.5,12 L6,14.5 M22,12 L15.5,12 M18,9.5 L15.5,12 L18,14.5";

    function strokeMark(d, roundJoins) {
        var s = svg("svg", { width: 26, height: 26, viewBox: "0 0 24 24", "class": "stroke-mark" + (roundJoins ? " round-joins" : ""),
            "aria-hidden": "true", focusable: "false" });
        svg("path", { d: d }, s);
        return s;
    }

    // A Slider whose ends the markup binds (8170, 8472): the member's
    // values set them, and each change of one sets it again. A value past
    // a new end shows at the end and is not written.
    function boundEnds(src, slider, obj, least, most) {
        function sync() {
            if (least) slider.min = String(numberOr(obj[least], 0));
            if (most) slider.max = String(numberOr(obj[most], 100));
            if (UI && UI.refresh) UI.refresh(slider);
        }
        sync();
        src.watch(obj, [least, most].filter(Boolean), sync);
    }

    // The Wheel card (8133-8189): Set Rotation Range, the range under it,
    // which rests while the switch is off, and RPM Shift LEDs.
    function wheelCard(src, pad) {
        var card = cardBorder();
        card.classList.add("wheel-card");
        card.appendChild(cardHead(src, pad, {
            mark: strokeMark(WHEEL_MARK, false), title: RW.Pad_Wheel, tip: RW.Pad_Wheel_Subtitle,
            command: "ResetWheelAllCommand", resetTip: RW.Pad_ResetWheel
        }));
        card.appendChild(switchRow(src, pad, { label: RW.Pad_Wheel_SetRotationRange, prop: "WheelRotationRangeEnabled",
            switchTip: RW.Pad_Wheel_SetRotationRangeTooltip, setting: "WheelRotationRangeEnabled" }));
        var range = sliderRow(src, pad, { label: RW.Pad_Wheel_RotationRange, prop: "WheelRotationRange", sub: true,
            min: numberOr(pad.WheelRangeMinimum, 0), max: numberOr(pad.WheelRangeMaximum, 100), int: true, unit: "\u00b0",
            reset: "ResetWheelRotationRangeCommand", resetTip: RW.Pad_ResetRotationRange });
        boundEnds(src, range.querySelector(".ui-slider"), pad, "WheelRangeMinimum", "WheelRangeMaximum");
        function sync() { range.setEnabled(pad.WheelRotationRangeEnabled === true); }
        sync();
        src.watch(pad, "WheelRotationRangeEnabled", sync);
        card.appendChild(range);
        card.appendChild(switchRow(src, pad, { label: RW.Pad_Wheel_RpmLeds, prop: "WheelRpmLeds",
            reset: "ResetWheelRpmLedsCommand", resetTip: RW.Pad_ResetRpmLeds }));
        return card;
    }

    // SteeringTorqueChart (Controls/SteeringCharts.cs 121-325) on the
    // charts' base (13-111): the torque at the rim against the wheel's
    // angle. The plot is the chart less 30 at the left for the torque's
    // numbers and 18 under it for the angle's, in the plot's fill with its
    // edge. The grid marks the angle's steps and the torque's, the axes
    // cross at zero, and the numbers are 12 in the tertiary color. With a
    // preview, inside the plot: the wheel's limit dashed where it is near
    // enough to draw, the same car at 25 mph as a line, the car at the speed
    // in use as an ember band the friction tall, and the live mark where the
    // wheel stands, then the limit's label. Left stays left whatever the
    // reading order (41-43). The curves are the box's samples
    // (model/CenteringChart.cs), angle i at -span + span * i / samples.
    var CHART_HEIGHT = 132, FOOT_ROOM = 18, SIDE_ROOM = 30, WIDEST_SPAN = 90;
    var chartClips = 0;

    // NiceStep (82-89).
    function niceStep(most) {
        if (!(most > 0)) return 1;
        var power = Math.pow(10, Math.floor(Math.log10(most / 2)));
        var times = [1, 2, 5, 10];
        for (var i = 0; i < times.length; i++) if (most / (times[i] * power) <= 4) return times[i] * power;
        return 10 * power;
    }

    // AngleStep (316-322).
    function angleStep(span) {
        var third = span / 3, steps = [30, 20, 15, 10, 5, 2, 1];
        for (var i = 0; i < steps.length; i++) if (steps[i] <= third + 0.01) return steps[i];
        return 1;
    }

    // Reach (174-180): a tenth past the band's top, or past the wheel's
    // limit where it is no more than twice the top.
    function chartReach(lines) {
        var top = Math.min(lines.PeakTorque + lines.Friction, lines.WheelTorque);
        var limitShown = lines.WheelTorque <= 2 * top;
        var reach = (limitShown ? Math.max(top, lines.WheelTorque) : top) * 1.1;
        return { reach: reach > 0.01 ? reach : 1, limitShown: limitShown };
    }

    // Number (92-93): with a real minus sign.
    function chartNumber(v, digits) { return (v < 0 ? "\u2212" : "") + fixedF(Math.abs(v), digits); }

    // Crisp (77): a one pixel line on a whole pixel, Math.Round's even
    // rounding.
    function crisp(v) { return roundEven(v) + 0.5; }

    function steeringChart(src, pad) {
        var root = svg("svg", { "class": "steering-chart", height: CHART_HEIGHT, role: "img", dir: "ltr" });
        var clipId = "steering-clip-" + (++chartClips);
        var width = 0;
        function path(points) {
            return points.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(2) + "," + p[1].toFixed(2); }).join(" ");
        }
        function text(words, x, y, cls) {
            var t = svg("text", { x: x, y: y, "class": "sc-label" + (cls ? " " + cls : "") }, root);
            t.textContent = words;
            return t;
        }
        function draw() {
            root.textContent = "";
            root.setAttribute("aria-label", words(pad.CenteringChartName));
            var w = width, hgt = CHART_HEIGHT;
            if (w <= SIDE_ROOM + 2 || hgt <= FOOT_ROOM + 2) return;
            // The plot (73).
            var left = SIDE_ROOM, top = 0, pw = Math.max(1, w - SIDE_ROOM - 1), ph = Math.max(1, hgt - FOOT_ROOM);
            var right = left + pw, bottom = top + ph;
            svg("rect", { x: crisp(left) - 0.5, y: 0.5, width: pw, height: ph - 1, "class": "sc-field" }, root);
            var lines = pad.CenteringChartLines && typeof pad.CenteringChartLines === "object" ? pad.CenteringChartLines : null;
            var span = lines ? lines.SpanDegrees : WIDEST_SPAN;
            var at = lines ? chartReach(lines) : { reach: 1, limitShown: false }, reach = at.reach;
            function X(degrees) { return left + (degrees + span) / (2 * span) * pw; }
            function Y(torque) { return top + (0.5 - torque / (2 * reach)) * ph; }
            // The grid (197-220).
            var step = angleStep(span), d, s, t;
            for (d = step; d < span - 0.01; d += step)
                [-1, 1].forEach(function (side) {
                    var x = crisp(X(side * d));
                    svg("line", { x1: x, y1: top, x2: x, y2: bottom, "class": "sc-grid" }, root);
                });
            var tStep = niceStep(reach), digits = tStep < 1 ? (tStep < 0.1 ? 2 : 1) : 0;
            for (t = tStep; t < reach; t += tStep)
                [-1, 1].forEach(function (side) {
                    var y = crisp(Y(side * t));
                    svg("line", { x1: left, y1: y, x2: right, y2: y, "class": "sc-grid" }, root);
                });
            svg("line", { x1: crisp(X(0)), y1: top, x2: crisp(X(0)), y2: bottom, "class": "sc-axis" }, root);
            svg("line", { x1: left, y1: crisp(Y(0)), x2: right, y2: crisp(Y(0)), "class": "sc-axis" }, root);
            // The numbers up the side, centered on their line, and along the
            // foot, centered on theirs and held inside the plot (222-235).
            for (t = -Math.floor(reach / tStep) * tStep; t <= reach; t += tStep) {
                if (Math.abs(t) < tStep / 2) t = 0;
                text(chartNumber(t, digits), SIDE_ROOM - 8, Y(t), "side");
            }
            for (s = -Math.floor(span / step) * step; s <= span + 0.01; s += step) {
                if (Math.abs(s) < step / 2) s = 0;
                var foot = text(chartNumber(s, 0) + "\u00b0", 0, bottom + 2, "foot");
                var fw = foot.getComputedTextLength();
                foot.setAttribute("x", clamp(X(s) - fw / 2, left, right - fw));
            }
            if (!lines) return;
            // Inside the plot (239-299), then the limit's label (301-307).
            var defs = svg("defs", null, root);
            svg("rect", { x: left, y: top, width: pw, height: ph }, svg("clipPath", { id: clipId }, defs));
            var inside = svg("g", { "clip-path": "url(#" + clipId + ")" }, root);
            function held(torque) { return clamp(torque, -lines.WheelTorque, lines.WheelTorque); }
            if (at.limitShown)
                [-1, 1].forEach(function (side) {
                    var y = crisp(Y(side * lines.WheelTorque));
                    svg("line", { x1: left, y1: y, x2: right, y2: y, "class": "sc-limit" }, inside);
                });
            var ref = list(lines.Reference), curve = list(lines.Curve), n = Math.min(ref.length, curve.length);
            var samples = (n - 1) / 2, upper = [], lower = [], line = [];
            for (var i = 0; i < n; i++) {
                var deg = -span + span * i / samples;
                line.push([X(deg), Y(held(numberOr(ref[i], 0)))]);
                upper.push([X(deg), Y(held(numberOr(curve[i], 0) + lines.Friction))]);
                lower.push([X(deg), Y(held(numberOr(curve[i], 0) - lines.Friction))]);
            }
            if (n > 1) {
                svg("path", { d: path(line), "class": "sc-reference" }, inside);
                svg("path", { d: path(upper.concat(lower.reverse())) + " Z", "class": "sc-band" }, inside);
            }
            if (pad.CenteringLiveShown === true) {
                var cx = X(clamp(numberOr(pad.CenteringLiveAngle, 0), -span, span));
                var cy = Y(clamp(numberOr(pad.CenteringLiveTorque, 0), -reach, reach));
                svg("circle", { cx: cx, cy: cy, r: 8, "class": "sc-live-glow" }, inside);
                svg("circle", { cx: cx, cy: cy, r: 5, "class": "sc-live" }, inside);
            }
            if (at.limitShown && RW.Pad_Centering_WheelLimit_Format)
                text(format(RW.Pad_Centering_WheelLimit_Format, [fixedF(lines.WheelTorque, 1)]), left + 8, Y(lines.WheelTorque) + 2, "foot limit");
        }
        var sizer = new ResizeObserver(function (entries) {
            width = entries[0].contentRect.width;
            src.frame(draw);
        });
        sizer.observe(root);
        src.offs.push(function () { sizer.disconnect(); });
        src.watch(pad, ["CenteringChartLines", "CenteringChartName", "CenteringLiveShown", "CenteringLiveAngle", "CenteringLiveTorque"],
            function () { src.frame(draw); });
        return root;
    }

    // A legend pill (ControllerIcons.xaml 771-786) with its mark (8322-8333).
    function legendPill(src, pad, prop, cls, mark) {
        var pill = h("span", "legend-pill" + (cls ? " " + cls : ""));
        el("span", mark, null, pill);
        var t = el("span", "legend-pill-words", null, pill);
        function sync() { t.textContent = words(pad[prop]); }
        sync();
        src.watch(pad, prop, sync);
        return pill;
    }

    // A reading in the well's line (8337-8344): its name, then the figure
    // in its own color, then its unit.
    function liveReading(src, pad, name, prop, cls, after) {
        var line = h("span", "centering-reading");
        line.appendChild(document.createTextNode(name + " "));
        var figure = el("span", cls, null, line);
        line.appendChild(document.createTextNode(after));
        function sync() { figure.textContent = words(pad[prop]); }
        sync();
        src.watch(pad, prop, sync);
        return line;
    }

    // A measure under the chart (8357-8405): its name 12 in the tertiary
    // color, then its figure SemiBold with its unit 12 in the tertiary
    // color, each cut short with an ellipsis.
    function measure(src, pad, name, tip, prop, unitWords, unitProp) {
        var cell = h("div", "centering-measure");
        if (tip) cell.title = tip;
        el("div", "centering-measure-name", name, cell);
        var value = el("div", "centering-measure-value", null, cell);
        var figure = el("span", "centering-measure-figure", null, value);
        value.appendChild(document.createTextNode(" "));
        var u = el("span", "centering-measure-unit", unitWords || "", value);
        function sync() {
            figure.textContent = words(pad[prop]);
            if (unitProp) u.textContent = words(pad[unitProp]);
        }
        sync();
        src.watch(pad, unitProp ? [prop, unitProp] : prop, sync);
        return cell;
    }

    // The well (8317-8408): the chart's name, its legends and, while the
    // wheel runs in Vehicle mode, its angle and torque, then the chart and
    // the four measures read off the curve.
    function centeringWell(src, pad) {
        var well = h("div", "live-well centering-well");
        var line = el("div", "flex-line-panel centering-line", null, well);
        el("span", "centering-chart-title", RW.Pad_Centering_Chart, line);
        line.appendChild(legendPill(src, pad, "CenteringSpeedLegend", "ember", "legend-dot"));
        line.appendChild(legendPill(src, pad, "CenteringReferenceLegend", null, "legend-dash"));
        var live = el("span", "centering-live", null, line);
        live.appendChild(liveReading(src, pad, RW.Pad_Centering_Angle, "CenteringAngleText", "cold-figure", "\u00b0"));
        live.appendChild(liveReading(src, pad, RW.Pad_Centering_Torque, "CenteringTorqueText", "hot-figure", " N\u00b7m"));
        showWhile(src, pad, "CenteringLiveShown", live);
        well.appendChild(steeringChart(src, pad));
        var grid = el("div", "centering-measures", null, well);
        grid.appendChild(measure(src, pad, RW.Pad_Centering_OnCenterFeel, RW.Pad_Centering_OnCenterFeel_Tooltip,
            "CenteringOnCenterFeelText", "N\u00b7m/g"));
        grid.appendChild(measure(src, pad, RW.Pad_Centering_TorqueStiffness, RW.Pad_Centering_TorqueStiffness_Tooltip,
            "CenteringStiffnessText", "N\u00b7m/deg"));
        grid.appendChild(measure(src, pad, RW.Pad_Centering_Linearity, RW.Pad_Centering_Linearity_Tooltip,
            "CenteringLinearityText", "%"));
        // Peak Torque, gold with the over-limit tooltip while the car asks
        // more than the wheel has (8378-8405).
        var peak = measure(src, pad, RW.Pad_Centering_PeakTorque, null, "CenteringPeakText", null, "CenteringPeakOfText");
        function over() {
            var on = pad.CenteringPeakOverLimit === true;
            peak.classList.toggle("over", on);
            peak.title = on ? RW.Pad_Centering_PeakOver : RW.Pad_Centering_PeakTorque_Tooltip;
        }
        over();
        src.watch(pad, "CenteringPeakOverLimit", over);
        grid.appendChild(peak);
        return well;
    }

    // The Release Test (8491-8523): the card's foot, a CardFootLink
    // (ControllerIcons.xaml 801-828) under More. It holds an icon, its name
    // SemiBold, a line on what it does, cut short with an ellipsis, the
    // wheel's measurement state, and a chevron along the row, since it
    // opens a window: CenteringReleaseTest_Click (PadPage.xaml.cs
    // 2772-2781), which the box runs, opens PadForge's Release Test window
    // as the pad's ReleaseTestDialog (The Release Test window, below). Its
    // help text is the line on what it does (8495). Its ItemStatus, the
    // state (8496), has no ARIA counterpart, so the state follows that
    // line in the button's description.
    var releaseFeet = 0;
    function releaseFoot(src, pad) {
        var b = h("button", "card-foot-link");
        b.type = "button";
        b.setAttribute("aria-label", RW.Pad_Centering_ReleaseTest);
        var id = "release-foot-" + (++releaseFeet);
        var icon = svg("svg", { "class": "foot-icon", width: 18, height: 18, viewBox: "0 0 18 18", "aria-hidden": "true" }, b);
        svg("path", { d: "M3.5,6.5 A6,6 0 1 1 3,9.5 M3,3 L3,6.8 L6.8,6.8 M9,5.5 L9,9 L11.3,10.6" }, icon);
        el("span", "foot-name", RW.Pad_Centering_ReleaseTest, b);
        var desc = el("span", "foot-desc", RW.Pad_Centering_ReleaseTest_Desc, b);
        desc.id = id + "-desc";
        var state = el("span", "foot-state", null, b);
        state.id = id + "-state";
        b.setAttribute("aria-describedby", desc.id + " " + state.id);
        var chevron = svg("svg", { "class": "foot-chevron", width: 10, height: 10, viewBox: "0 0 10 10", "aria-hidden": "true" }, b);
        svg("path", { d: "M 3,1 L 7,5 L 3,9" }, chevron);
        function sync() { state.textContent = words(pad.CenteringReleaseStatus); }
        sync();
        src.watch(pad, "CenteringReleaseStatus", sync);
        b.addEventListener("click", function () { src.invoke(pad, "CenteringReleaseTest_Click"); });
        return b;
    }

    // The Centering card (8197-8526): Mode, Spring's strength or Vehicle's
    // rows, the status line and the well, More, and the Release Test at the
    // card's foot (releaseFoot).
    function centeringCard(src, pad) {
        var card = cardBorder();
        card.classList.add("centering-card");
        card.appendChild(cardHead(src, pad, {
            mark: strokeMark(CENTERING_MARK, true), title: RW.Pad_Centering, tip: RW.Pad_Centering_Subtitle,
            command: "ResetCenteringAllCommand", resetTip: RW.Pad_ResetCentering
        }));

        // Mode, for a wheel that can run Vehicle (8218-8229). Its first
        // choice reads Off on a wheel with no spring.
        var mode = combo(src, pad, "CenteringMode", [{ text: words(pad.CenteringModeSpringLabel), value: 0 },
            { text: RW.Pad_Centering_Mode_Vehicle, value: 1 }], { minWidth: 220, label: RW.Pad_Centering_Mode,
            tip: RW.Pad_Centering_Mode_Tooltip, byIndex: true });
        src.watch(pad, "CenteringModeSpringLabel", function (v) {
            mode.options[0].textContent = words(v);
            if (UI && UI.refresh) UI.refresh(mode);
        });
        card.appendChild(showWhile(src, pad, "CenteringVehicleAvailable", settingRow({ minHeight: 44 }).add(
            label(RW.Pad_Centering_Mode, RW.Pad_Centering_Mode_Tooltip), mode,
            settingReset(src, pad, "ResetSettingCommand", RW.Pad_Centering_Mode, "CenteringMode"))));

        // Spring: the wheel's own spring at one strength (8231-8240).
        card.appendChild(showWhile(src, pad, "CenteringStrengthShown", sliderRow(src, pad, { label: RW.Pad_Wheel_Autocenter,
            prop: "WheelAutoCenter", tick: 1, int: true, unit: "%", reset: "ResetWheelAutoCenterCommand",
            resetTip: RW.Pad_ResetAutocenter })));

        // Vehicle (8242-8488).
        var vehicle = showWhile(src, pad, "CenteringIsVehicle", h("div", "stack-panel"));
        var cars = combo(src, pad, "CenteringVehicle", list(pad.CenteringVehicleOptions).map(function (o) {
            return { text: words(o && o.Display), value: o && o.Value };
        }), { minWidth: 220, label: RW.Pad_Centering_Vehicle, tip: RW.Pad_Centering_Vehicle_Tooltip });
        vehicle.appendChild(settingRow({ minHeight: 44 }).add(label(RW.Pad_Centering_Vehicle, RW.Pad_Centering_Vehicle_Tooltip),
            cars, settingReset(src, pad, "ResetSettingCommand", RW.Pad_Centering_Vehicle, "CenteringVehicle")));

        // Speed: where it comes from, then the speed the car is taken to
        // drive at now, lit while a game sends it (8255-8282).
        var speedFrom = combo(src, pad, "CenteringSpeedSource", indexItems(["Pad_Centering_FromGame", "Pad_Centering_Speed_Fixed"]),
            { minWidth: 220, label: RW.Pad_Centering_Speed, tip: RW.Pad_Centering_Speed_Tooltip, byIndex: true });
        var speed = h("span", "centering-speed");
        var speedText = el("span", "centering-speed-text", null, speed);
        var speedUnit = el("span", "centering-speed-unit", null, speed);
        function syncSpeed() {
            speedText.textContent = words(pad.CenteringSpeedText);
            speedText.classList.toggle("live", pad.CenteringSpeedIsLive === true);
            speedUnit.textContent = words(pad.CenteringSpeedUnit);
        }
        syncSpeed();
        src.watch(pad, ["CenteringSpeedText", "CenteringSpeedIsLive", "CenteringSpeedUnit"], syncSpeed);
        vehicle.appendChild(settingRow({ minHeight: 44 }).add(label(RW.Pad_Centering_Speed, RW.Pad_Centering_Speed_Tooltip),
            speedFrom, speed, settingReset(src, pad, "ResetSettingCommand", RW.Pad_Centering_Speed, "CenteringSpeedSource")));

        vehicle.appendChild(sliderRow(src, pad, { label: RW.Pad_Centering_Weight, tip: RW.Pad_Centering_Weight_Tooltip,
            sliderTip: RW.Pad_Centering_Weight_Tooltip, prop: "CenteringWeight", min: 0, max: 200, tick: 1, int: true, unit: "%",
            setting: "CenteringWeight" }));
        // Wheel Range, where PadForge does not set the range (8295-8307).
        vehicle.appendChild(showWhile(src, pad, "CenteringWheelRangeShown", sliderRow(src, pad, {
            label: RW.Pad_Centering_WheelRange, tip: RW.Pad_Centering_WheelRange_Tooltip,
            sliderTip: RW.Pad_Centering_WheelRange_Tooltip, prop: "CenteringWheelRange", min: 40, max: 2520, tick: 10, int: true,
            unit: "\u00b0", setting: "CenteringWheelRange" })));

        // What holds the force back, while something does (8309-8313).
        var status = el("div", "centering-status", null, vehicle);
        status.setAttribute("aria-live", "polite");
        function syncStatus() {
            status.textContent = words(pad.CenteringStatusText);
            show(status, pad.CenteringHasStatus === true);
        }
        syncStatus();
        src.watch(pad, ["CenteringStatusText", "CenteringHasStatus"], syncStatus);

        vehicle.appendChild(centeringWell(src, pad));

        // More (8410-8489). The Release Test stands under it as the card's
        // foot, so More is not the foot (IsFoot False, 8411). A box that
        // sends no state for the Release Test, or offers no way to open it,
        // leaves More the foot.
        var released = sent(pad, "CenteringReleaseStatus") && src.has(pad, "CenteringReleaseTest_Click");
        var more = moreRow("Pad.Rumble.Centering.More", RW.Common_More, words(pad.CenteringMoreHint), !released);
        src.watch(pad, "CenteringMoreHint", function (v) {
            more.setAttribute("data-hint", words(v));
            if (UI && UI.refresh) UI.refresh(more);
        });
        var body = more.body;
        body.appendChild(sliderRow(src, pad, { label: RW.Pad_Centering_OnCenterFeel, tip: RW.Pad_Centering_OnCenter_Tooltip,
            sliderTip: RW.Pad_Centering_OnCenter_Tooltip, prop: "CenteringOnCenter", min: 0, max: 200, tick: 1, int: true,
            unit: "%", setting: "CenteringOnCenter" }));
        body.appendChild(sliderRow(src, pad, { label: RW.Pad_Centering_Assist, tip: RW.Pad_Centering_Assist_Tooltip,
            sliderTip: RW.Pad_Centering_Assist_Tooltip, prop: "CenteringAssist", min: 0, max: 200, tick: 1, int: true,
            unit: "%", setting: "CenteringAssist" }));
        body.appendChild(sliderRow(src, pad, { label: RW.Pad_Centering_Damping, tip: RW.Pad_Centering_Damping_Tooltip,
            sliderTip: RW.Pad_Centering_Damping_Tooltip, prop: "CenteringDamping", min: 0, max: 200, tick: 1, int: true,
            unit: "%", setting: "CenteringDamping" }));
        body.appendChild(showWhile(src, pad, "CenteringFrictionShown", sliderRow(src, pad, { label: RW.Pad_Centering_Friction,
            tip: RW.Pad_Centering_Friction_Tooltip, sliderTip: RW.Pad_Centering_Friction_Tooltip, prop: "CenteringFrictionNm",
            min: 0, max: 1.5, tick: 0.05, format: function (v) { return fixedF(v, 2); }, unit: "N\u00b7m",
            setting: "CenteringFriction" })));
        body.appendChild(comboRow(src, pad, { label: RW.Pad_Centering_Grip, tip: RW.Pad_Centering_Grip_Tooltip,
            comboTip: RW.Pad_Centering_Grip_Tooltip, prop: "CenteringGrip", byIndex: true, setting: "CenteringGrip",
            items: indexItems(["Pad_Centering_FromGame", "Pad_Centering_Grip_Dry", "Pad_Centering_Grip_Wet",
                "Pad_Centering_Grip_Snow", "Pad_Centering_Grip_Ice"]) }));
        // Fixed Speed, in the unit the speed is shown in, up to that unit's
        // most (8469-8478).
        var fixed = sliderRow(src, pad, { label: RW.Pad_Centering_FixedSpeed, tip: RW.Pad_Centering_FixedSpeed_Tooltip,
            sliderTip: RW.Pad_Centering_FixedSpeed_Tooltip, prop: "CenteringFixedSpeedShown", min: 0,
            max: numberOr(pad.CenteringFixedSpeedMost, 100), tick: 1, int: true, unit: words(pad.CenteringSpeedUnit),
            setting: "CenteringFixedSpeed" });
        boundEnds(src, fixed.querySelector(".ui-slider"), pad, null, "CenteringFixedSpeedMost");
        var fixedUnit = fixed.querySelector(".dz-percent");
        src.watch(pad, "CenteringSpeedUnit", function (v) { fixedUnit.textContent = words(v); });
        body.appendChild(fixed);
        // Wheel Torque, typed (8479-8487).
        body.appendChild(settingRow({ minHeight: 44 }).add(label(RW.Pad_Centering_WheelTorque, RW.Pad_Centering_WheelTorque_Tooltip),
            valueEdit(src, pad, "CenteringWheelTorqueNm", { format: function (v) { return fixedF(v, 1); },
                label: RW.Pad_Centering_WheelTorque, tip: RW.Pad_Centering_WheelTorque_Tooltip, cls: "edit-lead" }),
            unit("N\u00b7m"), settingReset(src, pad, "ResetSettingCommand", RW.Pad_Centering_WheelTorque, "CenteringWheelTorque")));
        vehicle.appendChild(more);
        if (released) vehicle.appendChild(releaseFoot(src, pad));
        card.appendChild(vehicle);
        return card;
    }

    // The group (8128-8528), shown for a wheel that can center
    // (PadPage.xaml.cs 1361): the Wheel card for a Logitech, a Fanatec or
    // a Thrustmaster wheel (1365-1366), and the Centering card.
    function wheelGroup(src, pad, fact) {
        var native = fact("hasWheel");
        if (!(native || fact("hasGenericWheel")) || !sentAll(pad, CENTERING)) return null;
        var group = bareGroup(RW.Pad_Wheel, "TabWheel");
        var col = el("div", "stack-panel", null, group);
        if (native && sentAll(pad, WHEEL)) col.appendChild(wheelCard(src, pad));
        col.appendChild(centeringCard(src, pad));
        return group;
    }

    // The Bass Shakers group (8530-8710)

    // What the card binds on the entry (8552-8702).
    var BASS = ["RumbleAudioEnabled", "RumbleAudioEndpointId", "RumbleAudioEndpointOptions", "RumbleAudioChannelMode",
        "RumbleAudioMasterGain", "RumbleAudioMinimumOutput", "RumbleAudioResponseCurve", "RumbleAudioVoices"];

    // The card's controls bind IsEnabled to the entry's RumbleAudioEnabled
    // (8598-8702): they rest while rumble goes to no audio output. The
    // resets and the switch do not.
    function whileRouted(src, pad, parts) {
        function sync() {
            var on = pad.RumbleAudioEnabled === true;
            parts.forEach(function (p) { if (p && p.setEnabled) p.setEnabled(on); });
        }
        sync();
        src.watch(pad, "RumbleAudioEnabled", sync);
    }

    // The Output Device picker (8593-8598): the entry's
    // RumbleAudioEndpointOptions, each its Name, the pick the option whose
    // Id is RumbleAudioEndpointId (SelectedValuePath Id), 120 to 380 wide.
    // The box makes the list again in place each time it opens
    // (RumbleAudioEndpoint_DropDownOpened, PadPage.xaml.cs 2686-2689, which
    // runs RefreshRumbleAudioEndpoints). An option keeps its object across
    // a refresh and may take new words (PadViewModel.cs 7784-7791).
    function endpointPicker(src, pad) {
        var select = h("select");
        select.setAttribute("data-ui", "ComboBox");
        select.style.minWidth = "120px";
        select.style.maxWidth = "380px";
        select.setAttribute("aria-label", RW.Pad_RumbleAudio_OutputDevice);
        select.setAttribute("data-tip", RW.Pad_RumbleAudio_OutputDevice_Tooltip);
        var ids = [], names = new Source();
        src.offs.push(function () { names.close(); });
        function pick(v) {
            var at = ids.indexOf(v);
            if (select.selectedIndex !== at) select.selectedIndex = at;
            if (UI && UI.refresh) UI.refresh(select);
        }
        function fill() {
            names.close();
            names = new Source();
            select.textContent = "";
            ids = [];
            list(pad.RumbleAudioEndpointOptions).forEach(function (o) {
                if (!o || typeof o !== "object") return;
                var opt = el("option", null, o.Name == null ? "" : String(o.Name), select);
                opt.value = String(ids.length);
                ids.push(o.Id);
                names.watch(o, "Name", function () { src.frame(fill); });
            });
            pick(pad.RumbleAudioEndpointId);
        }
        select.addEventListener("change", function () {
            var i = select.selectedIndex;
            if (i < 0 || i >= ids.length) return;
            src.set(pad, "RumbleAudioEndpointId", ids[i]);
            src.settle(pad, "RumbleAudioEndpointId", pick);
        });
        select.addEventListener("dropdownopened", function () {
            if (src.has(pad, "RefreshRumbleAudioEndpoints")) src.invoke(pad, "RefreshRumbleAudioEndpoints");
        });
        src.watch(pad, "RumbleAudioEndpointId", pick);
        src.watch(pad, "RumbleAudioEndpointOptions", function () { src.frame(fill); });
        fill();
        select.setEnabled = function (on) {
            select.disabled = !on;
            if (UI && UI.refresh) UI.refresh(select);
        };
        return select;
    }

    // BassShakerStatusText (8604-8606): 12, wrapping, 182 in, 2 over the
    // hint, in the color the box's meter timer gave it, the secondary text
    // or the caution fill while the picked device is gone (PadPage.xaml.cs
    // 2839-2858, model/BassShakers.cs).
    function bassStatus(src, pad) {
        var line = h("div", "bass-status");
        function sync() {
            line.textContent = typeof pad.BassShakerStatusText === "string" ? pad.BassShakerStatusText : "";
            line.classList.toggle("caution", pad.BassShakerStatusForeground === "SystemFillColorCautionBrush");
        }
        sync();
        src.watch(pad, ["BassShakerStatusText", "BassShakerStatusForeground"], sync);
        return line;
    }

    // WPF-UI's CheckBox (wpfui CheckBox.xaml 29-224), the shared one
    // (controls/controls.js), as a voice's row sets it (8653-8657): 170
    // wide, 12 before the slider, its words the voice's Label in the
    // secondary color. It writes Enabled as the binding does.
    function voiceCheck(src, voice) {
        var lab = h("label", "ui-check bass-voice-check");
        lab.setAttribute("data-ui", "CheckBox");
        lab.title = RW.Pad_RumbleAudio_VoiceEnable_Tooltip;
        var input = el("input", null, null, lab);
        input.type = "checkbox";
        var words = el("span", "ui-check-text", null, lab);
        if (UI && UI.upgrade) UI.upgrade(lab);
        function shown(v) {
            input.checked = v === true;
            if (UI && UI.refresh) UI.refresh(input);
        }
        function label() { words.textContent = typeof voice.Label === "string" ? voice.Label : ""; }
        shown(voice.Enabled);
        label();
        input.addEventListener("change", function () {
            src.set(voice, "Enabled", input.checked);
            src.settle(voice, "Enabled", shown);
        });
        src.watch(voice, "Enabled", shown);
        src.watch(voice, "Label", label);
        lab.setEnabled = function (on) { input.disabled = !on; };
        return lab;
    }

    // A voice (8651-8688): its row, the check box, the carrier frequency
    // from 20 to 120 Hz by 1, typed in place, Test, which plays the voice
    // for 1.5 s (TestCommand, PadViewModel.cs 8545-8549), and the voice's
    // reset, which resets it whole (ResetCommand, 8551-8561), its tooltip
    // the voice's own (ResetTooltip). Then its gain from 0 to 100 by 1 in
    // a row of its own under it, 16 in, typed in place, with the voice's
    // meter at its end, 80 wide and 12 after the unit, which the box's
    // meter timer fills from what the game sends (PadPage.xaml.cs
    // 2831-2837).
    function voiceRows(src, pad, voice) {
        var box = h("div", "stack-panel");
        var check = voiceCheck(src, voice);
        var freq = dzSlider(src, voice, "FrequencyHz", RW.Pad_RumbleAudio_Frequency,
            { min: 20, max: 120, tick: 1, int: true, tip: RW.Pad_RumbleAudio_Frequency_Tooltip });
        var freqEdit = valueEdit(src, voice, "FrequencyHz", { int: true, label: RW.Pad_RumbleAudio_Frequency,
            tip: RW.Pad_RumbleAudio_Frequency_Tooltip });
        var test = h("button", "ui-button quiet-plain bass-test", RW.Pad_RumbleAudio_Test);
        test.type = "button";
        test.title = RW.Pad_RumbleAudio_Test_Tooltip;
        commandButton(src, test, voice, "TestCommand");
        var reset = resetButton(src, voice, "ResetCommand", typeof voice.ResetTooltip === "string" ? voice.ResetTooltip : "");
        src.watch(voice, "ResetTooltip", function (v) {
            if (typeof v === "string") reset.title = v;
            if (reset.boxReset) reset.boxReset.sync();
        });
        box.appendChild(settingRow({ minHeight: 44 }).add(check, freq, freqEdit, unit(RW.Common_Hz), test, reset));
        var gain = dzSlider(src, voice, "GainPercent", RW.Pad_RumbleAudio_VoiceGain,
            { min: 0, max: 100, tick: 1, int: true, tip: RW.Pad_RumbleAudio_Gain_Tooltip });
        var gainEdit = valueEdit(src, voice, "GainPercent", { int: true, label: RW.Pad_RumbleAudio_VoiceGain,
            tip: RW.Pad_RumbleAudio_Gain_Tooltip });
        var meter = activityBar(null, RW.Settings_AudioRumble_Level);
        meter.classList.add("bass-meter");
        function level(v) { meter.draw(numberOr(v, 0) / 100); }
        level(voice.MeterLevel);
        src.watch(voice, "MeterLevel", level);
        box.appendChild(settingRow({ minHeight: 44 }).add(subLabel(RW.Pad_RumbleAudio_VoiceGain), gain, gainEdit,
            unit("%"), meter));
        whileRouted(src, pad, [check, freq, freqEdit, test, gain, gainEdit]);
        return box;
    }

    // The card (8541-8708): its head, with the speaker cabinet's glyph,
    // the title, whose tooltip names the controllers it works with
    // (BidiText.ToolTip), the whole controller's chip and Reset All, which
    // puts back every setting but the switch (ResetRumbleAudioAllCommand,
    // PadViewModel.cs 7883-7896). The switch's row says what routing does
    // under its words (8559-8572). The rest is under More (8575-8706): the
    // Output Device row and its status line, Channel Mode, Master Gain,
    // Minimum Output, what the weakest rumble plays at, with a Test of its
    // own that plays that rumble (RumbleAudioTestMinimumCommand), Response
    // Curve, the exponent of a tone's rise with 1 for a straight line, the
    // four voices 4 down, and Check the Shakers with Frequency Sweep, which
    // sweeps the low voice's routing from 20 to 120 Hz over 8 s, and Stop
    // (RumbleAudioSweepCommand and RumbleAudioStopTestCommand, 7898-7908).
    // Left out: the line on the delay of Bluetooth audio devices, since the
    // box has none among its outputs.
    function bassCard(src, pad) {
        var card = cardBorder();
        card.classList.add("bass-card");
        card.appendChild(cardHead(src, pad, {
            glyph: "E7F5", title: RW.Pad_RumbleAudio_Header, tip: RW.Pad_RumbleAudio_Card_Desc,
            scope: RW.Pad_Scope_Controller, command: "ResetRumbleAudioAllCommand",
            resetTip: RW.Pad_RumbleAudio_ResetCard_Tooltip
        }));
        var words = h("div", "ends-label bass-enable-words");
        el("div", null, RW.Pad_RumbleAudio_Enable, words);
        el("div", "bass-subtitle", RW.Pad_RumbleAudio_Subtitle, words);
        card.appendChild(settingRow({ ends: true, minHeight: 44 }).add(words,
            switchCheck(src, pad, "RumbleAudioEnabled", RW.Pad_RumbleAudio_Enable, RW.Pad_RumbleAudio_Enable_Tooltip),
            resetButton(src, pad, "ResetRumbleAudioEnabledCommand", RW.Pad_RumbleAudio_ResetEnable)));

        var more = moreRow("Pad.Rumble.BassShakers.More", RW.Common_More, RW.Pad_More_BassShakers);
        var body = more.body;
        var endpoint = endpointPicker(src, pad);
        body.appendChild(settingRow({ minHeight: 44 }).add(label(RW.Pad_RumbleAudio_OutputDevice,
            RW.Pad_RumbleAudio_OutputDevice_Tooltip), endpoint,
            resetButton(src, pad, "ResetRumbleAudioEndpointCommand", RW.Pad_RumbleAudio_ResetOutputDevice)));
        body.appendChild(bassStatus(src, pad));
        var mode = combo(src, pad, "RumbleAudioChannelMode",
            tagItems([["Pad_RumbleAudio_Mode_Mono", ""], ["Pad_RumbleAudio_Mode_Stereo", "Stereo"]]),
            { minWidth: 120, label: RW.Pad_RumbleAudio_ChannelMode, tip: RW.Pad_RumbleAudio_ChannelMode_Tooltip });
        body.appendChild(settingRow({ minHeight: 44 }).add(label(RW.Pad_RumbleAudio_ChannelMode,
            RW.Pad_RumbleAudio_ChannelMode_Tooltip), mode,
            resetButton(src, pad, "ResetRumbleAudioChannelModeCommand", RW.Pad_RumbleAudio_ResetChannelMode)));
        var master = dzSlider(src, pad, "RumbleAudioMasterGain", RW.Pad_RumbleAudio_MasterGain,
            { min: 0, max: 100, tick: 1, int: true });
        var masterEdit = valueEdit(src, pad, "RumbleAudioMasterGain", { int: true, label: RW.Pad_RumbleAudio_MasterGain });
        body.appendChild(settingRow({ minHeight: 44 }).add(label(RW.Pad_RumbleAudio_MasterGain,
            RW.Pad_RumbleAudio_MasterGain_Tooltip), master, masterEdit, unit("%"),
            resetButton(src, pad, "ResetRumbleAudioMasterGainCommand", RW.Pad_RumbleAudio_ResetMasterGain)));
        var least = dzSlider(src, pad, "RumbleAudioMinimumOutput", RW.Pad_RumbleAudio_MinimumOutput,
            { min: 0, max: 50, tick: 1, int: true });
        var leastEdit = valueEdit(src, pad, "RumbleAudioMinimumOutput", { int: true, label: RW.Pad_RumbleAudio_MinimumOutput });
        var weakest = h("button", "ui-button quiet-plain bass-test", RW.Pad_RumbleAudio_Test);
        weakest.type = "button";
        weakest.title = RW.Pad_RumbleAudio_TestMinimumOutput_Tooltip;
        commandButton(src, weakest, pad, "RumbleAudioTestMinimumCommand");
        body.appendChild(settingRow({ minHeight: 44 }).add(label(RW.Pad_RumbleAudio_MinimumOutput,
            RW.Pad_RumbleAudio_MinimumOutput_Tooltip), least, leastEdit, unit("%"), weakest,
            resetButton(src, pad, "ResetRumbleAudioMinimumOutputCommand", RW.Pad_RumbleAudio_ResetMinimumOutput)));
        var curve = dzSlider(src, pad, "RumbleAudioResponseCurve", RW.Pad_RumbleAudio_ResponseCurve,
            { min: 0.2, max: 1, tick: 0.05, small: 0.05, large: 0.2 });
        var curveEdit = valueEdit(src, pad, "RumbleAudioResponseCurve", { label: RW.Pad_RumbleAudio_ResponseCurve,
            format: function (v) { return fixedF(v, 2); } });
        body.appendChild(settingRow({ minHeight: 44 }).add(label(RW.Pad_RumbleAudio_ResponseCurve,
            RW.Pad_RumbleAudio_ResponseCurve_Tooltip), curve, curveEdit,
            resetButton(src, pad, "ResetRumbleAudioResponseCurveCommand", RW.Pad_RumbleAudio_ResetResponseCurve)));
        var voices = el("div", "stack-panel bass-voices", null, body);
        list(pad.RumbleAudioVoices).forEach(function (voice) {
            if (voice && typeof voice === "object") voices.appendChild(voiceRows(src, pad, voice));
        });
        var sweep = h("button", "ui-button bass-sweep", RW.Pad_RumbleAudio_Sweep);
        sweep.type = "button";
        sweep.title = RW.Pad_RumbleAudio_Sweep_Tooltip;
        commandButton(src, sweep, pad, "RumbleAudioSweepCommand");
        var stop = h("button", "ui-button quiet-plain bass-stop", RW.Pad_RumbleAudio_StopTest);
        stop.type = "button";
        stop.title = RW.Pad_RumbleAudio_StopTest_Tooltip;
        commandButton(src, stop, pad, "RumbleAudioStopTestCommand");
        body.appendChild(settingRow({ minHeight: 44 }).add(label(RW.Pad_RumbleAudio_CheckShakers), sweep, stop));
        whileRouted(src, pad, [endpoint, mode, master, masterEdit, least, leastEdit, weakest, curve, curveEdit, sweep, stop]);
        card.appendChild(more);
        return card;
    }

    // The group (8531-8710), shown for a slot whose virtual controller
    // takes game feedback (RumbleAudioTabVisible, PadViewModel.cs
    // 7591-7633), once the box has sent what the card binds.
    function bassGroup(src, pad) {
        if (pad.RumbleAudioTabVisible !== true || !sentAll(pad, BASS)) return null;
        var group = bareGroup(RW.Pad_RumbleAudio_Header, "TabBassShakers");
        el("div", "stack-panel", null, group).appendChild(bassCard(src, pad));
        return group;
    }

    // The section (PadPage.xaml 6602-8714)

    // The groups in the section's order (Sections.cs 66), each null where
    // it does not show. They stand as tiles at least 600 wide, 16 apart
    // across and none down, as few columns as still need no more rows
    // (TileGridPanel, 6627).
    function build(src, root, pad) {
        var fact = deviceFacts(pad);
        var tiles = tileGrid(src, el("div", "rumble-tiles", null, root), { min: 600, gap: 16, rowGap: 0, balance: true });
        [forceGroup(src, pad, fact), impulseGroup(src, pad, fact), adaptiveGroup(src, pad, fact),
            wheelGroup(src, pad, fact), bassGroup(src, pad)].forEach(function (g) {
            if (g) tiles.appendChild(g);
        });
        tiles.relayout();
    }

    // The section shown: its root, the entry it shows and the Source of
    // what it drew. The facts that pick its groups, the voices' list and
    // the Bass Shakers group's gate draw it again whole when they change,
    // which happens when a device is picked or the slot's type changes.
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
            frame.appendChild(h("h2", "pad-section-title", RW.Pad_Section_Rumble));
            host.appendChild(frame);
            return;
        }
        // The section's ScrollViewer (6607): 36 at its sides, its name for
        // a screen reader, and the TileGridPanel's 20 over and 24 under
        // (6627). pad.css gives the scroll bar's gutter as --pad-gutter, and
        // pad-kit.css draws the kit's parts under the class pad-kit.
        var root = h("div", "rumble-section pad-kit");
        root.setAttribute("role", "region");
        root.setAttribute("aria-label", RW.Pad_Section_Rumble);
        host.appendChild(root);
        shown = { root: root, pad: pad, src: null, watch: new Source() };
        shown.watch.watch(pad, ["SelectedDeviceCaps", "OutputType", "RumbleAudioTabVisible", "RumbleAudioVoices",
            "DeviceConfig"], function () { shown.watch.frame(redraw); });
        redraw();
        // The box reads the Bass Shakers group's lists again as the section
        // comes on the page with that group (RefreshBassShakersGroup,
        // PadViewModel.cs 8653-8660), as PadForge's page asks when the
        // section opens on another of its groups (PadPage.xaml.cs
        // 4473-4476) and the slot's tab asks when it is the group's (8627).
        // A page that loads with the section open has had neither, so the
        // page asks whatever the tab, as pages/pad-lights.js asks for the
        // Audio group's.
        if (pad.RumbleAudioTabVisible === true && shown.watch.has(pad, "RefreshBassShakersGroup"))
            shown.watch.invoke(pad, "RefreshBassShakersGroup");
    }

    // -- The Release Test window --

    // PadForge's ReleaseTestDialog (Views/ReleaseTestDialog.xaml and
    // ReleaseTestDialog.xaml.cs, bb59658c8) as the box holds it open for a
    // pad. The Centering card's foot runs CenteringReleaseTest_Click on the
    // pad (releaseFoot), and the pad's ReleaseTestDialog then holds the
    // window (model/ReleaseTest.cs) until it closes, when it goes back to
    // null. The box runs the window: the test, the window's 50 ms timer,
    // and the three states that set the status line, the chart, the
    // figures, the sentence on what the measurement changed and
    // the foot's buttons. The page draws the window from those members and
    // sends each button as a call: Start and Run Again Start_Click (20-22
    // and 25-27), Stop Stop_Click (28-30), Apply Apply_Click (31-33), and Cancel and
    // Escape Cancel (23-24). BoxDialogWindow (pages/profiles.js) draws
    // the frame, a DialogWindow 560 wide with no X. While the window is
    // open the box refuses every set and call outside it, and the page
    // under it takes no press and no focus.

    // The window drawn now, or null.
    var tested = null;

    // Whether a key was the input the page took last, which PadForge reads
    // as KeyboardPopup.FromKeyboard (Common/KeyboardPopup.cs 27) as the
    // window loads (ReleaseTestDialog.xaml.cs 57-63): a key going down or
    // up makes it the keyboard, a mouse button or the wheel the mouse
    // (KeyboardDevice.cs 730 and 746, MouseDevice.cs 1721, 1757 and 1765).
    // It is followed from the start, as pages/devices-sdl.js follows it,
    // since the key that opens the window comes before the window.
    var keyLast = false;
    ["keydown", "keyup"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = true; }, true);
    });
    ["pointerdown", "pointerup", "wheel"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = false; }, { capture: true, passive: true });
    });

    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }

    function dialogButton(cls, text) {
        var b = h("button", "ui-button " + cls, text);
        b.type = "button";
        return b;
    }

    // ReleaseTraceChart (Controls/SteeringCharts.cs 327-446), 172 tall
    // (ReleaseTestDialog.xaml 42): the wheel's angle over the seconds after
    // each release. The plot leaves 40 at its left for the angles
    // (SideRoom, 380) and 18 under it for the times (FootRoom, 19), and
    // reaches a tenth past the release angle up and down (387-388). The
    // grid is a line every half second and a line at each release angle,
    // and the axes are the plot's left edge and its middle line (396-401).
    // The angles, the release angle, 0 and its negative, end 6 before the
    // plot, each centered on its line (403-407), and the times stand under
    // their line and inside the plot, the last with its unit (408-414). In
    // the plot, the release before the test is a line 1.5 wide in the
    // labels' color and the one with the measurement a line 2 wide in
    // ColdBrush, both with round joins (416-421). Left stays left whatever
    // the reading order (41-43). The box sends the angles Trace draws
    // (ReleaseTraceLines, model/ReleaseTest.cs): the first, the one every
    // tenth millisecond after it, and the last, with the count of
    // milliseconds.
    var RELEASE_HEIGHT = 172, RELEASE_SIDE = 40;

    // Trace (427-441): one release as a line through its angle at 0 ms,
    // every 10 ms after, and its last millisecond, turned over when it was
    // let go on the negative side (Side, 445-446), so both start above the
    // middle line.
    function releaseTrace(parent, drawn, count, cls, X, Y) {
        if (drawn.length < 2 || !(count >= 2)) return;
        var side = numberOr(drawn[0], 0) < 0 ? -1 : 1, d = "";
        for (var i = 0; i < drawn.length; i++) {
            var ms = i === drawn.length - 1 ? count - 1 : 10 * i;
            d += (i ? "L" : "M") + X(ms / 1000).toFixed(2) + "," + Y(side * numberOr(drawn[i], 0)).toFixed(2);
        }
        svg("path", { d: d, "class": cls }, parent);
    }

    function releaseChart(src, d) {
        var root = svg("svg", { "class": "release-chart", height: RELEASE_HEIGHT, role: "img", dir: "ltr" });
        var clipId = "release-clip-" + (++chartClips);
        var width = 0;
        function text(words, x, y, cls) {
            var t = svg("text", { x: x, y: y, "class": "sc-label" + (cls ? " " + cls : "") }, root);
            t.textContent = words;
            return t;
        }
        function draw() {
            root.textContent = "";
            root.setAttribute("aria-label", words(d.ChartName));
            var w = width, hgt = RELEASE_HEIGHT;
            if (w <= RELEASE_SIDE + 2 || hgt <= FOOT_ROOM + 2) return;
            // The plot (SteeringChartBase.Plot, 73).
            var left = RELEASE_SIDE, top = 0, pw = Math.max(1, w - RELEASE_SIDE - 1), ph = Math.max(1, hgt - FOOT_ROOM);
            var right = left + pw, bottom = top + ph;
            var lines = d.ChartLines && typeof d.ChartLines === "object" ? d.ChartLines : null;
            // The chart's own release angle and span until the box sends
            // its lines (345-351).
            var angle = Math.max(1, Math.abs(numberOr(lines && lines.ReleaseAngle, 90)));
            var reach = angle * 1.1, seconds = Math.max(0.1, numberOr(lines && lines.Seconds, 2.5));
            function X(time) { return left + time / seconds * pw; }
            function Y(degrees) { return top + (0.5 - degrees / (2 * reach)) * ph; }
            var t, x;
            for (t = 0.5; t < seconds - 0.01; t += 0.5) {
                x = crisp(X(t));
                svg("line", { x1: x, y1: top, x2: x, y2: bottom, "class": "sc-grid" }, root);
            }
            [-1, 1].forEach(function (side) {
                var y = crisp(Y(side * angle));
                svg("line", { x1: left, y1: y, x2: right, y2: y, "class": "sc-grid" }, root);
            });
            svg("line", { x1: crisp(left), y1: top, x2: crisp(left), y2: bottom, "class": "sc-axis" }, root);
            svg("line", { x1: left, y1: crisp(Y(0)), x2: right, y2: crisp(Y(0)), "class": "sc-axis" }, root);
            [angle, 0, -angle].forEach(function (degrees) {
                text(chartNumber(degrees, 0) + "\u00b0", RELEASE_SIDE - 6, Y(degrees), "side");
            });
            for (t = 0; t <= seconds + 0.01; t += 0.5) {
                var last = t + 0.5 > seconds + 0.01;
                var foot = text(fixedF(t, t === 0 ? 0 : 1) + (last ? " s" : ""), 0, bottom + 2, "foot");
                var fw = foot.getComputedTextLength();
                foot.setAttribute("x", clamp(X(t) - fw / 2, left, right - fw));
            }
            if (!lines) return;
            var defs = svg("defs", null, root);
            svg("rect", { x: left, y: top, width: pw, height: ph }, svg("clipPath", { id: clipId }, defs));
            var inside = svg("g", { "clip-path": "url(#" + clipId + ")" }, root);
            releaseTrace(inside, list(lines.Before), lines.BeforeCount, "release-before", X, Y);
            releaseTrace(inside, list(lines.After), lines.AfterCount, "release-after", X, Y);
        }
        var sizer = new ResizeObserver(function (entries) {
            width = entries[0].contentRect.width;
            src.frame(draw);
        });
        sizer.observe(root);
        src.offs.push(function () { sizer.disconnect(); });
        src.watch(d, ["ChartLines", "ChartName"], function () { src.frame(draw); });
        return root;
    }

    // A legend (50-63): the steel pill with a bar in the labels' color, or
    // the cold one with a bar in ColdBrush (DialogLegendPill and
    // DialogLegendPillCold, Dialogs.xaml 446-447), each bar 10 by 2 with
    // corners 1, 6 before its words.
    function releaseLegend(cls, label) {
        var pill = h("span", "legend-pill" + (cls ? " " + cls : ""));
        el("span", "legend-dash" + (cls ? " " + cls : ""), null, pill);
        el("span", "legend-pill-words", label, pill);
        return pill;
    }

    // The window's body (37-97): the chart in its well, the line with the
    // test's state and the two legends, the three figures, and the
    // sentence on what the measurement changed.
    function releaseBody(v) {
        var d = v.obj, src = v.src, body = v.body;
        var well = el("div", "release-well", null, body);
        well.appendChild(releaseChart(src, d));
        // The state reads out as it changes (LiveText.Polite, 48).
        var line = el("div", "release-line", null, body);
        var status = el("div", "release-status", null, line);
        status.setAttribute("aria-live", "polite");
        function syncStatus() { status.textContent = words(d.StatusTextText); }
        syncStatus();
        src.watch(d, "StatusTextText", syncStatus);
        line.appendChild(releaseLegend(null, RW.ReleaseTest_Before));
        line.appendChild(releaseLegend("cold", RW.ReleaseTest_After));
        // What the test measured (66-91), each figure a measure's name over
        // its figure and unit, as the Centering card's measures are drawn.
        // The three keep their room while there is no measurement
        // (Visibility Hidden, ShowFigures 123-131).
        var figures = el("div", "release-figures", null, body);
        figures.appendChild(measure(src, d, RW.Pad_Centering_Friction, null, "FrictionFigureText", "N\u00b7m"));
        figures.appendChild(measure(src, d, RW.ReleaseTest_Inertia, null, "InertiaFigureText", "kg\u00b7m\u00b2"));
        figures.appendChild(measure(src, d, RW.Pad_Centering_Damping, null, "DampingFigureText", "N\u00b7m\u00b7s/rad"));
        function syncFigures() { figures.style.visibility = d.FiguresVisible === true ? "" : "hidden"; }
        syncFigures();
        src.watch(d, "FiguresVisible", syncFigures);
        // What the measurement changed (93-96), which reads out as it
        // changes.
        var result = el("div", "release-result", null, body);
        result.setAttribute("aria-live", "polite");
        function syncResult() { result.textContent = words(d.ResultTextText); }
        syncResult();
        src.watch(d, "ResultTextText", syncResult);
    }

    // The foot (18-35): Run Again leads it as a DialogQuietButton, and
    // Cancel, a DialogButton, then Start, Stop and Apply, each a
    // DialogPrimaryButton, stand at its end. Each shows while the box says
    // it is Visible (Buttons, 105-119). A button that leaves while it has
    // the focus hands it to the one that takes its place, Start, Stop or
    // Apply (107-118). The box raises the four members one by one, so the
    // page sets them together at the next frame, and a hand-off whose
    // button has not come yet waits for it.
    function releaseFootButtons(v, call) {
        var d = v.obj, src = v.src;
        var again = dialogButton("release-again", RW.ReleaseTest_RunAgain);
        var cancel = dialogButton("pr-dlg-button", RW.Common_Cancel);
        var start = v.start = dialogButton("ember-primary pr-dlg-button", RW.Common_Start);
        var stop = dialogButton("ember-primary pr-dlg-button", RW.Common_Stop);
        var apply = dialogButton("ember-primary pr-dlg-button", RW.Common_Apply);
        again.addEventListener("click", function () { call("Start_Click"); });
        cancel.addEventListener("click", function () { v.cancel(); });
        start.addEventListener("click", function () { call("Start_Click"); });
        stop.addEventListener("click", function () { call("Stop_Click"); });
        apply.addEventListener("click", function () { call("Apply_Click"); });
        [again, cancel, start, stop, apply].forEach(function (b) { v.foot.appendChild(b); });
        var shownNow = null, handing = false;
        function sync() {
            var now = [d.StartBtnVisible === true, d.StopBtnVisible === true, d.RunAgainBtnVisible === true,
                d.ApplyBtnVisible === true];
            if (shownNow && now.every(function (on, i) { return on === shownNow[i]; })) return;
            var had = handing || [start, stop, again, apply].indexOf(document.activeElement) >= 0;
            shownNow = now;
            start.hidden = !now[0];
            stop.hidden = !now[1];
            again.hidden = !now[2];
            apply.hidden = !now[3];
            var to = now[0] ? start : now[1] ? stop : now[3] ? apply : null;
            handing = had && !to;
            if (had && to) to.focus({ preventScroll: true });
        }
        sync();
        src.watch(d, ["StartBtnVisible", "StopBtnVisible", "RunAgainBtnVisible", "ApplyBtnVisible"],
            function () { src.frame(sync); });
    }

    function openRelease(pad, d, before) {
        var Win = global.BoxDialogWindow;
        var v = tested = Win.view(d, before);
        var src = v.src;
        v.pad = pad;
        function call(name) {
            if (tested === v && src.has(d, name)) src.invoke(d, name);
        }
        v.cancel = function () { call("Cancel"); };
        // Enter presses the default button: Start while the window is
        // ready, Apply once there is a measurement, and neither while a
        // test runs (115-117).
        v.enter = function () {
            if (d.StartBtnIsDefault === true) call("Start_Click");
            else if (d.ApplyBtnIsDefault === true) call("Apply_Click");
        };
        Win.frame(v, words(d.Title), { id: "rt-dlg", cls: "rt-dialog" });
        // The line under the title names the angle the wheel is let go
        // from (44).
        function subtitle() { Win.subtitle(v, words(d.Subtitle)); }
        subtitle();
        src.watch(d, "Subtitle", subtitle);
        releaseBody(v);
        releaseFootButtons(v, call);
        var fromKeyboard = keyLast;
        Win.mount(v);
        Win.run(v);
        // Opened by a key, Start takes the focus. Opened by the mouse,
        // nothing does (57-63).
        if (fromKeyboard && !v.start.hidden) v.start.focus({ preventScroll: true });
    }

    function closeRelease(restore) {
        var v = tested;
        if (!v) return;
        tested = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // The window of the first pad whose ReleaseTestDialog holds one, from
    // each graph on, as pages/pad-shift.js follows the Shift Layer window.
    // The box opens one window at a time, since it refuses every other
    // call while one is open.
    function followRelease() {
        var M = global.padforge && global.padforge.model;
        if (!M || !M.onGraph) return;
        var rootSrc = null, padsSrc = null;
        M.onGraph(function (root) {
            if (rootSrc) rootSrc.close();
            if (padsSrc) padsSrc.close();
            padsSrc = null;
            closeRelease(false);
            if (!global.BoxDialogWindow) return;
            rootSrc = new Source();
            function sync() {
                var pad = list(root.Pads).filter(function (p) { return known(p) && known(p.ReleaseTestDialog); })[0];
                var d = pad ? pad.ReleaseTestDialog : null;
                if (tested ? tested.obj === d : !d) return;
                var before = tested ? tested.before : document.activeElement;
                closeRelease(!d);
                if (d) openRelease(pad, d, before);
            }
            function pads() {
                if (padsSrc) padsSrc.close();
                padsSrc = new Source();
                list(root.Pads).forEach(function (p) {
                    if (known(p)) padsSrc.watch(p, "ReleaseTestDialog", sync);
                });
                sync();
            }
            rootSrc.watch(root, "Pads", pads);
            pads();
        });
    }

    followRelease();

    global.padforge = global.padforge || {};
    if (global.padforge.pad && global.padforge.pad.section) global.padforge.pad.section(2, { mount: mount, unmount: unmount });
})(window);
