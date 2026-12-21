// Lets CI choose the iOS bundle ID (GitHub repository variable IOS_BUNDLE_ID) without editing app.json.
// Both CI workflows (TestFlight and instant updates) must see the same IOS_BUNDLE_ID and APPLE_TEAM_ID,
// or the app's update fingerprint differs and instant updates stop reaching it.
module.exports = ({ config }) => {
  const bundleIdentifier = process.env.IOS_BUNDLE_ID || config.ios.bundleIdentifier;
  const appleTeamId = process.env.APPLE_TEAM_ID || undefined;
  return {
    ...config,
    ios: {
      ...config.ios,
      bundleIdentifier,
      buildNumber: process.env.IOS_BUILD_NUMBER || config.ios.buildNumber,
      ...(appleTeamId ? { appleTeamId } : {}),
    },
    plugins: [
      ...(config.plugins ?? []),
      // Phone locks (Screen Time). Adds the ActivityMonitor, ShieldAction and ShieldConfiguration extensions,
      // which share settings with the app through this App Group. Their Swift code lives in ./targets
      // (committed, so copyToTargetFolder is off and every build sees the same files).
      [
        'react-native-device-activity',
        { appGroup: `group.${bundleIdentifier}`, copyToTargetFolder: false, ...(appleTeamId ? { appleTeamId } : {}) },
      ],
    ],
  };
};
