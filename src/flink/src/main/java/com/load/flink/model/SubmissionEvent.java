package com.load.flink.model;

import java.io.Serializable;
import java.util.Objects;

/**
 * Immutable-style Flink POJO representing a committed form submission from PostgreSQL.
 */
public class SubmissionEvent implements Serializable {
    private static final long serialVersionUID = 1L;

    private long id;
    private String formId;
    private long createdAtEpochMs;
    private long createdAtMicros;

    public SubmissionEvent() {
    }

    public SubmissionEvent(long id, String formId, long createdAtEpochMs) {
        this(id, formId, createdAtEpochMs, createdAtEpochMs * 1000L);
    }

    public SubmissionEvent(long id, String formId, long createdAtEpochMs, long createdAtMicros) {
        this.id = id;
        this.formId = formId;
        this.createdAtEpochMs = createdAtEpochMs;
        this.createdAtMicros = createdAtMicros;
    }

    public long getId() {
        return id;
    }

    public void setId(long id) {
        this.id = id;
    }

    public String getFormId() {
        return formId;
    }

    public void setFormId(String formId) {
        this.formId = formId;
    }

    public long getCreatedAtEpochMs() {
        return createdAtEpochMs;
    }

    public void setCreatedAtEpochMs(long createdAtEpochMs) {
        this.createdAtEpochMs = createdAtEpochMs;
    }

    public long getCreatedAtMicros() {
        return createdAtMicros;
    }

    public void setCreatedAtMicros(long createdAtMicros) {
        this.createdAtMicros = createdAtMicros;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof SubmissionEvent that)) {
            return false;
        }
        return id == that.id
                && createdAtEpochMs == that.createdAtEpochMs
                && createdAtMicros == that.createdAtMicros
                && Objects.equals(formId, that.formId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id, formId, createdAtEpochMs, createdAtMicros);
    }

    @Override
    public String toString() {
        return "SubmissionEvent{id=" + id + ", formId='" + formId + "', createdAtEpochMs=" + createdAtEpochMs + "}";
    }
}
