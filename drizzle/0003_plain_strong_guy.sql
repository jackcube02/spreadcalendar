CREATE TABLE `notepads` (
	`owner` text PRIMARY KEY NOT NULL,
	`content` text NOT NULL,
	`size` integer NOT NULL,
	`revision` integer NOT NULL
);
