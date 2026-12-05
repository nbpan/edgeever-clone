import { requireNativeModule } from "expo";
import { Platform } from "react-native";

export type RejectedCertificate = {
  host: string;
  reason: "untrusted" | "hostname_mismatch" | string;
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  sans: string[];
  sha256: string;
  selfSigned: boolean;
};

type EdgeEverTlsNativeModule = {
  install: () => boolean;
  getLastRejectedCertificate: () => RejectedCertificate | null;
  trustCertificate: (fingerprint: string) => boolean;
  forgetTrustedCertificates: () => boolean;
  getTrustedFingerprints: () => string[];
};

let nativeModule: EdgeEverTlsNativeModule | null | undefined;

const loadNativeModule = () => {
  if (nativeModule !== undefined) {
    return nativeModule;
  }
  if (Platform.OS !== "android") {
    nativeModule = null;
    return nativeModule;
  }
  try {
    nativeModule = requireNativeModule<EdgeEverTlsNativeModule>("EdgeEverTls");
  } catch {
    nativeModule = null;
  }
  return nativeModule;
};

/** Installs the certificate-aware network stack. Safe to call on every start. */
export const installEdgeEverTls = () => loadNativeModule()?.install() ?? false;

export const getLastRejectedCertificate = () =>
  loadNativeModule()?.getLastRejectedCertificate() ?? null;

export const trustCertificateFingerprint = (fingerprint: string) =>
  loadNativeModule()?.trustCertificate(fingerprint) ?? false;

export const forgetTrustedCertificates = () =>
  loadNativeModule()?.forgetTrustedCertificates() ?? false;

export const getTrustedFingerprints = () => loadNativeModule()?.getTrustedFingerprints() ?? [];
