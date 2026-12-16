-- Fast Store: secure seller verification review

CREATE OR REPLACE FUNCTION public.review_fast_store_seller_verification(
    p_verification_id uuid,
    p_decision text,
    p_rejection_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
    v_seller_id uuid;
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
    WHERE id = p_verification_id
      AND status = 'pending'
    RETURNING seller_id INTO v_seller_id;

    IF v_seller_id IS NULL THEN
        RAISE EXCEPTION 'Pending verification application not found';
    END IF;

    UPDATE public.profiles
    SET seller_verified = (p_decision = 'approved')
    WHERE id = v_seller_id
      AND account_type = 'seller';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Seller profile not found';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.review_fast_store_seller_verification(uuid, text, text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.review_fast_store_seller_verification(uuid, text, text)
TO authenticated;

-- Allow admins to view private seller verification documents.
DROP POLICY IF EXISTS "Admins can view seller verification documents"
ON storage.objects;

CREATE POLICY "Admins can view seller verification documents"
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'seller-verification-documents'
    AND public.is_fast_store_admin()
);