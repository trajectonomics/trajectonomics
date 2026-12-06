# Widget full-body art

Six 1024x1024 WebP pictures of the robot, full body from antenna to feet, on a plain light-grey
background, one per home-screen widget state:

- `widget_streak_0.webp`: never started, calm, holding an unlit match;
- `widget_away_1.webp`: worried, crouching and wincing;
- `widget_away_2.webp`: sad and sleepy;
- `widget_away_3.webp`: angry, red eyes, a flame in one hand;
- `widget_away_4.webp`: frozen in an ice block;
- `widget_away_5.webp`: a translucent ghost.

They were generated with Grok Build's image tool on 2026-12-06 from the app's own robot
(`static/mascot/robot/wave.webp`) and the #1167 painted scenes as references. The home-screen
widget needed a lower body: the #1167 scenes show these poses only from the head up, so the tiles
built from them showed a head and shoulders above the hill.

`scripts/widget-tiles.py` reads these files, cuts the robot out with rembg and stands it on the
hill from antenna to feet. Its other five states (`widget_streak_1..5`) still cut the robot out of
the #1167 scenes. Change the art here and re-run the script, never edit a widget tile by hand.
