// The shell builder on the box: New Colorway, Edit Colorway and Rename in the
// menu beside a controller's picker, which PadForge calls a colorway to its
// users (ColorwayBuilderDialog.xaml.cs). The rules are PadForge's own:
// ShellDraft.cs, ShellParts.cs and ShellPictures.cs, compiled whole. This file
// holds what the dialog's controls hold as the page reads and sets them, the
// look of the shell as it is now, and the steps that save its file. The page
// shows the dialog from root.ShellBuilder (PageRoot.Shells.cs).
//
// A picture for one side is cut to the side as its placement has it. PadForge
// cuts it on the window's thread. The box takes longer, so it cuts beside the
// model's thread, a smaller one for the look while the dialog is open and the
// full one as the file is saved.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using BoxModel;
using BoxModel.Channel;
using PadForge.Common;
using PadForge.Common.Shells;
using PadForge.Common.Themes;
using PadForge.Resources.Strings;
using PadForge.ViewModels;

namespace PadForge.Views
{
    public sealed class ShellBuilderDialog : INotifyPropertyChanged
    {
        /// <summary>A color's row as the page draws it. Chip and HexText are
        /// empty while the part keeps the controller's own look.</summary>
        public sealed record ShadeRow(
            string Label, string Tip, string SwatchName, object SwatchTip, bool Picking, string Chip,
            string HexText, string HexName, int HexMaxLength, bool HasColor);

        /// <summary>One face button's swatch in the row Each Letter: the mark
        /// on the button itself and the ink it is written with, or null for
        /// the page's own, the color it shows, and whether that is its own and
        /// not the one of all four.</summary>
        public sealed record LetterRow(string Label, string SwatchName, object SwatchTip, bool Picking, string Sign, string Ink, string Chip, bool HasColor);

        /// <summary>A part that a picture can lie on, and whether it
        /// does.</summary>
        public sealed record PartRow(string Label, bool On);

        internal static readonly string[] PageMembers =
        {
            nameof(Title), nameof(Subtitle), nameof(Family), nameof(AtName), nameof(NameBoxText), nameof(NameBoxMaxLength), nameof(AuthorBoxText),
            nameof(AuthorBoxMaxLength), nameof(AboutBoxText), nameof(AboutBoxMaxLength), nameof(ColorRowsRows), nameof(LetterRows),
            nameof(PickerVisible), nameof(PickerRed), nameof(PickerGreen), nameof(PickerBlue), nameof(GlossSliderValue),
            nameof(FrontVisible), nameof(FrontOnRows), nameof(FrontSize), nameof(FrontOffsetX), nameof(FrontOffsetY), nameof(FrontTurn),
            nameof(BackVisible), nameof(BackOnRows), nameof(BackSize), nameof(BackOffsetX), nameof(BackOffsetY), nameof(BackTurn),
            nameof(NoFrontButtonEnabled), nameof(NoBackButtonEnabled), nameof(NoLayoutButtonEnabled), nameof(LayoutVisible),
            nameof(SaveButtonEnabled), nameof(SaveAsButtonEnabled), nameof(Look),
        };

        static readonly System.Reflection.PropertyInfo[] s_props = PageMembers.Select(n => typeof(ShellBuilderDialog).GetProperty(n)).ToArray();

        /// <summary>How wide a side's picture is cut for the look while the
        /// dialog is open (PreviewPictureWidth, 53).</summary>
        const int LookWidth = 1024;

        public event PropertyChangedEventHandler PropertyChanged;
        internal event EventHandler Closed;

        readonly ShellDraft _draft;
        readonly SettingsViewModel _settings;
        readonly Dispatcher _dispatcher;
        readonly DispatcherTimer _lookTimer;
        readonly string[] _parts, _letters, _sideParts;
        // The text of a color's box that is being typed in.
        readonly Dictionary<string, string> _typed = new();
        readonly Side _front, _back;
        string _picking;
        ShellLook _look;
        bool _lookWaits, _cutting, _saving, _closed;
        // What each member read when the page last heard it, a list as a
        // copy of its items.
        readonly object[] _heard;

        /// <summary>The shell that Save and Use wrote and the pad is to wear,
        /// or null.</summary>
        internal ShellDefinition Used { get; private set; }

