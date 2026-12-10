package com.load.flink.windows;

import com.load.flink.model.SubmissionEvent;
import org.apache.flink.api.common.state.ValueState;
import org.apache.flink.api.common.state.ValueStateDescriptor;
import org.apache.flink.api.common.typeinfo.Types;
import org.apache.flink.streaming.api.windowing.triggers.Trigger;
import org.apache.flink.streaming.api.windowing.triggers.TriggerResult;
import org.apache.flink.streaming.api.windowing.windows.TimeWindow;

/**
 * Event-time window trigger that emits live updates when new submissions arrive
 * (optionally throttled via processing-time coalescing), fires on window watermark completion,
 * and re-fires on late-arriving events within allowed lateness.
 */
public class LiveHourlyWindowTrigger extends Trigger<SubmissionEvent, TimeWindow> {
    private static final long serialVersionUID = 1L;

    private final long coalesceIntervalMs;
    private final ValueStateDescriptor<Long> nextEmitTimerDesc =
            new ValueStateDescriptor<>("next-emit-processing-time", Types.LONG);

    public LiveHourlyWindowTrigger(long coalesceIntervalMs) {
        this.coalesceIntervalMs = Math.max(0L, coalesceIntervalMs);
    }

    public static LiveHourlyWindowTrigger immediate() {
        return new LiveHourlyWindowTrigger(0L);
    }

    public static LiveHourlyWindowTrigger throttled(long coalesceIntervalMs) {
        return new LiveHourlyWindowTrigger(coalesceIntervalMs);
    }

    @Override
    public TriggerResult onElement(
            SubmissionEvent element,
            long timestamp,
            TimeWindow window,
            TriggerContext ctx) throws Exception {
        ctx.registerEventTimeTimer(window.maxTimestamp());

        // Late-arriving element (watermark already passed window end): emit updated aggregate immediately
        if (window.maxTimestamp() <= ctx.getCurrentWatermark()) {
            return TriggerResult.FIRE;
        }

        if (coalesceIntervalMs == 0L) {
            return TriggerResult.FIRE;
        }

        ValueState<Long> timerState = ctx.getPartitionedState(nextEmitTimerDesc);
        Long scheduledTimer = timerState.value();
        if (scheduledTimer == null) {
            long fireAt = ctx.getCurrentProcessingTime() + coalesceIntervalMs;
            ctx.registerProcessingTimeTimer(fireAt);
            timerState.update(fireAt);
        }
        return TriggerResult.CONTINUE;
    }

    @Override
    public TriggerResult onProcessingTime(
            long time,
            TimeWindow window,
            TriggerContext ctx) throws Exception {
        ValueState<Long> timerState = ctx.getPartitionedState(nextEmitTimerDesc);
        timerState.clear();
        return TriggerResult.FIRE;
    }

    @Override
    public TriggerResult onEventTime(
            long time,
            TimeWindow window,
            TriggerContext ctx) throws Exception {
        if (time == window.maxTimestamp()) {
            ValueState<Long> timerState = ctx.getPartitionedState(nextEmitTimerDesc);
            Long scheduledTimer = timerState.value();
            if (scheduledTimer != null) {
                ctx.deleteProcessingTimeTimer(scheduledTimer);
                timerState.clear();
            }
            return TriggerResult.FIRE;
        }
        return TriggerResult.CONTINUE;
    }

    @Override
    public void clear(TimeWindow window, TriggerContext ctx) throws Exception {
        ctx.deleteEventTimeTimer(window.maxTimestamp());
        ValueState<Long> timerState = ctx.getPartitionedState(nextEmitTimerDesc);
        Long scheduledTimer = timerState.value();
        if (scheduledTimer != null) {
            ctx.deleteProcessingTimeTimer(scheduledTimer);
            timerState.clear();
        }
    }
}
