# Visual layout matching

Qutm uses the current zone code from Client.txt to load possible diagrams. This fork compares them against a few landmarks visible on the Tab map. The result is a route suggestion. It cannot reveal fog of war, reconstruct an instance from the seed or verify a hidden reward's location.

## Playing

1. Use the Linux Steam client under X11 or XWayland. Launch the fork and enable the Layout widget. Focus the game and open its large Tab map.
2. Press **Ctrl+Shift+F**. In the Layout widget, choose **Start auto** if it is off. Press **Esc** to return to the game. Auto is off on a new profile.
3. Keep the entrance, waypoint and checkpoints visible for a few seconds. The app looks for the same layout and orientation twice. When possible, keep at least two common landmarks visible as you pan. A zoom change can break alignment.
4. Read the label below the diagram. **Tentative** means only two landmarks support a direction. **Estimate** or **Strong fit** describe agreement with the observed geometry. Even a strong fit can miss an unseen turn or side branch. A reference or ambiguity message means to use the diagram only as a general guide.
5. Use the arrows, **Rotate** or **Mirror** in interactive mode to take over for this zone. **Resume auto** returns to automatic mode. **Stop auto** disables the feature. A zone transition clears the current fit, including when a new instance has the same zone ID.

Closing Tab leaves the last accepted diagram visible. The detector may still sample while the game is focused. Stop auto or turn off the Layout widget to end sampling. If the game was open before launch, switch focus back to it and enter a zone to generate fresh log events.

## Data and boundaries

The optional Linux adapter uses already-installed /usr/bin/xprop, /usr/bin/ffmpeg (x11grab) and /usr/bin/timeout on local X displays. The matching loop runs in game mode at intervals of about two seconds, outside towns. It checks both the active window and the Steam window class for app 2694490 before sampling, then checks focus again. No root-window capture fallback is provided. The webview cannot supply a window ID or filesystem path to this command. An unavailable backend leaves manual references usable.

Frames travel over a local pipe and are discarded after analysis. The webview receives only marker types and coordinates. The matcher logs selection counts only. It does not read game process memory, handle network traffic, send gameplay input or save screenshots. Other Qutm functionality such as price checks and updates is separate. The project is unofficial and has no GGG endorsement.

## What the matcher knows

The detector looks for small colored shapes and nearby label contrast. Entrances, waypoints, checkpoints and boss icons are supported. It does not read the text. HUD scaling, fonts, terrain, icon overlap and similar colors can cause misses or false positives. It uses a short in-memory landmark trail when successive observations agree on a translation. It evaluates quarter turns, reflections and uniform scale, with one-to-one pairings. It declines close ties. A sparse diagram or one with only indistinguishable landmarks can remain unselected.

The widget combines the user's stored Qutm layouts with 36 supplementary schematic references. T numbers identify these diagrams. They are separate from editable layouts so exports and customizations retain their original format. Only selected nodes are shown. Relative positions and landmark interpretations are approximate. The map is projected from a diagram, and a diagram does not guarantee a walkable path. The source diagrams are the Topologies sections of these PoE2DB pages.

| Zone | Diagrams |
| --- | ---: |
| [Hunting Grounds](https://poe2db.tw/us/Hunting_Grounds) | 12 |
| [Mawdun Quarry](https://poe2db.tw/us/Mawdun_Quarry) | 8 |
| [Mawdun Mine](https://poe2db.tw/us/Mawdun_Mine) | 4 |
| [Traitor's Passage](https://poe2db.tw/us/Traitors_Passage) | 8 |
| [The Bone Pits](https://poe2db.tw/us/The_Bone_Pits) | 4 |

The Mine diagrams have very few landmarks. Several can fit the same view, so use the arrows to compare them manually if needed.

## Building and checking

Build with the repository's Bun lockfile and the Tauri 2 toolchain. The updater still points to the original Qutm project. Leave automatic updates disabled for a custom build. To keep the fork's Linux profile separate, launch the binary with a dedicated XDG_DATA_HOME. Exit stock Qutm first because it uses the same application ID and shortcut.

```sh
bun install --frozen-lockfile
bun x tsc --noEmit
bun run lint
bun test tests/
bun run build
cargo check --locked --manifest-path src-tauri/Cargo.toml
cargo test --locked --lib --manifest-path src-tauri/Cargo.toml
cargo build --locked --release --features tauri/custom-protocol --manifest-path src-tauri/Cargo.toml
```

The tests use artificial landmarks and icons, including projected references with noise and missing landmarks. A live campaign accuracy measurement still requires independent playthroughs.
