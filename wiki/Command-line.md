# Command line

The command-line runner uses the same tracking and metrics code as the browser tool. It requires Node.js 18 or
later and has no other dependencies.

    node cli.js movie.tif --um 0.65 --dt 20 --out results
    node cli.js two_channel.tif --nuc-channel 1 --out results
    node cli.js photos.tif --static --times 0,6,12,24 --out results

| Option | Meaning |
|---|---|
| `--um` | Pixel size, µm per pixel |
| `--dt` | Frame interval, minutes |
| `--out` | Output folder |
| `--params` | Tracking parameters as JSON, for example `'{"spacing":18}'` |
| `--label-channel`, `--nuc-channel` | Channel numbers in a multi-channel TIFF |
| `--static`, `--times` | Static photo series and its times in hours |
| `--biotracks` | Also write the tracks as objects, links and tracks tables with a descriptor |
| `--params '{"regions":{"exclude":[[0,0,0.2,1]],"limit":null}}'` | Regions as shares of the field: left, top, right, bottom |
| `--min-len` | Shortest track used, in frames |
| `--rotate` | 90, 180 or 270 degrees |
| `--close-below` | Closure threshold, percent of the starting area |
| `--profile-frames` | Limit distance profiles to the first frames |

The runner reads GIF, TIFF and AVI. It does not read compressed video; convert it first, for example
`ffmpeg -i movie.mov -pix_fmt gray frames_%05d.png`.

## Tests

    npm test
    npm run test:ui
