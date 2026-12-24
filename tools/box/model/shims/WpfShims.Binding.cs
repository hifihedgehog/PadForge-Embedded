// WPF's data binding and logical tree, as far as PadForge's code on the box
// uses them. PadForge reads and writes a view model's value by its binding path
// through a probe element (SearchLocator.cs 19-64, BindingProbe). Here a
// binding with a Source reads its path when it is set and writes it back on
// UpdateSource, by reflection. The box builds no element tree from XAML, so a
// binding with no Source reads nothing.
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Globalization;
using System.Reflection;
using System.Runtime.CompilerServices;

namespace System.Windows
{
    [BoxModel.WpfShim]
    public sealed class PropertyPath
    {
        public PropertyPath(string path, params object[] pathParameters) => Path = path;

        public string Path { get; set; }
    }

    [BoxModel.WpfShim]
    public class Style { }

    /// <summary>The parent and children an element declares, as WPF's
    /// LogicalTreeHelper reads them from FrameworkElement.Parent and
    /// LogicalChildren.</summary>
    [BoxModel.WpfShim]
    public static class LogicalTreeHelper
    {
        public static DependencyObject GetParent(DependencyObject current) => (current as FrameworkElement)?.Parent;

        public static IEnumerable GetChildren(DependencyObject current)
        {
            var children = (current as FrameworkElement)?.LogicalChildrenOf;
            if (children == null) yield break;
            while (children.MoveNext()) yield return children.Current;
        }
    }
}

namespace System.Windows.Controls
{
    /// <summary>The box renders no list, so no item has a container, unless
    /// the list's owner gives its items some (Containers), to hear what
    /// PadForge's lines ask of one: the icon picker, for the package it
    /// scrolls to (IconPicker.cs).</summary>
    [BoxModel.WpfShim]
    public sealed class ItemContainerGenerator
    {
        internal Func<int, DependencyObject> Containers;
        public DependencyObject ContainerFromItem(object item) => null;
        public DependencyObject ContainerFromIndex(int index) => Containers?.Invoke(index);
    }
}

namespace System.Windows.Data
{
    /// <summary>PresentationFramework/ref/PresentationFramework.cs.</summary>
    [BoxModel.WpfShim]
    public enum BindingMode { TwoWay = 0, OneWay = 1, OneTime = 2, OneWayToSource = 3, Default = 4 }

    /// <summary>PresentationFramework/ref/PresentationFramework.cs.</summary>
    [BoxModel.WpfShim]
    public enum UpdateSourceTrigger { Default = 0, PropertyChanged = 1, LostFocus = 2, Explicit = 3 }

    [BoxModel.WpfShim]
    public class Binding : BindingBase
    {
        public static readonly object DoNothing = new();
        public const string IndexerName = "Item[]";

        public Binding() { }

        public Binding(string path) => Path = new PropertyPath(path);

        public PropertyPath Path { get; set; }
        public object Source { get; set; }
        public BindingMode Mode { get; set; } = BindingMode.Default;
        public UpdateSourceTrigger UpdateSourceTrigger { get; set; }
        public IValueConverter Converter { get; set; }
        public object ConverterParameter { get; set; }
        public CultureInfo ConverterCulture { get; set; }
    }

    [BoxModel.WpfShim]
    public abstract class BindingExpressionBase
    {
        public abstract void UpdateTarget();
        public abstract void UpdateSource();
    }

    [BoxModel.WpfShim]
    public sealed class BindingExpression : BindingExpressionBase
    {
        private readonly DependencyObject _target;
        private readonly DependencyProperty _property;

        internal BindingExpression(DependencyObject target, DependencyProperty property, Binding binding)
        {
            _target = target;
            _property = property;
            ParentBinding = binding;
        }

        public Binding ParentBinding { get; }

        // The binding's own culture, else the target's Language
        // (BindingExpressionBase.cs GetCulture), which is en-US unless an
        // element sets it (FrameworkElement.cs 3166-3173). The box sets none.
        private CultureInfo Culture => ParentBinding.ConverterCulture ?? CultureInfo.GetCultureInfo("en-US");

        // Default stands for OneWay: no property the box binds is registered
        // to bind two ways by default.
        private bool Reads => ParentBinding.Mode != BindingMode.OneWayToSource;
        private bool Writes => ParentBinding.Mode is BindingMode.TwoWay or BindingMode.OneWayToSource;

        public override void UpdateTarget()
        {
            if (!Reads || !BindingPath.TryRead(ParentBinding.Source, ParentBinding.Path?.Path, out object value)) return;
            if (ParentBinding.Converter != null)
                value = ParentBinding.Converter.Convert(value, _property.PropertyType, ParentBinding.ConverterParameter, Culture);
            if (value == Binding.DoNothing || value == DependencyProperty.UnsetValue) return;
            _target.SetValue(_property, value);
        }

        public override void UpdateSource()
        {
            if (!Writes || !BindingPath.TryLast(ParentBinding.Source, ParentBinding.Path?.Path,
                    out object owner, out PropertyInfo property, out object[] index)) return;
            object value = _target.GetValue(_property);
            if (ParentBinding.Converter != null)
                value = ParentBinding.Converter.ConvertBack(value, property.PropertyType, ParentBinding.ConverterParameter, Culture);
            if (value == Binding.DoNothing || value == DependencyProperty.UnsetValue) return;
            if (!property.CanWrite || !BindingPath.TryConvert(value, property.PropertyType, Culture, out value)) return;
            property.SetValue(owner, value, index);
        }
    }

