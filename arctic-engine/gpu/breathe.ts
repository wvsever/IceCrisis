let since = 0, channel: MessageChannel | null = null;
const waiting: (() => void)[] = [];
/**
 * Called between the steps of long work: lets the page draw and answer once some milliseconds have gone by. A message is used, and not
 * a timer, as timers wait a whole second each in a tab that is not in front.
 */
export function breathe(after = 12): Promise<void> | undefined {
  if (performance.now() - since < after) return;
  if (!channel) { channel = new MessageChannel(); channel.port1.onmessage = () => waiting.shift()?.(); }
  return new Promise<void>((done) => { waiting.push(() => { since = performance.now(); done(); }); channel!.port2.postMessage(0); });
}
