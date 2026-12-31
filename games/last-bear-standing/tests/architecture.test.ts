import { architecture } from '../../../arctic-engine/tests/client/architecture.ts';
import { content } from '../../../tools/assets/development-content.tests.ts';
import { walking } from '../../../arctic-engine/tests/sim/walking.ts';

architecture(import.meta.url); walking(); content();
