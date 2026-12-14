import { Logger } from "@nestjs/common";

// Keep test output readable: Nest's logger is silenced. Tests that care about
// log calls spy on Logger.prototype directly.
Logger.overrideLogger(false);
