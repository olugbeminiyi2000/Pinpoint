-- Extras on a comment (D-108, D-156): links and small images added after it was made, each with
-- who added it and when, and the project's most extras on one comment (5 to start, 0 to 20). An
-- image's bytes are kept where pictures are, under storage_key, and count toward the space.
CREATE TABLE [extra] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [comment_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [kind] nvarchar(32) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [url] nvarchar(max) COLLATE Latin1_General_100_BIN2 NULL,
  [label] nvarchar(max) NULL,
  [storage_key] nvarchar(max) COLLATE Latin1_General_100_BIN2 NULL,
  [width] int NULL,
  [height] int NULL,
  [bytes] int NULL,
  [added_by] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [added_key_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NULL,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  CONSTRAINT [extra_comment_id_comment_id_fk] FOREIGN KEY ([comment_id]) REFERENCES [comment]([id]) ON DELETE CASCADE,
  CONSTRAINT [extra_added_by_person_id_fk] FOREIGN KEY ([added_by]) REFERENCES [person]([id]),
  CONSTRAINT [extra_added_key_id_access_key_id_fk] FOREIGN KEY ([added_key_id]) REFERENCES [access_key]([id])
);
--> statement-breakpoint
CREATE INDEX [extra_comment] ON [extra] ([comment_id], [created_at]);--> statement-breakpoint
ALTER TABLE [project] ADD [extras_most] int NOT NULL CONSTRAINT [project_extras_most_default] DEFAULT 5;
