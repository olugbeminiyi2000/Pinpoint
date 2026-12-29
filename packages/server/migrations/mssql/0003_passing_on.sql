-- Passing a comment on (D-108, D-155): who each comment was last passed to, who each thread line
-- passed it to, and the project's most passes for one comment (null: no limit). The roles every
-- project started with that pass comments on by default (Admin, Developer, Reviewer) get the new
-- permission, as new projects' roles do. The list is searched as text, not with OPENJSON, which a
-- database kept at SQL Server 2014's level lacks: it must reach the start check's plain refusal (D-160).
ALTER TABLE [comment] ADD [passed_to] nvarchar(36) COLLATE Latin1_General_100_BIN2 NULL CONSTRAINT [comment_passed_to_person_id_fk] FOREIGN KEY REFERENCES [person]([id]);--> statement-breakpoint
ALTER TABLE [event] ADD [to_person_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NULL CONSTRAINT [event_to_person_id_person_id_fk] FOREIGN KEY REFERENCES [person]([id]);--> statement-breakpoint
ALTER TABLE [project] ADD [passes_most] int NULL;--> statement-breakpoint
UPDATE [role] SET [permissions] = JSON_MODIFY([permissions], 'append $', N'pass_on') WHERE [key] IN (N'admin', N'developer', N'reviewer') AND [permissions] NOT LIKE N'%"pass[_]on"%';
