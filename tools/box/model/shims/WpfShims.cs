// WPF types the leaf items name, declared so PadForge's files compile
// unchanged for plain net10.0. Each carries [WpfShim], and the channel leaves
// out every member whose type is one of them (channel/Graph.cs,
// Members.WpfType), so none of these is ever sent to the page.
//
// What each does on the box:
// - Application.Current is null. PadViewModel.MarkListDirty (List.cs 103-115)
//   then posts nothing, and the model's host runs FlushList before each
//   flush (Host.cs).
// - CollectionViewSource.GetDefaultView returns null. The picker views
//   (MappingItem.cs 902-1012) are WPF's grouping of the same lists the rows
//   carry as AvailableInputs, KeyInputs and ParamInputs.
// - The geometry classes hold their arguments and draw nothing. They are the
//   dead zone silhouette (StickConfigItem.cs 369-415) and the device glyphs
//   (DeviceTypeGlyph.cs 59-87).
// - WeakEventManager subscribes with a strong reference.
// - DispatcherTimer.Start throws: the stick calibrations (StickConfigItem.cs
//   733, 900) need a timer the box does not have yet.
using System;
using System.Collections.Generic;

namespace BoxModel
{
    [AttributeUsage(AttributeTargets.Class | AttributeTargets.Interface | AttributeTargets.Struct | AttributeTargets.Enum)]
    public sealed class WpfShimAttribute : Attribute { }
}

namespace System.Windows
{
    [BoxModel.WpfShim]
    public struct Rect
    {
        public Rect(double x, double y, double width, double height) { X = x; Y = y; Width = width; Height = height; }
        public double X { get; set; }
        public double Y { get; set; }
        public double Width { get; set; }
        public double Height { get; set; }
    }

    [BoxModel.WpfShim]
    public sealed class Application
    {
        public static Application Current => null;
        public System.Windows.Threading.Dispatcher Dispatcher => null;
    }

    [BoxModel.WpfShim]
    public static class WeakEventManager<TEventSource, TEventArgs> where TEventArgs : EventArgs
    {
        public static void AddHandler(TEventSource source, string eventName, EventHandler<TEventArgs> handler)
            => typeof(TEventSource).GetEvent(eventName)?.AddEventHandler(source, handler);

        public static void RemoveHandler(TEventSource source, string eventName, EventHandler<TEventArgs> handler)
            => typeof(TEventSource).GetEvent(eventName)?.RemoveEventHandler(source, handler);
    }
}

namespace System.Windows.Media
{
    [BoxModel.WpfShim]
    public abstract class Geometry
    {
        public bool IsFrozen { get; private set; }
        public void Freeze() => IsFrozen = true;
        public static Geometry Parse(string source) => new PathGeometry { Data = source };
    }

    [BoxModel.WpfShim]
    public sealed class EllipseGeometry : Geometry
    {
        public EllipseGeometry(System.Windows.Point center, double radiusX, double radiusY)
        {
            Center = center; RadiusX = radiusX; RadiusY = radiusY;
        }
        public System.Windows.Point Center { get; }
        public double RadiusX { get; }
        public double RadiusY { get; }
    }

    [BoxModel.WpfShim]
    public sealed class RectangleGeometry : Geometry
    {
        public RectangleGeometry(System.Windows.Rect rect) { Rect = rect; }
        public System.Windows.Rect Rect { get; }
    }

    [BoxModel.WpfShim]
    public sealed class PathGeometry : Geometry
    {
        public string Data { get; set; }
        public List<PathFigure> Figures { get; } = new();
    }

    [BoxModel.WpfShim]
    public sealed class GeometryGroup : Geometry
    {
        public FillRule FillRule { get; set; }
        public List<Geometry> Children { get; } = new();
    }

    [BoxModel.WpfShim]
    public enum FillRule { EvenOdd, Nonzero }

    [BoxModel.WpfShim]
    public sealed class PathFigure
    {
        public System.Windows.Point StartPoint { get; set; }
        public bool IsClosed { get; set; }
        public bool IsFilled { get; set; }
        public List<PathSegment> Segments { get; } = new();
    }

    [BoxModel.WpfShim]
    public abstract class PathSegment { }

    [BoxModel.WpfShim]
    public sealed class LineSegment : PathSegment
    {
        public LineSegment(System.Windows.Point point, bool isStroked) { Point = point; IsStroked = isStroked; }
        public System.Windows.Point Point { get; }
        public bool IsStroked { get; }
    }
}

namespace System.Windows.Threading
{
    [BoxModel.WpfShim]
    public enum DispatcherPriority
    {
        Invalid = -1, Inactive = 0, SystemIdle, ApplicationIdle, ContextIdle, Background,
        Input, Loaded, Render, DataBind, Normal, Send,
    }

    [BoxModel.WpfShim]
    public sealed class Dispatcher
    {
        public bool CheckAccess() => true;
        public object BeginInvoke(DispatcherPriority priority, Delegate method)
            => throw new NotSupportedException("The box has no WPF dispatcher.");
    }

    [BoxModel.WpfShim]
    public sealed class DispatcherTimer
    {
        public TimeSpan Interval { get; set; }
        public bool IsEnabled { get; private set; }
#pragma warning disable CS0067
        public event EventHandler Tick;
#pragma warning restore CS0067
        public void Start() => throw new NotSupportedException("The box has no WPF dispatcher timer.");
        public void Stop() => IsEnabled = false;
    }
}

namespace System.Windows.Data
{
    [BoxModel.WpfShim]
    public static class CollectionViewSource
    {
        public static System.ComponentModel.ICollectionView GetDefaultView(object source) => null;
    }

    [BoxModel.WpfShim]
    public class PropertyGroupDescription : System.ComponentModel.GroupDescription
    {
        public PropertyGroupDescription(string propertyName) { PropertyName = propertyName; }
        public string PropertyName { get; set; }
    }
}

namespace System.ComponentModel
{
    [BoxModel.WpfShim]
    public interface ICollectionView : System.Collections.IEnumerable
    {
        System.Collections.ObjectModel.ObservableCollection<GroupDescription> GroupDescriptions { get; }
        Predicate<object> Filter { get; set; }
        void Refresh();
    }

    [BoxModel.WpfShim]
    public abstract class GroupDescription { }
}
