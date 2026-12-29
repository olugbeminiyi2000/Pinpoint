-- The page in the person's colour too (D-183): a soft tint of their main colour on every background.
ALTER TABLE `person` ADD COLUMN `tint` tinyint(1) NOT NULL DEFAULT 0;
