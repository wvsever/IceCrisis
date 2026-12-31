import { rooms, sockets } from '../../../arctic-engine/tests/server/rooms.ts';
import { MODE } from '../server/mode.ts';

rooms(MODE); sockets(MODE);
