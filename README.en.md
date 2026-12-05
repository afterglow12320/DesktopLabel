# DesktopLabel

> Floating text boxes for your Windows desktop — draggable, lockable, click-through. Like desktop lyrics, but for anything you want.

DesktopLabel is a small Windows utility that lets you pin any number of styled text boxes to your desktop. Pick any installed font, any color, font size, background image and transparency. When you lock a label, **mouse clicks pass right through it**, so it never gets in the way of your work.

![Control panel](docs/screenshots/control.png)

## 🖼 Gallery

On a real desktop:

![Real desktop](docs/screenshots/real-desktop.png)

| Miyamoto Musashi | Serenity |
| :---: | :---: |
| <img src="docs/screenshots/label-miyamoto.png" width="287" alt="Miyamoto Musashi label"> | <img src="docs/screenshots/label-serenity.png" width="283" alt="Serenity label"> |

## Features

- Multiple independent text boxes — drag to move, drag the corner to resize, layout is saved automatically
- **Text box presets** — save a box's text, size and full style as a preset, then recreate it with one click
- **Show / hide** — hide any box while keeping it in the sidebar, restore it anytime
- **Fonts**: full system font list + bundled presets + import any `.ttf` / `.otf`; presets and imported fonts share the "Common fonts" list
- **Solid or gradient text**: two-color linear gradient with start / end colors, angle, split position and transition width
- **Dynamic content**: date templates that refresh automatically; date / date-range / yearly schedule rules for switching copy
- Any text color / opacity, background color / opacity, font size, line height, letter spacing, bold / italic / underline, alignment, adjustable text shadow
- **Background images and animations**: static PNG / JPG / WebP / BMP / AVIF and animated GIF / WebP / APNG, with opacity, zoom, framing and four fill modes
- **Automatic lossless animation optimization**: GIF / APNG are converted to a smaller lossless WebP only when pixels, frame delays and loop count are verified identical
- Box shapes: rounded rectangle / ellipse / pill — great for circular photo cards
- Lock mode — click-through, completely unobtrusive
- Desktop-level by default — labels sit on the desktop and never cover your work windows; each label can opt into always-on-top
- Auto-hide chrome after 3 seconds of inactivity, restored on hover (can be disabled)
- Tray icon, global hotkeys, auto-launch on login (starts silently without opening the panel)
- Everything updates live and persists across restarts

## 🕒 Date and scheduled copy

The **Content** card has three modes:

- **Static text** — always show the same copy
- **Auto date** — render today's date from a template such as
  `今天是 {yyyy} 年 {M} 月 {d} 日，{weekday}`.
  Tokens: `{yyyy}` `{yy}` `{MM}` `{M}` `{dd}` `{d}` `{weekday}`; add `{HH}:{mm}` for time.
  It refreshes at midnight, on launch and after resume from sleep.
- **Scheduled copy** — give any single day or date range its own text; enable **repeat yearly** for birthdays, anniversaries and holidays.
  Rules are matched from top to bottom; the first match wins, otherwise the default copy is shown. Rules can be reordered.

In dynamic modes the pencil button on the desktop box opens the control panel, so a manual edit cannot be overwritten by the next refresh.

![Date and scheduled copy](docs/screenshots/control-date.png)

## 🌈 Gradient text

Switch **Text fill** to **Gradient** in the text style card:

- start / end color
- angle 0°–360° (90° is left-to-right)
- split position 0–100%
- transition width 0–100% (0% is a hard split, larger is softer)
- presets: left-white/right-black, top-white/bottom-black, diagonal, swap, hard split

The gradient spans the text area, so a glyph crossing the split blends naturally. Great for black-and-white photo backgrounds: white text on the left, black on the right, with a soft midpoint. Opacity, shadow, underline and presets are preserved.

## 🎞 Background images and animations

- Static: PNG / JPG / WebP / BMP / static AVIF
- Animated: GIF / animated WebP / APNG
- All existing fill modes, zoom, framing, opacity and shape clipping apply to animations
- GIF / APNG imports are automatically converted to animated WebP when the output is smaller **and** width, height, frame count, per-frame delay, loop count and RGBA pixels are verified identical; otherwise the original file is kept
- Animated limits: 30 MB, 2048×2048, 300 frames / 30 seconds; a warning starts at 8 MB, 1280×1280, 120 frames or 10 seconds
- Static limits: 50 MB, 8192×8192; animated AVIF is not supported

> Video is not converted to animated WebP — that usually makes the file larger and decoding heavier. Video backgrounds are planned as native `<video>` playback of WebM / MP4 in a later release.

## 🔤 Fonts

Click **Import font** in the text style panel to select one or more `.ttf` / `.otf` files. The picker is grouped into:

- **Common fonts**: bundled presets + your imported fonts (tagged "preset" / "imported")
- **Common system fonts**: quick access to popular system families
- **All system fonts**: every font installed on the machine

Imported fonts are stored in `%APPDATA%\DesktopLabel\fonts` and persist across restarts.

> Bundled preset fonts are limited to redistributable fonts; see
> [resources/fonts/licenses/FONT-LICENSES.md](resources/fonts/licenses/FONT-LICENSES.md).
> Commercial / trial fonts should be imported locally and are not distributed with the installer.

## Download

Grab the latest build from [Releases](https://github.com/afterglow12320/DesktopLabel/releases):

- `DesktopLabel-Setup-x.y.z.exe` — installer
- `DesktopLabel-Portable-x.y.z.exe` — portable

Windows 10 / 11 (x64). The app is not code-signed, so SmartScreen may warn on first launch — choose "More info" → "Run anyway".

## Quick start

1. Open DesktopLabel and click **New text box**
2. Drag the box anywhere on your desktop; drag its bottom-right corner to resize
3. Click the **pencil** button on the box to edit text; the **gear** button opens the settings panel
4. Tweak font, size, colors, background image — changes apply instantly
5. Click the **lock** button — the box now ignores mouse input

Unlock anytime with `Ctrl+Alt+L`, the tray menu, or the control panel.

## Hotkeys

| Shortcut | Action |
| --- | --- |
| `Ctrl+Alt+L` | Lock / unlock all boxes |
| `Ctrl+Alt+N` | New text box |
| `Esc` / `Ctrl+Enter` | Finish editing text |
| `Ctrl+N` | New text box (in control panel) |

## Data

Config and copied background images live in `%APPDATA%\DesktopLabel\`.

## Build from source

```bash
git clone https://github.com/afterglow12320/DesktopLabel.git
cd DesktopLabel
npm install
npm start        # run in dev
npm run dist     # build installer + portable exe into dist/
```

## License

[MIT](LICENSE) © 2026 DesktopLabel contributors

Third-party components (Sharp, libvips, UPNG.js and others) are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
