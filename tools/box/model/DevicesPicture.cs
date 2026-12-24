// The Devices page's picture of the selected device on the box. PadForge
// gives it as a picture (DevicesViewModel.Board.cs SetPicture, which
// InputService.UpdateSelectedDevicePicture calls, InputService.cs
// 4486-4519 at bb59658c8): the still of the 3D model of the family, or the 2D art of the
// folder, that StagePictures.ForDevice finds for the device's vendor and
// product ids (StagePictures.cs 91-113). The box makes the 2D art, whose
// address goes out as SelectedPicture (Members.Pictures, Graph.cs), and draws
// no model (shims/Boundary.cs ControllerStill), so SetPicture gets the 2D art
// in either view. The page draws the model's still from its family, which
// this file gives with the folder as SelectedPictureArt each time SetPicture
// records the ids a picture was made for (lines.json
// DevicesViewModel.Board.cs, after line 103).
namespace PadForge.ViewModels
{
    /// <summary>The art of a device's picture: the folder of its 2D art and
    /// the family of its 3D model, as StagePictures.ForDevice names
    /// them.</summary>
    public sealed record StagePictureArt(string Folder, string Family);

    public partial class DevicesViewModel
    {
        StagePictureArt _selectedPictureArt;

        /// <summary>The art the selected device's picture is drawn from, for
        /// the ids the picture was last made for, or null where PadForge has
        /// no art for them and the panel shows the device's kind
        /// (UpdateSelectedDevicePicture, InputService.cs 4496-4501 at bb59658c8). With no
        /// device picked it keeps the last one's, as the stage keeps its
        /// picture (4490).</summary>
        public StagePictureArt SelectedPictureArt => _selectedPictureArt;

        /// <summary>Called by SetPicture once it has recorded the ids, with
        /// the ids it recorded.</summary>
        void SetPictureArt(ushort vendorId, ushort productId)
        {
            var (folder, family) = PadForge.Common.StagePictures.ForDevice(vendorId, productId);
            var art = folder == null ? null : new StagePictureArt(folder, family);
            if (art == _selectedPictureArt) return;
            _selectedPictureArt = art;
            OnPropertyChanged(nameof(SelectedPictureArt));
        }
    }
}
