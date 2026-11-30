import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Webhook } from "npm:svix@1.45.1";

type BounceEvent = {
  type: string;
  created_at: string;
  data?: {
    email_id?: string;
    to?: string[];
    tags?: Record<string, string>;
    bounce?: { message?: string };
  };
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const secret = Deno.env.get("RESEND_WEBHOOK_SECRET");
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret || !url || !serviceKey) return new Response("Webhook not configured", { status: 503 });

  let event: BounceEvent;
  try {
    const rawBody = await req.text();
    if (rawBody.length > 64_000) return new Response("Payload too large", { status: 413 });
    // Svix validates both the raw body and the signed timestamp.
    event = new Webhook(secret).verify(rawBody, {
      "svix-id": req.headers.get("svix-id") ?? "",
      "svix-timestamp": req.headers.get("svix-timestamp") ?? "",
      "svix-signature": req.headers.get("svix-signature") ?? "",
    }) as BounceEvent;
  } catch {
    return new Response("Invalid signature", { status: 401 });
  }

  if (event.type !== "email.bounced" || !event.data?.email_id) return new Response("ok");

  const client = createClient(url, serviceKey);
  const taggedId = event.data.tags?.onboarding_invite_id;
  const query = client.from("contractor_onboarding_invites")
    .select("id,email,resend_email_id,email_send_status,email_bounced_at");
  const { data: invite, error: lookupError } = taggedId && uuidPattern.test(taggedId)
    ? await query.eq("id", taggedId).maybeSingle()
    : await query.eq("resend_email_id", event.data.email_id).maybeSingle();
  if (lookupError) {
    console.error("Could not find onboarding email", lookupError);
    return new Response("Lookup failed", { status: 500 });
  }
  if (!invite) return new Response("ok");

  const recipient = event.data.to?.[0]?.toLowerCase();
  if (!recipient || recipient !== invite.email.toLowerCase()
      || (invite.resend_email_id && invite.resend_email_id !== event.data.email_id)) {
    return new Response("Email mismatch", { status: 400 });
  }

  // A bounce may arrive before the sender has saved Resend's response.
  if (invite.email_send_status === "PENDING") {
    const { error } = await client.rpc("confirm_contractor_onboarding_email", {
      p_invite_id: invite.id,
      p_resend_email_id: event.data.email_id,
    });
    if (error) {
      console.error("Could not reconcile bounced onboarding email", error);
      return new Response("Reconciliation failed", { status: 500 });
    }
  }

  if (invite.email_bounced_at) return new Response("ok");
  const occurredAt = new Date(event.created_at);
  const { error: updateError } = await client.from("contractor_onboarding_invites")
    .update({
      email_bounced_at: Number.isNaN(occurredAt.getTime()) ? new Date().toISOString() : occurredAt.toISOString(),
      email_bounce_reason: event.data.bounce?.message?.slice(0, 500) || null,
    })
    .eq("id", invite.id)
    .is("email_bounced_at", null);
  if (updateError) {
    console.error("Could not record onboarding email bounce", updateError);
    return new Response("Update failed", { status: 500 });
  }
  return new Response("ok");
});
