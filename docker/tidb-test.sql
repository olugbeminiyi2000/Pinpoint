-- The tests' TiDB only (docker-compose.yml, D-129): run once when it first starts. The suite makes and
-- drops hundreds of databases, and TiDB keeps notes on each that it does not need for tests:
-- statistics it gathers by itself, and a summary of every statement, kept per database. With them,
-- its memory grew from run to run until its own memory guard stopped queries.
SET GLOBAL tidb_enable_auto_analyze = OFF;
SET GLOBAL tidb_enable_stmt_summary = OFF;
