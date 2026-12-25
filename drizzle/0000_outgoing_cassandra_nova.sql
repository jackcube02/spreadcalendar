CREATE TABLE `histories` (
	`owner` text PRIMARY KEY NOT NULL,
	`rev` integer NOT NULL,
	`token` text NOT NULL,
	`past` text NOT NULL,
	`future` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `schedules` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`author` text NOT NULL,
	`name` text NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	`color` integer NOT NULL,
	`done` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `by_end_date` ON `schedules` (`end`);