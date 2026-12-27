/* /api/chat — runs on Vercel's server, never in the browser.
   Plain JavaScript on purpose: Vercel compiles .ts files here with the project's own
   TypeScript, and this project's version is newer than Vercel's tool supports. Its time limit is set in vercel.json. */
import { handle } from "../server/chat.js";

export const GET = (request) => handle(request, process.env);
export const POST = (request) => handle(request, process.env);
