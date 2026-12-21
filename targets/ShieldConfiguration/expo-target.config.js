const { createConfig } = require('react-native-device-activity/config-plugin/createExpoTargetConfig');

// Bundle ID: the app's bundle ID + ".ShieldConfiguration". Family Controls (Distribution) must be enabled for it
// under Certificates, Identifiers & Profiles → Identifiers.
const base = createConfig('shield-configuration');
module.exports = (config) => ({ ...base(config), bundleIdentifier: '.ShieldConfiguration' });
