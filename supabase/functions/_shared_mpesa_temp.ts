export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    },
  });
}

export function normalizePhone(value: string): string {
  let phone = value.replace(/\D/g, "");

  if (phone.startsWith("0")) phone = "254" + phone.slice(1);
  if (phone.startsWith("7") || phone.startsWith("1")) phone = "254" + phone;

  if (!/^254[17]\d{8}$/.test(phone)) {
    throw new Error("Enter a valid Kenyan Safaricom phone number.");
  }

  return phone;
}

export function darajaBaseUrl(): string {
  const environment = Deno.env.get("MPESA_ENVIRONMENT")?.toLowerCase();

  if (environment === "sandbox") {
    return "https://sandbox.safaricom.co.ke";
  }

  if (environment === "production" || environment === "live") {
    return "https://api.safaricom.co.ke";
  }

  throw new Error("MPESA_ENVIRONMENT must be sandbox or production.");
}

export function timestamp(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";

  return get("year") + get("month") + get("day") +
    get("hour") + get("minute") + get("second");
}

export async function accessToken(): Promise<string> {
  const key = Deno.env.get("MPESA_CONSUMER_KEY");
  const secret = Deno.env.get("MPESA_CONSUMER_SECRET");

  if (!key || !secret) throw new Error("Daraja credentials are missing.");

  const credentials = btoa(`${key}:${secret}`);

  const response = await fetch(
    `${darajaBaseUrl()}/oauth/v1/generate?grant_type=client_credentials`,
    {
      headers: { Authorization: `Basic ${credentials}` },
    },
  );

  const data = await response.json();

  if (!response.ok || !data.access_token) {
    throw new Error("Could not authenticate with M-Pesa Daraja.");
  }

  return data.access_token;
}

export async function stkPassword() {
  const shortcode = Deno.env.get("MPESA_SHORTCODE");
  const passkey = Deno.env.get("MPESA_PASSKEY");

  if (!shortcode || !passkey) throw new Error("M-Pesa Till configuration is missing.");

  const time = timestamp();
  const password = btoa(`${shortcode}${passkey}${time}`);

  return { shortcode, time, password };
}
