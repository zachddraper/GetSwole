// Extends app.json. GETSWOLE_BASE_URL is set by scripts/build-web.mjs when deploying under a subpath
// (e.g. https://<user>.github.io/GetSwole/).
module.exports = ({ config }) => ({
  ...config,
  experiments: {
    ...config.experiments,
    ...(process.env.GETSWOLE_BASE_URL ? { baseUrl: process.env.GETSWOLE_BASE_URL } : {}),
  },
});
