package com.load.flink.windows;

import com.load.flink.model.SubmissionEvent;
import org.apache.flink.api.common.functions.AggregateFunction;

/**
 * Incrementally counts submission events inside each hourly tumbling window without buffering elements.
 */
public class HourlyCountAggregator implements AggregateFunction<SubmissionEvent, Long, Long> {
    private static final long serialVersionUID = 1L;

    @Override
    public Long createAccumulator() {
        return 0L;
    }

    @Override
    public Long add(SubmissionEvent value, Long accumulator) {
        return accumulator + 1L;
    }

    @Override
    public Long getResult(Long accumulator) {
        return accumulator;
    }

    @Override
    public Long merge(Long a, Long b) {
        return a + b;
    }
}
