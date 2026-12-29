import fs from 'node:fs';
import path from 'node:path';

// Use the runner's actual test identities, not console output parsing.
export default class BrowserInventory {
  onBegin(config, suite) {
    const output = process.env.ARCTIC_TEST_INVENTORY;
    if (!output) throw new Error('ARCTIC_TEST_INVENTORY required');
    this.identities = new Map();
    this.samples = new Map();
    const tests = suite.allTests().map(test => {
      const file = path.relative(process.cwd(), test.location.file).split(path.sep).join('/');
      // Playwright's test-list parser resolves paths relative to FullConfig.rootDir,
      // not the CLI working directory (which includes the e2e prefix here).
      const listFile = path.relative(config.rootDir, test.location.file).split(path.sep).join('/');
      const project = test.parent.project()?.name ?? '';
      const titles = test.titlePath().slice(3);
      if (!file.startsWith('e2e/') || titles.at(-1) !== test.title)
        throw new Error('Unexpected Playwright identity: ' + JSON.stringify(test.titlePath()));
      const identity = { file, listFile, project, titles };
      this.identities.set(test.id, identity);
      return identity;
    });
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, JSON.stringify(tests, null, 2) + '\n');
  }
  onTestEnd(test, result) {
    if (!process.env.ARCTIC_TEST_TIMINGS) return;
    if (!this.identities.has(test.id)) throw new Error('Unrecognized timing test');
    const previous = this.samples.get(test.id) ?? { test: this.identities.get(test.id), milliseconds: 0, status: 'unknown' };
    previous.milliseconds += Math.max(0, result.duration || 0);
    previous.status = result.status;
    this.samples.set(test.id, previous);
  }
  onEnd() {
    const file = process.env.ARCTIC_TEST_TIMINGS;
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify([...this.samples.values()], null, 2) + '\n');
  }
}
