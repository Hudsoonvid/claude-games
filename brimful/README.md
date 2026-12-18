# Brimful

*A pocket world in a clay planter.*

An original 3D god-game sandbox built with **Three.js**. Shape a voxel landscape, pour water that really flows,
grow forests, raise villages and call down storms — all inside a terracotta planter. Mind the rim: anything that
rises above it spills over the side. There are no goals and no score.

Everything is generated at runtime: the terrain is a voxel cellular simulation, the water is a shallow-water fluid
simulation, the look comes from custom shaders and all sound is synthesised. There are no image or audio files.

## Play

```bash
npm install
```

```bash
npm run dev
```

Then open the printed local URL. `npm run build` produces a single self-contained `dist/index.html`.

**Music:** the background theme (`src/music/theme.mp3`) was made with ElevenLabs Music. Settings has a Music switch and volume slider; it fades in after you press Start and pauses when the tab is hidden.

**Just want to play?** [`brimful.html`](brimful.html) is the whole game in one file (about 3 MB): code, styles and the 3D animal models are all inside it, with no network requests. Download it and open it in any modern browser, even offline. To refresh it after changes: `npm run build && cp dist/index.html brimful.html`.

[`brimful-lite.html`](brimful-lite.html) is a lighter copy (about 1.6 MB) without the music or the detailed animal models, for places that limit file size. To embed either in Google Sites, host the file (GitHub Pages, Netlify Drop and the like) and use Insert → Embed → By URL; pasting the whole file as embed code is too large. Rebuild it with `BRIMFUL_LITE=1 npm run build && cp dist-lite/index.html brimful-lite.html`.

## Controls

| Action | Mouse / keyboard | Touch |
| --- | --- | --- |
| Use the selected tool | Hold left button | One finger |
| Orbit (tilt on past the lowest angle to look up at the sky) | Right-drag (or the Look tool) | Two fingers (or the Look tool) |
| Zoom / pan | Scroll / Shift-drag | Pinch |
| Pick a tool | Earth / Life / Build / Powers tabs, 1–9 | Tap |
| Brush size | `[` `]` | + / − |
| Pause, rain, help | P, R, H | Top bar |
| Cinematic orbit that drops in on fishers, villages and animals with a caption (also starts after two idle minutes) | C, any input to stop | — |
| Undo / redo a stroke or power | Ctrl/Cmd + Z, Shift + Ctrl/Cmd + Z | ↶ ↷ in the top bar |
| Follow: the camera trails a creature you clicked (pan or close the card to let go) | Follow button on its card, or F; Esc lets go | Follow button |
| Ride along: steer a creature | WASD, Space, Shift, V first person, Esc | Stick and ▲ ▼ |

## What's in it

- **Water** is not voxels. It is a virtual-pipes shallow-water simulation on a grid twice as fine as the terrain:
  it has momentum, makes waves, runs downhill as streams, pools, is displaced by anything dropped in and spills
  over the rim. It is drawn as one smooth surface with reflections, depth colour, foam and caustics beneath.
- **Earth**: sand, soil, stone, lava, ice, seeds, springs that well up water and drains that swallow it; raise, lower and smooth the land; paint any of 156 biomes (each with its own colours, tree shapes and habits: conifers, palms, willows,
  bamboo, giant mushrooms, dead snags and more).
- **Reactions**: lava boils water to steam and freezes to basalt; steam condenses and rains back; fire spreads
  through trees, grass and huts; water puts it out; ice melts by heat.
- **Growth**: soil near water turns to turf with real blade grass, flowers and trees in each biome's colours;
  waterweed takes root on lake beds, cattails stand in the shallows and mushrooms come up in forest shade.
- **Life**: 33 creatures — moose, pandas, crocodiles, parrots, minnows, koi, ducks, turtles, seals, herons, flamingos, penguins, camels, goats, squirrels, hedgehogs, boar, frogs, crabs, beavers, mossbacks, rabbits, sheep,
  deer, foxes, wolves, bears, bees, butterflies, songbirds, owls, glimmers and villagers. Wolves hunt in packs at
  night, bears fish the shallows, and beavers fell trees and build stick dams that hold back the water. Animals graze, hunt, pollinate and multiply; villagers fell trees, replant, farm fields, build
  lantern-lit huts and raise families. Neighbours stop to chat (watch the speech bubbles) and now and then two are wed by the fire, cities raise a statue to one of their own, sleepers snore little "z z"s at night, night walkers carry lanterns, a few lie out on clear nights to look at the stars, everyone carries the tool of their trade by day, roofs twinkle with fairy lights in winter, a cockerel crows the morning in, a pair of swans glides on still water (with cygnets in spring), hens peck about the huts (with chicks in spring), a few cows graze past the huts (with calves in spring), wild horses roam the open grasslands and now and then bolt off at a gallop, otters play in the rivers and lakes, storks nest on chimneys in spring and summer, songbirds nest in the treetops, bigger villages keep a dog (with puppies in spring) that trots at its owner's heels (and sometimes sends the hens flapping), a cat naps in the sun and stalks butterflies (click any of them to meet it, or click a dog's or cat's name to rename it), fairy rings of toadstools come up under the trees in autumn, families picnic and sandcastles appear on summer beaches and leaf piles in autumn and snow forts in winter (the children love them all), children wear daisy chains in spring splash in the puddles after rain and make snow angels in winter, and the young animals frisk about. Every village has a name and a coloured pennant by its hearth, its people wear
  footpaths into the grass, and settlers who build far from home found new villages. The menu under the title lists
  each village and its population. Ride along with any of them in
  third or first person. Villages grow from hamlet to village to town to city (with a clock tower whose four faces tell the time of day and whose bell rings at noon, a market of striped stalls, two-storey stone townhouses and streetlamps that glow after dusk), raise town halls, windmills, lighthouses and
  piers, keep rowboats that fish by day, lay roads with walkable bridges to their neighbours, send traders along them, gather round the village fire at dusk to sing, hold fireworks festivals each
  season, carry lanterns after dark, build snowmen in winter and grow pumpkins in autumn. A village left empty is
  abandoned and falls to ruin until someone resettles it. Click a village's flag with the Look tool to see its card.
