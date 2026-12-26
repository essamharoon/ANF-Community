CREATE TABLE anf_free_receipts (
    request_id char(64) PRIMARY KEY,
    reference varchar(24) UNIQUE NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
