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
- All system fonts (searchable, with live preview)
- Any text color / opacity, background color / opacity, font size, line height, letter spacing, bold / italic / underline, alignment, adjustable text shadow
- Background images (PNG / JPG / GIF / WebP) with opacity, zoom, framing offset and four fill modes
- Box shapes: rounded rectangle / ellipse / pill — great for circular photo cards
- Lock mode — click-through, completely unobtrusive
- Desktop-level by default — labels sit on the desktop and never cover your work windows; each label can opt into always-on-top
- Auto-hide chrome after 3 seconds of inactivity, restored on hover (can be disabled)
- Tray icon, global hotkeys, auto-launch on login (starts silently without opening the panel)
- Everything updates live and persists across restarts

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
