# Avatar layers

The 16 SVG files that draw the people in a household. This set is an interim one, drawn by an agent
in flat geometric shapes (owner, [#1092](https://github.com/trajectonomics/trajectonomics/issues/1092)).
An illustrator redraws the same files on the contract below, and nothing else changes.

| Files | Drawn as |
|---|---|
| `body-woman.svg`, `body-man.svg`, `body-neutral.svg` | the bottom layer of an adult: head, hair, arms, plain tee, trousers, shoes |
| `outfit-<job>.svg` (11) | the top layer of an adult |
| `child.svg`, `elder.svg` | a whole figure in one file, no outfit |

An adult is one body with one outfit stacked on it. A body also stands alone, dressed.

| Outfit | Read at 56px by |
|---|---|
| `office` | pale shirt, lanyard and badge |
| `government` | khaki shirt and trousers, shoulder boards |
| `teacher` | cardigan and a book |
| `health` | long white coat, stethoscope, red cross |
| `tech` | hoodie and a laptop |
| `business` | blazer, tie and a briefcase |
| `freelance` | headphones and a star tee |
| `student` | polo and a backpack |
| `homemaker` | apron |
| `retired` | brown cardigan and glasses |
| `other` | plain tee |

## Canvas and anchors

Every file uses `viewBox="0 0 120 240"`. The centre line is x = 60 and the shoes stand on y = 231.
"Left" and "right" are the viewer's.

| Anchor | Left (x, y) | Right (x, y) | Meaning |
|---|---|---|---|
| neck | 50, 68 | 70, 68 | where a collar starts; the neck spans x 53–67 |
| shoulder | 36, 82 | 84, 82 | outer corner of the torso |
| waist | 42, 126 | 78, 126 | narrowest point of the torso |
| hip | 40, 142 | 80, 142 | hem of a tucked top |
| trouser top | 40, 136 | 80, 136 | trousers start here, under the top |
| ankle | 48.5, 224 | 71.5, 224 | trousers end here; the legs part at y = 164 |
| hand | 27, 143 | 93, 143 | centre of a circle of radius 6 |

| Head | Value |
|---|---|
| face | circle at (60, 40), radius 21 |
| eyes | (52, 43) and (68, 43) |
| ears | (40, 44) and (80, 44), radius 4 |
| hair | stays inside x 26–94 and y 12–80; below y = 70 it goes behind the torso |

The shared shapes, which an outfit covers or repeats:

```
torso     M50 68Q60 74 70 68L80 72Q85 75 84 82L78 126L80 142H40L42 126L36 82Q35 75 40 72Z
trousers  M40 136H80L78 224H65L61 164H59L55 224H42Z
arms      M40 74Q33 76 31 84L22 140L31 142L42 96Z  M80 74Q87 76 89 84L98 140L89 142L78 96Z
```

## Rules for an outfit

1. Cover the whole torso and the trousers shape, so no base clothing of the body shows.
2. A sleeve covers the body's short sleeve: it reaches at least y = 104. A long sleeve ends at y = 139.
3. Arms hang as drawn. Something held sits at a hand anchor, and the outfit draws that hand again
   on top of it.
4. Something worn behind the body (the backpack) draws the arms and hands again on top of it.
5. Something worn on the head (headphones, glasses) fits all three bodies' hair.

## Colour

| Variable | Fallback | `avatars.css` maps it to |
|---|---|---|
| `--avatar-skin` | `#e3a876` | not mapped |
| `--avatar-hair` | `#5e3d2e` | not mapped |
| `--avatar-cloth-1` | `#2563eb` | `--ds-color-chart-1` |
| `--avatar-cloth-2` | `#52525b` | `--ds-color-muted-foreground` |

Fill with `style="fill:var(--avatar-cloth-1,#2563eb)"`, always with the fallback. A colour that
identifies a thing stays a literal in every brand and Theme: khaki, the white coat and polo, the
apron, the book, the backpack, the leather and the ink of eyes and props.

## File rules

- No `id`, `<style>`, `<title>`, text, font, raster, script or reference outside the file: the layers
  are inlined, many times, into one page.
- The root carries `aria-hidden="true"`. The name and job beside the avatar are the meaning.
- Under 4 KB each.

## Using them

An app inlines the files from `@trajectonomics/brand/current/avatars/<id>.svg?raw` and stacks the
body and the outfit in one grid cell. An `<img>` cannot see the page's CSS variables, so it shows the
fallback colours. The page's Content-Security-Policy must allow style attributes.

`bun run avatar-sheet` redraws [the contact sheet](../../../../docs/screenshots/avatars.png).
