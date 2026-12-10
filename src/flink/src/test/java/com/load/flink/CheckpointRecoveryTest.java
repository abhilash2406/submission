package com.load.flink;

import com.load.flink.jobs.HourlySubmissionAggregationJob;
import com.load.flink.model.HourlyAggregationResult;
import com.load.flink.model.SubmissionEvent;
import org.apache.flink.api.common.state.CheckpointListener;
import org.apache.flink.api.common.state.ListState;
import org.apache.flink.api.common.state.ListStateDescriptor;
import org.apache.flink.api.common.typeinfo.Types;
import org.apache.flink.runtime.state.FunctionInitializationContext;
import org.apache.flink.runtime.state.FunctionSnapshotContext;
import org.apache.flink.streaming.api.checkpoint.CheckpointedFunction;
import org.apache.flink.streaming.api.datastream.SingleOutputStreamOperator;
import org.apache.flink.streaming.api.environment.StreamExecutionEnvironment;
import org.apache.flink.streaming.api.functions.sink.SinkFunction;
import org.apache.flink.streaming.api.functions.source.RichSourceFunction;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CheckpointRecoveryTest {
    private static final Map<String, Long> SINK_UPSERT_STORE = new ConcurrentHashMap<>();
    private static final AtomicInteger MAX_ATTEMPT_OBSERVED = new AtomicInteger(0);
    private static final AtomicBoolean RESTORED_FROM_CHECKPOINT = new AtomicBoolean(false);
    private static final AtomicLong CHECKPOINT_FILES_ON_DISK = new AtomicLong(0L);

    @BeforeEach
    void resetState() {
        SINK_UPSERT_STORE.clear();
        MAX_ATTEMPT_OBSERVED.set(0);
        RESTORED_FROM_CHECKPOINT.set(false);
        CHECKPOINT_FILES_ON_DISK.set(0L);
    }

    @Test
    void restoresPersistentCheckpointAfterCrashWithoutLosingOrDoubleCountingEvents(
            @TempDir Path checkpointDir) throws Exception {
        StreamExecutionEnvironment env = StreamExecutionEnvironment.createLocalEnvironment(1);

        HourlySubmissionAggregationJob.configureCheckpointingAndRecovery(
                env,
                100L,
                checkpointDir.toUri().toString()
        );

        SingleOutputStreamOperator<HourlyAggregationResult> pipeline =
                HourlySubmissionAggregationJob.buildPipeline(
                        env.addSource(new FailingCheckpointedSource(checkpointDir.toString())),
                        10_000L,
                        300_000L,
                        0L
                );

        pipeline.addSink(new IdempotentMemoryUpsertSink());
        env.execute("Checkpoint Crash Recovery Test");

        // Verify failure, restart, state restoration, and persistent checkpoint metadata on disk
        assertTrue(MAX_ATTEMPT_OBSERVED.get() >= 1, "Expected restart after simulated failure");
        assertTrue(RESTORED_FROM_CHECKPOINT.get(), "Expected operator state to restore from checkpoint");
        assertTrue(
                CHECKPOINT_FILES_ON_DISK.get() > 0L,
                "Expected persistent checkpoint files on disk prior to job completion"
        );

        // 20 total unique events (1..10 before checkpoint + overlap replay + 11..20 after crash)
        assertEquals(20L, SINK_UPSERT_STORE.get("contact-form|2026-12-09T10:00:00Z"));
    }

    /**
     * Emits events 1..10, waits for a completed persistent checkpoint on disk, emits 11..13, then
     * crashes on attempt 0. On attempt 1, restores checkpointed offset and replays 3 prior events
     * to verify EventIdDeduplicator + restored window state prevent double-counting.
     */
    private static class FailingCheckpointedSource
            extends RichSourceFunction<SubmissionEvent>
            implements CheckpointedFunction, CheckpointListener {
        private static final long serialVersionUID = 1L;

        private final String checkpointDirPath;
        private transient ListState<Integer> emittedCountState;
        private volatile int nextIndexToEmit = 1;
        private volatile boolean running = true;
        private volatile boolean checkpointCompleted = false;

        FailingCheckpointedSource(String checkpointDirPath) {
            this.checkpointDirPath = checkpointDirPath;
        }

        @Override
        public void initializeState(FunctionInitializationContext context) throws Exception {
            emittedCountState = context.getOperatorStateStore().getListState(
                    new ListStateDescriptor<>("next-index", Types.INT)
            );
            if (context.isRestored()) {
                RESTORED_FROM_CHECKPOINT.set(true);
                int restoredNext = 1;
                for (Integer value : emittedCountState.get()) {
                    if (value != null && value > restoredNext) {
                        restoredNext = value;
                    }
                }
                // Replay up to 3 already-checkpointed events to simulate overlap window after recovery
                nextIndexToEmit = Math.max(1, restoredNext - 3);
            }
        }

        @Override
        public void snapshotState(FunctionSnapshotContext context) throws Exception {
            emittedCountState.clear();
            emittedCountState.add(nextIndexToEmit);
        }

        @Override
        public void notifyCheckpointComplete(long checkpointId) {
            try (var stream = Files.walk(Path.of(checkpointDirPath))) {
                long files = stream.filter(Files::isRegularFile).count();
                CHECKPOINT_FILES_ON_DISK.updateAndGet(prev -> Math.max(prev, files));
            } catch (IOException ignored) {
            }
            checkpointCompleted = true;
        }

        @Override
        public void run(SourceContext<SubmissionEvent> ctx) throws Exception {
            int attempt = getRuntimeContext().getAttemptNumber();
            MAX_ATTEMPT_OBSERVED.updateAndGet(prev -> Math.max(prev, attempt));

            long baseTs = Instant.parse("2026-12-09T10:10:00Z").toEpochMilli();

            if (attempt == 0) {
                for (int i = 1; i <= 10 && running; i++) {
                    synchronized (ctx.getCheckpointLock()) {
                        ctx.collectWithTimestamp(
                                new SubmissionEvent(i, "contact-form", baseTs + i * 1000L),
                                baseTs + i * 1000L
                        );
                        nextIndexToEmit = i + 1;
                    }
                }

                long waitStart = System.currentTimeMillis();
                while (!checkpointCompleted && System.currentTimeMillis() - waitStart < 10000L) {
                    Thread.sleep(25L);
                }
                if (!checkpointCompleted) {
                    throw new AssertionError("Timed out waiting for checkpoint completion");
                }

                for (int i = 11; i <= 13 && running; i++) {
                    synchronized (ctx.getCheckpointLock()) {
                        ctx.collectWithTimestamp(
                                new SubmissionEvent(i, "contact-form", baseTs + i * 1000L),
                                baseTs + i * 1000L
                        );
                        nextIndexToEmit = i + 1;
                    }
                }

                throw new RuntimeException("Simulated Flink TaskManager crash mid-stream");
            }

            while (running && nextIndexToEmit <= 20) {
                int id = nextIndexToEmit;
                synchronized (ctx.getCheckpointLock()) {
                    ctx.collectWithTimestamp(
                            new SubmissionEvent(id, "contact-form", baseTs + id * 1000L),
                            baseTs + id * 1000L
                    );
                    nextIndexToEmit = id + 1;
                }
            }
        }

        @Override
        public void cancel() {
            running = false;
        }
    }

    private static class IdempotentMemoryUpsertSink implements SinkFunction<HourlyAggregationResult> {
        @Override
        public void invoke(HourlyAggregationResult value, Context context) {
            SINK_UPSERT_STORE.put(
                    value.getFormId() + "|" + value.getHourIso(),
                    value.getSubmissionCount()
            );
        }
    }
}
