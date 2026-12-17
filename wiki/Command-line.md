# Command line

The command-line runner uses the same tracking and metrics code as the browser tool. It requires Node.js 18 or
later and has no other dependencies.

    node cli.js movie.tif --um 0.65 --dt 20 --out results
    node cli.js two_channel.tif --nuc-channel 1 --out results
    node cli.js three_channel.tif --nuc-channel 1 --signal-channel 2 --signal-type intensity --out results
    node cli.js photos.tif --static --times 0,6,12,24 --out results

| Option | Meaning |
|---|---|
| `--um` | Pixel size, µm per pixel |
| `--dt` | Frame interval, minutes |
| `--out` | Output folder |
| `--params` | Tracking parameters as JSON, for example `'{"spacing":18}'` |
| `--label-channel`, `--nuc-channel`, `--signal-channel` | Channel numbers in a multi-channel TIFF |
| `--signal-type` | `intensity`, `ratio` or `ratio_cn` |
| `--static`, `--times` | Static photo series and its times in hours |
| `--signal-only` | Reporter movie in which the cells do not move |
| `--min-len` | Shortest track used, in frames |
| `--rotate` | 90, 180 or 270 degrees |
| `--close-below` | Closure threshold, percent of the starting area |
| `--profile-frames` | Limit distance profiles to the first frames |

The runner reads GIF, TIFF and AVI. It does not read compressed video; convert it first, for example
`ffmpeg -i movie.mov -pix_fmt gray frames_%05d.png`.

## Tests

    npm test
    npm run test:ui
