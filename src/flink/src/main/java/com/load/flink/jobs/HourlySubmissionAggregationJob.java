package com.load.flink.jobs;

import com.load.flink.config.FlinkJobConfig;
import com.load.flink.model.HourlyAggregationResult;
import com.load.flink.model.SubmissionEvent;
import com.load.flink.sinks.PostgresHourlyAggregateSink;
import com.load.flink.sources.EventIdDeduplicator;
import com.load.flink.sources.PostgresSubmissionSource;
import com.load.flink.windows.HourlyCountAggregator;
import com.load.flink.windows.HourlyWindowResultFunction;
import com.load.flink.windows.LiveHourlyWindowTrigger;
import org.apache.flink.api.common.eventtime.WatermarkStrategy;
import org.apache.flink.api.common.restartstrategy.RestartStrategies;
import org.apache.flink.api.common.time.Time;
import org.apache.flink.configuration.Configuration;
import org.apache.flink.runtime.state.hashmap.HashMapStateBackend;
import org.apache.flink.streaming.api.CheckpointingMode;
import org.apache.flink.streaming.api.datastream.DataStream;
import org.apache.flink.streaming.api.datastream.SingleOutputStreamOperator;
import org.apache.flink.streaming.api.environment.CheckpointConfig.ExternalizedCheckpointCleanup;
import org.apache.flink.streaming.api.environment.StreamExecutionEnvironment;
import org.apache.flink.streaming.api.windowing.assigners.TumblingEventTimeWindows;
import org.apache.flink.util.OutputTag;

import java.time.Duration;

/**
 * Entry point for the Apache Flink streaming job that computes live hourly submission counts per form
 * from PostgreSQL with persistent checkpointing and crash recovery.
 */
public class HourlySubmissionAggregationJob {
    public static final OutputTag<SubmissionEvent> LATE_EVENTS_TAG =
            new OutputTag<>("late-submissions") {
            };

    public static void configureCheckpointingAndRecovery(
            StreamExecutionEnvironment env,
            long checkpointIntervalMs,
            String checkpointDirUri) {
        env.enableCheckpointing(checkpointIntervalMs, CheckpointingMode.EXACTLY_ONCE);
        env.setStateBackend(new HashMapStateBackend());
        env.getCheckpointConfig().setCheckpointStorage(checkpointDirUri);
        env.getCheckpointConfig().setMinPauseBetweenCheckpoints(500L);
        env.getCheckpointConfig().setCheckpointTimeout(30000L);
        env.getCheckpointConfig().setExternalizedCheckpointCleanup(
                ExternalizedCheckpointCleanup.RETAIN_ON_CANCELLATION
        );
        env.setRestartStrategy(RestartStrategies.fixedDelayRestart(3, Time.seconds(2)));
    }

    public static SingleOutputStreamOperator<HourlyAggregationResult> buildPipeline(
            DataStream<SubmissionEvent> rawEvents,
            long watermarkOutOfOrdernessMs,
            long allowedLatenessMs,
            long triggerCoalesceMs) {
        WatermarkStrategy<SubmissionEvent> watermarkStrategy = WatermarkStrategy
                .<SubmissionEvent>forBoundedOutOfOrderness(Duration.ofMillis(watermarkOutOfOrdernessMs))
                .withTimestampAssigner((event, recordTimestamp) -> event.getCreatedAtEpochMs())
                .withIdleness(Duration.ofSeconds(5));

        DataStream<SubmissionEvent> watermarked = rawEvents
                .keyBy(SubmissionEvent::getId)
                .process(new EventIdDeduplicator())
                .name("submission-id-deduplicator")
                .assignTimestampsAndWatermarks(watermarkStrategy)
                .name("submission-event-time-watermarks");

        return aggregateByHourlyWindow(watermarked, allowedLatenessMs, triggerCoalesceMs);
    }

    public static SingleOutputStreamOperator<HourlyAggregationResult> aggregateByHourlyWindow(
            DataStream<SubmissionEvent> watermarkedEvents,
            long allowedLatenessMs,
            long triggerCoalesceMs) {
        return watermarkedEvents
                .keyBy(SubmissionEvent::getFormId)
                .window(TumblingEventTimeWindows.of(Duration.ofHours(1)))
                .trigger(new LiveHourlyWindowTrigger(triggerCoalesceMs))
                .allowedLateness(Duration.ofMillis(allowedLatenessMs))
                .sideOutputLateData(LATE_EVENTS_TAG)
                .aggregate(new HourlyCountAggregator(), new HourlyWindowResultFunction())
                .name("hourly-form-submission-aggregation");
    }

    public static void main(String[] args) throws Exception {
        FlinkJobConfig config = FlinkJobConfig.fromEnvironment();
        System.out.println("[FlinkJob] Starting with jdbcUrl=" + config.getJdbcUrl()
                + ", checkpointIntervalMs=" + config.getCheckpointIntervalMs()
                + ", maxPollIterations=" + config.getMaxPollIterations()
                + ", checkpointDir=" + config.getCheckpointDirUri());
        StreamExecutionEnvironment env = StreamExecutionEnvironment.getExecutionEnvironment(new Configuration());
        env.setParallelism(1);

        configureCheckpointingAndRecovery(
                env,
                config.getCheckpointIntervalMs(),
                config.getCheckpointDirUri()
        );

        DataStream<SubmissionEvent> sourceStream = env
                .addSource(new PostgresSubmissionSource(
                        config.getJdbcUrl(),
                        config.getDbUser(),
                        config.getDbPassword(),
                        config.getPollIntervalMs(),
                        config.getOverlapLookbackMs(),
                        config.getMaxPollIterations()
                ))
                .name("postgres-submissions-source");

        SingleOutputStreamOperator<HourlyAggregationResult> aggregatedStream = buildPipeline(
                sourceStream,
                config.getWatermarkOutOfOrdernessMs(),
                config.getAllowedLatenessMs(),
                config.getTriggerCoalesceMs()
        );

        aggregatedStream
                .addSink(new PostgresHourlyAggregateSink(
                        config.getJdbcUrl(),
                        config.getDbUser(),
                        config.getDbPassword()
                ))
                .name("postgres-hourly-aggregates-sink");

        aggregatedStream.print("hourly-aggregate");
        aggregatedStream.getSideOutput(LATE_EVENTS_TAG).print("late-dropped-event");

        env.execute("Live Hourly Form Submission Aggregation");
    }
}
