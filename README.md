# Light Table

A beginner animation studio for drawing 1080p cartoons, one frame at a time. It is meant to feel like a sheet of paper on a warm desk, and it is built to run in Microsoft Edge on a Windows PC and Safari on an iPad.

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

Every bundled effect and song is a WAV file in `public/sounds/`, committed in the repo, and the studio loads them from `/sounds/*.wav`. The same files are rebuilt by `scripts/generate-sounds.mjs` during `npm install` and `npm run build`, so a fresh clone or an unzipped folder still gets all 12 sounds even if those WAVs were left out. They were composed for Light Table and dedicated to the public domain under **CC0 1.0**. See `public/sounds/CREDITS.txt`.

## TV video

**Make TV video** asks this server to build a 1920×1080 H.264/AAC MP4. The server uses the `ffmpeg-static` binary installed by `npm install` for Windows, Mac, or Linux. If that binary is missing, it uses `FFMPEG_PATH` when that variable is set, and otherwise an `ffmpeg` already on the PATH. A separate ffmpeg install is not required.

## What you can do

- Draw at a true **1920×1080** size with pencil, marker, eraser, paint bucket, line, circle, and box tools.
- Turn on **onion skin** to see a blue ghost of the previous frame and a red ghost of the next one.
- Press **A**, **Space**, or **Play** to watch from frame 1. Choose “Up to here” or “Whole cartoon”, at 6, 8, 12, or 24 frames per second.
- Preview cartoon sound effects and music, then drag them onto the Effects or Music track. On a touch screen, tap a sound and use **Add to effects** or **Add to music**.
- Record a voice (on localhost or https) or add your own MP3/WAV.
- The cartoon auto-saves in the browser. **Save** and **Open** also keep a project file.

Hand-drawn frames stay on a locked original layer. `src/phase2/inbetween.ts` is the unused hook for a later tracing-guide helper. Phase 1 does not ask for an API key or a login.