        /// <summary>One side's picture as it was decoded, and the last one
        /// cut from it for the look with what it was cut from.</summary>
        sealed class Side(ShellDraftPicture draft)
        {
            internal readonly ShellDraftPicture Draft = draft;
            internal (byte[] Of, BitmapSource Picture) Source;
            internal (byte[] Of, ShellPlacement Place, byte[] Bytes) Cut;

            internal bool IsCut => Draft.Bytes == null || Draft.SavesAsItIs || ReferenceEquals(Cut.Of, Draft.Bytes) && Cut.Place == Draft.Placement;
        }

        internal ShellBuilderDialog(ShellDraft draft, bool atName, SettingsViewModel settings, Dispatcher dispatcher)
        {
            AtName = atName;
            _draft = draft;
            _settings = settings;
            _dispatcher = dispatcher;
            _parts = ShellParts.Of(draft.Family).Append(ShellRegions.Letters).ToArray();
            _letters = ShellParts.Letters;
            _sideParts = ShellParts.ForPictures(draft.Family).ToArray();
            (_front, _back) = (new Side(draft.Front), new Side(draft.Back));
            _lookTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(100) };
            _lookTimer.Tick += (_, _) =>
            {
                // A cut that ends after the close starts the timer once more.
                if (_lookWaits && !_closed) MakeLook();
                else _lookTimer.Stop();
            };
            MakeLook();
            _heard = s_props.Select(p => Copy(p.GetValue(this))).ToArray();
        }

        static object Copy(object v) => v is IEnumerable<object> e ? e.ToList() : v;
        static bool Same(object was, object now) => was is List<object> items && now is IEnumerable<object> e ? items.SequenceEqual(e) : Equals(was, now);

        /// <summary>Tells the page which members read otherwise than it last
        /// heard, and makes the look anew. A drag sends changes faster than a
        /// page paints, so the look comes ten times a second at most, and the
        /// last change always gets one.</summary>
        void Changed()
        {
            _lookWaits = true;
            if (!_lookTimer.IsEnabled)
            {
                MakeLook();
                _lookTimer.Start();
            }
            Tell();
        }

