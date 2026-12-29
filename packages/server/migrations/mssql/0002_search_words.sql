-- Pinpoint's own word index for search (13.2, D-149, D-151): each comment's words, folded and
-- stemmed by the server, with the weight of the best place each was found in (4 the title, 3 the
-- text, 2 the part's plain name, 1 a reply, the page or a file). The project is kept beside it, for
-- the list of the project's words that typos are matched against. The comments already there get
-- their words when the server starts (fillSearchWords).
CREATE TABLE [comment_word] (
  [comment_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [project_id] nvarchar(36) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [word] nvarchar(40) COLLATE Latin1_General_100_BIN2 NOT NULL,
  [weight] smallint NOT NULL,
  CONSTRAINT [comment_word_comment_id_word_pk] PRIMARY KEY ([comment_id], [word]),
  CONSTRAINT [comment_word_comment_id_comment_id_fk] FOREIGN KEY ([comment_id]) REFERENCES [comment]([id]) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX [comment_word_project_word] ON [comment_word] ([project_id], [word]);
