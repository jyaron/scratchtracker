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
