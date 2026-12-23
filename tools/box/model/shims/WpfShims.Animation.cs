// WPF's types for the overlay windows (screen/OverlayWindows.cs), as far as
// PadForge's lines use them: how an animation repeats and eases, and the arc
// of a path (PresentationCore, dotnet/wpf at 3cff265, MIT).
namespace System.Windows.Media.Animation
{
    /// <summary>How often a timeline runs, of which PadForge uses Forever
    /// alone (RepeatBehavior.cs 138-144). A timeline with none of its own runs
    /// once.</summary>
    [BoxModel.WpfShim]
    public readonly record struct RepeatBehavior
    {
        internal bool IsForever { get; private init; }
        public static RepeatBehavior Forever => new() { IsForever = true };
    }

    /// <summary>EasingFunctionBase.cs 11-72.</summary>
    [BoxModel.WpfShim]
    public abstract class EasingFunctionBase : IEasingFunction
    {
        public EasingMode EasingMode { get; set; } = EasingMode.EaseOut;

        public double Ease(double normalizedTime) => EasingMode switch
        {
            EasingMode.EaseIn => EaseInCore(normalizedTime),
            EasingMode.EaseOut => 1.0 - EaseInCore(1.0 - normalizedTime),
            _ => normalizedTime < 0.5
                ? EaseInCore(normalizedTime * 2.0) * 0.5
                : (1.0 - EaseInCore((1.0 - normalizedTime) * 2.0)) * 0.5 + 0.5,
        };

        protected abstract double EaseInCore(double normalizedTime);
    }

    /// <summary>CubicEase.cs 13-16.</summary>
    [BoxModel.WpfShim]
    public class CubicEase : EasingFunctionBase
    {
        protected override double EaseInCore(double normalizedTime) => normalizedTime * normalizedTime * normalizedTime;
    }

    /// <summary>SineEase.cs 13-16.</summary>
    [BoxModel.WpfShim]
    public class SineEase : EasingFunctionBase
    {
        protected override double EaseInCore(double normalizedTime) => 1.0 - Math.Sin(Math.PI * 0.5 * (1 - normalizedTime));
    }
}

namespace System.Windows.Media
{
    /// <summary>ArcSegment.cs 24-46.</summary>
    [BoxModel.WpfShim]
    public sealed class ArcSegment : PathSegment
    {
        public ArcSegment() { }

        public ArcSegment(Point point, Size size, double rotationAngle, bool isLargeArc, SweepDirection sweepDirection, bool isStroked)
        {
            (Point, Size, RotationAngle) = (point, size, rotationAngle);
            (IsLargeArc, SweepDirection, IsStroked) = (isLargeArc, sweepDirection, isStroked);
        }

        public Point Point { get; set; }
        public Size Size { get; set; }
        public double RotationAngle { get; set; }
        public bool IsLargeArc { get; set; }
        public SweepDirection SweepDirection { get; set; }
        public bool IsStroked { get; set; }
    }
}
