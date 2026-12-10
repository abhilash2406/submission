package com.load.flink.config;

import java.io.IOException;
import java.io.Serializable;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

/**
 * Loads PostgreSQL and Flink runtime configuration from environment variables or a local `.env` file
 * without hardcoding database credentials.
 */
public class FlinkJobConfig implements Serializable {
    private static final long serialVersionUID = 1L;

    private final String jdbcUrl;
    private final String dbUser;
    private final String dbPassword;
    private final long checkpointIntervalMs;
    private final String checkpointDirUri;
    private final long pollIntervalMs;
    private final long overlapLookbackMs;
    private final long watermarkOutOfOrdernessMs;
    private final long allowedLatenessMs;
    private final long triggerCoalesceMs;
    private final long maxPollIterations;

    public FlinkJobConfig(
            String jdbcUrl,
            String dbUser,
            String dbPassword,
            long checkpointIntervalMs,
            String checkpointDirUri,
            long pollIntervalMs,
            long overlapLookbackMs,
            long watermarkOutOfOrdernessMs,
            long allowedLatenessMs,
            long triggerCoalesceMs,
            long maxPollIterations) {
        this.jdbcUrl = jdbcUrl;
        this.dbUser = dbUser;
        this.dbPassword = dbPassword;
        this.checkpointIntervalMs = checkpointIntervalMs;
        this.checkpointDirUri = checkpointDirUri;
        this.pollIntervalMs = pollIntervalMs;
        this.overlapLookbackMs = overlapLookbackMs;
        this.watermarkOutOfOrdernessMs = watermarkOutOfOrdernessMs;
        this.allowedLatenessMs = allowedLatenessMs;
        this.triggerCoalesceMs = triggerCoalesceMs;
        this.maxPollIterations = maxPollIterations;
    }

    public static FlinkJobConfig fromEnvironment() {
        Map<String, String> env = loadMergedEnvironment();

        String databaseUrl = env.getOrDefault("DATABASE_URL", "").trim();
        String jdbcUrl;
        String dbUser;
        String dbPassword;

        if (!databaseUrl.isEmpty()) {
            URI uri = URI.create(databaseUrl);
            String host = uri.getHost();
            int port = uri.getPort() > 0 ? uri.getPort() : 5432;
            String dbName = uri.getPath() != null && uri.getPath().startsWith("/")
                    ? uri.getPath().substring(1)
                    : uri.getPath();
            String[] userInfo = uri.getUserInfo() != null ? uri.getUserInfo().split(":", 2) : new String[0];
            if (userInfo.length < 2 || host == null || dbName == null || dbName.isEmpty()) {
                throw new IllegalStateException("DATABASE_URL must include host, database name, user, and password");
            }
            jdbcUrl = "jdbc:postgresql://" + host + ":" + port + "/" + dbName;
            dbUser = userInfo[0];
            dbPassword = userInfo[1];
        } else {
            String host = requireEnv(env, "DB_HOST");
            String port = env.getOrDefault("DB_PORT", "5432").trim();
            String dbName = requireEnv(env, "DB_NAME");
            dbUser = requireEnv(env, "DB_USER");
            dbPassword = requireEnv(env, "DB_PASSWORD");
            jdbcUrl = "jdbc:postgresql://" + host + ":" + port + "/" + dbName;
        }

        long checkpointIntervalMs = parsePositiveLong(env.get("FLINK_CHECKPOINT_INTERVAL"), 60000L);
        String defaultCheckpointDir = Path.of("flink-checkpoints").toAbsolutePath().toUri().toString();
        String checkpointDirUri = env.getOrDefault("FLINK_CHECKPOINT_DIR", defaultCheckpointDir).trim();
        if (!checkpointDirUri.contains("://")) {
            checkpointDirUri = Path.of(checkpointDirUri).toAbsolutePath().toUri().toString();
        }

        long pollIntervalMs = parsePositiveLong(env.get("FLINK_POLL_INTERVAL_MS"), 500L);
        long overlapLookbackMs = parsePositiveLong(env.get("FLINK_OVERLAP_LOOKBACK_MS"), 5000L);
        long watermarkMs = parsePositiveLong(env.get("FLINK_WATERMARK_OUT_OF_ORDERNESS_MS"), 10000L);
        long allowedLatenessMs = parsePositiveLong(env.get("FLINK_ALLOWED_LATENESS_MS"), 300000L);
        long triggerCoalesceMs = parseNonNegativeLong(env.get("FLINK_TRIGGER_COALESCE_MS"), 250L);
        long maxPollIterations = parsePositiveLong(env.get("FLINK_MAX_POLL_ITERATIONS"), Long.MAX_VALUE);

        return new FlinkJobConfig(
                jdbcUrl,
                dbUser,
                dbPassword,
                checkpointIntervalMs,
                checkpointDirUri,
                pollIntervalMs,
                overlapLookbackMs,
                watermarkMs,
                allowedLatenessMs,
                triggerCoalesceMs,
                maxPollIterations
        );
    }

