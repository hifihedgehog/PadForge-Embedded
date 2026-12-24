// The Centering card's chart (PadPage.xaml 8348-8354 at b09a9a31c) is PadForge's
// SteeringTorqueChart (Controls/SteeringCharts.cs 121-325), drawn from the
// pad's CenteringPreview. It reads each curve with SteeringCurve.Torque,
// which looks the torque up in a table the curve keeps private
// (SteeringModel.cs 110-111, 219-224), so the page cannot work the curves
// out from what the preview sends. The box takes the torque at the angles
// OnRender takes it at (252-290) and sends it with the preview's figures
// the chart reads beside it, replaced whole with each new preview. The
// page draws the chart from these (web/pages/pad-rumble.js).
using System;
using PadForge.Engine.Steering;

namespace PadForge.ViewModels
{
    /// <summary>
    /// One CenteringPreview's two curves at the chart's angles, with the
    /// figures the chart reads beside them. Angle i, from 0 to
    /// Samples * 2, is -span + span * i / Samples degrees, as OnRender
    /// works it out (SteeringCharts.cs 258, 274 and 282).
    /// </summary>
    public sealed record CenteringChartLines
    {
        /// <summary>The angles either side of center: SteeringTorqueChart's
        /// Samples (SteeringCharts.cs 163), which is private to it.</summary>
        public const int Samples = 180;

        /// <summary>preview.SpanDegrees, the chart's span either side of
        /// center (190).</summary>
        public double SpanDegrees { get; private init; }

        /// <summary>preview.Friction, the band's half height (276 and 284).</summary>
        public double Friction { get; private init; }

        /// <summary>preview.WheelTorque, which holds every line (Held, 312)
        /// and draws the dashes (242-250).</summary>
        public double WheelTorque { get; private init; }

        /// <summary>preview.PeakTorque, which with Friction and WheelTorque
        /// sets the plot's reach (Reach, 174-180).</summary>
        public double PeakTorque { get; private init; }

        /// <summary>preview.Reference.Torque at each angle: the same car at
        /// 25 mph (252-265).</summary>
        public double[] Reference { get; private init; }

        /// <summary>preview.Curve.Torque at each angle: the car at the speed
        /// in use, which the band adds the friction to and takes it off
        /// (267-290).</summary>
        public double[] Curve { get; private init; }

        /// <summary>The lines of a preview, or null for none: the chart draws
        /// an empty plot then (237).</summary>
        internal static CenteringChartLines Of(CenteringPreview preview)
        {
            if (preview == null) return null;
            double span = preview.SpanDegrees;
            var reference = new double[Samples * 2 + 1];
            var curve = new double[Samples * 2 + 1];
            for (int i = 0; i <= Samples * 2; i++)
            {
                double degrees = -span + span * i / Samples;
                reference[i] = preview.Reference.Torque(degrees * Math.PI / 180.0);
                curve[i] = preview.Curve.Torque(degrees * Math.PI / 180.0);
            }
            return new CenteringChartLines
            {
                SpanDegrees = span,
                Friction = preview.Friction,
                WheelTorque = preview.WheelTorque,
                PeakTorque = preview.PeakTorque,
                Reference = reference,
                Curve = curve,
            };
        }
    }

    public partial class PadViewModel
    {
        /// <summary>The chart's lines for <see cref="CenteringPreview"/>,
        /// null while it is null.</summary>
        public CenteringChartLines CenteringChartLines { get; private set; }

        bool _centeringChartWired;

        /// <summary>Takes the chart's lines from each new CenteringPreview,
        /// which RefreshCenteringPreview sets whole
        /// (PadViewModel.Centering.cs 435-440, 462-473), and from the one
        /// there now. The lines are display state, not a setting, so the
        /// change is raised inside the scope that keeps such writes from
        /// marking the settings dirty (PadViewModel.cs 70-75), as
        /// TakeSelectedDeviceCaps raises its facts. Wires once.</summary>
        internal void WireCenteringChart()
        {
            if (_centeringChartWired) return;
            _centeringChartWired = true;
            PropertyChanged += (_, e) =>
            {
                if (e.PropertyName == nameof(CenteringPreview)) TakeCenteringChart();
            };
            TakeCenteringChart();
        }

        void TakeCenteringChart()
        {
            var lines = CenteringChartLines.Of(CenteringPreview);
            if (lines == null && CenteringChartLines == null) return;
            CenteringChartLines = lines;
            bool suppress = SuppressSettingsDirty;
            SuppressSettingsDirty = true;
            try { OnPropertyChanged(nameof(CenteringChartLines)); }
            finally { SuppressSettingsDirty = suppress; }
        }
    }
}
