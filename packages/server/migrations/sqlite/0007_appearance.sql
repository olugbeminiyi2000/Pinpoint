-- Appearance (D-180): each person's light or dark choice and main colour, kept on the server so the
-- inbox and the widget follow one choice. Null: like the computer, and Pinpoint's own blue.
ALTER TABLE "person" ADD COLUMN "theme" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "accent" text;
