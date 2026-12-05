package org.edgeever.tls

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class EdgeEverTlsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("EdgeEverTls")

    /**
     * Installs the certificate-aware OkHttp client. Called once from the JS entry point,
     * before React mounts, so no request uses an already cached default client.
     */
    Function("install") {
      val context = appContext.reactContext ?: return@Function false
      TlsClientInstaller.install(context)
      TlsClientInstaller.isInstalled
    }

    /** Details of the certificate that made the last request fail, or null. */
    Function("getLastRejectedCertificate") { TlsTrustStore.rejection() }

    /** Trusts one certificate (by SHA-256 fingerprint) and retries. */
    Function("trustCertificate") { fingerprint: String -> TlsTrustStore.trust(fingerprint) }

    Function("forgetTrustedCertificates") { TlsTrustStore.forgetAll() }

    Function("getTrustedFingerprints") { TlsTrustStore.trustedFingerprints() }
  }
}
