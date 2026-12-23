# Loading movies

## Formats

| Input | Notes |
|---|---|
| TIFF stack | 8, 16 or 32 bit. Two-channel ImageJ hyperstacks and OME-TIFF are read with their calibration. |
| Numbered images | TIFF, PNG, JPEG or BMP. Images that share a name stem form one movie. |
| Folder of image sequences | Each folder of numbered images becomes one movie, named after its folder. |
| GIF, AVI | Animated GIF; uncompressed, JPEG or PNG AVI. |
| MOV, MP4, M4V, WebM | Decoded by the browser. Compressed video loses fine texture; prefer a TIFF stack. |
| Photos named with a time | `well3_24h.jpg` and similar form a static series with no tracking. |

Vendor formats (ND2, CZI, LIF) are not read. Export them to TIFF from Fiji.

## Folders

Dropping a folder is the most reliable way to keep movies identifiable. A folder with a generic name such as
`images` or `frames` takes the name of the folder above it, so `SN29_L8/images/000.tif` loads as "SN29_L8".
Loose images chosen without their folder load as "sequence".

## Calibration

Enter the pixel size and frame interval under Calibration. They apply to every movie unless a movie carries its
own values, from metadata or typed in its row. Do not compare movies with different pixel sizes or intervals
without calibration.

## Rotation

If the wounds do not all run the same way, rotate movies by 90, 180 or 270 degrees in their options.

## Unreadable images

An image that cannot be read is skipped. The movie row shows the number of frames that loaded, and a skipped frame
leaves one longer time step at that point.

## One file per channel

Some microscopes and pipelines save each channel as its own TIFF stack, for example `c1-nuc.tif` and
`c3-erk.tif`. Add the files together: stacks in the same folder that share the text before a channel token
(`c1`, `ch00`, `w2`, `C=0`) are combined into one movie, and the movie row says so. For other names, check the
movies and choose **Combine checked as channels**. Under the movie, set which channel is tracked, which shows
nuclei and which carries the signal; **Split into separate movies** undoes the combination.

## Fluorescence movies without a label-free image

Set the **Tracking channel** to the nuclear channel and the **Nuclear channel** to the same one. For a movie
with a single channel, check **This movie shows nuclei**. Nuclei are then detected and linked. No cell-free
zone is outlined on a nuclear image, so the wound measures are not reported for such a movie.
