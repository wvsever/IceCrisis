import { architecture } from '../../common/tests/architecture.ts';
import { content } from '../../../tools/assets/development-content.tests.ts';
import { pace } from '../../common/tests/pace.ts';
import { walking } from '../../../arctic-engine/tests/sim/walking.ts';

architecture(import.meta.url); walking(); pace(); content();
