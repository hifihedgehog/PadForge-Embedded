// WPF's mouse, touch and stylus events, the Canvas and two shapes, as far as
// PadForge's Record a Gesture dialog (Views/TouchpadGestureRecorderDialog.xaml.cs)
// reads and sets them. The page draws the dialog's surface and sends each
// press, move and release of the mouse on it (TouchpadRecorder.cs), so an
// event carries the position and the button the page sends.
namespace System.Windows.Input
{
    /// <summary>WPF's MouseButton (PresentationCore/System/Windows/Input/
    /// MouseButton.cs 13-39, dotnet/wpf, MIT), in its order.</summary>
    [BoxModel.WpfShim]
    public enum MouseButton { Left, Middle, Right, XButton1, XButton2 }

    /// <summary>WPF's MouseButtonState (MouseButtonState.cs 11-22).</summary>
    [BoxModel.WpfShim]
    public enum MouseButtonState { Released, Pressed }

    /// <summary>An input event, a routed event (InputEventArgs.cs).</summary>
    [BoxModel.WpfShim]
    public class InputEventArgs : RoutedEventArgs { }

    /// <summary>A mouse event (MouseEventArgs.cs 10): where the mouse is
    /// (GetPosition, 66) and the left button's state (LeftButton, 74). The
    /// page sends the position over the dialog's surface, the one element
    /// the handlers ask about.</summary>
    [BoxModel.WpfShim]
    public class MouseEventArgs : InputEventArgs
    {
        public MouseEventArgs() { }

        internal MouseEventArgs(Point position, MouseButtonState leftButton)
        {
            Position = position;
            LeftButton = leftButton;
        }

        internal Point Position { get; }
        public MouseButtonState LeftButton { get; }
        public Point GetPosition(IInputElement relativeTo) => Position;
    }

    /// <summary>A mouse button's event (MouseButtonEventArgs.cs 9): the
    /// button that changed (ChangedButton, 62). CopyFrom.cs and PickSound.cs
    /// make one with nothing in it for a double click.</summary>
    [BoxModel.WpfShim]
    public class MouseButtonEventArgs : MouseEventArgs
    {
        public MouseButtonEventArgs() { }

        internal MouseButtonEventArgs(MouseButton changedButton, Point position, MouseButtonState leftButton)
            : base(position, leftButton) => ChangedButton = changedButton;

        public MouseButton ChangedButton { get; }
    }

    /// <summary>A finger on a touch screen (TouchDevice.cs 17), known by its
    /// Id (60). The page sends no touch (TouchpadRecorder.cs), so the box
    /// makes none.</summary>
    [BoxModel.WpfShim]
    public abstract class TouchDevice
    {
        protected TouchDevice(int deviceId) => Id = deviceId;
        public int Id { get; }
    }

    /// <summary>Where a finger is (TouchPoint.cs 12, Position 55).</summary>
    [BoxModel.WpfShim]
    public class TouchPoint
    {
        public TouchPoint(TouchDevice device, Point position)
        {
            TouchDevice = device;
            Position = position;
        }

        public TouchDevice TouchDevice { get; }
        public Point Position { get; }
    }

    /// <summary>A touch event (TouchEventArgs.cs 9): the finger
    /// (TouchDevice, 19) and where it is (GetTouchPoint, 29).</summary>
    [BoxModel.WpfShim]
    public class TouchEventArgs : InputEventArgs
    {
        readonly Point _position;

        public TouchEventArgs(TouchDevice touchDevice, Point position)
        {
            TouchDevice = touchDevice;
            _position = position;
        }

        public TouchDevice TouchDevice { get; }
        public TouchPoint GetTouchPoint(IInputElement relativeTo) => new(TouchDevice, _position);
    }

    /// <summary>A stylus event (Stylus/Common/StylusEventArgs.cs 11) and where
    /// the stylus is (GetPosition, 58). The page sends no pen, so the box
    /// makes none.</summary>
    [BoxModel.WpfShim]
    public class StylusEventArgs : InputEventArgs
    {
        readonly Point _position;

        public StylusEventArgs(Point position) => _position = position;

