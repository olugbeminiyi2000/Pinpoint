-- Pinpoint's own word index for search (13.2, D-149, D-151): each comment's words, folded and
-- stemmed by the server, with the weight of the best place each was found in (4 the title, 3 the
-- text, 2 the part's plain name, 1 a reply, the page or a file). The project is kept beside it, for
-- the list of the project's words that typos are matched against. The comments already there get
-- their words when the server starts (fillSearchWords).
CREATE TABLE "comment_word" (
	"comment_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"word" varchar(40) NOT NULL,
	"weight" smallint NOT NULL,
	CONSTRAINT "comment_word_comment_id_word_pk" PRIMARY KEY("comment_id","word")
);
--> statement-breakpoint
ALTER TABLE "comment_word" ADD CONSTRAINT "comment_word_comment_id_comment_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "comment_word_project_word" ON "comment_word" USING btree ("project_id","word");
