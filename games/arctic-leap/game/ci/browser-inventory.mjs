import fs from 'node:fs';
import path from 'node:path';

// Use the runner's actual test identities, not console output parsing.
export default class BrowserInventory {
  onBegin(config, suite) {
    const output = process.env.ARCTIC_TEST_INVENTORY;
    if (!output) throw new Error('ARCTIC_TEST_INVENTORY required');
    const tests = suite.allTests().map(test => {
      const file = path.relative(process.cwd(), test.location.file).split(path.sep).join('/');
      // Playwright's test-list parser resolves paths relative to FullConfig.rootDir,
      // not the CLI working directory (which includes the e2e prefix here).
      const listFile = path.relative(config.rootDir, test.location.file).split(path.sep).join('/');
      const project = test.parent.project()?.name ?? '';
      const titles = test.titlePath().slice(3);
      if (!file.startsWith('e2e/') || titles.at(-1) !== test.title)
        throw new Error('Unexpected Playwright identity: ' + JSON.stringify(test.titlePath()));
      return { file, listFile, project, titles };
    });
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, JSON.stringify(tests, null, 2) + '\n');
  }
}
