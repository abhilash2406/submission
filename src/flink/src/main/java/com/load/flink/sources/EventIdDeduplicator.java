package com.load.flink.sources;

import com.load.flink.model.SubmissionEvent;
import org.apache.flink.api.common.state.StateTtlConfig;
import org.apache.flink.api.common.state.ValueState;
import org.apache.flink.api.common.state.ValueStateDescriptor;
import org.apache.flink.api.common.time.Time;
import org.apache.flink.api.common.typeinfo.Types;
import org.apache.flink.configuration.Configuration;
import org.apache.flink.streaming.api.functions.KeyedProcessFunction;
import org.apache.flink.util.Collector;

/**
 * Filters duplicate {@link SubmissionEvent}s caused by overlap lookback polling or checkpoint replay
 * using Flink keyed {@link ValueState} with a 24-hour TTL.
 */
public class EventIdDeduplicator extends KeyedProcessFunction<Long, SubmissionEvent, SubmissionEvent> {
    private static final long serialVersionUID = 1L;

    private transient ValueState<Boolean> seenState;

    @Override
    public void open(Configuration parameters) {
        StateTtlConfig ttlConfig = StateTtlConfig.newBuilder(Time.hours(24))
                .setUpdateType(StateTtlConfig.UpdateType.OnCreateAndWrite)
                .setStateVisibility(StateTtlConfig.StateVisibility.NeverReturnExpired)
                .build();

        ValueStateDescriptor<Boolean> descriptor =
                new ValueStateDescriptor<>("seen-submission-id", Types.BOOLEAN);
        descriptor.enableTimeToLive(ttlConfig);
        seenState = getRuntimeContext().getState(descriptor);
    }

    @Override
    public void processElement(
            SubmissionEvent event,
            KeyedProcessFunction<Long, SubmissionEvent, SubmissionEvent>.Context ctx,
            Collector<SubmissionEvent> out) throws Exception {
        if (Boolean.TRUE.equals(seenState.value())) {
            return;
        }
        seenState.update(Boolean.TRUE);
        out.collect(event);
    }
}
