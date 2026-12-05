import { ApiRequestError } from "@edgeever/client/mobile";
import { translateMobileText, getMobileCatalog, formatMobileCopy, type MobileLocale } from "./mobile-locale";

export type MobileLoginLocale = MobileLocale;

export const MISSING_MOBILE_SESSION_MESSAGE = "登录成功但服务端没有返回移动端会话。请确认服务端已更新到支持 App 登录的版本。";

const appendDiagnostics = (
  message: string,
  diagnosticCode: string,
  rayId?: string,
  detail?: string,
) => `${message}\n${diagnosticCode}${detail ? ` · ${detail}` : ""}${rayId ? ` · Ray ID: ${rayId}` : ""}`;

type NativeFailureKey =
  | "certificateHostMismatch"
  | "certificateUntrusted"
  | "connectionFailed"
  | "tlsHandshakeFailed";

/**
 * `expo/fetch` replaces native transport errors with a plain `Error` whose message
 * is `fetch failed: <platform text>` (Expo's FetchErrors), so the platform text is
 * the only signal left. React Native's own fetch reports `TypeError` instead, and a
 * WebView/browser reports "Failed to fetch".
 *
 * Without these rules every TLS, DNS or connect failure collapsed into the generic
 * "try again later" copy, which hid self-signed certificate problems from self-hosters.
 */
const CERTIFICATE_HOST_MISMATCH =
  /hostname\s+\S+\s+not verified|certificate is not valid for|not valid for (?:this )?(?:host|server)|no subject alternative|does not match (?:the )?(?:host|address)|sslpeerunverified/i;

const CERTIFICATE_UNTRUSTED =
  /trust anchor|certpath|certificate_unknown|self[- ]signed|certificate for this server is invalid|certificate has unknown root|unable to (?:verify|find) (?:the )?(?:certificate|acceptable)|certificate (?:verification )?(?:failed|invalid|untrusted)|nsurlerror[^0-9]*-?\s*120[23]/i;

const TLS_HANDSHAKE_FAILED =
  /sslhandshake|ssl[\s_]?(?:exception|error)|handshake (?:failed|failure|error)|wrong version number|unsupported (?:cipher|protocol|tls)|no cipher suites|econnreset|connection (?:closed|reset) during/i;

const CONNECTION_REFUSED = /econnrefused|connection refused|failed to connect|no route to host|host is down/i;

const DNS_RESOLUTION_FAILED =
  /unable to resolve host|no address associated|unknownhost|nodename nor servname|getaddrinfo|eai_again|enotfound|name or service not known|dns (?:lookup|resolution) failed/i;

const CONNECTION_TIMEOUT = /timed?\s?out|timeout|nsurlerror[^0-9]*-?\s*1001/i;

const NATIVE_FETCH_FAILURE = /^(?:fetch failed|network request failed|network error)\b/i;

const TRANSPORT_CONTEXT = /(?:fetch failed|connect|socket|request|network|host|address|resolve)/i;

const readErrorText = (error: Error) => {
  const cause = (error as Error & { cause?: unknown }).cause;
  const causeText = cause instanceof Error ? cause.message : typeof cause === "string" ? cause : "";
  return `${error.message} ${causeText}`.replace(/\s+/g, " ").trim();
};

export const describeNativeFetchFailure = (
  error: unknown,
): { key: NativeFailureKey; code: string; detail?: string } | null => {
  if (!(error instanceof Error) || error instanceof TypeError) {
    // `TypeError` keeps its own "unreachable" copy, which fits browser and RN fetch.
    return null;
  }
  const text = readErrorText(error);
  if (!text) {
    return null;
  }

  if (CERTIFICATE_HOST_MISMATCH.test(text)) {
    return { key: "certificateHostMismatch", code: "certificate_host_mismatch" };
  }
  if (CERTIFICATE_UNTRUSTED.test(text)) {
    return { key: "certificateUntrusted", code: "certificate_untrusted" };
  }
  if (TLS_HANDSHAKE_FAILED.test(text)) {
    return { key: "tlsHandshakeFailed", code: "tls_handshake_failed" };
  }
  if (CONNECTION_REFUSED.test(text)) {
    return { key: "connectionFailed", code: "connection_refused" };
  }
  if (DNS_RESOLUTION_FAILED.test(text)) {
    return { key: "connectionFailed", code: "dns_resolution_failed" };
  }
  if (CONNECTION_TIMEOUT.test(text) && TRANSPORT_CONTEXT.test(text)) {
    return { key: "connectionFailed", code: "connection_timeout" };
  }
  if (!NATIVE_FETCH_FAILURE.test(text)) {
    return null;
  }
  // An unrecognized transport failure still deserves more than "try again later".
  return { key: "connectionFailed", code: "network_error", detail: text.slice(0, 200) };
};