- **Build**: huts, wells, lookout towers, windmills, lighthouses, piers, rowboats, scarecrows, beehives, streetlamps, benches, picnic blankets, swings, hammocks, fountains, bunting, birdhouses, vegetable patches, flower tubs, market stalls, town halls, footpaths that stay, crop fields, planks, thatch, fence posts and lanterns,
  so you can lay out villages yourself.
- **Powers**: spark, lightning, meteor, meteor shower, quake, tornado, surge, mountain, volcano, sinkhole, forest, wither, downpour, dry up, freeze, thaw, bloom, next season, rainbow, fireworks, petal shower, water lanterns, comet, starfall and aurora (paint a rainbow by day; call a comet, shooting stars or the northern lights into the night),
  hut, settlers (a band who found a new village) and harvest gift.
- **Chronicle**: a running history with a calendar (day, season and year): villages founded, births, new huts, losses,
  foxes hunting, weather, seasons and every disaster, in the menu under the title and saved with the world. Voxel clouds drift over the world casting shadows, gather and darken before rain, and rain or snow from
  beneath. Weather steps from clear
  to rain, storm (overcast, lightning) and snow, which settles in drifts and skins lakes with ice. Also tornado
  and surge. Dry worlds get dust storms instead of rain; rainbows follow the rain; morning mist pools over water;
  northern lights hang over snowy lands; raindrops ring the ponds; fish leap clear of the water and splash back; autumn leaves and spring blossom petals flutter down from the trees (pines keep their needles) and float on ponds; the moon waxes and wanes; shooting stars cross clear nights; starlings wheel at
  dusk; a hot-air balloon drifts over on fine days; volcanoes erupt; whales breach in deep seas; ice is slippery.
  Natural disasters can be switched off in Settings. U hides the interface for photos, and the Photo button (K) saves a
  picture of the world with a postcard caption of its name and the day, in a natural, warm, vintage or black-and-white style, or as a framed instant photo (Settings).
- **Season length**: Settings can make seasons short (about 2½ minutes), normal (7½) or long (19).
- **Clock**: under the world's name, the day, season and weather at a glance.
- **Census**: villages sometimes make a wish (rain, snow, a bench, a swing, a hammock, a fountain, a veg patch, fireworks, a rainbow, falling petals, lanterns on the water); grant it and they thank the sky and eat well for a while; after three granted wishes a village raises a glowing shrine to the sky. the menu under the title lists the villages (click one to fly there) and every kind of creature (click a kind to follow one, again for the next), and also has a population graph and 65 milestones to tick off.
- **Containers**: keep the clay planter, or switch to a glass tank that shows the ground and water in cross-section,
  a wooden crate, or nothing at all (Settings).
- **Sound and music**: a calm theme made with ElevenLabs Music loops under the soundscape (Music switch and volume in Settings); every other sound is synthesised. A soundscape follows the camera: wind over high ground and in storms, waves by
  big water, rain, crackling fire and lava, and birdsong among trees by day and loudest at dawn; plus running water,
  crickets, croaking frogs, hooting owls and howling wolves at night.
- **Seasons**: the year turns through spring, summer, autumn and winter: grass and flowers spread in spring and thin in
  winter, broadleaf woods turn and shed their leaves in autumn, songbirds fly south and bees and butterflies sleep
  through winter, and
  weather comes and goes by itself (showers, summer storms, winter snow). It can be switched off in Settings.
- **Worlds**: a World of the day button gives everyone the same world on the same date; 212 world types in five groups (gentle, water, rugged, wild and special), from orchard hills and lake
  districts to fjords, mesas, crater lakes, twin volcanoes, glaciers, fungal wilds, a volcanic island, stone pillars, a bayou and a moonlit glade, plus a
  biome checkerboard and *Surprise me*. Type any
  width and depth from 16 to 256 blocks (in steps of 16). Villages are generated where there is room. Every world has a seed (shown in the menu under the
  title); type the same seed, type and size to make the same world again. Save as many named worlds as the
  browser's storage holds; the current one also autosaves.
- **Graphics**: Auto measures real frame times and moves between Low, Medium, High and Ultra; every setting
  (resolution, shadows, grass density, bloom, light shafts, miniature blur, water detail, anti-aliasing) can also be
  set by hand.

## Creature models

The creatures are modelled procedurally in Blender by `tools/make_animals.py` and exported as one GLB that
is embedded in the build. To regenerate them after editing the script:

```bash
pip install bpy
```

```bash
python tools/make_animals.py
```

## Layout

```
src/world.js     voxel grid and rules, shallow-water simulation, growth, huts, save format
src/gen.js       world types, biomes, village placement
src/mesher.js    chunk meshing: cubes with ambient occlusion, grass blades, lava
src/gfx.js       shaders: water surface, sky, underwater light, grass, post-processing
src/critters.js  creature behaviour; loads the Blender-made models
src/animals.glb  the creature models (generated, do not edit by hand)
tools/make_animals.py  models every creature in Blender and exports animals.glb
src/fx.js        particles
src/audio.js     synthesised sound
src/main.js      renderer, camera, tools and powers, settings, saved worlds, UI, main loop
```
