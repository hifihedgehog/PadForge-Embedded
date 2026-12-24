// The saved inputs of a pad's cards in words. PadForge's picker of one input
// shows the saved one in words while its list holds no item for it, as when
// the input's device has left the slot: InputWordsConverter runs
// MappingDisplayResolver.ResolveDescriptorText and falls back to the
// descriptor (Converter/InputWordsConverter.cs). The page has no resolver, so
// the box sends the words beside each descriptor.
using System;
using PadForge.Common;
using PadForge.Engine;

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        /// <summary>Trigger Routing's activators (PadPage.xaml 7236-7259 and
        /// 7327-7350), empty while none is saved.</summary>
        public string LeftTriggerRouteActivatorWords => WordsOf(LeftTriggerRouteActivator);
        public string RightTriggerRouteActivatorWords => WordsOf(RightTriggerRouteActivator);

        /// <summary>Aim Engage Button (9151-9192).</summary>
        public string GyroAimEngageButtonWords => WordsOf(GyroAimEngageButton);

        /// <summary>The custom button of Mouse Gestures (6544-6566).</summary>
        public string MouseGestureCustomEngageButtonWords => WordsOf(MouseGestureCustomEngageButton);

        /// <summary>The audio mirror's Engage Input (12804-12844), which the
        /// picked device's config keeps.</summary>
        public string AudioMirrorEngageButtonWords => WordsOf(DeviceConfig?.AudioMirrorEngageButton);

        static string WordsOf(string descriptor) => string.IsNullOrEmpty(descriptor) ? ""
            : MappingDisplayResolver.ResolveDescriptorText(descriptor, Array.Empty<DeviceObjectItem>(), padPrefixAlways: true) ?? descriptor;

        bool _inputWordsWired;

        /// <summary>Raises each input's words with its descriptor, and all of
        /// them with the language. Wires once.</summary>
        internal void WireInputWords()
        {
            if (_inputWordsWired) return;
            _inputWordsWired = true;
            PropertyChanged += (_, e) =>
            {
                switch (e.PropertyName)
                {
                    case nameof(LeftTriggerRouteActivator): RaiseWords(nameof(LeftTriggerRouteActivatorWords)); break;
                    case nameof(RightTriggerRouteActivator): RaiseWords(nameof(RightTriggerRouteActivatorWords)); break;
                    case nameof(GyroAimEngageButton): RaiseWords(nameof(GyroAimEngageButtonWords)); break;
                    case nameof(MouseGestureCustomEngageButton): RaiseWords(nameof(MouseGestureCustomEngageButtonWords)); break;
                    case nameof(DeviceConfig): RaiseWords(nameof(AudioMirrorEngageButtonWords)); break;
                }
            };
            ActiveDeviceConfigPropertyChanged += (_, e) =>
            {
                if (e.PropertyName == nameof(DeviceSlotConfig.AudioMirrorEngageButton)) RaiseWords(nameof(AudioMirrorEngageButtonWords));
            };
            Resources.Strings.Strings.CultureChanged += () => RaiseWords(nameof(LeftTriggerRouteActivatorWords),
                nameof(RightTriggerRouteActivatorWords), nameof(GyroAimEngageButtonWords),
                nameof(MouseGestureCustomEngageButtonWords), nameof(AudioMirrorEngageButtonWords));
        }

        /// <summary>The words are what the page shows and no setting, so they
        /// are raised inside the scope that keeps such writes from marking the
        /// settings dirty.</summary>
        void RaiseWords(params string[] names)
        {
            bool suppress = SuppressSettingsDirty;
            SuppressSettingsDirty = true;
            try { foreach (string name in names) OnPropertyChanged(name); }
            finally { SuppressSettingsDirty = suppress; }
        }
    }
}
