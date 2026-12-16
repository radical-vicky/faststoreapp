import { createClient } from "npm:@supabase/supabase-js@2";
import {
  accessToken,
  darajaBaseUrl,
  jsonResponse,
  normalizePhone,
  stkPassword,
} from "../_shared_mpesa_temp.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return jsonResponse({ ok: true });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization) return jsonResponse({ error: "Sign in required." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });

    const { data: userData, error: userError } = await userClient.auth.getUser();

    if (userError || !userData.user) {
      return jsonResponse({ error: "Your session has expired. Sign in again." }, 401);
    }

    const body = await req.json();
    const phone = normalizePhone(String(body.phone ?? ""));

    const admin = createClient(supabaseUrl, serviceKey);

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("id,account_type,seller_verified")
      .eq("id", userData.user.id)
      .single();

    if (profileError || profile?.account_type !== "seller" || !profile.seller_verified) {
      return jsonResponse({
        error: "Seller verification must be approved before purchasing a subscription.",
      }, 403);
    }

    const { data: payment, error: paymentError } = await admin
      .from("seller_subscription_payments")
      .insert({
        seller_id: userData.user.id,
        amount_kes: 1000,
        phone_number: phone,
        status: "pending",
      })
      .select("id")
      .single();

    if (paymentError || !payment) {
      throw new Error("Could not create the subscription payment record.");
    }

    try {
      const token = await accessToken();
      const { shortcode, time, password } = await stkPassword();

      const callbackUrl = Deno.env.get("MPESA_CALLBACK_URL");
      if (!callbackUrl || !callbackUrl.startsWith("https://")) {
        throw new Error("A public HTTPS M-Pesa callback URL is required.");
      }

      const response = await fetch(
        `${darajaBaseUrl()}/mpesa/stkpush/v1/processrequest`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            BusinessShortCode: shortcode,
            Password: password,
            Timestamp: time,
            TransactionType: "CustomerBuyGoodsOnline",
            Amount: 1000,
            PartyA: phone,
            PartyB: shortcode,
            PhoneNumber: phone,
            CallBackURL: callbackUrl,
            AccountReference: "FASTSTORE",
            TransactionDesc: "Seller subscription",
          }),
        },
      );

      const result = await response.json();

      if (!response.ok || result.ResponseCode !== "0" || !result.CheckoutRequestID) {
        throw new Error(result.errorMessage || result.ResponseDescription || "M-Pesa rejected the request.");
      }

      const { error: updateError } = await admin
        .from("seller_subscription_payments")
        .update({
          merchant_request_id: result.MerchantRequestID,
          checkout_request_id: result.CheckoutRequestID,
        })
        .eq("id", payment.id);

      if (updateError) throw new Error("Could not save the M-Pesa request.");

      return jsonResponse({
        success: true,
        paymentId: payment.id,
        checkoutRequestId: result.CheckoutRequestID,
        message: "M-Pesa prompt sent. Enter your PIN on your phone to complete payment.",
      });
    } catch (error) {
      await admin
        .from("seller_subscription_payments")
        .update({
          status: "failed",
          result_description: error instanceof Error ? error.message : "STK Push failed",
        })
        .eq("id", payment.id);

      throw error;
    }
  } catch (error) {
    return jsonResponse({
      error: error instanceof Error ? error.message : "Unable to start M-Pesa payment.",
    }, 400);
  }
});
