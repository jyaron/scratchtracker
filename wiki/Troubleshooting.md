# Troubleshooting

| Problem | What to do |
|---|---|
| "No movie found in those files" | A movie is a GIF, a TIFF stack, an AVI, a video file, or at least two numbered images. Export vendor formats to TIFF. |
| A dropped folder is not read | Use **Add a folder of image sequences**. |
| Movies all load as "sequence" | Load the folders instead of the loose images. |
| The outline of the cell-free zone is wrong | Adjust the Zone threshold under More settings and track again. |
| Drift correction was not applied on some steps | Too few fixed points were visible in the cell-free zone. Those steps keep any stage drift that occurred. |
| Conditions appear in the wrong order | Reorder the Conditions list. |
| A result changed between two runs | Check the condition of every movie, the calibration, and the Measure, Replicate unit and Test menus. |
| A movie shows fewer frames than images | An image could not be read and was skipped. |
| Safari does not read loose images from the offline file | Use scratchtracker.org, or load a TIFF stack. |

To report a bug, open an [issue](https://github.com/jyaron/scratchtracker/issues) with the browser, the version
shown beside the name of the tool, and the analysis record if you can share it.
