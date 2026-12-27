CREATE TABLE anf_free_receipts (
    request_id char(64) PRIMARY KEY,
    reference varchar(24) UNIQUE NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS anf_ticket_receipts (
    ticket_hash char(64) PRIMARY KEY,
    reference varchar(24) NOT NULL REFERENCES anf_free_receipts(reference)
);
