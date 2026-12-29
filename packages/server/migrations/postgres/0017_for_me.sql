-- For you (D-175): the comments that tag a person are read by who was tagged, so the thread
-- lines are found by the person they name, not by reading every line.
CREATE INDEX "event_to_person" ON "event" USING btree ("to_person_id");
