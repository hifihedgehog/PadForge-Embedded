// Prints each thread's first sampled managed stack from a nettrace file that
// stackcollect.py took, or with a second argument each thread's sample count
// and how many distinct stacks its samples carry.
//
// Usage: dotnet run -c Release -- FILE.nettrace [counts]
using Microsoft.Diagnostics.Symbols;
using Microsoft.Diagnostics.Tracing;
using Microsoft.Diagnostics.Tracing.Etlx;
using Microsoft.Diagnostics.Tracing.Stacks;

string etlx = TraceLog.CreateFromEventPipeDataFile(args[0]);
using var symbols = new SymbolReader(TextWriter.Null) { SymbolPath = "" };
using var log = new TraceLog(etlx);
var source = new MutableTraceEventStackSource(log) { OnlyManagedCodeStacks = true };
new SampleProfilerThreadTimeComputer(log, symbols).GenerateThreadTimeStacks(source, null);
if (args.Length > 1) { Counts.Print(source); return; }
var byThread = new SortedDictionary<string, StackSourceCallStackIndex>();
string Name(StackSourceCallStackIndex i) => source.GetFrameName(source.GetFrameIndex(i), false);
source.ForEach(sample =>
{
    var i = sample.StackIndex;
    while (i != StackSourceCallStackIndex.Invalid && !Name(i).StartsWith("Thread (")) i = source.GetCallerIndex(i);
    if (i == StackSourceCallStackIndex.Invalid) return;
    var key = Name(i);
    if (!byThread.ContainsKey(key)) byThread[key] = sample.StackIndex;
});
foreach (var pair in byThread)
{
    Console.WriteLine(pair.Key);
    var i = pair.Value;
    while (i != StackSourceCallStackIndex.Invalid && !Name(i).StartsWith("Thread ("))
    {
        Console.WriteLine("    " + Name(i));
        i = source.GetCallerIndex(i);
    }
}
