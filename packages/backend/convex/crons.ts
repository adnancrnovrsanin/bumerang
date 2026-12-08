import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("time engine tick", { minutes: 1 }, internal.timeEngine.tick, {});

export default crons;
