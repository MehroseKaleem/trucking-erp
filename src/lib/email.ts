import "server-only";

/**
 * Send an email reminder. Uses Resend (https://resend.com) when RESEND_API_KEY and EMAIL_FROM are set.
 * Without them, reminders still appear in the app and the email is skipped (returns false).
 */
export async function sendEmail(msg: { to: string; subject: string; text: string }): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [msg.to], subject: msg.subject, text: msg.text }),
    });
    if (!res.ok) console.error("email failed", res.status, await res.text().catch(() => ""));
    return res.ok;
  } catch (e) {
    console.error("email failed", e);
    return false;
  }
}

export function emailConfigured() {
  return !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}