    private static Map<String, String> loadMergedEnvironment() {
        Map<String, String> merged = new HashMap<>();
        Path[] candidates = {
                Path.of(".env"),
                Path.of("..", "..", ".env")
        };

        for (Path candidate : candidates) {
            if (Files.isRegularFile(candidate)) {
                try {
                    for (String line : Files.readAllLines(candidate)) {
                        String trimmed = line.trim();
                        if (trimmed.isEmpty() || trimmed.startsWith("#")) {
                            continue;
                        }
                        int eqIdx = trimmed.indexOf('=');
                        if (eqIdx > 0) {
                            String key = trimmed.substring(0, eqIdx).trim();
                            String value = trimmed.substring(eqIdx + 1).trim();
                            merged.put(key, value);
                        }
                    }
                    break;
                } catch (IOException e) {
                    throw new IllegalStateException("Failed to read .env configuration file", e);
                }
            }
        }

        merged.putAll(System.getenv());
        return merged;
    }

    private static String requireEnv(Map<String, String> env, String key) {
        String value = env.get(key);
        if (value == null || value.trim().isEmpty()) {
            throw new IllegalStateException("Missing required environment variable: " + key);
        }
        return value.trim();
    }

    private static long parsePositiveLong(String raw, long defaultValue) {
        if (raw == null || raw.trim().isEmpty()) {
            return defaultValue;
        }
        long parsed = Long.parseLong(raw.trim());
        if (parsed <= 0) {
            throw new IllegalArgumentException("Expected positive integer configuration value");
        }
        return parsed;
    }

    private static long parseNonNegativeLong(String raw, long defaultValue) {
        if (raw == null || raw.trim().isEmpty()) {
            return defaultValue;
        }
        long parsed = Long.parseLong(raw.trim());
        if (parsed < 0) {
            throw new IllegalArgumentException("Expected non-negative integer configuration value");
        }
        return parsed;
    }

    public String getJdbcUrl() {
        return jdbcUrl;
    }

    public String getDbUser() {
        return dbUser;
    }

    public String getDbPassword() {
        return dbPassword;
    }

    public long getCheckpointIntervalMs() {
        return checkpointIntervalMs;
    }

    public String getCheckpointDirUri() {
        return checkpointDirUri;
    }

    public long getPollIntervalMs() {
        return pollIntervalMs;
    }

    public long getOverlapLookbackMs() {
        return overlapLookbackMs;
    }

    public long getWatermarkOutOfOrdernessMs() {
        return watermarkOutOfOrdernessMs;
    }

    public long getAllowedLatenessMs() {
        return allowedLatenessMs;
    }

    public long getTriggerCoalesceMs() {
        return triggerCoalesceMs;
    }

    public long getMaxPollIterations() {
        return maxPollIterations;
    }
}
