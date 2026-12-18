// The app only uses local notifications (reminders), never remote push, so drop the
// aps-environment entitlement. That keeps code signing simpler: no Push capability needed.
const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = function withoutPushEntitlement(config) {
  return withEntitlementsPlist(config, (cfg) => {
    delete cfg.modResults['aps-environment'];
    return cfg;
  });
};
