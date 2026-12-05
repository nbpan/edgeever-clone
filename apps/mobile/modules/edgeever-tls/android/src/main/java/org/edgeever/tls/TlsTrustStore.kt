package org.edgeever.tls

import android.content.Context
import android.content.SharedPreferences
import java.security.MessageDigest
import java.security.cert.X509Certificate
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.atomic.AtomicReference

/**
 * Stores the certificates a user explicitly accepted for a self-hosted instance and the
 * details of the last rejected certificate, so the app can show it before asking again.
 *
 * Trust is pinned per certificate fingerprint (SHA-256 of the DER encoding), the same unit
 * a browser shows, so accepting one certificate never weakens other connections.
 */
internal object TlsTrustStore {
  private const val PREFS_NAME = "edgeever_tls_trust"
  private const val KEY_TRUSTED = "trusted_fingerprints"

  private val lock = Any()
  private val trusted = LinkedHashSet<String>()
  private val lastRejection = AtomicReference<Map<String, Any?>?>(null)

  @Volatile
  private var prefs: SharedPreferences? = null

  fun attach(context: Context) {
    if (prefs != null) {
      return
    }
    synchronized(lock) {
      if (prefs != null) {
        return
      }
      val store = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      trusted.clear()
      trusted.addAll(store.getStringSet(KEY_TRUSTED, emptySet()).orEmpty())
      prefs = store
    }
  }

  fun isTrusted(certificate: X509Certificate): Boolean {
    val fingerprint = fingerprint(certificate)
    synchronized(lock) {
      return trusted.contains(fingerprint)
    }
  }

  fun trust(fingerprint: String): Boolean {
    val normalized = fingerprint.trim().uppercase(Locale.US)
    if (normalized.isEmpty()) {
      return false
    }
    synchronized(lock) {
      trusted.add(normalized)
      prefs?.edit()?.putStringSet(KEY_TRUSTED, HashSet(trusted))?.apply()
      return true
    }
  }

  fun forgetAll(): Boolean {
    synchronized(lock) {
      trusted.clear()
      lastRejection.set(null)
      prefs?.edit()?.remove(KEY_TRUSTED)?.apply()
      return true
    }
  }

  fun trustedFingerprints(): List<String> = synchronized(lock) { trusted.toList() }

  fun rejection(): Map<String, Any?>? = lastRejection.get()

  fun clearRejection() {
    lastRejection.set(null)
  }

  fun recordRejection(host: String?, certificate: X509Certificate, reason: String) {
    val selfSigned = certificate.subjectX500Principal == certificate.issuerX500Principal
    lastRejection.set(
      mapOf(
        "host" to (host ?: ""),
        "reason" to reason,
        "subject" to certificate.subjectX500Principal.name,
        "issuer" to certificate.issuerX500Principal.name,
        "validFrom" to formatDate(certificate.notBefore),
        "validTo" to formatDate(certificate.notAfter),
        "sans" to subjectAlternativeNames(certificate),
        "sha256" to fingerprint(certificate),
        "selfSigned" to selfSigned,
      )
    )
  }

  fun fingerprint(certificate: X509Certificate): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(certificate.encoded)
    return digest.joinToString(":") { byte -> "%02X".format(byte.toInt() and 0xFF) }
  }

  private fun formatDate(date: Date) = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(date)

  private fun subjectAlternativeNames(certificate: X509Certificate): List<String> = try {
    certificate.subjectAlternativeNames.orEmpty().mapNotNull { entry ->
      val type = entry.getOrNull(0) as? Int ?: return@mapNotNull null
      val value = entry.getOrNull(1)?.toString() ?: return@mapNotNull null
      when (type) {
        2 -> "DNS:$value"
        7 -> "IP:$value"
        else -> null
      }
    }
  } catch (_: Exception) {
    emptyList()
  }
}