        void Tell()
        {
            if (_heard == null) return;
            for (int i = 0; i < s_props.Length; i++)
            {
                var now = s_props[i].GetValue(this);
                if (Same(_heard[i], now)) continue;
                _heard[i] = Copy(now);
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(PageMembers[i]));
            }
        }

        /// <summary>New Colorway until the shell has a file.</summary>
        public string Title => _draft.Path == null ? Strings.Instance.ColorwayBuilder_NewTitle : Strings.Instance.Colorway_Edit;
        public string Subtitle => string.Format(CultureInfo.CurrentCulture, Strings.Instance.ColorwayBuilder_Subtitle_Format, ShellParts.ControllerName(_draft.Family));
        public string Family => _draft.Family;

        /// <summary>Whether the dialog opens with its name selected, as
        /// Rename asks for.</summary>
        public bool AtName { get; }

        public string NameBoxText { get => _draft.Name ?? ""; set { _draft.Name = value; Changed(); } }
        public int NameBoxMaxLength => ShellDraft.MaxName;
        public string AuthorBoxText { get => _draft.Author ?? ""; set { _draft.Author = value; Changed(); } }
        public int AuthorBoxMaxLength => ShellDraft.MaxAuthor;
        public string AboutBoxText { get => _draft.About ?? ""; set { _draft.About = value; Changed(); } }
        public int AboutBoxMaxLength => ShellDraft.MaxAbout;

        /// <summary>How much the shell shines, in percent.</summary>
        public double GlossSliderValue
        {
            get => Math.Round(_draft.Gloss * 100, 3);
            set { _draft.Gloss = Math.Clamp(value, 0, 100) / 100; Changed(); }
        }

        internal void ResetGloss() => GlossSliderValue = 0;

        // ----- colors -------------------------------------------------------

        /// <summary>The parts of the controller, and the one color for the
        /// marks of all four face buttons after them.</summary>
        public IList<ShadeRow> ColorRowsRows => _parts.Select(name =>
        {
            string label = ShellParts.Label(_draft.Family, name), pick = Strings.Instance.ThemeBuilder_PickColor;
            var color = _draft.ColorOf(name);
            return new ShadeRow(label, ShellParts.Tip(name), label + ", " + pick, pick, name == _picking, Css(color),
                _typed.TryGetValue(name, out string typed) ? typed : TextOf(color), label, 7, color != null);
        }).ToList();

        /// <summary>The four letters by themselves, in one row under the
        /// others with one reset (BuildColorRows, 171-201).</summary>
        public IList<LetterRow> LetterRows => _letters.Select(name =>
        {
            string word = ShellParts.LetterLabel(_draft.Family, name);
            var color = _draft.LetterShown(name);
            return new LetterRow(word, Strings.Instance.ColorwayBuilder_EachLetter + ", " + word + ", " + Strings.Instance.ThemeBuilder_PickColor, word, name == _picking,
                word.Length == 1 ? word : name switch { ShellRegions.LetterA => "\u2715", ShellRegions.LetterB => "\u25CB", ShellRegions.LetterX => "\u25A1", _ => "\u25B3" },
                color is { } ground ? ThemeColor.Luminance(ground) > 0.35 ? "#000000" : "#FFFFFF" : null, Css(color), _draft.ColorOf(name) != null);
        }).ToList();

        static string Css(Color? color) => color is { } c ? LookColor.Css(c) : null;
        static string TextOf(Color? color) => color is { } c ? ThemeColor.Format(c) : "";

        /// <summary>The picker shows while a swatch is down, on the color of
        /// its part.</summary>
        public bool PickerVisible => _picking != null;
        public byte PickerRed { get => Picked.R; set => Pick(Color.FromRgb(value, Picked.G, Picked.B)); }
        public byte PickerGreen { get => Picked.G; set => Pick(Color.FromRgb(Picked.R, value, Picked.B)); }
        public byte PickerBlue { get => Picked.B; set => Pick(Color.FromRgb(Picked.R, Picked.G, value)); }

        Color Picked => _picking == null ? default
            : (_letters.Contains(_picking) ? _draft.LetterShown(_picking) : _draft.ColorOf(_picking)) ?? Color.FromRgb(128, 128, 128);

        void Pick(Color color)
        {
            if (_picking != null && color != Picked) SetColor(_picking, color);
            Changed();
        }

        void SetColor(string name, Color? color)
        {
            _draft.SetColor(name, color);
            _typed.Remove(name);
        }

        static string At(string[] names, int index) => index >= 0 && index < names.Length ? names[index] : null;

        internal void SwatchClick(int index) => Swatch(At(_parts, index));
        internal void LetterSwatchClick(int index) => Swatch(At(_letters, index));

        void Swatch(string name)
        {
            _picking = name == _picking ? null : name;
            Changed();
        }

        /// <summary>A color's box as it is typed in. A text that is no color
        /// yet leaves the color, and an empty one takes it off.</summary>
        internal void HexText(int index, string text)
        {
            if (At(_parts, index) is string name && text != null)
            {
                if (text.Trim().Length == 0) _draft.SetColor(name, null);
                else if (ThemeColor.TryParse(text, out Color typed)) _draft.SetColor(name, typed);
                _typed[name] = text;
            }
            Changed();
        }

        internal void HexLostFocus(int index)
        {
            if (At(_parts, index) is string name) _typed.Remove(name);
            Changed();
        }

        internal void ResetColor(int index)
        {
            if (At(_parts, index) is string name) SetColor(name, null);
            Changed();
        }

        internal void ResetLetters()
        {
            foreach (string name in _letters) _draft.SetColor(name, null);
            Changed();
        }

        // ----- pictures -----------------------------------------------------

        public bool FrontVisible => _draft.Front.Bytes != null;
        public bool BackVisible => _draft.Back.Bytes != null;
        public bool NoFrontButtonEnabled => FrontVisible;
        public bool NoBackButtonEnabled => BackVisible;
        public bool NoLayoutButtonEnabled => _draft.Layout != null;

        /// <summary>A controller whose parts are colored one by one has no
        /// layout to paint on.</summary>
        public bool LayoutVisible => ShellParts.HasLayout(_draft.Family);

        /// <summary>The parts the picture can lie on, while there is
        /// one.</summary>
        public IList<PartRow> FrontOnRows => PartsOf(_draft.Front);
        public IList<PartRow> BackOnRows => PartsOf(_draft.Back);

        IList<PartRow> PartsOf(ShellDraftPicture picture) => picture.Bytes == null ? []
            : _sideParts.Select(p => new PartRow(ShellParts.Label(_draft.Family, p), picture.On.Contains(p))).ToList();

        internal void FrontOn(int index) => Cover(_draft.Front, index);
        internal void BackOn(int index) => Cover(_draft.Back, index);

        void Cover(ShellDraftPicture picture, int index)
        {
            if (At(_sideParts, index) is string part) picture.Cover(part, !picture.On.Contains(part));
            Changed();
        }

        public double FrontSize { get => _draft.Front.Placement.Size; set => Place(_draft.Front, p => p with { Size = value }); }
        public double FrontOffsetX { get => _draft.Front.Placement.OffsetX; set => Place(_draft.Front, p => p with { OffsetX = value }); }
        public double FrontOffsetY { get => _draft.Front.Placement.OffsetY; set => Place(_draft.Front, p => p with { OffsetY = value }); }
        public double FrontTurn { get => _draft.Front.Placement.Turn; set => Place(_draft.Front, p => p with { Turn = value }); }
        public double BackSize { get => _draft.Back.Placement.Size; set => Place(_draft.Back, p => p with { Size = value }); }
        public double BackOffsetX { get => _draft.Back.Placement.OffsetX; set => Place(_draft.Back, p => p with { OffsetX = value }); }
        public double BackOffsetY { get => _draft.Back.Placement.OffsetY; set => Place(_draft.Back, p => p with { OffsetY = value }); }
        public double BackTurn { get => _draft.Back.Placement.Turn; set => Place(_draft.Back, p => p with { Turn = value }); }

        void Place(ShellDraftPicture picture, Func<ShellPlacement, ShellPlacement> move)
        {
            picture.Placement = move(picture.Placement).Held();
            Changed();
        }

        internal void ResetFront(string name) => ResetSetting(_draft.Front, ShellRegions.Shell, name);
        internal void ResetBack(string name) => ResetSetting(_draft.Back, ShellRegions.Back, name);

        /// <summary>A side's resets: its four sliders, and the parts it
        /// covers, of which the side itself stays (ResetSetting_Click,
        /// ColorwaySideEditor.xaml.cs 157-167).</summary>
        void ResetSetting(ShellDraftPicture picture, string standard, string name)
        {
            if (name == "Covers")
                foreach (string part in _sideParts) picture.Cover(part, part == standard);
            Place(picture, p => name switch
            {
                "Size" => p with { Size = ShellPlacement.Start.Size },
                "OffsetX" => p with { OffsetX = ShellPlacement.Start.OffsetX },
                "OffsetY" => p with { OffsetY = ShellPlacement.Start.OffsetY },
                "Turn" => p with { Turn = ShellPlacement.Start.Turn },
                _ => p,
            });
        }

        internal void FrontFile(string path) => TakeSide(_front, path);
        internal void BackFile(string path) => TakeSide(_back, path);

        void TakeSide(Side side, string path)
        {
            if (Read(path, out byte[] bytes) is { } picture)
            {
                side.Source = (bytes, picture);
                side.Draft.Take(bytes);
            }
            Changed();
        }

        /// <summary>The picture in the template's layout. A PNG or a JPEG goes
        /// into the file as it is. Another kind of picture, or one too large
        /// for a file or too long to be painted, is saved anew at the
        /// template's size (TakeLayout, 388-404).</summary>
        internal void LayoutFile(string path)
        {
            if (Read(path, out byte[] bytes) != null)
                _draft.Layout = ThemePictures.TypeOf(bytes) is "image/png" or "image/jpeg" && bytes.Length <= ShellFile.MaxPictureBytes
                    && BoundedBitmap.Opens(bytes, ShellComposer.LongestSide) ? bytes
                    : ShellPictures.Encode(BoundedBitmap.FromBytes(bytes, ShellDraft.PictureWidth, ShellDraft.PictureWidth, scaleUp: false));
            Changed();
        }

        /// <summary>A picture from a file the page posted, or null with
        /// PadForge's notice.</summary>
        BitmapSource Read(string path, out byte[] bytes)
        {
            bytes = null;
            BitmapSource picture = null;
            try
            {
                if (new FileInfo(path).Length <= Controls.ColorwaySideEditor.MaxChosenBytes)
                {
                    bytes = File.ReadAllBytes(path);
                    picture = ShellPictures.Read(bytes);
                }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            if (picture == null) Notice(Strings.Instance.ThemeBuilder_PictureFailed);
            return picture;
        }

        internal void NoFront() { _front.Draft.Take(null); _front.Source = default; Changed(); }
        internal void NoBack() { _back.Draft.Take(null); _back.Source = default; Changed(); }
        internal void NoLayout() { _draft.Layout = null; Changed(); }

        // ----- the look -----------------------------------------------------

        /// <summary>The shell as it is now, for the page to paint.</summary>
        public ShellLook Look => _look;

        void MakeLook()
        {
            if (_closed) return;
            _lookWaits = false;
            // A picture that moved shows where it was until it is cut anew.
            var look = ShellLook.Of(_draft.Build(p => (p == _draft.Front ? _front : _back) is var side && ReferenceEquals(side.Cut.Of, p.Bytes) ? side.Cut.Bytes : null));
            if (look.Key != _look?.Key)
            {
                _look = look;
                var pictures = new Dictionary<string, Func<byte[]>>(StringComparer.Ordinal);
                look.OfferTo(pictures);
                OfferedShellPictures.OfferBuilt(pictures);
                Tell();
            }
            if (_front.IsCut && _back.IsCut || _cutting) return;
            _cutting = true;
            var sides = new[] { _front, _back }.Where(s => !s.IsCut).Select(s => (Side: s, Now: Snapshot(s.Draft), s.Source)).ToArray();
            _ = Task.Run(() => sides.Select(s =>
            {
                var source = ReferenceEquals(s.Source.Of, s.Now.Bytes) ? s.Source.Picture : ShellPictures.Read(s.Now.Bytes);
                return (s.Side, Source: (s.Now.Bytes, source), Cut: (s.Now.Bytes, s.Now.Placement, CutOf(source, s.Now, _draft.Family, LookWidth)));
            }).ToArray()).ContinueWith(cut => _dispatcher.BeginInvoke(new Action(() =>
            {
                _cutting = false;
                if (cut.IsFaulted) return;
                foreach (var (side, source, bytes) in cut.Result)
                {
                    if (ReferenceEquals(side.Draft.Bytes, source.Bytes)) side.Source = source;
                    side.Cut = bytes;
                }
                _lookWaits = true;
                if (!_lookTimer.IsEnabled) _lookTimer.Start();
            })));
        }

        /// <summary>A side's picture as it is now, for another
        /// thread.</summary>
        static ShellDraftPicture Snapshot(ShellDraftPicture picture)
        {
            var now = new ShellDraftPicture(ShellRegions.Shell);
            now.Take(picture.Bytes, picture.IsCut);
            now.Placement = picture.Placement;
            return now;
        }

        /// <summary>A side's picture as its placement has it, as wide as
        /// asked, or null for one that cannot be read. The frame is the one
        /// the shell's pictures span (ShellAtlasMap.FrameOf).</summary>
        static byte[] CutOf(BitmapSource source, ShellDraftPicture picture, string family, int width)
        {
            if (source == null) return null;
            var frame = ShellAtlasMap.FrameOf(family);
            // 1.54 without a frame, as the dialog has it (Cut, 465-478).
            return ShellPictures.Encode(ShellPictures.Cut(source, picture, frame.IsEmpty || frame.SizeZ <= 0 ? 1.54 : frame.SizeX / frame.SizeZ, width));
        }

        // ----- the file -----------------------------------------------------

        /// <summary>A shell without a name cannot be saved, and one that is
        /// being saved is not saved a second time meanwhile.</summary>
        public bool SaveButtonEnabled => _draft.CanSave && !_saving;
        public bool SaveAsButtonEnabled => SaveButtonEnabled;

        /// <summary>Save and Use, which writes the shell to its file, closes
        /// and puts it on (SaveAndUse_Click, 492-499).</summary>
        internal void Save() => Save(_draft.Path, use: true);

        /// <summary>Save As..., which writes another file and stays open on it
        /// (SaveAs_Click, 486-490).</summary>
        internal void SaveAs() => Save(null, use: false);

        void Save(string path, bool use)
        {
            if (!SaveButtonEnabled) return;
            _saving = true;
            Tell();
            var sides = new[] { _front, _back }.Where(s => s.Draft.Bytes != null && !s.Draft.SavesAsItIs).Select(s => (Now: Snapshot(s.Draft), s.Source)).ToArray();
            var cuts = new Dictionary<(byte[], ShellPlacement), byte[]>();
            void Finish()
            {
                _saving = false;
                if (_closed) return;
                // A picture that was moved meanwhile is cut once more.
                if (new[] { _front, _back }.Any(s => s.Draft.Bytes != null && !s.Draft.SavesAsItIs && !cuts.ContainsKey((s.Draft.Bytes, s.Draft.Placement))))
                {
                    Save(path, use);
                    return;
                }
                TrySave(path, ShellFile.Serialize(_draft.Build(p => cuts[(p.Bytes, p.Placement)])), use);
                Tell();
            }
            if (sides.Length == 0)
            {
                Finish();
                return;
            }
            _ = Task.Run(() =>
            {
                foreach (var (now, source) in sides)
                    cuts[(now.Bytes, now.Placement)] = CutOf(ReferenceEquals(source.Of, now.Bytes) ? source.Picture : ShellPictures.Read(now.Bytes), now, _draft.Family, ShellDraft.PictureWidth);
            }).ContinueWith(cut => _dispatcher.BeginInvoke(new Action(() =>
            {
                if (!cut.IsFaulted && !cuts.ContainsValue(null))
                {
                    Finish();
                    return;
                }
                _saving = false;
                if (!_closed) Notice(Strings.Instance.ThemeBuilder_PictureFailed);
                Tell();
            })));
        }

        /// <summary>Writes the file and lists it (TrySave, 515-529). On
        /// Windows a person is asked where a new file goes. Here it lies
        /// beside the program under the shell's name, where an added one lies
        /// too, and a file that has the name already keeps it.</summary>
        void TrySave(string path, byte[] file, bool use)
        {
            if (!ShellDraft.CanBeRead(file))
            {
                Notice(Strings.Instance.ColorwayBuilder_TooLarge);
                return;
            }
            path ??= Transfers.FreePath(AppDomain.CurrentDomain.BaseDirectory, Controls.ColorwayMenu.FileNameOf(_draft.Name.Trim()));
            try { ThemeFile.WriteBytes(path, file); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                Notice(string.Format(CultureInfo.CurrentCulture, Strings.Instance.Colorway_SaveFailed_Format, e.Message));
                return;
            }
            if (UserShells.Register(path, out ShellFault fault) is not { } listed)
            {
                Notice(ColorwayChoices.AddFailedText(fault));
                return;
            }
            _draft.WasSaved(path);
            if (!use) return;
            Used = listed;
            Close();
        }

        /// <summary>Save Template..., which gives the page a picture with the
        /// outline of every part.</summary>
        internal void Template(Connection page)
        {
            string family = _draft.Family, name = Controls.ThemeGallery.SafeFileName(ShellParts.ControllerName(family)) + ".png";
            _ = Task.Run(() => ThemePicture.EncodePng(ShellComposer.Template(family))).ContinueWith(made => _dispatcher.BeginInvoke(new Action(() =>
            {
                if (made.IsFaulted || made.Result == null || Transfers.OfferBytes(made.Result, name) is not string token) return;
                page?.Tell("transfer", w =>
                {
                    w.WriteString("name", name);
                    w.WriteString("url", PageServer.TransferPath + token);
                });
            })));
        }

        void Notice(string text) => _settings?.ShowConfirmDialog(ConfirmDialog.OpenNotice(Title, text), () => { });

        /// <summary>Cancel, Escape and the close button. A shell with changes
        /// that are not saved asks first (OnClosing, 566-575).</summary>
        internal void Cancel()
        {
            if (!_draft.IsChanged || _settings == null) Close();
            else _settings.ShowConfirmDialog(ConfirmDialog.Open(Title, Strings.Instance.ColorwayBuilder_Unsaved, Strings.Instance.ColorwayBuilder_Discard), Close);
        }

        internal void Close()
        {
            if (_closed) return;
            _closed = true;
            _lookTimer.Stop();
            OfferedShellPictures.OfferBuilt(new Dictionary<string, Func<byte[]>>());
            Closed?.Invoke(this, EventArgs.Empty);
        }
    }
}
