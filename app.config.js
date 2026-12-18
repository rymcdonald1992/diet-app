// Lets CI choose the iOS bundle ID (GitHub repository variable IOS_BUNDLE_ID) without editing app.json.
module.exports = ({ config }) => ({
  ...config,
  ios: {
    ...config.ios,
    bundleIdentifier: process.env.IOS_BUNDLE_ID || config.ios.bundleIdentifier,
    buildNumber: process.env.IOS_BUILD_NUMBER || config.ios.buildNumber,
  },
});
