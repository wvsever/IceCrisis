import { simplifier, work, type Job } from './light-simpler';

const page = self as unknown as { onmessage: (e: MessageEvent<Job>) => void; postMessage(what: unknown, give: Transferable[]): void };
page.onmessage = async ({ data }) => { await simplifier; const made = work(data); page.postMessage(made, made.flat().map((s) => s.corners.buffer)); };
