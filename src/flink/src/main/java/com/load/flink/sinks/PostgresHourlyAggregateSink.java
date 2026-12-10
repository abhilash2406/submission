package com.load.flink.sinks;

import com.load.flink.model.HourlyAggregationResult;
import org.apache.flink.configuration.Configuration;
import org.apache.flink.streaming.api.functions.sink.RichSinkFunction;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.Timestamp;
import java.time.Instant;

/**
 * Idempotent PostgreSQL JDBC upsert sink writing live hourly aggregations into
 * {@code hourly_submission_aggregates}. Replaying identical window counts after checkpoint recovery
 * converges deterministically without double-counting.
 */
public class PostgresHourlyAggregateSink extends RichSinkFunction<HourlyAggregationResult> {
    private static final long serialVersionUID = 1L;

    private static final String UPSERT_SQL =
            "INSERT INTO hourly_submission_aggregates "
                    + "(form_id, window_start, window_end, submission_count, updated_at) "
                    + "VALUES (?, ?, ?, ?, NOW()) "
                    + "ON CONFLICT (form_id, window_start) "
                    + "DO UPDATE SET "
                    + "  window_end = EXCLUDED.window_end, "
                    + "  submission_count = EXCLUDED.submission_count, "
                    + "  updated_at = NOW()";

    private final String jdbcUrl;
    private final String dbUser;
    private final String dbPassword;

    private transient Connection connection;
    private transient PreparedStatement upsertStatement;

    public PostgresHourlyAggregateSink(String jdbcUrl, String dbUser, String dbPassword) {
        this.jdbcUrl = jdbcUrl;
        this.dbUser = dbUser;
        this.dbPassword = dbPassword;
    }

    @Override
    public void open(Configuration parameters) throws Exception {
        connection = DriverManager.getConnection(jdbcUrl, dbUser, dbPassword);
        upsertStatement = connection.prepareStatement(UPSERT_SQL);
    }

    @Override
    public void invoke(HourlyAggregationResult value, Context context) throws Exception {
        upsertStatement.setString(1, value.getFormId());
        upsertStatement.setTimestamp(2, Timestamp.from(Instant.ofEpochMilli(value.getWindowStartMs())));
        upsertStatement.setTimestamp(3, Timestamp.from(Instant.ofEpochMilli(value.getWindowEndMs())));
        upsertStatement.setLong(4, value.getSubmissionCount());
        upsertStatement.executeUpdate();
    }

    @Override
    public void close() throws Exception {
        if (upsertStatement != null) {
            upsertStatement.close();
        }
        if (connection != null) {
            connection.close();
        }
    }
}
