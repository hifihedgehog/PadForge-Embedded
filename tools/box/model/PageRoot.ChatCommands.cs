// The Twitch Chat row's words (ChatCommandsDialog, issue #555), which the
// page draws as PadForge's dialog from the Extras page's Words Viewers Can
// Type (ExtrasPage.xaml.cs 192-196) and the Devices page's Twitch Chat row
// (DevicesPage.xaml.cs 1094). The dialog's steps are its code-behind
// (ChatCommandsDialog.xaml.cs), a view the box does not compile, so they are
// here, each the handler's own statements over PadForge's
// ChatCommandRegistry: the page reads Words, Message and Adds, and calls
// Open, Add, Remove and Restore.
using System;
using System.ComponentModel;
using System.Globalization;
using System.Linq;
using BoxModel.Channel;
using PadForge.Common.Input.Twitch;
using PadForge.Resources.Strings;

namespace BoxModel;

/// <summary>The dialog's state the page shows: the words there are, the
/// line under the Word box, and how many adds took a word.</summary>
public sealed class ChatCommandsRoot : INotifyPropertyChanged
{
    public event PropertyChangedEventHandler PropertyChanged;

    string[] _words = Array.Empty<string>();
    string _message = string.Empty;
    int _adds;

    /// <summary>Each word as the registry keeps it, in its order
    /// (RefreshList, ChatCommandsDialog.xaml.cs 117-123). The page shows
    /// each with an exclamation mark before it (WordRow.Display, 22-24).</summary>
    public string[] Words
    {
        get => _words;
        private set { _words = value; Raise(nameof(Words)); }
    }

    /// <summary>The last add's result, or why the word cannot be one. Empty,
    /// it takes no room (Say, 40-44).</summary>
    public string Message
    {
        get => _message;
        private set
        {
            value ??= string.Empty;
            if (_message == value) return;
            _message = value;
            Raise(nameof(Message));
        }
    }

    /// <summary>How many adds took a word. An add that takes one empties the
    /// Word box and gives it the focus (AddButton_Click, 67-68), which the
    /// page does when this moves.</summary>
    public int Adds
    {
        get => _adds;
        private set { _adds = value; Raise(nameof(Adds)); }
    }

    /// <summary>The dialog opens on the list as it stands, with no line under
    /// the box (the constructor, 30-36).</summary>
    internal void Open()
    {
        Message = string.Empty;
        RefreshList();
    }

    /// <summary>AddButton_Click (46-70): a word that cannot be one says why,
    /// a full list says so, and a word added or already there says which.</summary>
    internal void Add(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return;
        var problem = ChatCommandRegistry.Check(text);
        if (problem != ChatCommandRegistry.WordProblem.None)
        {
            Message = ProblemText(problem);
            return;
        }
        string word = ChatCommandRegistry.Normalize(text);
        bool existed = ChatCommandRegistry.ButtonFor(word) > 0;
        if (ChatCommandRegistry.Add(word) < 0)
        {
            Message = string.Format(CultureInfo.CurrentCulture,
                Strings.Instance.TwitchChat_Problem_Full_Format, ChatCommandRegistry.MaxWords);
            return;
        }
        Message = string.Format(CultureInfo.CurrentCulture,
            existed ? Strings.Instance.TwitchChat_Exists_Format : Strings.Instance.TwitchChat_Added_Format,
            "!" + word);
        Adds++;
        RefreshList();
    }

    /// <summary>RemoveButton_Click (88-99): the word goes and the line
    /// empties.</summary>
    internal void Remove(string word)
    {
        if (string.IsNullOrEmpty(word)) return;
        ChatCommandRegistry.Remove(word);
        Message = string.Empty;
        RefreshList();
    }

    /// <summary>RestoreButton_Click (101-106): the usual words come back and
    /// the line empties.</summary>
    internal void Restore()
    {
        ChatCommandRegistry.RestoreUsualWords();
        Message = string.Empty;
        RefreshList();
    }

    /// <summary>ProblemText (74-87): why a word cannot be added, in the
    /// current language.</summary>
    static string ProblemText(ChatCommandRegistry.WordProblem problem)
    {
        var s = Strings.Instance;
        return problem switch
        {
            ChatCommandRegistry.WordProblem.TooLong => string.Format(CultureInfo.CurrentCulture,
                s.TwitchChat_Problem_TooLong_Format, ChatCommandRegistry.MaxWordLength),
            ChatCommandRegistry.WordProblem.Characters => s.TwitchChat_Problem_Characters,
            ChatCommandRegistry.WordProblem.EndsInTime => s.TwitchChat_Problem_EndsInTime,
            ChatCommandRegistry.WordProblem.Reserved => s.TwitchChat_Problem_Reserved,
            _ => string.Empty,
        };
    }

    void RefreshList() => Words = ChatCommandRegistry.Words.Select(w => w.Word).ToArray();

    void Raise(string member) => PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(member));
}

public sealed partial class PageRoot
{
    /// <summary>The Twitch Chat row's words, which the page's Chat Commands
    /// dialog shows.</summary>
    public ChatCommandsRoot ChatCommands { get; } = new();

    partial void ConfigureChatCommands(GraphWriter gw)
    {
        Add(gw, typeof(ChatCommandsRoot), "Open", (o, _, _) => ((ChatCommandsRoot)o).Open());
        // The Word box's text, as the page holds it when Add is pressed or
        // Enter is (WordBox_KeyDown, 108-115). arg: { "text" }.
        Add(gw, typeof(ChatCommandsRoot), "Add", (o, a, _) => ((ChatCommandsRoot)o).Add(StringOf(a, "text")));
        // A row's Remove, its button's Tag the word (ChatCommandsDialog.xaml
        // 72). arg: { "word" }.
        Add(gw, typeof(ChatCommandsRoot), "Remove", (o, a, _) => ((ChatCommandsRoot)o).Remove(StringOf(a, "word")));
        Add(gw, typeof(ChatCommandsRoot), "Restore", (o, _, _) => ((ChatCommandsRoot)o).Restore());
    }
}
