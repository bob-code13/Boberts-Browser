// All attachment bytes are inspected before persistence; never trust client MIME metadata.
export const IMAGE_BODY_LIMIT = 400 * 1024;
export const BLOCKED = "No Beykert!";
const categories = ["Hate", "SelfHarm", "Sexual", "Violence"];
const maxBytes = 256 * 1024;
export async function moderateImage(value, fetcher = fetch, env = process.env) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.length > Math.ceil(maxBytes / 3) * 4 + 23) throw Error(BLOCKED);
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) throw Error(BLOCKED);
  const bytes = Buffer.from(match[1], "base64");
  if (bytes.length > maxBytes || bytes.length < 4 || bytes.toString("base64") !== match[1] ||
      bytes[0] !== 255 || bytes[1] !== 216 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw Error(BLOCKED);
  try {
    const url = new URL(env.CONTENT_SAFETY_ENDPOINT);
    if (url.protocol !== "https:" || !url.hostname.endsWith(".cognitiveservices.azure.com") || url.username || url.password || !env.CONTENT_SAFETY_KEY) throw Error();
    const response = await fetcher(new URL("/contentsafety/image:analyze?api-version=2024-09-01", url), {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", "Ocp-Apim-Subscription-Key": env.CONTENT_SAFETY_KEY },
      body: JSON.stringify({image:{content:match[1]}, categories, outputType:"FourSeverityLevels"})
    });
    if (!response.ok) throw Error();
    const {categoriesAnalysis: scores} = await response.json();
    if (!Array.isArray(scores) || scores.length !== categories.length ||
      !categories.every(category => scores.filter(s => s.category === category && s.severity === 0).length === 1)) throw Error();
    return match[1];
  } catch { throw Error(BLOCKED); }
}
