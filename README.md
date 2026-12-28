# PROTOCOL vs ZIL

An Antarctic downhill arcade game. You are Protocol, a penguin with no brakes. ZIL is a sentient Soviet refrigerator that chases you down the icy chute.

Carve left and right to keep your speed up. Ram junk to weld it to your back. Every kilo makes you heavier and wobblier. Reach 38 kg and you can smash through ice barricades. Under 38 kg, the barricades crush your speed. When you slow down, ZIL closes in. Do not get caught.

## AI disclosure

This game was coded absolutely by AI. This README was also written by AI.

## Controls

| Key | Action |
| --- | --- |
| `A` / `D` or `←` / `→` | Carve left or right |
| `Space` | Hop (also starts the run) |
| `R` | Restart |

## Run the project

You need Node.js and npm.

```bash
npm install
npm run dev
```

Open the address that Vite prints in the terminal.

## Build

```bash
npm run build
npm run preview
```

`npm run build` runs the TypeScript type check and builds the game into `dist/`.

## Tech

- Three.js for 3D graphics
- TypeScript
- Vite for the dev server and build
- Web Audio API for sound

## Project layout

| Path | Purpose |
| --- | --- |
| `index.html` | Page layout: title screen, HUD, game over screen |
| `src/main.ts` | Game loop, input, physics, scoring, camera |
| `src/scene.ts` | Renderer, camera, lights, sky |
| `src/models.ts` | Penguin, ZIL, junk models |
| `src/track.ts` | Track curve, junk items, ramps, barricades |
| `src/textures.ts` | Procedural textures |
| `src/audio.ts` | Procedural sound effects |
| `src/style.css` | UI styles |
