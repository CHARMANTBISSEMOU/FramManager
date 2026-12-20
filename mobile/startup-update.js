// CommonJS : le même cœur est exécuté par Metro et le banc Node.
function createStartupUpdateRunner(updates, { enabled = true } = {}) {
  let once;
  return function run() {
    return once ??= (async () => {
      if (!enabled || !updates.isEnabled || updates.isEmergencyLaunch) return 'disabled';
      try {
        const check = await updates.checkForUpdateAsync();
        if (!check.isAvailable) return 'current';
        const bundle = await updates.fetchUpdateAsync();
        if (!bundle.isNew || (bundle.manifest?.id && bundle.manifest.id === updates.updateId)) return 'current';
        return 'restart-needed';
      } catch {
        return 'unavailable';
      }
    })();
  };
}
module.exports = { createStartupUpdateRunner };
