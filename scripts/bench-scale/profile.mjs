// @ts-check
// CPU profiles for the scale benchmark's --profile flag: which functions spent
// the most time of their own while one interaction ran.

/**
 * @typedef {{ nodes: { id: number, callFrame: { functionName: string, url: string, lineNumber: number } }[], samples: number[], timeDeltas: number[] }} CpuProfile
 */

/** @param {CpuProfile} profile @param {number} count */
function topSelfTime(profile, count) {
  const frames = new Map(profile.nodes.map((node) => [node.id, node.callFrame]));
  /** @type {Map<string, number>} */
  const self = new Map();
  profile.samples.forEach((id, i) => {
    const frame = frames.get(id);
    if (!frame || /^\((idle|program|root)\)$/.test(frame.functionName)) return;
    const where = `${frame.url.replace(/^.*\/public\//, '')}:${frame.lineNumber + 1}`;
    const key = `${frame.functionName || '(anonymous)'} ${where}`;
    self.set(key, (self.get(key) || 0) + (profile.timeDeltas[i + 1] || 0) / 1000);
  });
  return [...self]
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([key, ms]) => `${ms.toFixed(1).padStart(7)} ms  ${key}`);
}

/**
 * @param {import('playwright').CDPSession} cdp @param {import('playwright').Page} page
 * @param {string} name @param {string} arg
 */
export async function profileStep(cdp, page, name, arg) {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  await cdp.send('Profiler.start');
  const timing = await page.evaluate(
    ([step, value]) => /** @type {any} */ (window).__bench.run(step, value),
    [name, arg],
  );
  const { profile } = await cdp.send('Profiler.stop');
  return { ...timing, top: topSelfTime(/** @type {CpuProfile} */ (profile), 15) };
}
