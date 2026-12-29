-- Appearance (D-180): each person's light or dark choice and main colour, kept on the server so the
-- inbox and the widget follow one choice. Null: like the computer, and Pinpoint's own blue.
ALTER TABLE [person] ADD [theme] nvarchar(8) COLLATE Latin1_General_100_BIN2 NULL;--> statement-breakpoint
ALTER TABLE [person] ADD [accent] nvarchar(7) COLLATE Latin1_General_100_BIN2 NULL;
