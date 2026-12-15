// With a second argument, prints each thread's sample count and how many
// distinct stacks its samples carry.
using Microsoft.Diagnostics.Tracing.Stacks;

static class Counts
{
    public static void Print(MutableTraceEventStackSource source)
    {
        string Name(StackSourceCallStackIndex i) => source.GetFrameName(source.GetFrameIndex(i), false);
        var seen = new SortedDictionary<string, Dictionary<string, int>>();
        source.ForEach(sample =>
        {
            var parts = new List<string>();
            var i = sample.StackIndex;
            while (i != StackSourceCallStackIndex.Invalid && !Name(i).StartsWith("Thread (")) { parts.Add(Name(i)); i = source.GetCallerIndex(i); }
            if (i == StackSourceCallStackIndex.Invalid) return;
            var key = Name(i);
            var stack = string.Join(" < ", parts);
            if (!seen.TryGetValue(key, out var d)) seen[key] = d = new Dictionary<string, int>();
            d[stack] = d.TryGetValue(stack, out var n) ? n + 1 : 1;
        });
        foreach (var pair in seen)
            Console.WriteLine($"{pair.Key} samples={pair.Value.Values.Sum()} distinct={pair.Value.Count}");
    }
}
