import { architecture } from '../../common/tests/architecture.ts';
import { content } from '../../common/tests/content.ts';
import { pace } from '../../common/tests/pace.ts';
import { walking } from '../../common/tests/walking.ts';

architecture(import.meta.url); walking(); pace(); content();
