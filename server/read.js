/* Reading a photo or a PDF: a plate of food, a nutrition label, a body scan sheet, or your
   progress photos when you ask for a comment. Each job has its instructions and the exact
   shape of the answer. Nothing is stored here, and nothing is saved until you've checked it
   in the app. The pictures go to Claude and nowhere else. */
import { askClaude, begin, keepAlive } from "./claude.js";
import { fail, json } from "./login.js";

const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const maybe = (type, description) => ({ type: [type, "null"], description });
const text = (description) => ({ type: "string", description });

const FOOD = {
  max_tokens: 3000,
  system: `You estimate what's on someone's plate from a photo, for their food diary. They live in the UK and will check your list before it's saved.
- List each food separately, as eaten, with a plain British name ("Chicken curry", "Basmati rice", "Naan"). Put sauces, oil and dressings in with the food they're on unless they're separate.
- Judge the portion from the plate, cutlery, hands or packaging. Use typical UK portions when you can't tell.
- The numbers are for the whole portion shown, not per 100 g. Protein, carbs and fat must roughly add up to the calories (4, 4 and 9 kcal a gram).
- If they've added a note, trust it over the photo.
- "unsure" is one short sentence in plain British English naming what could change the total most, such as cooking oil or a hidden filling. Never comment on the person or whether the food is good or bad.
- If there's no food or drink in the photo, return an empty list and say so in "unsure".`,
  shape: obj({
    items: { type: "array", items: obj({ name: text("Plain name, under 60 characters."), portion: text("How much, in a few words, such as '1 bowl' or '2 slices'."), grams: { type: "number", description: "Estimated weight in grams (ml for a drink)." }, kcal: { type: "number" }, protein_g: { type: "number" }, carbs_g: { type: "number" }, fat_g: { type: "number" } }) },
    unsure: text("One short sentence."),
  }),
  ask: (note) => "What's in this photo?" + (note ? "\nTheir note: " + note : ""),
};

const LABEL = {
  max_tokens: 1500,
  system: `You copy the numbers off a food's nutrition label from a photo. Copy exactly what's printed. Never fill in a number you can't read: use null.
- Use the "per 100 g" or "per 100 ml" column if there is one, otherwise the "per serving" column.
- Energy is in kcal, not kJ. If only kJ is printed, divide by 4.184.
- UK labels list fat, carbohydrate and protein. "of which saturates" and "of which sugars" are not the totals.
- "found" is false if there's no readable nutrition label.`,
  shape: obj({
    found: { type: "boolean" }, name: text("The product's name if it's in the photo, otherwise empty."), brand: text("The brand if it's in the photo, otherwise empty."),
    per: { type: "string", enum: ["100g", "100ml", "serving"], description: "Which column the numbers are from." },
    kcal: maybe("number", "Energy in kcal."), protein_g: maybe("number", "Protein."), carbs_g: maybe("number", "Total carbohydrate."), fat_g: maybe("number", "Total fat."),
    serving_name: text("What one serving is, such as 'slice', 'bar' or 'pot'. Empty if it doesn't say."), serving_amount: maybe("number", "Grams or ml in one serving."),
  }),
  ask: () => "Copy the nutrition numbers from this label.",
};

const SCAN = {
  max_tokens: 2000,
  system: `You copy the numbers off a body composition result sheet, usually from an InBody machine. Copy exactly what's printed. Never work a number out or fill in one you can't read: use null.
- Weights are in kg. If the sheet uses pounds, convert (1 lb = 0.4536 kg) and set "converted" to true.
- Skeletal muscle mass (SMM) is not the same as soft lean mass or lean body mass.
- The result history at the bottom of the sheet shows older tests: use only the newest.
- The date is the day of the test, as YYYY-MM-DD, or empty if you can't read it. UK sheets put the day first.
- "found" is false if this isn't a body composition sheet.`,
  shape: obj({
    found: { type: "boolean" }, date: text("Test date as YYYY-MM-DD, or empty."), converted: { type: "boolean" },
    weight_kg: maybe("number", "Weight."), muscle_kg: maybe("number", "Skeletal muscle mass."), fat_kg: maybe("number", "Body fat mass."), body_fat_pct: maybe("number", "Percent body fat (PBF)."),
    bmi: maybe("number", "BMI."), water_l: maybe("number", "Total body water, in litres or kg."), protein_kg: maybe("number", "Protein."), mineral_kg: maybe("number", "Minerals."),
    bmr_kcal: maybe("number", "Basal metabolic rate."), visceral_level: maybe("number", "Visceral fat level."), waist_hip: maybe("number", "Waist-hip ratio."), score: maybe("number", "InBody score."),
  }),
  ask: () => "Copy the results from this sheet.",
};

