"use client";

import Script from "next/script";
import { useState } from "react";

type Signer = new (options: { url: string; allowRedirect: boolean }) => { open(): void };

export default function RecordingSignature({ agreementId }: { agreementId: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [producerUrl, setProducerUrl] = useState("");
  const [ready, setReady] = useState(false);
  const endpoint = "/api/admin/agreements/" + encodeURIComponent(agreementId) + "/recording-signature";

  async function prepare() {
    if (!file || busy) return;
    if (file.size > 2_000_000) { setMessage("Choose a PDF of 2 MB or less."); return; }
    setBusy(true);
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/pdf" }, body: file });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to prepare the letter.");
      setMessage("Recording letter prepared. Share the private agreement link with the client.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to prepare the letter."); }
    finally { setBusy(false); }
  }

  async function sign() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.url) throw new Error(data.error || "The producer signature is unavailable.");
      setProducerUrl(data.url);
      setMessage("");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to open the letter."); }
    finally { setBusy(false); }
  }

  return <div onClick={event => event.stopPropagation()}>
    <label>Completed recording and production letter
      <input type="file" accept="application/pdf" onChange={event => setFile(event.target.files?.[0] || null)} />
    </label>
    <button type="button" className="journeyLinkButton" disabled={busy || !file} onClick={prepare}>Prepare for client and producer signatures</button>
    {producerUrl ? <>
      <Script src="https://static.signwell.com/assets/embedded.js" onReady={() => setReady(true)}
        onError={() => setMessage("The signature form could not load. Refresh to try again.")} />
      <button type="button" disabled={!ready} className="journeyLinkButton" onClick={() => {
        const Embed = (window as typeof window & { SignWellEmbed?: Signer }).SignWellEmbed;
        if (Embed) new Embed({ url: producerUrl, allowRedirect: false }).open();
      }}>Review and sign as producer</button>
    </> : <button type="button" className="journeyLinkButton" disabled={busy} onClick={sign}>Access my producer signature</button>}
    {message && <p role="status">{message}</p>}
  </div>;
}
