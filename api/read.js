/* /api/read — reads a food photo, a label or a results sheet. Runs on Vercel's server, never
   in the browser. Plain JavaScript for the same reason as chat.js. */
import { handle } from "../server/read.js";

export const POST = (request) => handle(request, process.env);
