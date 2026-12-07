// Stand-ins for members the leaf items name whose files use Windows audio.
// A member the model must never reach throws NotSupportedException.
using System;

namespace PadForge.Common.Input
{
    /// <summary>Common/Input/AudioMuteService.cs line 31 (Windows Core Audio
    /// through NAudio). WorkshopTuningApplier.cs 273 passes DefaultCaptureId
    /// (line 210) as a method group when a Workshop import picks the default
    /// microphone for the mic LED.</summary>
    public static partial class AudioMuteService
    {
        public static string DefaultCaptureId()
            => throw new NotSupportedException("AudioMuteService reads Windows audio endpoints.");
    }
}
