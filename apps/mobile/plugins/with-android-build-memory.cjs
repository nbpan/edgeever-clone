const { withGradleProperties } = require("expo/config-plugins");

/**
 * The generated Android project ships the React Native defaults
 * (`-Xmx2048m -XX:MaxMetaspaceSize=512m`). A release build of this app also runs KSP and
 * lint per module (`:expo-updates:kspReleaseKotlin` is the first to fail), and 512 MiB of
 * metaspace is not enough: the Kotlin daemon dies with `OutOfMemoryError: Metaspace` and
 * Gradle keeps waiting on it, so the build hangs instead of reporting the failure.
 *
 * Raise both limits, and give the Kotlin compile daemon its own budget because it does not
 * inherit `org.gradle.jvmargs` unless told to.
 */
const GRADLE_JVM_ARGS = "-Xmx4g -XX:MaxMetaspaceSize=1536m -Dfile.encoding=UTF-8";
const KOTLIN_DAEMON_JVM_ARGS = "-Xmx3g -XX:MaxMetaspaceSize=1g";

const setProperty = (properties, key, value) => {
  const existing = properties.find((entry) => entry.type === "property" && entry.key === key);
  if (existing) {
    existing.value = value;
    return;
  }
  properties.push({ type: "property", key, value });
};

module.exports = (config) =>
  withGradleProperties(config, (gradleProperties) => {
    setProperty(gradleProperties.modResults, "org.gradle.jvmargs", GRADLE_JVM_ARGS);
    setProperty(gradleProperties.modResults, "kotlin.daemon.jvmargs", KOTLIN_DAEMON_JVM_ARGS);
    return gradleProperties;
  });
module.exports.GRADLE_JVM_ARGS = GRADLE_JVM_ARGS;
module.exports.KOTLIN_DAEMON_JVM_ARGS = KOTLIN_DAEMON_JVM_ARGS;
