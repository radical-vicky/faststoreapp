-- Fast Store seller identity verification
-- Identity documents are stored in a private bucket.

CREATE TABLE IF NOT EXISTS public.seller_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,

    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),

    id_front_path text NOT NULL,
    id_back_path text NOT NULL,
    selfie_path text NOT NULL,

    confirmed_full_name text NOT NULL,
    id_number_last4 text NOT NULL,

    ocr_front_matched boolean NOT NULL DEFAULT false,
    ocr_back_matched boolean NOT NULL DEFAULT false,

    rejection_reason text,

    submitted_at timestamptz NOT NULL DEFAULT now(),
    reviewed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS seller_verifications_seller_created_idx
ON public.seller_verifications (seller_id, created_at DESC);

ALTER TABLE public.seller_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Sellers view own verification"
ON public.seller_verifications;

CREATE POLICY "Sellers view own verification"
ON public.seller_verifications
FOR SELECT
TO authenticated
USING (seller_id = auth.uid());

DROP POLICY IF EXISTS "Admins view seller verifications"
ON public.seller_verifications;

CREATE POLICY "Admins view seller verifications"
ON public.seller_verifications
FOR SELECT
TO authenticated
USING (public.is_fast_store_admin());

DROP POLICY IF EXISTS "Sellers submit verification"
ON public.seller_verifications;

CREATE POLICY "Sellers submit verification"
ON public.seller_verifications
FOR INSERT
TO authenticated
WITH CHECK (
    seller_id = auth.uid()
    AND status = 'pending'
);

REVOKE ALL ON public.seller_verifications FROM anon;
REVOKE ALL ON public.seller_verifications FROM authenticated;

GRANT SELECT, INSERT
ON public.seller_verifications
TO authenticated;

-- Private identity document bucket.
INSERT INTO storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
VALUES (
    'seller-verification-documents',
    'seller-verification-documents',
    false,
    10485760,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id)
DO UPDATE SET
    public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Sellers upload own verification documents"
ON storage.objects;

CREATE POLICY "Sellers upload own verification documents"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'seller-verification-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "Sellers view own verification documents"
ON storage.objects;

CREATE POLICY "Sellers view own verification documents"
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'seller-verification-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "Sellers delete own verification documents"
ON storage.objects;

CREATE POLICY "Sellers delete own verification documents"
ON storage.objects
FOR DELETE
TO authenticated
USING (
    bucket_id = 'seller-verification-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
);
