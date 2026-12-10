package com.load.flink.windows;

import com.load.flink.model.HourlyAggregationResult;
import org.apache.flink.streaming.api.functions.windowing.ProcessWindowFunction;
import org.apache.flink.streaming.api.windowing.windows.TimeWindow;
import org.apache.flink.util.Collector;

/**
 * Attaches form key and tumbling window bounds to each incremental count emitted by {@link HourlyCountAggregator}.
 */
public class HourlyWindowResultFunction
        extends ProcessWindowFunction<Long, HourlyAggregationResult, String, TimeWindow> {
    private static final long serialVersionUID = 1L;

    @Override
    public void process(
            String formId,
            ProcessWindowFunction<Long, HourlyAggregationResult, String, TimeWindow>.Context context,
            Iterable<Long> counts,
            Collector<HourlyAggregationResult> out) {
        long count = counts.iterator().next();
        TimeWindow window = context.window();
        out.collect(new HourlyAggregationResult(formId, window.getStart(), window.getEnd(), count));
    }
}
