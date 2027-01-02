// Snow crystals are much larger than visible wavelengths: use a neutral
// extinction approximation for snowstorms, retaining the existing haze elsewhere.
export function hazeExtinctionRgb(weather) {
  return weather === 'snowstorm' ? [1, 1, 1] : [0.82, 0.98, 1.22];
}
