import { createClient } from "npm:@supabase/supabase-js@2";
import {
  accessToken,
  darajaBaseUrl,
  jsonResponse,
  stkPassword,
} from "../_shared_mpesa_temp.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return jsonResponse({ ok: true });
  if (req.method !== "POST") return jsonResponse({ ResultCode: 1 }, 405);

  try {
    const body = await req.json();
    const callback = body?.Body?.stkCallback;

    if (!callback?.CheckoutRequestID) {
      return jsonResponse({ ResultCode: 0, ResultDesc: "Callback received" });
    }

    const checkoutId = String(callback.CheckoutRequestID);
    const callbackCode = String(callback.ResultCode);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: payment } = await admin
      .from("seller_subscription_payments")
      .select("id,amount_kes,status,phone_number")
      .eq("checkout_request_id", checkoutId)
      .maybeSingle();

    if (!payment) {
      return jsonResponse({ ResultCode: 0, ResultDesc: "Unmatched callback ignored" });
    }

    if (payment.status === "paid") {
      return jsonResponse({ ResultCode: 0, ResultDesc: "Already processed" });
    }

    if (callbackCode !== "0") {
      await admin
        .from("seller_subscription_payments")
        .update({
          status: "failed",
          result_code: callbackCode,
          result_description: String(callback.ResultDesc ?? "Payment was not completed"),
        })
        .eq("id", payment.id)
        .eq("status", "pending");

      return jsonResponse({ ResultCode: 0, ResultDesc: "Failed payment recorded" });
    }

    const items = callback.CallbackMetadata?.Item ?? [];
    const getItem = (name: string) => items.find((item: any) => item.Name === name)?.Value;

    const amount = Number(getItem("Amount"));
    const receipt = String(getItem("MpesaReceiptNumber") ?? "");
    const phone = String(getItem("PhoneNumber") ?? "");

    if (amount !== 1000 || !receipt || payment.amount_kes !== 1000) {
      return jsonResponse({ ResultCode: 0, ResultDesc: "Payment metadata mismatch" });
    }

    // Independently query Daraja before activating the subscription.
    const token = await accessToken();
    const { shortcode, time, password } = await stkPassword();

    const queryResponse = await fetch(
      `${darajaBaseUrl()}/mpesa/stkpushquery/v1/query`,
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
          CheckoutRequestID: checkoutId,
        }),
      },
    );

    const query = await queryResponse.json();

    if (!queryResponse.ok || String(query.ResultCode) !== "0") {
      console.error("STK verification is not yet successful:", query.ResultDesc ?? "Pending");
      return jsonResponse({ ResultCode: 0, ResultDesc: "Payment verification pending" });
    }

    const { error: completionError } = await admin.rpc(
      "complete_fast_store_subscription_payment",
      {
        p_payment_id: payment.id,
        p_checkout_request_id: checkoutId,
        p_receipt: receipt,
        p_amount: amount,
        p_phone: phone,
      },
    );

    if (completionError) {
      console.error("Subscription activation failed:", completionError.message);
      return jsonResponse({ ResultCode: 0, ResultDesc: "Payment recorded for review" });
    }

    return jsonResponse({ ResultCode: 0, ResultDesc: "Subscription activated" });
  } catch (error) {
    console.error("M-Pesa callback error:", error);
    return jsonResponse({ ResultCode: 0, ResultDesc: "Callback received" });
  }
});
