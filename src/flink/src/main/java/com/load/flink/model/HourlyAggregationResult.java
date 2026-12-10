package com.load.flink.model;

import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;

/**
 * Aggregated hourly submission count per form produced by Apache Flink tumbling windows.
 */
public class HourlyAggregationResult implements Serializable {
    private static final long serialVersionUID = 1L;

    private String formId;
    private long windowStartMs;
    private long windowEndMs;
    private String hourIso;
    private long submissionCount;

    public HourlyAggregationResult() {
    }

    public HourlyAggregationResult(String formId, long windowStartMs, long windowEndMs, long submissionCount) {
        this.formId = formId;
        this.windowStartMs = windowStartMs;
        this.windowEndMs = windowEndMs;
        this.hourIso = Instant.ofEpochMilli(windowStartMs).toString();
        this.submissionCount = submissionCount;
    }

    public String getFormId() {
        return formId;
    }

    public void setFormId(String formId) {
        this.formId = formId;
    }

    public long getWindowStartMs() {
        return windowStartMs;
    }

    public void setWindowStartMs(long windowStartMs) {
        this.windowStartMs = windowStartMs;
        this.hourIso = Instant.ofEpochMilli(windowStartMs).toString();
    }

    public long getWindowEndMs() {
        return windowEndMs;
    }

    public void setWindowEndMs(long windowEndMs) {
        this.windowEndMs = windowEndMs;
    }

    public String getHourIso() {
        return hourIso;
    }

    public void setHourIso(String hourIso) {
        this.hourIso = hourIso;
    }

    public long getSubmissionCount() {
        return submissionCount;
    }

    public void setSubmissionCount(long submissionCount) {
        this.submissionCount = submissionCount;
    }

    public String toJson() {
        return String.format(
                "{\"form_id\":\"%s\",\"hour\":\"%s\",\"submission_count\":%d}",
                escapeJson(formId),
                escapeJson(hourIso),
                submissionCount
        );
    }

    private static String escapeJson(String value) {
        if (value == null) {
            return "";
        }
        return value.replace("\\", "\\\\").replace("\"", "\\\"");
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof HourlyAggregationResult that)) {
            return false;
        }
        return windowStartMs == that.windowStartMs
                && windowEndMs == that.windowEndMs
                && submissionCount == that.submissionCount
                && Objects.equals(formId, that.formId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(formId, windowStartMs, windowEndMs, submissionCount);
    }

    @Override
    public String toString() {
        return toJson();
    }
}