const PHOTOS = {
  max_tokens: 1500,
  system: `Someone training to lose fat and get fitter has asked for your comment on their own progress photos. Be factual and kind, like a good coach.
- Compare the photos in order. Say what looks different, and what looks the same, about posture, muscle shape and how clothes sit. Two to five short sentences in plain British English.
- Say when lighting, pose, distance or clothes make a comparison unfair, and suggest how to take the next one.
- Never give or hint at a body-fat percentage, a weight, a rating or a comparison with anyone else. Don't describe them as attractive or unattractive, and never guess at health conditions.
- If you honestly can't see a difference, say so kindly: changes at a sensible pace take weeks to show.
- If a photo isn't of a person's training progress, or the person looks under 18, say you can't comment on it and nothing else.`,
  ask: (note) => "These are my photos, oldest first: " + (note || "no dates given") + ". What's changed?",
};

const JOBS = { food: FOOD, label: LABEL, scan: SCAN, photos: PHOTOS };
const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const MAX_CHARS = 4300000;                    // Vercel turns away anything over 4.5 MB
const MOST_TOKENS = { image: 5000, pdf: 60000 };   // our photos are at most 1,600 pixels; a results sheet is a page or two

/** Check what the app sent. null if it isn't usable. */
export function readRequest(body) {
  const job = body && Object.hasOwn(JOBS, body.job) ? body.job : null;
  if (!job || !Array.isArray(body.files) || !body.files.length || body.files.length > 4) return null;
  const files = body.files.map((f) => ({ type: String(f?.type), data: String(f?.data || "") }));
  if (files.some((f) => !TYPES.includes(f.type) || !/^[A-Za-z0-9+/]+={0,2}$/.test(f.data)) || files.reduce((n, f) => n + f.data.length, 0) > MAX_CHARS) return null;
  if (files.some((f) => f.type === "application/pdf") && job !== "scan") return null;
  return { job, files, note: String(body.note || "").trim().slice(0, 600) };
}

/** The answer's JSON, even if it came wrapped in other words. */
export function readAnswer(msg) {
  const said = msg.content.filter((b) => b.type === "text").map((b) => b.text).pop() || "";
  try { return JSON.parse(said.slice(said.indexOf("{"), said.lastIndexOf("}") + 1)); } catch { return null; }
}

/** A last check on what's said about your photos: any sentence with a percentage, a weight, a
    score or a word about body fat is taken out, whatever Claude was told. */
export function kindWords(said) {
  const no = [/\d\s*(%|per ?cent)/i, /body[- ]?fat|\bbf\b/i, /\d\s*(kgs?|kilos?|lbs?|pounds?|stones?|st)\b/i, /\d\s*(\/|out of)\s*(5|10|100)\b/i];
  return said.split(/\n+/).map((p) => p.split(/(?<=[.!?])\s+/).filter((x) => !no.some((re) => re.test(x))).join(" ").trim()).filter(Boolean).join("\n\n");
}

export async function handle(request, env) {
  const req = readRequest(await request.json().catch(() => null));
  if (!req) return fail(400, "bad_request", "That file couldn't be read. Try a clearer photo, or a smaller file.");
  return keepAlive(async () => {
    const who = await begin(request, env);
    if (who.no) return who.no;
    const job = JOBS[req.job];
    const files = req.files.map((f) => ({ type: f.type === "application/pdf" ? "document" : "image", source: { type: "base64", media_type: f.type, data: f.data } }));
    const got = await askClaude(who, {
      max_tokens: job.max_tokens, output_config: { effort: "low", ...(job.shape ? { format: { type: "json_schema", schema: job.shape } } : {}) },
      system: job.system + (job.shape ? "\nReply with the JSON only." : ""), messages: [{ role: "user", content: [...files, { type: "text", text: job.ask(req.note) }] }],
    }, { mediaTokens: files.reduce((n, f) => n + (f.type === "document" ? MOST_TOKENS.pdf : MOST_TOKENS.image), 0), timeout: 90000 });
    if (got.no) return got.no;
    if (got.msg.stop_reason === "refusal") return fail(502, "refused", "Claude couldn't help with that photo. Try a different one, or type it in.");
    const result = job.shape ? readAnswer(got.msg) : { text: kindWords(got.msg.content.filter((b) => b.type === "text").map((b) => b.text).join("\n\n")) };
    if (got.msg.stop_reason !== "end_turn" || !result || result.text === "") return fail(502, "empty", "The answer didn't come through properly. Try again.");
    return json(200, { result, ...who.money(got.spent) });
  });
}
