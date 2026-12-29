-- Pinpoint's tables on SQL Server (D-131): the same tables, columns, rules and indexes as the Postgres
-- migrations 0000 to 0012 together, in SQL Server's words. Ids are nvarchar(36) in the uuid shape;
-- lists and documents are JSON text in nvarchar(max); times are datetime2(3) in UTC; true and false
-- are bit. Every text column compares byte for byte (Latin1_General_100_BIN2), as Postgres does:
-- "Ada" and "ada" are two names, whatever the database's own collation is.
--
-- Two differences, because SQL Server is stricter than the others:
--   - a unique rule counts empty (NULL) values as equal, so the rule on a role's key, which is empty
--     for roles a person made, covers only the roles that have one ("where [key] is not null");
--   - a row may be reached by only one chain of "delete it too" rules. Three tables had two chains,
--     and lose the shorter one; each row still goes when what it belongs to goes, through the other:
--       invite, through its role (the role goes with its project);
--       deployed_commit, through its deploy (the deploy goes with its environment);
--       access_key keeps "goes with its project", and a key's role is let go of by the store before
--       the role is deleted (sql-store.ts, deleteRole), where the others set it empty by themselves.
CREATE TABLE [project] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [key] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [name] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [allowed_origins] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT N'[]',
  [shared_folders] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT N'[]',
  [next_comment_number] int NOT NULL DEFAULT 1,
  [comment_max_chars] int NOT NULL DEFAULT 5000,
  [comments_per_day] int DEFAULT 100,
  [space_limit_bytes] bigint NOT NULL DEFAULT 1073741824,
  [fixed_pictures_keep_days] int,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  CONSTRAINT [project_key_unique] UNIQUE([key])
);
--> statement-breakpoint
CREATE TABLE [environment] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [project_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [name] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [base_url] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [live_commit] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [live_since] datetime2(3),
  CONSTRAINT [environment_project_id_project_id_fk] FOREIGN KEY ([project_id]) REFERENCES [project]([id]) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX [environment_project_name] ON [environment] ([project_id], [name]);
--> statement-breakpoint
CREATE TABLE [person] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [email] nvarchar(320) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [name] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [password_hash] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [owner] bit NOT NULL DEFAULT 0,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  [disabled_at] datetime2(3),
  CONSTRAINT [person_email_unique] UNIQUE([email])
);
--> statement-breakpoint
CREATE TABLE [session] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [person_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [token_hash] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  [expires_at] datetime2(3) NOT NULL,
  CONSTRAINT [session_token_hash_unique] UNIQUE([token_hash]),
  CONSTRAINT [session_person_id_person_id_fk] FOREIGN KEY ([person_id]) REFERENCES [person]([id]) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE [password_reset] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [person_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [token_hash] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  [expires_at] datetime2(3) NOT NULL,
  [used_at] datetime2(3),
  CONSTRAINT [password_reset_token_hash_unique] UNIQUE([token_hash]),
  CONSTRAINT [password_reset_person_id_person_id_fk] FOREIGN KEY ([person_id]) REFERENCES [person]([id]) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE [role] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [project_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [key] nvarchar(255) COLLATE Latin1_General_100_BIN2,
  [name] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [permissions] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  CONSTRAINT [role_project_id_project_id_fk] FOREIGN KEY ([project_id]) REFERENCES [project]([id]) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX [role_project_name] ON [role] ([project_id], [name]);
--> statement-breakpoint
CREATE UNIQUE INDEX [role_project_key] ON [role] ([project_id], [key]) WHERE [key] IS NOT NULL;
--> statement-breakpoint
CREATE TABLE [membership] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [project_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [person_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [role_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  CONSTRAINT [membership_project_id_project_id_fk] FOREIGN KEY ([project_id]) REFERENCES [project]([id]) ON DELETE CASCADE,
  CONSTRAINT [membership_person_id_person_id_fk] FOREIGN KEY ([person_id]) REFERENCES [person]([id]) ON DELETE CASCADE,
  CONSTRAINT [membership_role_id_role_id_fk] FOREIGN KEY ([role_id]) REFERENCES [role]([id]) ON DELETE NO ACTION
);
--> statement-breakpoint
CREATE UNIQUE INDEX [membership_project_person] ON [membership] ([project_id], [person_id]);
--> statement-breakpoint
CREATE INDEX [membership_person] ON [membership] ([person_id]);
--> statement-breakpoint
CREATE TABLE [access_key] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [project_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [person_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [role_id] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  [role_name] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [name] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [hint] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [token_hash] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  [last_used_at] datetime2(3),
  [ends_at] datetime2(3),
  [turned_off_at] datetime2(3),
  [turned_off_by] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  CONSTRAINT [access_key_token_hash_unique] UNIQUE([token_hash]),
  CONSTRAINT [access_key_project_id_project_id_fk] FOREIGN KEY ([project_id]) REFERENCES [project]([id]) ON DELETE CASCADE,
  CONSTRAINT [access_key_person_id_person_id_fk] FOREIGN KEY ([person_id]) REFERENCES [person]([id]) ON DELETE NO ACTION,
  CONSTRAINT [access_key_role_id_role_id_fk] FOREIGN KEY ([role_id]) REFERENCES [role]([id]) ON DELETE NO ACTION,
  CONSTRAINT [access_key_turned_off_by_person_id_fk] FOREIGN KEY ([turned_off_by]) REFERENCES [person]([id]) ON DELETE NO ACTION
);
--> statement-breakpoint
CREATE INDEX [access_key_project_person] ON [access_key] ([project_id], [person_id]);
--> statement-breakpoint
CREATE TABLE [comment] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [project_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [number] int NOT NULL,
  [client_id] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [environment_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [commit] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [changed] bit NOT NULL,
  [author_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [author_key_id] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  [kind] nvarchar(32) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [status] nvarchar(32) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT N'open',
  [title] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [text] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [page_url] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [page_path] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [page_title] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [viewport] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [browser] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [app_context] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [anchor] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [plain_name] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [tag] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [code_location] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [requests] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [errors] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [steps] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [claimed_by] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  [claimed_key_id] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  [fix_commit] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [screen_left_out] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  [updated_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  CONSTRAINT [comment_number_positive] CHECK ([number] > 0),
  CONSTRAINT [comment_project_id_project_id_fk] FOREIGN KEY ([project_id]) REFERENCES [project]([id]) ON DELETE CASCADE,
  CONSTRAINT [comment_environment_id_environment_id_fk] FOREIGN KEY ([environment_id]) REFERENCES [environment]([id]) ON DELETE NO ACTION,
  CONSTRAINT [comment_author_id_person_id_fk] FOREIGN KEY ([author_id]) REFERENCES [person]([id]) ON DELETE NO ACTION,
  CONSTRAINT [comment_author_key_id_access_key_id_fk] FOREIGN KEY ([author_key_id]) REFERENCES [access_key]([id]) ON DELETE NO ACTION,
  CONSTRAINT [comment_claimed_by_person_id_fk] FOREIGN KEY ([claimed_by]) REFERENCES [person]([id]) ON DELETE NO ACTION,
  CONSTRAINT [comment_claimed_key_id_access_key_id_fk] FOREIGN KEY ([claimed_key_id]) REFERENCES [access_key]([id]) ON DELETE NO ACTION
);
--> statement-breakpoint
CREATE UNIQUE INDEX [comment_project_number] ON [comment] ([project_id], [number]);
--> statement-breakpoint
CREATE UNIQUE INDEX [comment_project_client] ON [comment] ([project_id], [client_id]);
--> statement-breakpoint
CREATE TABLE [event] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [comment_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [actor_person_id] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  [actor_key_id] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  [type] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [text] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [from_status] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [to_status] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [commit] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  [seq] int NOT NULL DEFAULT 0,
  CONSTRAINT [event_comment_id_comment_id_fk] FOREIGN KEY ([comment_id]) REFERENCES [comment]([id]) ON DELETE CASCADE,
  CONSTRAINT [event_actor_person_id_person_id_fk] FOREIGN KEY ([actor_person_id]) REFERENCES [person]([id]) ON DELETE NO ACTION,
  CONSTRAINT [event_actor_key_id_access_key_id_fk] FOREIGN KEY ([actor_key_id]) REFERENCES [access_key]([id]) ON DELETE NO ACTION
);
--> statement-breakpoint
CREATE UNIQUE INDEX [event_comment_seq] ON [event] ([comment_id], [seq]);
--> statement-breakpoint
CREATE TABLE [picture] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [comment_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [kind] nvarchar(32) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [storage_key] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [width] int NOT NULL,
  [height] int NOT NULL,
  [bytes] int NOT NULL,
  [mixed] bit NOT NULL DEFAULT 0,
  [removed_at] datetime2(3),
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  CONSTRAINT [picture_comment_id_comment_id_fk] FOREIGN KEY ([comment_id]) REFERENCES [comment]([id]) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX [picture_comment_kind] ON [picture] ([comment_id], [kind]);
--> statement-breakpoint
CREATE TABLE [change_record] (
  [seq] bigint IDENTITY(1,1) NOT NULL PRIMARY KEY,
  [project_id] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  [by_person_id] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  [what] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [about_person_id] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  [role] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [before] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [note] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  CONSTRAINT [change_record_project_id_project_id_fk] FOREIGN KEY ([project_id]) REFERENCES [project]([id]) ON DELETE CASCADE,
  CONSTRAINT [change_record_by_person_id_person_id_fk] FOREIGN KEY ([by_person_id]) REFERENCES [person]([id]) ON DELETE NO ACTION,
  CONSTRAINT [change_record_about_person_id_person_id_fk] FOREIGN KEY ([about_person_id]) REFERENCES [person]([id]) ON DELETE NO ACTION
);
--> statement-breakpoint
CREATE INDEX [change_record_project] ON [change_record] ([project_id], [seq]);
--> statement-breakpoint
CREATE TABLE [invite] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [project_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [role_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [token_hash] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [made_by] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  [expires_at] datetime2(3) NOT NULL,
  [used_at] datetime2(3),
  [used_by] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  [cancelled_at] datetime2(3),
  CONSTRAINT [invite_token_hash_unique] UNIQUE([token_hash]),
  CONSTRAINT [invite_project_id_project_id_fk] FOREIGN KEY ([project_id]) REFERENCES [project]([id]) ON DELETE NO ACTION,
  CONSTRAINT [invite_role_id_role_id_fk] FOREIGN KEY ([role_id]) REFERENCES [role]([id]) ON DELETE CASCADE,
  CONSTRAINT [invite_made_by_person_id_fk] FOREIGN KEY ([made_by]) REFERENCES [person]([id]) ON DELETE NO ACTION,
  CONSTRAINT [invite_used_by_person_id_fk] FOREIGN KEY ([used_by]) REFERENCES [person]([id]) ON DELETE NO ACTION
);
--> statement-breakpoint
CREATE TABLE [widget_token] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [project_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [person_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [origin] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [token_hash] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  [last_used_at] datetime2(3),
  [expires_at] datetime2(3) NOT NULL,
  [ended_at] datetime2(3),
  CONSTRAINT [widget_token_token_hash_unique] UNIQUE([token_hash]),
  CONSTRAINT [widget_token_project_id_project_id_fk] FOREIGN KEY ([project_id]) REFERENCES [project]([id]) ON DELETE CASCADE,
  CONSTRAINT [widget_token_person_id_person_id_fk] FOREIGN KEY ([person_id]) REFERENCES [person]([id]) ON DELETE NO ACTION
);
--> statement-breakpoint
CREATE INDEX [widget_token_project_person] ON [widget_token] ([project_id], [person_id]);
--> statement-breakpoint
CREATE TABLE [build] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [project_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [commit] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [changed] bit NOT NULL,
  [built_at] datetime2(3) NOT NULL,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  [updated_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  CONSTRAINT [build_project_id_project_id_fk] FOREIGN KEY ([project_id]) REFERENCES [project]([id]) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX [build_project_commit] ON [build] ([project_id], [commit]);
--> statement-breakpoint
CREATE TABLE [piece] (
  [fingerprint] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL PRIMARY KEY,
  [file] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [elements] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [no_root] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [created_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime()
);
--> statement-breakpoint
CREATE TABLE [build_file] (
  [build_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [file_code] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [file] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [piece_fingerprint] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL,
  CONSTRAINT [build_file_build_id_file_code_pk] PRIMARY KEY([build_id], [file_code]),
  CONSTRAINT [build_file_build_id_build_id_fk] FOREIGN KEY ([build_id]) REFERENCES [build]([id]) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX [build_file_piece] ON [build_file] ([piece_fingerprint]);
--> statement-breakpoint
CREATE TABLE [deploy] (
  [id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL DEFAULT lower(convert(nvarchar(36), newid())) PRIMARY KEY,
  [environment_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [commit] nvarchar(max) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [previous_commit] nvarchar(max) COLLATE Latin1_General_100_BIN2,
  [by_person_id] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  [by_key_id] nvarchar(36) COLLATE Latin1_General_100_BIN2,
  [deployed_at] datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  CONSTRAINT [deploy_environment_id_environment_id_fk] FOREIGN KEY ([environment_id]) REFERENCES [environment]([id]) ON DELETE CASCADE,
  CONSTRAINT [deploy_by_person_id_person_id_fk] FOREIGN KEY ([by_person_id]) REFERENCES [person]([id]) ON DELETE NO ACTION,
  CONSTRAINT [deploy_by_key_id_access_key_id_fk] FOREIGN KEY ([by_key_id]) REFERENCES [access_key]([id]) ON DELETE NO ACTION
);
--> statement-breakpoint
CREATE TABLE [deployed_commit] (
  [environment_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [commit] nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [deploy_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  CONSTRAINT [deployed_commit_environment_id_commit_pk] PRIMARY KEY([environment_id], [commit]),
  CONSTRAINT [deployed_commit_environment_id_environment_id_fk] FOREIGN KEY ([environment_id]) REFERENCES [environment]([id]) ON DELETE NO ACTION,
  CONSTRAINT [deployed_commit_deploy_id_deploy_id_fk] FOREIGN KEY ([deploy_id]) REFERENCES [deploy]([id]) ON DELETE CASCADE
);
