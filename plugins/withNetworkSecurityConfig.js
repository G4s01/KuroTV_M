const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const NETWORK_SECURITY_CONFIG_REF = '@xml/network_security_config';

/**
 * Release Android Network Security Configuration.
 *
 * NOTE: Android `<domain>` entries do NOT support CIDR subnet ranges (e.g. `192.168.0.0/16`).
 * Public internet traffic requires HTTPS (`cleartextTrafficPermitted="false"` on `<base-config>`).
 * Cleartext HTTP is permitted only for explicit loopback/emulator hosts and `*.local` mDNS names.
 */
const NETWORK_SECURITY_CONFIG_XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>
  <!-- Android <domain> entries do not support CIDR ranges (e.g. 192.168.0.0/16).
       Only explicit local hosts and *.local (via includeSubdomains="true") permit cleartext HTTP. -->
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="true">localhost</domain>
    <domain includeSubdomains="false">127.0.0.1</domain>
    <domain includeSubdomains="false">10.0.2.2</domain>
    <domain includeSubdomains="true">local</domain>
  </domain-config>
</network-security-config>
`;

/**
 * Debug/debugOptimized overlay so Metro dev bundler over LAN IPs keeps working
 * when `main/AndroidManifest.xml` references `@xml/network_security_config`
 * (Android ignores `android:usesCleartextTraffic="true"` once a networkSecurityConfig is set).
 */
const DEBUG_NETWORK_SECURITY_CONFIG_XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="true">
    <trust-anchors>
      <certificates src="system" />
      <certificates src="user" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;

function ensureNetworkSecurityConfig(androidManifest) {
  const manifest = androidManifest.manifest || androidManifest;
  if (!Array.isArray(manifest.application) || manifest.application.length === 0) {
    return androidManifest;
  }

  const app = manifest.application[0];
  app.$ = app.$ || {};
  app.$['android:networkSecurityConfig'] = NETWORK_SECURITY_CONFIG_REF;
  return androidManifest;
}

function writeXmlFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf-8');
}

function withNetworkSecurityConfig(config) {
  config = withAndroidManifest(config, (modConfig) => {
    modConfig.modResults = ensureNetworkSecurityConfig(modConfig.modResults);
    return modConfig;
  });

  config = withDangerousMod(config, [
    'android',
    (modConfig) => {
      const platformRoot = modConfig.modRequest.platformProjectRoot;
      writeXmlFile(
        path.join(platformRoot, 'app/src/main/res/xml/network_security_config.xml'),
        NETWORK_SECURITY_CONFIG_XML
      );
      writeXmlFile(
        path.join(platformRoot, 'app/src/debug/res/xml/network_security_config.xml'),
        DEBUG_NETWORK_SECURITY_CONFIG_XML
      );
      writeXmlFile(
        path.join(platformRoot, 'app/src/debugOptimized/res/xml/network_security_config.xml'),
        DEBUG_NETWORK_SECURITY_CONFIG_XML
      );
      return modConfig;
    },
  ]);

  return config;
}

module.exports = withNetworkSecurityConfig;
module.exports.NETWORK_SECURITY_CONFIG_REF = NETWORK_SECURITY_CONFIG_REF;
module.exports.NETWORK_SECURITY_CONFIG_XML = NETWORK_SECURITY_CONFIG_XML;
module.exports.DEBUG_NETWORK_SECURITY_CONFIG_XML = DEBUG_NETWORK_SECURITY_CONFIG_XML;
module.exports.ensureNetworkSecurityConfig = ensureNetworkSecurityConfig;
