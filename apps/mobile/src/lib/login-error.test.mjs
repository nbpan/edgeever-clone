import { describe, expect, test } from "bun:test";
import { ApiRequestError } from "@edgeever/client";
import { describeNativeFetchFailure, formatMobileLoginError, isCertificateTrustFailure, MISSING_MOBILE_SESSION_MESSAGE } from "./login-error.ts";

describe("mobile login error messages", () => {
  test("explains a Cloudflare challenge and preserves its Ray ID", () => {
    const error = new ApiRequestError("Request failed", 403, undefined, undefined, {
      cloudflareMitigated: true,
      isEdgeEverApiError: false,
      rayId: "abc123-NRT",
    });

    expect(formatMobileLoginError(error, "zh-CN")).toContain("Cloudflare 人机验证拦截了登录接口");
    expect(formatMobileLoginError(error, "zh-CN")).toContain("cloudflare_challenge · Ray ID: abc123-NRT");
    expect(formatMobileLoginError(error, "en-US")).toContain("A Cloudflare browser challenge intercepted the login API");
  });

  test("returns localized copy instead of falling back to English", () => {
    expect(formatMobileLoginError(new ApiRequestError("Unauthorized", 401), "pl"))
      .toContain("Nieprawidłowa nazwa użytkownika lub hasło.");
    expect(formatMobileLoginError(new TypeError("Failed to fetch"), "pl"))
      .toContain("Nie można połączyć się z instancją.");
    expect(formatMobileLoginError(new ApiRequestError("Unauthorized", 401), "ja"))
      .toContain("ユーザー名またはパスワードが正しくありません。");
  });

  test("distinguishes credentials, edge security blocks, and EdgeEver 403 responses", () => {
    expect(formatMobileLoginError(new ApiRequestError("Unauthorized", 401), "zh-CN"))
      .toContain("用户名或密码不正确");

    const blocked = new ApiRequestError("Forbidden", 403, undefined, undefined, {
      cloudflareMitigated: false,
      isEdgeEverApiError: false,
      rayId: "def456-SJC",
    });
    expect(formatMobileLoginError(blocked, "zh-CN")).toContain("安全策略拦截");
    expect(formatMobileLoginError(blocked, "zh-CN")).toContain("security_policy_blocked");

    const forbidden = new ApiRequestError("Forbidden", 403, "forbidden", undefined, {
      cloudflareMitigated: false,
      isEdgeEverApiError: true,
    });
    expect(formatMobileLoginError(forbidden, "en-US")).toContain("The instance rejected the login request");
  });

  test("provides actionable network and server messages", () => {
    expect(formatMobileLoginError(new TypeError("Failed to fetch"), "en-US"))
      .toContain("Unable to reach the instance");
    expect(formatMobileLoginError(new ApiRequestError("Unavailable", 503), "zh-CN"))
      .toContain("实例服务异常（HTTP 503）");
  });

  test("keeps the missing mobile session guidance in each language", () => {
    const error = new Error(MISSING_MOBILE_SESSION_MESSAGE);
    expect(formatMobileLoginError(error, "zh-CN"))
      .toBe(`${MISSING_MOBILE_SESSION_MESSAGE}\nmobile_session_missing`);
    expect(formatMobileLoginError(error, "en-US"))
      .toBe("Signed in, but the server did not return a mobile session. Make sure the server is updated to a version that supports app sign-in.\nmobile_session_missing");
    expect(formatMobileLoginError(error, "ja"))
      .toContain("サーバーがモバイルセッションを返しませんでした");
    expect(formatMobileLoginError(error, "pl"))
      .toContain("serwer nie zwrócił sesji mobilnej");
    expect(formatMobileLoginError(new Error("Something else"), "en-US"))
      .toBe("Sign-in failed. Try again later.\nunexpected_login_error");
  });

  // `expo/fetch` reports native transport failures as Error("fetch failed: <platform text>"),
  // never as TypeError, so these messages are the only available signal.
  test("explains an untrusted instance certificate instead of a generic failure", () => {
    const android = new Error(
      "fetch failed: java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.",
    );
    expect(formatMobileLoginError(android, "zh-CN")).toContain("HTTPS 证书不被系统信任");
    expect(formatMobileLoginError(android, "zh-CN")).toContain("certificate_untrusted");
    expect(formatMobileLoginError(android, "en-US")).toContain("does not trust this instance's HTTPS certificate");

    const ios = new Error("fetch failed: The certificate for this server is invalid.");
    expect(formatMobileLoginError(ios, "en-US")).toContain("self-signed certificate or a private CA");
    expect(formatMobileLoginError(ios, "en-US")).toContain("certificate_untrusted");
  });

  test("separates a hostname mismatch from an unknown root", () => {
    const mismatch = new Error(
      "fetch failed: javax.net.ssl.SSLPeerUnverifiedException: Hostname 192.168.1.10 not verified: subjectAltName=DNS:notes.lan",
    );
    expect(formatMobileLoginError(mismatch, "zh-CN")).toContain("实例证书与所填地址不匹配");
    expect(formatMobileLoginError(mismatch, "zh-CN")).toContain("certificate_host_mismatch");
  });

  test("points at the scheme when the handshake fails", () => {
    const handshake = new Error("fetch failed: javax.net.ssl.SSLException: Unsupported or unrecognized SSL message");
    expect(formatMobileLoginError(handshake, "zh-CN")).toContain("HTTPS 握手失败");
    expect(formatMobileLoginError(handshake, "zh-CN")).toContain("tls_handshake_failed");
  });

  test("keeps refused, unresolved and timed-out connections distinguishable", () => {
    const refused = new Error("fetch failed: java.net.ConnectException: Failed to connect to /10.0.0.2:8443");
    expect(formatMobileLoginError(refused, "en-US")).toContain("Could not connect to the instance");
    expect(formatMobileLoginError(refused, "en-US")).toContain("connection_refused");

    const unresolved = new Error("fetch failed: java.net.UnknownHostException: Unable to resolve host \"notes.lan\"");
    expect(formatMobileLoginError(unresolved, "en-US")).toContain("dns_resolution_failed");

    const timeout = new Error("fetch failed: java.net.SocketTimeoutException: connect timed out");
    expect(formatMobileLoginError(timeout, "en-US")).toContain("connection_timeout");
  });

  test("quotes the platform text when no rule matches a transport failure", () => {
    const unmatched = new Error("fetch failed: unexpected native transport failure");
    expect(formatMobileLoginError(unmatched, "en-US"))
      .toBe("Could not connect to the instance: connection refused, name resolution failed, or timed out. Check the port, that the service is running, and that the phone can reach the address.\nnetwork_error · fetch failed: unexpected native transport failure");
  });

  test("leaves non-transport errors on the generic copy", () => {
    expect(describeNativeFetchFailure(new Error("Something else"))).toBeNull();
    expect(describeNativeFetchFailure(new TypeError("Network request failed"))).toBeNull();
    expect(formatMobileLoginError(new Error("Database locked"), "en-US"))
      .toBe("Sign-in failed. Try again later.\nunexpected_login_error");
  });

  test("offers certificate details only for certificate failures", () => {
    expect(isCertificateTrustFailure(new Error(
      "fetch failed: java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.",
    ))).toBe(true);
    expect(isCertificateTrustFailure(new Error(
      "fetch failed: javax.net.ssl.SSLPeerUnverifiedException: Hostname 10.0.0.2 not verified:",
    ))).toBe(true);
    expect(isCertificateTrustFailure(new Error(
      "fetch failed: javax.net.ssl.SSLException: Unsupported or unrecognized SSL message",
    ))).toBe(false);
    expect(isCertificateTrustFailure(new ApiRequestError("Unauthorized", 401))).toBe(false);
    expect(isCertificateTrustFailure(new TypeError("Failed to fetch"))).toBe(false);
  });
});
