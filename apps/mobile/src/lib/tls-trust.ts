import {
  getLastRejectedCertificate,
  installEdgeEverTls,
  trustCertificateFingerprint,
  type RejectedCertificate,
} from "../../modules/edgeever-tls";

export type { RejectedCertificate };

/**
 * Installs the certificate-aware network stack. Call it before the first request so the
 * trust decisions taken in the sign-in dialog also apply to sync, uploads and images.
 */
export const installMobileTls = () => installEdgeEverTls();

const hostOf = (baseUrl: string) => {
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl.replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  }
};

/**
 * The certificate that made the last request fail. Only meaningful right after a
 * certificate error, which `isCertificateTrustFailure` identifies.
 */
export const readRejectedCertificate = (baseUrl?: string): RejectedCertificate | null => {
  const certificate = getLastRejectedCertificate();
  if (!certificate) {
    return null;
  }
  if (certificate.host || !baseUrl) {
    return certificate;
  }
  return { ...certificate, host: hostOf(baseUrl) };
};

/** Pins the accepted certificate by fingerprint and lets the next request through. */
export const trustRejectedCertificate = (certificate: RejectedCertificate) =>
  trustCertificateFingerprint(certificate.sha256);
