const fs = require("node:fs");
const path = require("node:path");
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

/**
 * Self-hosted instances are commonly reached over HTTPS with a certificate signed by
 * a private CA (mkcert, step-ca, a self-signed cert) or over plain HTTP on a LAN port.
 *
 * Android only trusts the system CA store for apps targeting API 24+, so even after the
 * user installs the instance CA under "user certificates" the app used to fail the TLS
 * handshake with "Trust anchor for certification path not found". Declaring the user
 * store here keeps chain validation intact (unlike a permissive trust manager) while
 * letting the device owner decide which CA to trust.
 *
 * `cleartextTrafficPermitted="true"` keeps the previous `usesCleartextTraffic` behaviour:
 * a network security config replaces that manifest flag, so omitting it would break
 * instances served over http://.
 */
const NETWORK_SECURITY_CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="true">
    <trust-anchors>
      <certificates src="system" />
      <certificates src="user" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;

const withNetworkSecurityConfigXml = (config) =>
  withDangerousMod(config, [
    "android",
    async (modConfig) => {
      const xmlDirectory = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "res",
        "xml",
      );
      await fs.promises.mkdir(xmlDirectory, { recursive: true });
      await fs.promises.writeFile(
        path.join(xmlDirectory, "network_security_config.xml"),
        NETWORK_SECURITY_CONFIG,
        "utf8",
      );
      return modConfig;
    },
  ]);

const withNetworkSecurityConfigManifest = (config) =>
  withAndroidManifest(config, (modConfig) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(modConfig.modResults);
    application.$["android:networkSecurityConfig"] = "@xml/network_security_config";
    return modConfig;
  });

module.exports = (config) =>
  withNetworkSecurityConfigManifest(withNetworkSecurityConfigXml(config));
module.exports.NETWORK_SECURITY_CONFIG = NETWORK_SECURITY_CONFIG;
