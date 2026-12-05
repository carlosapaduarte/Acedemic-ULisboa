/**
 * Lets only the latest request of a still-mounted page apply its result, so that
 * slow or aborted requests (e.g. after navigating back) cannot overwrite the page.
 */
export function createRequestGuard() {
  let latest = 0;
  let active = true;
  return {
    start() {
      const id = ++latest;
      return () => active && id === latest;
    },
    dispose() {
      active = false;
    },
  };
}
