import capability from './playwright.gpu-ci.config.mjs';

/** Long software runs that are started by hand and take no time of the CI: see qualification/README.md. */
export default { ...capability, testDir: './qualification', outputDir: './test-results/qualification', reporter: 'list',
  use: { ...capability.use, trace: 'off' } };
