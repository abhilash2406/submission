package com.load.flink;

import com.load.flink.jobs.HourlySubmissionAggregationJob;
import com.load.flink.model.HourlyAggregationResult;
import com.load.flink.model.SubmissionEvent;
import org.apache.flink.api.common.restartstrategy.RestartStrategies;
import org.apache.flink.streaming.api.datastream.DataStream;
import org.apache.flink.streaming.api.datastream.SingleOutputStreamOperator;
import org.apache.flink.streaming.api.environment.StreamExecutionEnvironment;
import org.apache.flink.streaming.api.functions.sink.SinkFunction;
import org.apache.flink.streaming.api.functions.source.SourceFunction;
import org.apache.flink.streaming.api.watermark.Watermark;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HourlyAggregationPipelineTest {
    private static final List<HourlyAggregationResult> EMITTED_UPDATES = new CopyOnWriteArrayList<>();
    private static final Map<String, Long> LATEST_BY_WINDOW = new ConcurrentHashMap<>();
    private static final List<SubmissionEvent> DROPPED_LATE_EVENTS = new CopyOnWriteArrayList<>();

    @BeforeEach
    void resetCollectors() {
        EMITTED_UPDATES.clear();
        LATEST_BY_WINDOW.clear();
        DROPPED_LATE_EVENTS.clear();
    }

    @Test
    void aggregatesMultipleFormsAndWindowBoundariesWithLiveUpdates() throws Exception {
        StreamExecutionEnvironment env = StreamExecutionEnvironment.createLocalEnvironment(1);
        env.setRestartStrategy(RestartStrategies.noRestart());

        long h10_05 = Instant.parse("2026-12-09T10:05:00Z").toEpochMilli();
        long h10_59 = Instant.parse("2026-12-09T10:59:59.999Z").toEpochMilli();
        long h11_00 = Instant.parse("2026-12-09T11:00:00.000Z").toEpochMilli();

        List<SubmissionEvent> events = List.of(
                new SubmissionEvent(1L, "contact-form", h10_05),
                new SubmissionEvent(2L, "feedback-form", h10_05 + 1000L),
                // Duplicate ID (e.g. from source overlap poll) must be deduplicated
                new SubmissionEvent(1L, "contact-form", h10_05),
                new SubmissionEvent(3L, "contact-form", h10_59),
                new SubmissionEvent(4L, "contact-form", h11_00)
        );

        SingleOutputStreamOperator<HourlyAggregationResult> pipeline =
                HourlySubmissionAggregationJob.buildPipeline(
                        env.fromCollection(events),
                        10_000L,
                        300_000L,
                        0L
                );

        pipeline.addSink(new UpsertCollectingSink());
        env.execute("Multi-Form and Boundary Test");

        // Verify live incremental progression for contact-form 10:00Z (1 -> 2)
        List<Long> contact10Counts = EMITTED_UPDATES.stream()
                .filter(r -> "contact-form".equals(r.getFormId())
                        && "2026-12-09T10:00:00Z".equals(r.getHourIso()))
                .map(HourlyAggregationResult::getSubmissionCount)
                .toList();
        assertTrue(contact10Counts.contains(1L));
        assertTrue(contact10Counts.contains(2L));

        assertEquals(2L, LATEST_BY_WINDOW.get("contact-form|2026-12-09T10:00:00Z"));
        assertEquals(1L, LATEST_BY_WINDOW.get("contact-form|2026-12-09T11:00:00Z"));
        assertEquals(1L, LATEST_BY_WINDOW.get("feedback-form|2026-12-09T10:00:00Z"));
    }

    @Test
    void processesLateEventsWithinAllowedLatenessAndRoutesTooLateEventsToSideOutput() throws Exception {
        StreamExecutionEnvironment env = StreamExecutionEnvironment.createLocalEnvironment(1);
        env.setRestartStrategy(RestartStrategies.noRestart());

        long h10_15 = Instant.parse("2026-12-09T10:15:00Z").toEpochMilli();
        long h10_45_late = Instant.parse("2026-12-09T10:45:00Z").toEpochMilli();
        long h10_30_tooLate = Instant.parse("2026-12-09T10:30:00Z").toEpochMilli();
        long h11_02 = Instant.parse("2026-12-09T11:02:00Z").toEpochMilli();
        long h11_10 = Instant.parse("2026-12-09T11:10:00Z").toEpochMilli();

        DataStream<SubmissionEvent> deterministicStream = env.addSource(
                new DeterministicWatermarkLateEventSource(
                        h10_15, h11_02, h10_45_late, h11_10, h10_30_tooLate
                )
        );

        SingleOutputStreamOperator<HourlyAggregationResult> pipeline =
                HourlySubmissionAggregationJob.aggregateByHourlyWindow(
                        deterministicStream,
                        300_000L,  // 5m allowed lateness (10:00-11:00 window closes at watermark 11:05:00Z)
                        0L
                );

        pipeline.addSink(new UpsertCollectingSink());
        pipeline.getSideOutput(HourlySubmissionAggregationJob.LATE_EVENTS_TAG)
                .addSink(new SideOutputSink());

        env.execute("Late Arriving Events Test");

        // h10_15 (1) + h10_45_late (1, arrives when watermark is 11:01:50Z < 11:05:00Z) = 2
        assertEquals(2L, LATEST_BY_WINDOW.get("contact-form|2026-12-09T10:00:00Z"));
        assertEquals(2L, LATEST_BY_WINDOW.get("contact-form|2026-12-09T11:00:00Z"));

        // h10_30_tooLate arrives after watermark 11:09:50Z (> 11:05:00Z), routed to side output
        assertEquals(1, DROPPED_LATE_EVENTS.size());
        assertEquals(5L, DROPPED_LATE_EVENTS.get(0).getId());
    }

    private static class DeterministicWatermarkLateEventSource implements SourceFunction<SubmissionEvent> {
        private final long h10_15;
        private final long h11_02;
        private final long h10_45_late;
        private final long h11_10;
        private final long h10_30_tooLate;
        private volatile boolean running = true;

        DeterministicWatermarkLateEventSource(
                long h10_15, long h11_02, long h10_45_late, long h11_10, long h10_30_tooLate) {
            this.h10_15 = h10_15;
            this.h11_02 = h11_02;
            this.h10_45_late = h10_45_late;
            this.h11_10 = h11_10;
            this.h10_30_tooLate = h10_30_tooLate;
        }

        @Override
        public void run(SourceContext<SubmissionEvent> ctx) {
            if (!running) {
                return;
            }
            ctx.collectWithTimestamp(new SubmissionEvent(1L, "contact-form", h10_15), h10_15);
            ctx.collectWithTimestamp(new SubmissionEvent(2L, "contact-form", h11_02), h11_02);
            // Watermark past 10:00-11:00 window end, inside 5m allowed lateness
            ctx.emitWatermark(new Watermark(Instant.parse("2026-12-09T11:01:50Z").toEpochMilli()));
            // Late-arriving event inside allowed lateness
            ctx.collectWithTimestamp(new SubmissionEvent(3L, "contact-form", h10_45_late), h10_45_late);
            ctx.collectWithTimestamp(new SubmissionEvent(4L, "contact-form", h11_10), h11_10);
            // Watermark past 11:05:00Z allowed lateness cutoff
            ctx.emitWatermark(new Watermark(Instant.parse("2026-12-09T11:09:50Z").toEpochMilli()));
            // Too-late event dropped into side output
            ctx.collectWithTimestamp(new SubmissionEvent(5L, "contact-form", h10_30_tooLate), h10_30_tooLate);
        }

        @Override
        public void cancel() {
            running = false;
        }
    }

    private static class UpsertCollectingSink implements SinkFunction<HourlyAggregationResult> {
        @Override
        public void invoke(HourlyAggregationResult value, Context context) {
            EMITTED_UPDATES.add(value);
            LATEST_BY_WINDOW.put(value.getFormId() + "|" + value.getHourIso(), value.getSubmissionCount());
        }
    }

    private static class SideOutputSink implements SinkFunction<SubmissionEvent> {
        @Override
        public void invoke(SubmissionEvent value, Context context) {
            DROPPED_LATE_EVENTS.add(value);
        }
    }
}
