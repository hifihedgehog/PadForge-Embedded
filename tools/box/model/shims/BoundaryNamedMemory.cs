// Named shared memory, at the box's edge. On Windows PadForge opens the named
// memory other programs make (RivaTuner in RtssOverlay.cs 124 and 224, racing
// games' telemetry in the Telemetry sources and KunosSharedMemory.cs 109-111)
// and makes FreeTrack's for head-tracking games (HeadTrackerDevice.cs 616).
// .NET on Linux refuses every named map with PlatformNotSupportedException,
// which none of those callers expects. The box answers as Windows does on a
// machine where none of those programs runs. OpenExisting finds no memory of
// that name and throws FileNotFoundException, Windows' ERROR_FILE_NOT_FOUND,
// which RtssOverlay.IsRunning reads as RivaTuner not running (124-133).
// CreateOrOpen makes memory shared by name inside this process, as winshim.c's
// sections are, since no other program on the box reads it. The memory is the
// runtime's own anonymous map, which works on Linux. Only the members PadForge
// calls are declared.
using System.Collections.Generic;
using System.Reflection;
using System.Runtime.ExceptionServices;

namespace System.IO.MemoryMappedFiles
{
    public sealed class MemoryMappedFile : IDisposable
    {
        // The runtime's MemoryMappedFile, which this type's name hides from the
        // box's code.
        private static readonly Type s_runtime = typeof(MemoryMappedViewAccessor).Assembly
            .GetType("System.IO.MemoryMappedFiles.MemoryMappedFile", throwOnError: true);
        private static readonly MethodInfo s_createNew = s_runtime.GetMethod("CreateNew",
            new[] { typeof(string), typeof(long), typeof(MemoryMappedFileAccess) });
        private static readonly MethodInfo s_createViewAccessor = s_runtime.GetMethod("CreateViewAccessor",
            new[] { typeof(long), typeof(long), typeof(MemoryMappedFileAccess) });
        private static readonly Dictionary<string, Section> s_named = new(StringComparer.Ordinal);

        /// <summary>One named memory and the handles open on it. As on
        /// Windows, it lives until its last handle closes.</summary>
        private sealed class Section
        {
            public string Name;
            public IDisposable Memory;
            public int Handles;
        }

        private Section _section;

        private MemoryMappedFile(Section section) => _section = section;

        public static MemoryMappedFile OpenExisting(string mapName, MemoryMappedFileRights desiredAccessRights)
        {
            ArgumentException.ThrowIfNullOrEmpty(mapName);
            lock (s_named)
            {
                if (s_named.TryGetValue(mapName, out var section))
                {
                    section.Handles++;
                    return new MemoryMappedFile(section);
                }
            }
            throw new FileNotFoundException("Unable to find the specified file.");
        }

        public static MemoryMappedFile CreateOrOpen(string mapName, long capacity, MemoryMappedFileAccess access)
        {
            ArgumentException.ThrowIfNullOrEmpty(mapName);
            ArgumentOutOfRangeException.ThrowIfNegativeOrZero(capacity);
            lock (s_named)
            {
                if (!s_named.TryGetValue(mapName, out var section))
                {
                    section = new Section { Name = mapName, Memory = (IDisposable)Call(s_createNew, null, null, capacity, access) };
                    s_named.Add(mapName, section);
                }
                section.Handles++;
                return new MemoryMappedFile(section);
            }
        }

        public MemoryMappedViewAccessor CreateViewAccessor(long offset, long size, MemoryMappedFileAccess access)
        {
            var section = _section ?? throw new ObjectDisposedException(nameof(MemoryMappedFile));
            return (MemoryMappedViewAccessor)Call(s_createViewAccessor, section.Memory, offset, size, access);
        }

        public void Dispose()
        {
            var section = _section;
            if (section == null) return;
            _section = null;
            lock (s_named)
            {
                if (--section.Handles > 0) return;
                s_named.Remove(section.Name);
            }
            section.Memory.Dispose();
        }

        private static object Call(MethodInfo method, object target, params object[] args)
        {
            try
            {
                return method.Invoke(target, args);
            }
            catch (TargetInvocationException e) when (e.InnerException != null)
            {
                ExceptionDispatchInfo.Throw(e.InnerException);
                throw;
            }
        }
    }
}
