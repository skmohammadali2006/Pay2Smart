import { ApiError, json, preflight, readJson, requiredString, toPaise } from "../_shared/http.ts";
import { admin, getSettings } from "../_shared/db.ts";
import { requireCustomer, errorResponse } from "../_shared/auth.ts";

type Body = {
  action?: "create" | "proof" | "utr" | "status" | "demo-confirm";
  amount_paise?: number;
  method?: "upi_intent" | "upi_qr" | "manual";
  topup_id?: string;
  utr?: string;
  screenshot_url?: string;
};

const TOPUP_FIELDS =
  "id,topup_no,amount_paise,status,method,utr,screenshot_url,utr_submitted_at,note,credited_at,created_at";

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);

  try {
    const customer = await requireCustomer(req);
    const settings = await getSettings();
    const body = await readJson<Body>(req);

    /* ------------------------------------------------------------------ */
    /* Create a top-up request                                            */
    /* ------------------------------------------------------------------ */
    if (body.action === "create") {
      const amount = toPaise(body.amount_paise);
      if (amount < settings.min_topup_paise || amount > settings.max_topup_paise) {
        throw new ApiError(
          `Add between ₹${settings.min_topup_paise / 100} and ₹${settings.max_topup_paise / 100}.`,
          422,
          "AMOUNT_OUT_OF_RANGE",
        );
      }

      const { count } = await admin
        .from("topups")
        .select("id", { count: "exact", head: true })
        .eq("user_id", customer.id)
        .eq("status", "pending")
        .gte("created_at", new Date(Date.now() - 30 * 60_000).toISOString());
      if ((count ?? 0) >= 5) {
        throw new ApiError(
          "You already have 5 top-ups waiting for verification. Please wait for one to be reviewed.",
          429,
          "TOPUP_RATE_LIMIT",
        );
      }

      const { data: topup, error } = await admin
        .from("topups")
        .insert({
          user_id: customer.id,
          amount_paise: amount,
          method: body.method === "upi_qr" ? "upi_qr" : "manual",
          status: "pending",
        })
        .select(TOPUP_FIELDS)
        .single();
      if (error) throw new Error(error.message);

      const note = encodeURIComponent(`RechargePay wallet ${topup.topup_no}`.slice(0, 50));
      const upiLink =
        `upi://pay?pa=${encodeURIComponent(settings.upi_vpa)}` +
        `&pn=${encodeURIComponent(settings.upi_name)}` +
        `&am=${(amount / 100).toFixed(2)}&cu=INR&tn=${note}&tr=${topup.topup_no}`;

      return json({
        ok: true,
        topup,
        upi_link: upiLink,
        upi_vpa: settings.upi_vpa,
        upi_name: settings.upi_name,
        upi_qr_url: settings.upi_qr_url,
        instructions: settings.upi_instructions,
        demo_mode:
          settings.provider_mode === "demo" &&
          Deno.env.get("ALLOW_DEMO_TOPUP") === "true",
      });
    }

    /* ------------------------------------------------------------------ */
    /* Submit UTR + payment screenshot                                    */
    /* ------------------------------------------------------------------ */
    if (body.action === "proof" || body.action === "utr") {
      const topupId = requiredString(body.topup_id, "topup_id");
      const utr = requiredString(body.utr, "utr", 8, 18);
      if (!/^[0-9]{8,18}$/.test(utr)) {
        throw new ApiError("Enter the numeric UTR / reference from your UPI app.", 422, "INVALID_UTR");
      }
      const screenshot = typeof body.screenshot_url === "string" && body.screenshot_url.trim()
        ? requiredString(body.screenshot_url, "screenshot_url", 8, 800)
        : null;

      const { data: owned } = await admin
        .from("topups")
        .select("id,status")
        .eq("id", topupId)
        .eq("user_id", customer.id)
        .maybeSingle();
      if (!owned) throw new ApiError("Top-up not found.", 404, "TOPUP_NOT_FOUND");
      if (owned.status !== "pending") {
        throw new ApiError("This top-up has already been reviewed.", 409, "TOPUP_ALREADY_HANDLED");
      }

      const { error } = await admin.rpc("submit_topup_proof", {
        p_topup: topupId,
        p_utr: utr,
        p_screenshot_url: screenshot,
      });
      if (error) {
        if (error.message.includes("INVALID_UTR")) {
          throw new ApiError("Enter the numeric UTR / reference from your UPI app.", 422, "INVALID_UTR");
        }
        if (error.message.includes("UTR_ALREADY_USED") || error.code === "23505") {
          throw new ApiError(
            "This UTR has already been submitted. Check the reference and try again.",
            409,
            "UTR_ALREADY_USED",
          );
        }
        if (error.message.includes("TOPUP_NOT_FOUND")) {
          throw new ApiError("Top-up not found.", 404, "TOPUP_NOT_FOUND");
        }
        if (error.message.includes("TOPUP_ALREADY_HANDLED")) {
          throw new ApiError("This top-up has already been reviewed.", 409, "TOPUP_ALREADY_HANDLED");
        }
        throw new ApiError("Could not submit the payment proof. Try again.", 400, "PROOF_FAILED");
      }

      return json({
        ok: true,
        message: "Payment proof submitted. Our team will verify it and credit your wallet.",
      });
    }

    /* ------------------------------------------------------------------ */
    /* Status                                                             */
    /* ------------------------------------------------------------------ */
    if (body.action === "status") {
      const topupId = requiredString(body.topup_id, "topup_id");
      const { data } = await admin
        .from("topups")
        .select(TOPUP_FIELDS)
        .eq("id", topupId)
        .eq("user_id", customer.id)
        .maybeSingle();
      if (!data) throw new ApiError("Top-up not found.", 404, "TOPUP_NOT_FOUND");
      return json({ ok: true, topup: data });
    }

    /* ------------------------------------------------------------------ */
    /* Development-only instant credit                                    */
    /* ------------------------------------------------------------------ */
    if (body.action === "demo-confirm") {
      if (
        settings.provider_mode !== "demo" ||
        Deno.env.get("ALLOW_DEMO_TOPUP") !== "true"
      ) {
        throw new ApiError("Instant demo top-ups are disabled.", 403, "DEMO_DISABLED");
      }
      const topupId = requiredString(body.topup_id, "topup_id");
      const { data: topup } = await admin
        .from("topups")
        .select("id,user_id,amount_paise,status,topup_no")
        .eq("id", topupId)
        .eq("user_id", customer.id)
        .maybeSingle();
      if (!topup) throw new ApiError("Top-up not found.", 404, "TOPUP_NOT_FOUND");
      if (topup.status === "paid") {
        const { data: wallet } = await admin
          .from("wallets")
          .select("balance_paise")
          .eq("user_id", customer.id)
          .single();
        return json({ ok: true, replayed: true, wallet_balance: wallet?.balance_paise ?? 0 });
      }
      if (topup.status !== "pending") {
        throw new ApiError("This top-up can no longer be confirmed.", 409, "TOPUP_NOT_PENDING");
      }

      const { data: balance, error: creditError } = await admin.rpc("wallet_apply", {
        p_user: customer.id,
        p_delta: topup.amount_paise,
        p_kind: "topup",
        p_ref_type: "topup",
        p_ref_id: topup.id,
        p_note: `Demo top-up ${topup.topup_no}`,
      });
      if (creditError) throw new Error(creditError.message);

      await admin
        .from("topups")
        .update({ status: "paid", credited_at: new Date().toISOString(), note: "Demo payment" })
        .eq("id", topup.id);

      await admin.from("notifications").insert({
        user_id: customer.id,
        title: "Money added to wallet",
        body: `₹${(topup.amount_paise / 100).toLocaleString("en-IN")} was added to your RechargePay wallet.`,
        action_type: "wallet",
      });

      return json({ ok: true, wallet_balance: balance, replayed: false });
    }

    throw new ApiError("Unknown action.", 400, "UNKNOWN_ACTION");
  } catch (err) {
    return errorResponse(err);
  }
});
