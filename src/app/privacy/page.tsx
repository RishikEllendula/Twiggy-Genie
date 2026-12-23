import type { Metadata } from "next";
import { InfoPage } from "@/components/InfoPage";

export const metadata: Metadata = { title: "Privacy · Twiggy" };

export default function Privacy() {
  return (
    <InfoPage title="Privacy" intro="What Twiggy Genie stores and who it talks to. This is a demonstration product, so we keep this short and specific.">
      <section><h2 className="mb-1 text-lg font-semibold text-stone-900">What we store</h2>
        <p>Your name, diet, allergies, city, delivery address and map pin, your budget, your cart and your simulated orders. Passwords are stored only as a salted hash. Session and API tokens are stored only as a SHA-256 hash.</p></section>
      <section><h2 className="mb-1 text-lg font-semibold text-stone-900">Third parties</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li><b>AI models.</b> Your chat messages, preferences and the menu data Genie reads are sent to Google Gemini or Groq to generate replies.</li>
          <li><b>Maps.</b> When you use the map, your browser requests map tiles from OpenStreetMap (or Esri for satellite view) and looks up addresses with OpenStreetMap Nominatim, which receive the coordinates you are viewing.</li>
          <li><b>Weather.</b> Your city centre (not your pin) is sent to Open-Meteo to suggest weather-appropriate food.</li>
          <li><b>Voice.</b> If you use the microphone, your browser&apos;s own speech service transcribes it. Twiggy never receives the audio.</li>
        </ul></section>
      <section><h2 className="mb-1 text-lg font-semibold text-stone-900">No payments</h2><p>Twiggy takes no payment details and delivers no food. Orders are simulated.</p></section>
      <section><h2 className="mb-1 text-lg font-semibold text-stone-900">Your control</h2><p>You can edit your preferences at any time. Guest and test accounts can be deleted on request through the project repository.</p></section>
    </InfoPage>
  );
}
