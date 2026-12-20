# Light Table

**A kid-friendly, 1080p hand-drawn 2D animation studio.**

## Why I Made Light Table

I built Light Table for my son. He was excited about animation and wanted to make his own cartoons, but the animation programs that were available were a little too complicated. They made assumptions that younger kids don't necessarily have.

I wanted him, and other kids like him, to be able to sit down and just draw: flip through frames one at a time, add cartoon sounds and cartoon text, and then export real 1080p movies they can post to the Internet. My hope is that he can start building a following with his own creations, and that other young animators can do the same.

Light Table is meant to feel like a sheet of paper on a warm desk. It runs in Microsoft Edge on a Windows PC and Safari on an iPad, and it works on Macs, Linux, older computers, and machines without a GPU.

## Windows PC

Install [Node.js 18 or newer](https://nodejs.org) (the LTS installer includes npm). Then either double-click `Start-Light-Table.bat`, or run these commands in a terminal from the project folder:

```bat
git clone https://github.com/braegs/light-table.git
cd light-table
npm install
npm run build
npm start
```

`npm install` downloads the libraries and a bundled ffmpeg for this computer, and it writes the cartoon sounds. `npm start` serves the studio and the video maker at http://127.0.0.1:8787. Open that address in Edge.

`Start-Light-Table.bat` does the same checks: it looks for Node.js, runs `npm install` when `node_modules` is missing, builds when `dist` is missing, starts port 8787, opens the PC browser, and prints the Wi-Fi address for an iPad.

On an iPad on the same Wi-Fi, open `http://` plus the PC’s IPv4 address plus `:8787`. The batch file lists those addresses. Use the one that looks like `192.168.x.x`. Microphone recording needs localhost or https. Adding an MP3 or WAV works on the Wi-Fi address. Making a TV video works while this server is running.

## Mac or Linux

You need Node.js 18+.

```bash
npm install
npm run dev
```

The dev studio is at http://127.0.0.1:5173. To serve the finished app the same way Windows does:

```bash
npm run build
npm start
```

```bash
npm test
```

## Sounds

The studio loads its cartoon sound effects and songs from `/sounds/*.wav`. The same files are rebuilt by `scripts/generate-sounds.mjs` during `npm install` and `npm run build`, so a fresh clone or an unzipped folder still gets all 12 sounds even if those WAVs were left out. They were composed for Light Table and dedicated to the public domain under **CC0 1.0**. See `public/sounds/CREDITS.txt`.

## TV video

**Make video** asks this server to build a 1920×1080 H.264/AAC MP4. The server uses the `ffmpeg-static` binary installed by `npm install` for Windows, Mac, or Linux. If that binary is missing, it uses `FFMPEG_PATH` when that variable is set, and otherwise an `ffmpeg` already on the PATH. A separate ffmpeg install is not required.

When the video starts, the server tries a hardware H.264 encoder if one answers a short test (`h264_nvenc`, `h264_amf`, `h264_qsv`, `h264_videotoolbox`, or `h264_vaapi`). If none is available, or the hardware encoder fails, it encodes with `libx264` on the CPU. The finished-video window shows a **GPU encoding** or **CPU encoding** badge. Frame holds are repeated in the file, so a drawing you hold for two seconds stays on screen in the MP4.

## Drawing desk (v2)

- New cartoons start with **Background** (held on every frame), **Midground**, and **Foreground**. Add layers up to 8, rename them, drag to restack, and toggle show, lock, hold, and opacity.
- Older Light Table saves still open. Their single drawing lands on Midground.
- **Text** puts cartoon words on the page. Fonts in `public/fonts/` (Bangers, Fredoka, Comic Neue, Luckiest Guy, Permanent Marker) load from the project, with fill, outline, and drop shadow. Drag the words with a mouse or a finger.
- **Focus** hides the panels. **− / fit / +**, the wheel, or a two-finger pinch zooms from 25% to 400%. The hand tool, Space+drag, or two fingers slides the page. The drawing stays a normal 2D canvas, so it works with or without a GPU.
- Hover any button for its name, a one-line hint, and the shortcut when it has one. Press **?** for the key list.
- **Duplicate** copies the current frame’s non-held layers. **1s / 2s / 3s**, or a drag on the right edge of a frame card, holds that drawing. Drag frame cards to reorder. Drag sounds onto a frame.
- **Lasso** circles a piece so you can move it, flip it, duplicate it, delete it, or save a stamp. **Fill** colors inside the lines. **Pick color** grabs a color from the page. Stamps stay in this browser and drag onto any frame.
- Onion skin shows the previous frame in red and the next frame in blue.
- Drag the scrub line to flip through frames. Edits auto-save, with Undo and Redo for more than 40 steps (**Ctrl+Z**, **Ctrl+Y**).

`src/phase2/inbetween.ts` is the unused hook for a later tracing-guide helper. It does not ask for an API key or a login.

## Use, Fork & Customize

Light Table is released under the [MIT License](LICENSE). You are free to use it, study it, improve it, and customize it for your own purposes, including for your own kids, classroom, or projects. Fork it and make it yours.

Changes to this main repository need the owner's approval. If you have an improvement to suggest, open a pull request and it will be reviewed before anything is merged.
