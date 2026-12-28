/* /api/garmin — fetches your Garmin figures. Runs on Vercel's server, never in the browser.
   Plain JavaScript for the same reason as chat.js. */
import { handle } from "../server/garmin.js";

export const GET = (request) => handle(request, process.env);
export const POST = (request) => handle(request, process.env);
