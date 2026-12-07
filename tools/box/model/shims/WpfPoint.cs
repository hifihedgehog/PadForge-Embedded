// Two WPF types and one WPF namespace, declared here only so PadForge files
// compile unchanged. The namespace is empty: Services/SettingsService.cs
// imports it at line 4, and the settings classes copied out of that file
// (extracts.txt) keep its using lines. Common/StickBoundary.cs names the two
// types. Its stick boundary reshape (Reshape, GetOrBuild) uses
// neither. StickBoundary.PlotPolygon (lines 290-300), which draws a boundary
// for the settings page, is the only member that names them, and nothing in
// the model calls it.
namespace System.Windows
{
    public struct Point
    {
        public Point(double x, double y) { X = x; Y = y; }
        public double X { get; set; }
        public double Y { get; set; }
    }
}

namespace System.Windows.Media
{
    public sealed class PointCollection : System.Collections.Generic.List<System.Windows.Point> { }
}

namespace System.Windows.Threading
{
}
