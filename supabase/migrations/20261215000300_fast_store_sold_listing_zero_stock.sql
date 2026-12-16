-- Fast Store: allow zero stock only for sold listings.
-- Negative stock and zero-stock unsold listings remain prohibited.

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.listings
        WHERE quantity < 0
           OR (quantity = 0 AND status <> 'sold')
    ) THEN
        RAISE EXCEPTION
            'Cannot update stock constraint: an unsold listing has zero or negative stock. Review existing listings first.';
    END IF;
END;
$$;

ALTER TABLE public.listings
DROP CONSTRAINT IF EXISTS listings_quantity_check;

ALTER TABLE public.listings
ADD CONSTRAINT listings_quantity_check
CHECK (
    quantity >= 0
    AND (quantity > 0 OR status = 'sold')
);