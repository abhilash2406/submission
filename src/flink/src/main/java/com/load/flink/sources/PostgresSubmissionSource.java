package com.load.flink.sources;

import com.load.flink.model.SubmissionEvent;
import org.apache.flink.api.common.state.ListState;
import org.apache.flink.api.common.state.ListStateDescriptor;
import org.apache.flink.api.common.typeinfo.Types;
import org.apache.flink.runtime.state.FunctionInitializationContext;
import org.apache.flink.runtime.state.FunctionSnapshotContext;
import org.apache.flink.streaming.api.checkpoint.CheckpointedFunction;
import org.apache.flink.streaming.api.functions.source.RichSourceFunction;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Continuously reads committed form submissions from PostgreSQL without Kafka.
 * Checkpoints a safe high-watermark cursor via {@link CheckpointedFunction} and sweeps with a
 * bounded overlap window so concurrent out-of-order commits are never skipped.
 */
public class PostgresSubmissionSource extends RichSourceFunction<SubmissionEvent> implements CheckpointedFunction {
    private static final long serialVersionUID = 1L;
    private static final int BATCH_SIZE = 500;

    private static final String POLL_SQL =
            "SELECT id, form_id, created_at "
                    + "FROM submissions "
                    + "WHERE (created_at > ? OR (created_at = ? AND id > ?)) "
                    + "ORDER BY created_at ASC, id ASC "
                    + "LIMIT ?";

    private final String jdbcUrl;
    private final String dbUser;
    private final String dbPassword;
    private final long pollIntervalMs;
    private final long overlapLookbackMs;
    private final long maxIterations;

    private volatile boolean running = true;
    private transient ListState<Long> cursorState;
    private volatile long lastMaxCreatedAtMs = 0L;

    public PostgresSubmissionSource(
            String jdbcUrl,
            String dbUser,
            String dbPassword,
            long pollIntervalMs,
            long overlapLookbackMs) {
        this(jdbcUrl, dbUser, dbPassword, pollIntervalMs, overlapLookbackMs, Long.MAX_VALUE);
    }

    public PostgresSubmissionSource(
            String jdbcUrl,
            String dbUser,
            String dbPassword,
            long pollIntervalMs,
            long overlapLookbackMs,
            long maxIterations) {
        this.jdbcUrl = jdbcUrl;
        this.dbUser = dbUser;
        this.dbPassword = dbPassword;
        this.pollIntervalMs = pollIntervalMs;
        this.overlapLookbackMs = overlapLookbackMs;
        this.maxIterations = maxIterations;
    }

    @Override
    public void initializeState(FunctionInitializationContext context) throws Exception {
        ListStateDescriptor<Long> descriptor =
                new ListStateDescriptor<>("pg-submission-watermark-ms", Types.LONG);
        cursorState = context.getOperatorStateStore().getListState(descriptor);

        if (context.isRestored()) {
            for (Long restoredMs : cursorState.get()) {
                if (restoredMs != null && restoredMs > lastMaxCreatedAtMs) {
                    lastMaxCreatedAtMs = restoredMs;
                }
            }
        }
    }

    @Override
    public void snapshotState(FunctionSnapshotContext context) throws Exception {
        cursorState.clear();
        cursorState.add(lastMaxCreatedAtMs);
    }

    @Override
    public void run(SourceContext<SubmissionEvent> ctx) throws Exception {
        System.out.println("[PostgresSubmissionSource] run() entered, maxIterations=" + maxIterations);
        long iterations = 0L;

        try (Connection connection = DriverManager.getConnection(jdbcUrl, dbUser, dbPassword);
             PreparedStatement stmt = connection.prepareStatement(POLL_SQL)) {

            while (running && iterations < maxIterations) {
                iterations++;
                long sweepStartMs = Math.max(0L, lastMaxCreatedAtMs - overlapLookbackMs);
                Timestamp cursorTs = Timestamp.from(Instant.ofEpochMilli(sweepStartMs));
                long cursorId = 0L;
                long sweepTotal = 0L;

                while (running) {
                    stmt.setTimestamp(1, cursorTs);
                    stmt.setTimestamp(2, cursorTs);
                    stmt.setLong(3, cursorId);
                    stmt.setInt(4, BATCH_SIZE);

                    List<SubmissionEvent> batch = new ArrayList<>(BATCH_SIZE);
                    Timestamp batchLastTs = cursorTs;
                    long batchLastId = cursorId;

                    try (ResultSet rs = stmt.executeQuery()) {
                        while (rs.next()) {
                            long id = rs.getLong("id");
                            String formId = rs.getString("form_id");
                            Timestamp createdAt = rs.getTimestamp("created_at");
                            long createdAtMs = createdAt.getTime();
                            batch.add(new SubmissionEvent(id, formId, createdAtMs));
                            batchLastTs = createdAt;
                            batchLastId = id;
                        }
                    }

                    if (!batch.isEmpty()) {
                        sweepTotal += batch.size();
                        synchronized (ctx.getCheckpointLock()) {
                            for (SubmissionEvent event : batch) {
                                ctx.collectWithTimestamp(event, event.getCreatedAtEpochMs());
                                if (event.getCreatedAtEpochMs() > lastMaxCreatedAtMs) {
                                    lastMaxCreatedAtMs = event.getCreatedAtEpochMs();
                                }
                            }
                        }
                        cursorTs = batchLastTs;
                        cursorId = batchLastId;
                    }

                    if (batch.size() < BATCH_SIZE) {
                        break;
                    }
                }

                System.out.println("[PostgresSubmissionSource] Poll iteration=" + iterations
                        + " fetchedRows=" + sweepTotal + " maxCreatedAtMs=" + lastMaxCreatedAtMs);

                if (running && iterations < maxIterations) {
                    Thread.sleep(pollIntervalMs);
                }
            }
        }
    }

    @Override
    public void cancel() {
        running = false;
    }
}
