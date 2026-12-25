// The web controller's pads that are gone, held to a number. Its main address
// asks for no code, so any program in the network can open a pad, and the pad's
// ID and layout come from the address that the program opens
// (WebControllerServer.HandleWebSocketAsync). PadForge keeps a row in its list
// of devices for each pad that it has not met, and the server a number for each
// name. A program that goes through made-up names would fill the memory with
// them, and the settings file, which holds the list.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.CompilerServices;
using System.Threading;
using PadForge.Common.Input;
using PadForge.Services;

namespace BoxModel;

internal static class WebPads
{
    /// <summary>How many rows of pads that are gone stay, and how many names a
    /// server numbers before it begins again at one. The web controller keeps
    /// as many custom layouts (WebCustomLayoutStore.Most), and each of them has
    /// a row of its own.</summary>
    internal const int Most = 64;

    /// <summary>Over twice the longest path that a page of the web controller
    /// gives its pad, a custom layout's with 85 letters.</summary>
    internal const int LongestPath = 200;

    /// <summary>Holds what a server's pads leave behind to a number.
    /// <paramref name="post"/> runs a piece of work on the interface's thread,
    /// where the profiles change, and does not wait for it.</summary>
    internal static WebControllerServer Watch(WebControllerServer server, Action<Action> post)
    {
        int waits = 0;
        server.DeviceConnected += _ =>
        {
            // This runs under the lock that the server gives its numbers under.
            if (Numbers(server).Count > Most)
            {
                Numbers(server).Clear();
                Counters(server).Clear();
            }
            if (Interlocked.Exchange(ref waits, 1) == 1) return;
            post(() =>
            {
                Volatile.Write(ref waits, 0);
                Sweep();
            });
        };
        return server;
    }

    /// <summary>Takes away the rows of pads that are gone, but for the last
    /// <see cref="Most"/>, and at once each whose path no page gives. A row that
    /// a virtual controller or a profile uses stays and is not counted, and so
    /// does one that the user gave a name.</summary>
    internal static void Sweep()
    {
        if (SettingsManager.UserDevices is not { } devices) return;
        // PadForge takes the two locks in this order. A pad that connects takes
        // its row and marks it online under the first of them
        // (InputManager.RegisterExternalDevice).
        lock (devices.SyncRoot)
        {
            HashSet<Guid> used = null;
            int kept = 0;
            for (int i = devices.Items.Count - 1; i >= 0; i--)
            {
                var row = devices.Items[i];
                if (row == null || row.IsOnline || row.DevicePath?.StartsWith("web://", StringComparison.Ordinal) != true) continue;
                if (!string.IsNullOrEmpty(row.DisplayName)) continue;
                if ((used ??= Used()).Contains(row.InstanceGuid)) continue;
                if (row.DevicePath.Length > LongestPath || ++kept > Most) devices.Items.RemoveAt(i);
            }
        }
    }

    static HashSet<Guid> Used()
    {
        var used = new HashSet<Guid>();
        if (SettingsManager.UserSettings is { } settings)
            lock (settings.SyncRoot)
                foreach (var setting in settings.Items) used.Add(setting.InstanceGuid);
        // While another profile is active, the Default profile lies here.
        foreach (var profile in SettingsManager.Profiles.Append(SettingsManager.PendingDefaultSnapshot))
            foreach (var entry in profile?.Entries ?? []) used.Add(entry.InstanceGuid);
        return used;
    }

    /// <summary>The number of each pad's name that a server has met.</summary>
    [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_clientPadIds")]
    internal static extern ref ConcurrentDictionary<string, int> Numbers(WebControllerServer server);

    /// <summary>The last number given for each layout.</summary>
    [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_typePadCounters")]
    static extern ref ConcurrentDictionary<string, int> Counters(WebControllerServer server);
}
