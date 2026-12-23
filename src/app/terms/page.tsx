import type { Metadata } from "next";
import { InfoPage } from "@/components/InfoPage";

export const metadata: Metadata = { title: "Terms of use · Twiggy" };

export default function Terms() {
  return (
    <InfoPage title="Terms of use" intro="Please read these before using Twiggy Genie.">
      <section><h2 className="mb-1 text-lg font-semibold text-stone-900">A demonstration service</h2>
        <p>Twiggy Genie was built for the India AI Open competition. Restaurants, menus, prices and delivery are sample data. Orders are simulated: nothing is charged and nothing is delivered.</p></section>
      <section><h2 className="mb-1 text-lg font-semibold text-stone-900">Allergies and diet</h2>
        <p>Twiggy hides dishes whose listed allergens or diet type conflict with your profile. It can only act on the allergen information in its data. For any serious allergy, always confirm with a real restaurant.</p></section>
      <section><h2 className="mb-1 text-lg font-semibold text-stone-900">AI assistant</h2>
        <p>Genie is an AI system and can make mistakes. It cannot place an order without your explicit confirmation, and safety rules are enforced by the server independently of the AI.</p></section>
      <section><h2 className="mb-1 text-lg font-semibold text-stone-900">Fair use</h2><p>Automated access should use the documented API and MCP interface and respect rate limits.</p></section>
    </InfoPage>
  );
}
