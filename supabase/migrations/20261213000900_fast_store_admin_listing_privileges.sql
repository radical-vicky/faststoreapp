-- Admins can create listings without seller verification or subscription.
DROP POLICY IF EXISTS "Subscribed verified sellers can create listings"
ON public.listings;

CREATE POLICY "Admins and subscribed verified sellers can create listings"
ON public.listings
FOR INSERT
TO authenticated
WITH CHECK (
    seller_id = auth.uid()
    AND status IN ('draft', 'pending')
    AND (
        public.is_fast_store_admin()
        OR (
            EXISTS (
                SELECT 1
                FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.account_type = 'seller'
                  AND p.seller_verified = true
            )
            AND EXISTS (
                SELECT 1
                FROM public.seller_subscriptions s
                WHERE s.seller_id = auth.uid()
                  AND s.status = 'active'
                  AND s.starts_at <= now()
                  AND s.expires_at > now()
            )
        )
    )
);

-- Safely review applications without changing an administrator's role.
CREATE OR REPLACE FUNCTION public.review_fast_store_seller_verification(
    p_verification_id uuid,
    p_decision text,
    p_rejection_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
    v_seller_id uuid;
    v_account_type text;
BEGIN
    IF auth.uid() IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND account_type = 'admin'
    ) THEN
        RAISE EXCEPTION 'Administrator access required';
    END IF;

    IF p_decision NOT IN ('approved', 'rejected') THEN
        RAISE EXCEPTION 'Invalid review decision';
    END IF;

    IF p_decision = 'rejected'
       AND NULLIF(TRIM(p_rejection_reason), '') IS NULL THEN
        RAISE EXCEPTION 'A rejection reason is required';
    END IF;

    -- Lock and retrieve the pending application.
    SELECT seller_id
    INTO v_seller_id
    FROM public.seller_verifications
    WHERE id = p_verification_id
      AND status = 'pending'
    FOR UPDATE;

    IF v_seller_id IS NULL THEN
        RAISE EXCEPTION 'Pending verification application not found';
    END IF;

    SELECT account_type
    INTO v_account_type
    FROM public.profiles
    WHERE id = v_seller_id;

    IF v_account_type IS NULL THEN
        RAISE EXCEPTION 'Applicant profile not found';
    END IF;

    UPDATE public.seller_verifications
    SET
        status = p_decision,
        rejection_reason = CASE
            WHEN p_decision = 'rejected'
            THEN LEFT(TRIM(p_rejection_reason), 1000)
            ELSE NULL
        END,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_verification_id;

    -- Only seller accounts receive the seller verification flag.
    -- Admin accounts retain their admin role and privileges.
    IF v_account_type = 'seller' THEN
        UPDATE public.profiles
        SET seller_verified = (p_decision = 'approved')
        WHERE id = v_seller_id
          AND account_type = 'seller';

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Seller profile could not be updated';
        END IF;
    ELSIF v_account_type <> 'admin' THEN
        RAISE EXCEPTION 'Applicant is not an eligible seller account';
    END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.review_fast_store_seller_verification(uuid, text, text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.review_fast_store_seller_verification(uuid, text, text)
TO authenticated;