/**
 * True when sign-in failed on the instance certificate, which is the only case where the
 * app can offer to show the certificate and continue anyway.
 */
export const isCertificateTrustFailure = (error: unknown) => {
  const failure = describeNativeFetchFailure(error);
  return failure?.key === "certificateHostMismatch" || failure?.key === "certificateUntrusted";
};

export const formatMobileLoginError = (error: unknown, locale: MobileLoginLocale) => {
  if (error instanceof ApiRequestError) {
    const rayId = error.responseDiagnostics?.rayId;

    if (error.responseDiagnostics?.cloudflareMitigated) {
      return appendDiagnostics(
        getMobileCatalog(locale).mobile.login.cloudflareChallenge,
        "cloudflare_challenge",
        rayId,
      );
    }
    if (error.code === "auth_not_configured") {
      return appendDiagnostics(
        getMobileCatalog(locale).mobile.login.authNotConfigured,
        "auth_not_configured",
        rayId,
      );
    }
    if (error.code === "database_not_ready") {
      return appendDiagnostics(
        getMobileCatalog(locale).mobile.login.databaseNotReady,
        "database_not_ready",
        rayId,
      );
    }
    if (error.code === "password_hash_invalid") {
      return appendDiagnostics(
        getMobileCatalog(locale).mobile.login.invalidPasswordConfig,
        "password_hash_invalid",
        rayId,
      );
    }
    if (error.code === "login_rate_limited" || error.status === 429) {
      return appendDiagnostics(
        getMobileCatalog(locale).mobile.login.rateLimited,
        "login_rate_limited",
        rayId,
      );
    }
    if (error.code === "unauthorized" || error.status === 401) {
      return appendDiagnostics(
        getMobileCatalog(locale).mobile.login.invalidCredentials,
        "invalid_credentials",
        rayId,
      );
    }
    if (error.status === 404) {
      return appendDiagnostics(
        getMobileCatalog(locale).mobile.login.apiNotFound,
        "edgeever_api_not_found",
        rayId,
      );
    }
    if (error.status === 403) {
      const isEdgeEverApiError = error.responseDiagnostics?.isEdgeEverApiError;
      return appendDiagnostics(
        isEdgeEverApiError
          ? getMobileCatalog(locale).mobile.login.loginRejected
          : getMobileCatalog(locale).mobile.login.securityPolicyBlocked,
        isEdgeEverApiError ? error.code || "http_403" : "security_policy_blocked",
        rayId,
      );
    }
    if (error.status >= 500) {
      return appendDiagnostics(
        formatMobileCopy(getMobileCatalog(locale).mobile.login.serverError, { status: error.status }),
        `http_${error.status}`,
        rayId,
      );
    }
    return appendDiagnostics(
      formatMobileCopy(getMobileCatalog(locale).mobile.login.requestRejected, { status: error.status }),
      error.code || `http_${error.status}`,
      rayId,
    );
  }

  if (error instanceof Error && error.message === MISSING_MOBILE_SESSION_MESSAGE) {
    return appendDiagnostics(translateMobileText(error.message, locale), "mobile_session_missing");
  }

  if (error instanceof TypeError) {
    return appendDiagnostics(
      getMobileCatalog(locale).mobile.login.unreachable,
      "network_unreachable",
    );
  }

  if (error instanceof SyntaxError) {
    return appendDiagnostics(
      getMobileCatalog(locale).mobile.login.invalidResponse,
      "invalid_instance_response",
    );
  }

  const nativeFailure = describeNativeFetchFailure(error);
  if (nativeFailure) {
    return appendDiagnostics(
      getMobileCatalog(locale).mobile.login[nativeFailure.key],
      nativeFailure.code,
      undefined,
      nativeFailure.detail,
    );
  }

  return appendDiagnostics(
    getMobileCatalog(locale).mobile.login.failed,
    "unexpected_login_error",
  );
};
