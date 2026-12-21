const { createConfig } = require('react-native-device-activity/config-plugin/createExpoTargetConfig');

// Bundle ID: the app's bundle ID + ".ActivityMonitor". Family Controls (Distribution) must be enabled for it
// under Certificates, Identifiers & Profiles → Identifiers.
const base = createConfig('device-activity-monitor');
module.exports = (config) => ({ ...base(config), bundleIdentifier: '.ActivityMonitor' });
