// Independent DEV selector; existing mirror sampling is still the default.
export function validateReflectionProfile(profile) {
  if (profile !== 'legacy' && profile !== 'confidence') throw new RangeError('Unknown reflection profile');
  return profile;
}