    [BoxModel.WpfShim]
    public static class BindingOperations
    {
        private static readonly ConditionalWeakTable<DependencyObject, Dictionary<DependencyProperty, BindingExpression>> s_bound = new();

        public static BindingExpressionBase SetBinding(DependencyObject target, DependencyProperty dp, BindingBase binding)
        {
            if (binding is not Binding single) throw new NotSupportedException("The box binds a single Binding only.");
            var expression = new BindingExpression(target, dp, single);
            s_bound.GetOrCreateValue(target)[dp] = expression;
            expression.UpdateTarget();
            return expression;
        }

        public static void ClearBinding(DependencyObject target, DependencyProperty dp)
        {
            if (s_bound.TryGetValue(target, out var bound) && bound.Remove(dp)) target.ClearValue(dp);
        }

        public static Binding GetBinding(DependencyObject target, DependencyProperty dp) => GetBindingExpression(target, dp)?.ParentBinding;

        public static BindingExpression GetBindingExpression(DependencyObject target, DependencyProperty dp) =>
            s_bound.TryGetValue(target, out var bound) && bound.TryGetValue(dp, out var expression) ? expression : null;
    }

    /// <summary>A path of property names and [n] or [key] indexers, read by
    /// reflection. Other path syntax, such as an attached property in
    /// parentheses, reads nothing.</summary>
    internal static class BindingPath
    {
        private readonly record struct Step(string Name, string Index);

        private static List<Step> Steps(string path)
        {
            var steps = new List<Step>();
            if (path.IndexOf('(') >= 0) return null;
            int at = 0;
            while (at < path.Length)
            {
                if (path[at] == '.') { at++; continue; }
                if (path[at] == '[')
                {
                    int end = path.IndexOf(']', at);
                    if (end < 0) return null;
                    steps.Add(new Step(null, path.Substring(at + 1, end - at - 1).Trim()));
                    at = end + 1;
                    continue;
                }
                int stop = path.IndexOfAny(new[] { '.', '[' }, at);
                if (stop < 0) stop = path.Length;
                steps.Add(new Step(path.Substring(at, stop - at).Trim(), null));
                at = stop;
            }
            return steps;
        }

        private static PropertyInfo Named(Type type, string name)
        {
            for (var t = type; t != null; t = t.BaseType)
            {
                var found = t.GetProperty(name, BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly);
                if (found != null && found.GetIndexParameters().Length == 0) return found;
            }
            return null;
        }

        private static bool Indexer(object owner, string index, CultureInfo culture, out PropertyInfo property, out object[] args)
        {
            foreach (var candidate in owner.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance))
            {
                var parameters = candidate.GetIndexParameters();
                if (parameters.Length != 1) continue;
                if (!TryConvert(index, parameters[0].ParameterType, culture, out object arg)) continue;
                property = candidate;
                args = new[] { arg };
                return true;
            }
            property = null;
            args = null;
            return false;
        }

        private static bool TryStep(object owner, Step step, out object value)
        {
            value = null;
            if (owner == null) return false;
            if (step.Name != null)
            {
                var property = Named(owner.GetType(), step.Name);
                if (property == null || !property.CanRead) return false;
                try { value = property.GetValue(owner); }
                catch (TargetInvocationException) { return false; }
                return true;
            }
            if (!Indexer(owner, step.Index, CultureInfo.InvariantCulture, out var indexer, out var args) || !indexer.CanRead) return false;
            try { value = indexer.GetValue(owner, args); }
            catch (TargetInvocationException) { return false; }
            return true;
        }

        internal static bool TryRead(object source, string path, out object value)
        {
            value = null;
            if (source == null) return false;
            if (string.IsNullOrEmpty(path) || path == ".") { value = source; return true; }
            var steps = Steps(path);
            if (steps == null) return false;
            object at = source;
            foreach (var step in steps)
                if (!TryStep(at, step, out at)) return false;
            value = at;
            return true;
        }

        internal static bool TryLast(object source, string path, out object owner, out PropertyInfo property, out object[] index)
        {
            owner = null;
            property = null;
            index = null;
            if (source == null || string.IsNullOrEmpty(path)) return false;
            var steps = Steps(path);
            if (steps == null || steps.Count == 0) return false;
            object at = source;
            for (int i = 0; i < steps.Count - 1; i++)
                if (!TryStep(at, steps[i], out at)) return false;
            if (at == null) return false;
            var last = steps[^1];
            owner = at;
            if (last.Name != null)
            {
                property = Named(at.GetType(), last.Name);
                return property != null;
            }
            return Indexer(at, last.Index, CultureInfo.InvariantCulture, out property, out index);
        }

        internal static bool TryConvert(object value, Type type, CultureInfo culture, out object result)
        {
            result = value;
            if (value == null) return !type.IsValueType || Nullable.GetUnderlyingType(type) != null;
            if (type.IsInstanceOfType(value)) return true;
            var underlying = Nullable.GetUnderlyingType(type) ?? type;
            var converter = TypeDescriptor.GetConverter(underlying);
            try
            {
                if (converter.CanConvertFrom(value.GetType()))
                {
                    result = converter.ConvertFrom(null, culture, value);
                    return true;
                }
                if (value is IConvertible && typeof(IConvertible).IsAssignableFrom(underlying))
                {
                    result = Convert.ChangeType(value, underlying, culture);
                    return true;
                }
            }
            catch (Exception e) when (e is FormatException or InvalidCastException or OverflowException or NotSupportedException or ArgumentException)
            {
            }
            result = null;
            return false;
        }
    }
}
