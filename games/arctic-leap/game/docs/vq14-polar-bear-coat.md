# VQ-14: the coat of the polar bear

First increment: how the coat takes light and how its hair is drawn. Both renderers use the same recipe (`fur-node.ts` for WebGPU, `fur-shader.ts` for WebGL 2). The model, skeleton, clips, collision and rules are unchanged.

## What was wrong
- In shade the coat turned grey-brown, although the bear stands on sunlit snow.
- Up close the hair was a smear without single strands.
- The wet coat was so sleek that it looked like clay.

## Decisions
- **Light from the snow** follows from the light profile (`snowLight`): sun on level ground plus sky, times the albedo of snow (0.85), of which half is seen. The half is an estimate. An upright flank now sees half as much of it as the belly; before it was a quarter. The polar night keeps its own value.
- **Shade within the coat** keeps the light that pale hair scatters on, after Jimenez and others, "Practical realtime strategies for accurate indirect occlusion" (2016). Measurements of polar bear hair show that it scatters light and does not guide it ([Applied Optics 37, 3198](https://doi.org/10.1364/AO.37.003198)), so there is no light-guide effect.
- **Strands**: the hair pattern is followed for eight looks along the direction of growth, which turns dots into lines. It fades out from a distance, where a hair is thinner than a pixel. Wider wisps use the strings of the wet coat.
- **Wet coat**: less of it is sleek, and the partings are darker than the strings.
- **Eyes** are almost black, by the colour of the material, not the model.

## Cost
Measured on one laptop with Intel Arc graphics, WebGPU at 1920×1080, two runs each. Graphics time of the bear, found by leaving it out: High 1.5–1.7 ms before and 1.9 ms after, Low 1.15 ms before and 1.4–1.5 ms after.

## Not done
Proportions, face, paws and clips are part of the model, which needs Blender to rebuild and [the owner's approval](../../docs/owner-approved-models.md) to replace. There is no automated picture comparison of the bear yet.

## Wet coat, second round

A photographed [swimming polar bear](https://en.wikipedia.org/wiki/File:Polar_bear_arctic.JPG) stays nearly white. The wet coat was too dark and too smooth, like clay. It now darkens far less, and the strings of wet hair have more relief and more contrast with the partings between them. WebGL and WebGPU use the same numbers. The graphics cost of the bear did not change measurably (High 2.10 to 2.06 ms, Low 0.92 to 0.82 ms, with the longer-necked model in the second figure).
