/** Chat with Genie from the terminal:  npx tsx scripts/chat.ts '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru"}' "msg1" "msg2" ... */
import { GenieChat, evalToken } from "./lib/genieClient";
const base = process.env.BASE_URL ?? "http://localhost:3000";
const [profileJson, ...turns] = process.argv.slice(2);
const token = await evalToken(base, JSON.parse(profileJson));
const chat = new GenieChat(base, token);
for (const t of turns) {
  console.log(`\n👤 ${t}`);
  const r = await chat.say(t);
  for (const c of r.toolCalls) {
    const o: any = c.output;
    console.log(`   🔧 ${c.name}(${JSON.stringify(c.input)}) → ${o?.ok === false ? "✗ " + (o.error?.code ?? "") : "✓"} ${c.ms}ms`);
  }
  console.log(`🤖 ${r.text || "(no text)"}${r.error ? "\n   ⚠ " + r.error : ""}   [${r.steps} steps, ${r.latencyMs}ms, ${r.usage?.inputTokens ?? "?"}+${r.usage?.outputTokens ?? "?"} tok, ${r.model ?? "?"}]`);
}