        public Point GetPosition(IInputElement relativeTo) => _position;
    }

    /// <summary>A stylus's touch down (StylusDownEventArgs.cs 10).</summary>
    [BoxModel.WpfShim]
    public class StylusDownEventArgs : StylusEventArgs
    {
        public StylusDownEventArgs(Point position) : base(position) { }
    }
}

namespace System.Windows.Controls
{
    /// <summary>WPF's Canvas (PresentationFramework/System/Windows/Controls/
    /// Canvas.cs 28, dotnet/wpf, MIT): a panel whose children say where they
    /// stand through its Left and Top, NaN until set (201-215, GetLeft and
    /// SetLeft 72-88, GetTop and SetTop 98-114). The box lays nothing out,
    /// so the page places each child by them.</summary>
    [BoxModel.WpfShim]
    public class Canvas : Panel
    {
        public static readonly DependencyProperty LeftProperty =
            DependencyProperty.RegisterAttached("Left", typeof(double), typeof(Canvas), new FrameworkPropertyMetadata(double.NaN));

        public static readonly DependencyProperty TopProperty =
            DependencyProperty.RegisterAttached("Top", typeof(double), typeof(Canvas), new FrameworkPropertyMetadata(double.NaN));

        public static double GetLeft(UIElement element)
        {
            ArgumentNullException.ThrowIfNull(element);
            return (double)element.GetValue(LeftProperty);
        }

        public static void SetLeft(UIElement element, double length)
        {
            ArgumentNullException.ThrowIfNull(element);
            element.SetValue(LeftProperty, length);
        }

        public static double GetTop(UIElement element)
        {
            ArgumentNullException.ThrowIfNull(element);
            return (double)element.GetValue(TopProperty);
        }

        public static void SetTop(UIElement element, double length)
        {
            ArgumentNullException.ThrowIfNull(element);
            element.SetValue(TopProperty, length);
        }
    }
}

namespace System.Windows.Shapes
{
    /// <summary>WPF's Shape (PresentationFramework/System/Windows/Shapes/
    /// Shape.cs 23, dotnet/wpf, MIT) as far as its paint goes: Fill and
    /// Stroke, null until set (115-123, 139-147), the stroke 1 wide
    /// (164-172), its caps Flat and its joins Miter until set (188-271).
    /// The page draws the shape.</summary>
    [BoxModel.WpfShim]
    public abstract class Shape : FrameworkElement
    {
        /// <summary>Fill's property (Shape.cs 115-123), for a resource
        /// reference, whose key the page draws from
        /// (FrameworkElement.ResourceKeyOf).</summary>
        public static readonly DependencyProperty FillProperty =
            DependencyProperty.Register("Fill", typeof(Media.Brush), typeof(Shape));
        public Media.Brush Fill { get; set; }
        public Media.Brush Stroke { get; set; }
        public double StrokeThickness { get; set; } = 1.0;
        public Media.PenLineCap StrokeStartLineCap { get; set; }
        public Media.PenLineCap StrokeEndLineCap { get; set; }
        public Media.PenLineJoin StrokeLineJoin { get; set; }
    }

    /// <summary>A line through its points (Polyline.cs 20, Points 45).</summary>
    [BoxModel.WpfShim]
    public sealed class Polyline : Shape
    {
        public Media.PointCollection Points { get; set; } = new();
    }

    /// <summary>An ellipse in its Width and Height (Ellipse.cs 20).</summary>
    [BoxModel.WpfShim]
    public sealed class Ellipse : Shape { }

    /// <summary>A rectangle in its Width and Height (Rectangle.cs 21), with
    /// its corners' radii (48-88).</summary>
    [BoxModel.WpfShim]
    public sealed class Rectangle : Shape
    {
        public double RadiusX { get; set; }
        public double RadiusY { get; set; }
    }

    /// <summary>A shape drawn from its geometry, Data (Path.cs 20 and
    /// 51-61). The page draws it.</summary>
    [BoxModel.WpfShim]
    public sealed class Path : Shape
    {
        public Media.Geometry Data { get; set; }
    }
}
