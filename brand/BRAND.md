# The Get Together: brand kit

App by Mark 1 Apps. Tagline: "Find the date. Throw the party."

## Rules
- **Icon and loading screen use the 3D (embossed) calendar.** Everything inside the app (headings, buttons, cards) is **flat**. Never emboss text.
- The wordmark is always **flat**: "THE" small and spaced, "GET" on its own line, "TOGETHER" all in pink (#FF3D8B). Never split TOGETHER into two colours: "HER" on its own reads as "GET HER" (Mark's call, v1.11.11).
- Use `wordmark-on-light` on light backgrounds and `wordmark-on-dark` on dark ones. Don't recolour or stretch either.
- Wordmark SVGs have the lettering converted to shapes, so they don't need fonts installed.

## Colours
| Token | Hex | Use |
|---|---|---|
| `--night` | #1E0B3A | Main dark background, outlines, dark text |
| `--purple` | #7B2FF7 | Primary brand colour, primary buttons |
| `--purple-light` | #9B5CFF / #A66BFF | Purple text on dark backgrounds |
| `--pink` | #FF3D8B | Busy on the calendar (and the TOGETHER wordmark). Nothing else, so pink always means busy. Actions, parties and highlights use purple to violet-blue (v1.12.38). |
| `--sun` | #FFC531 | Stars, celebration moments |
| `--mint` | #22E1A5 | "Everyone free" / success |
| `--sky` | #36B5FF | Info, F1 and bank holiday layers |
| `--lilac` | #EDE6FA | Light surfaces, empty calendar cells |
| `--paper` | #F3EEFB | Light app background |
| Brand gradient | #7B2FF7 to #FF3D8B (top left to bottom right) | Hero areas, icon, splash glow |

Availability scale (calendar heat map): everyone free = calm mint #22E1A5 with a small star (the Best date card does the shouting, v1.12.43); 80%+ = green #6FD98F; 60 to 79% = amber #FFC531; under 60% = muted #CFC6E3.

## Fonts (free, SIL Open Font Licence, files in /fonts)
- **Archivo Black:** logo, big headings, numbers on the calendar.
- **Poppins (Regular, Medium, Bold):** everything else.
Load them as web fonts from the files in this kit (self-host, no Google Fonts call).

## Files
- `icons/icon-master.svg`: master 3D icon, rounded corners baked in (for display in the app)
- `icons/icon-{1024,512,192,180,167,152,120,96,48,32,16}.png`: PWA manifest and favicon sizes
- `icons/apple-touch-icon.png`: 180px for iPhone home screen
- `icons/icon-maskable-512.png` and `-192.png`: Android adaptive icons (full bleed, artwork in the safe zone). Use with `"purpose": "maskable"` in the manifest.
- `logo/wordmark-on-light.svg|png`, `logo/wordmark-on-dark.svg|png`
- `logo/lockup-on-light.svg|png`, `logo/lockup-on-dark.svg|png`: icon plus wordmark side by side
- `logo/mark1apps-on-dark.svg` (white) and `logo/mark1apps-on-light.svg` (navy #17263A): the Mark 1 Apps company logo, traced from `logo/mark1apps-original.png`. The white one sits under "by" at the foot of the loading screen.
- `splash/loading-screen.svg|png`: reference design for the loading screen. Build it in HTML/CSS using these assets; the version number at the bottom must come from the app's VERSION, not be hard-coded.

## Animated loading screen (required)
`splash/loading-screen.html` is the working reference. Open it in a browser to see it. Rebuild it in the app with the same timings:
1. 0.1s: the background glow fades in, then pulses gently on a loop.
2. 0.1 to 0.95s: the 3D icon drops in from above, tilted, and lands with a bounce. It then floats gently on a loop.
3. 0.75s: confetti in brand colours bursts out of the icon and drifts down.
4. 0.95 to 1.2s: the wordmark rises in one line at a time: THE, GET, TOGETHER.
5. 1.45s: the tagline fades in, the loading bar appears (a gradient sweep on a loop), then "by Mark 1 Apps" and the version.
- Show it for at least 1.8s, then fade it out (0.45s) once the app is ready.
- The version number must come from the app's version, never typed in.
- If the phone has "Reduce motion" turned on, show the still version with no animation.
- `splash/loading-screen.png` is the still frame, for the PWA's iPhone startup image.

## Calendar backgrounds
`backgrounds/` holds built-in calendar backgrounds. `whens-the-party.webp` (for the first calendar, "When's the Party") will be added here later. Until then, use the brand gradient.
