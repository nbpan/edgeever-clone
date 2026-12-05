package org.edgeever.tls

import android.content.Context
import android.util.Log
import com.facebook.react.modules.network.OkHttpClientProvider
import java.security.KeyStore
import java.security.SecureRandom
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLPeerUnverifiedException
import javax.net.ssl.SSLSession
import javax.net.ssl.TrustManager
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

/**
 * Validates the chain exactly like the platform does (system store plus the user store
 * declared in the network security config) and only continues when the presented
 * certificate is the one the user accepted for this instance.
 */
internal class AllowingTrustManager(private val delegate: X509TrustManager?) : X509TrustManager {
  override fun getAcceptedIssuers(): Array<X509Certificate> = delegate?.acceptedIssuers ?: emptyArray()

  override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {
    delegate?.checkClientTrusted(chain, authType)
  }

  override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
    val certificates = chain ?: throw CertificateException("The server sent no certificate")
    try {
      delegate?.checkServerTrusted(certificates, authType)
        ?: throw CertificateException("The platform has no X509 trust manager")
      return
    } catch (error: CertificateException) {
      val leaf = certificates.firstOrNull()
      if (leaf != null && TlsTrustStore.isTrusted(leaf)) {
        return
      }
      if (leaf != null) {
        TlsTrustStore.recordRejection(null, leaf, "untrusted")
      }
      throw error
    }
  }
}

/** Accepts a hostname mismatch only for a certificate the user already trusted. */
internal class AllowingHostnameVerifier(private val delegate: HostnameVerifier) : HostnameVerifier {
  override fun verify(hostname: String, session: SSLSession): Boolean {
    if (delegate.verify(hostname, session)) {
      return true
    }
    val leaf = try {
      session.peerCertificates.firstOrNull() as? X509Certificate
    } catch (_: SSLPeerUnverifiedException) {
      null
    }
    if (leaf == null) {
      return false
    }
    if (TlsTrustStore.isTrusted(leaf)) {
      return true
    }
    TlsTrustStore.recordRejection(hostname, leaf, "hostname_mismatch")
    return false
  }
}

/**
 * Routes every OkHttp client the app creates (React Native's fetch and `expo/fetch`, which
 * Expo builds from `OkHttpClientProvider.createClient`) through the trust manager above.
 * Must run before the first network request.
 */
internal object TlsClientInstaller {
  private const val TAG = "EdgeEverTls"

  @Volatile
  private var installed = false

  val isInstalled: Boolean
    get() = installed

  fun install(context: Context) {
    TlsTrustStore.attach(context)
    if (installed) {
      return
    }
    synchronized(this) {
      if (installed) {
        return
      }
      try {
        val allowing = AllowingTrustManager(platformTrustManager())
        val sslContext = SSLContext.getInstance("TLS").apply {
          init(null, arrayOf<TrustManager>(allowing), SecureRandom())
        }
        val defaultHostnameVerifier = HttpsURLConnection.getDefaultHostnameVerifier()
        OkHttpClientProvider.setOkHttpClientFactory {
          OkHttpClientProvider.createClientBuilder(context)
            .sslSocketFactory(sslContext.socketFactory, allowing)
            .hostnameVerifier(AllowingHostnameVerifier(defaultHostnameVerifier))
            .build()
        }
        installed = true
      } catch (error: Throwable) {
        Log.w(TAG, "Could not install the certificate-aware OkHttp client", error)
      }
    }
  }

  private fun platformTrustManager(): X509TrustManager? = try {
    val factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
    factory.init(null as KeyStore?)
    factory.trustManagers.filterIsInstance<X509TrustManager>().firstOrNull()
  } catch (error: Exception) {
    Log.w(TAG, "Falling back to the default trust manager", error)
    null
  }
}
