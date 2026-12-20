/** Keep checking until the room snapshot changes. Only the server decides expiry. */
export function watchTurn(
  deadline: number, turnSeconds: number, report: () => Promise<unknown>, reload: () => Promise<void>,
) {
  let stopped = false;
  // A slow device clock should never delay the first check beyond a full turn.
  const delay = Math.min(turnSeconds * 1000, Math.max(0, deadline - Date.now()));
  let timer = setTimeout(check, delay);

  async function check() {
    try {
      await report();
      if (!stopped) await reload();
    } catch {
      // The report may be early, or the response may have been lost.
    }
    if (!stopped) timer = setTimeout(check, 2000);
  }

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
