-- ============================================================
-- FAST STORE ORDERS AND CHECKOUT
-- Buyer and seller arrange product payment directly.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    buyer_id UUID NOT NULL REFERENCES auth.users(id),
    seller_id UUID NOT NULL REFERENCES auth.users(id),

    buyer_name TEXT NOT NULL,
    seller_name TEXT NOT NULL,

    buyer_phone TEXT NOT NULL,
    seller_phone TEXT NOT NULL,

    fulfillment_method TEXT NOT NULL CHECK (
        fulfillment_method IN ('delivery', 'pickup')
    ),

    status TEXT NOT NULL DEFAULT 'pending' CHECK (
        status IN (
            'pending',
            'accepted',
            'declined',
            'completed',
            'cancelled'
        )
    ),

    total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount > 0),
    currency TEXT NOT NULL DEFAULT 'KES',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (buyer_id <> seller_id)
);

CREATE TABLE IF NOT EXISTS public.order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL
        REFERENCES public.orders(id) ON DELETE CASCADE,

    listing_id UUID
        REFERENCES public.listings(id) ON DELETE SET NULL,

    listing_title TEXT NOT NULL,
    unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price > 0),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    currency TEXT NOT NULL DEFAULT 'KES',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS fast_store_orders_buyer_idx
ON public.orders(buyer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS fast_store_orders_seller_idx
ON public.orders(seller_id, created_at DESC);

CREATE INDEX IF NOT EXISTS fast_store_order_items_order_idx
ON public.order_items(order_id);

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Order participants can view orders"
ON public.orders;

CREATE POLICY "Order participants can view orders"
ON public.orders
FOR SELECT
TO authenticated
USING (
    auth.uid() = buyer_id
    OR auth.uid() = seller_id
);

DROP POLICY IF EXISTS "Order participants can view order items"
ON public.order_items;

CREATE POLICY "Order participants can view order items"
ON public.order_items
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.orders o
        WHERE o.id = order_items.order_id
          AND (
              o.buyer_id = auth.uid()
              OR o.seller_id = auth.uid()
          )
    )
);

REVOKE ALL ON public.orders FROM anon, authenticated;
REVOKE ALL ON public.order_items FROM anon, authenticated;

GRANT SELECT ON public.orders TO authenticated;
GRANT SELECT ON public.order_items TO authenticated;

-- ============================================================
-- CREATE ORDER
-- Locks the listing to prevent simultaneous overselling.
-- Saves private snapshots of both parties' phone numbers.
-- ============================================================

CREATE OR REPLACE FUNCTION public.create_fast_store_order(
    p_listing_id UUID,
    p_quantity INTEGER,
    p_fulfillment_method TEXT,
    p_buyer_phone TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
    v_user_id UUID;
    v_listing public.listings%ROWTYPE;

    v_buyer_name TEXT;
    v_seller_name TEXT;

    v_buyer_phone TEXT;
    v_seller_phone TEXT;

    v_order_id UUID;
    v_total NUMERIC(12,2);
    v_method TEXT;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Please sign in before placing an order.';
    END IF;

    IF p_quantity IS NULL OR p_quantity < 1 THEN
        RAISE EXCEPTION 'Enter a valid order quantity.';
    END IF;

    IF p_fulfillment_method NOT IN ('delivery', 'pickup') THEN
        RAISE EXCEPTION 'Choose delivery or pickup.';
    END IF;

    v_buyer_phone := regexp_replace(
        COALESCE(p_buyer_phone, ''),
        '[^0-9+]',
        '',
        'g'
    );

    IF v_buyer_phone !~ '^[+]?[0-9]{7,15}$' THEN
        RAISE EXCEPTION 'Enter a valid buyer phone number.';
    END IF;

    SELECT *
    INTO v_listing
    FROM public.listings
    WHERE id = p_listing_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'This product is no longer available.';
    END IF;

    IF v_listing.status <> 'active' THEN
        RAISE EXCEPTION 'This product is no longer available.';
    END IF;

    IF v_listing.seller_id = v_user_id THEN
        RAISE EXCEPTION 'You cannot order your own listing.';
    END IF;

    IF v_listing.quantity < p_quantity THEN
        RAISE EXCEPTION 'The available quantity has changed. Please choose a lower quantity.';
    END IF;

    v_method := COALESCE(v_listing.fulfillment_method, 'both');

    IF v_method <> 'both'
       AND v_method <> p_fulfillment_method THEN
        RAISE EXCEPTION 'The selected delivery or pickup option is not available for this listing.';
    END IF;

    SELECT full_name
    INTO v_buyer_name
    FROM public.profiles
    WHERE id = v_user_id;

    SELECT full_name, phone
    INTO v_seller_name, v_seller_phone
    FROM public.profiles
    WHERE id = v_listing.seller_id;

    v_seller_phone := regexp_replace(
        COALESCE(v_seller_phone, ''),
        '[^0-9+]',
        '',
        'g'
    );

    IF v_seller_phone !~ '^[+]?[0-9]{7,15}$' THEN
        RAISE EXCEPTION 'The seller needs to add a valid phone number before this order can be placed.';
    END IF;

    IF v_seller_name IS NULL OR trim(v_seller_name) = '' THEN
        v_seller_name := 'Fast Store seller';
    END IF;

    IF v_buyer_name IS NULL OR trim(v_buyer_name) = '' THEN
        v_buyer_name := 'Fast Store buyer';
    END IF;

    -- Keep the buyer's profile phone number up to date.
    UPDATE public.profiles
    SET phone = v_buyer_phone
    WHERE id = v_user_id;

    v_total := v_listing.price * p_quantity;

    INSERT INTO public.orders (
        buyer_id,
        seller_id,
        buyer_name,
        seller_name,
        buyer_phone,
        seller_phone,
        fulfillment_method,
        total_amount,
        currency
    )
    VALUES (
        v_user_id,
        v_listing.seller_id,
        v_buyer_name,
        v_seller_name,
        v_buyer_phone,
        v_seller_phone,
        p_fulfillment_method,
        v_total,
        COALESCE(v_listing.currency, 'KES')
    )
    RETURNING id INTO v_order_id;

    INSERT INTO public.order_items (
        order_id,
        listing_id,
        listing_title,
        unit_price,
        quantity,
        currency
    )
    VALUES (
        v_order_id,
        v_listing.id,
        v_listing.title,
        v_listing.price,
        p_quantity,
        COALESCE(v_listing.currency, 'KES')
    );

    -- Reserve stock immediately.
    UPDATE public.listings
    SET
        quantity = quantity - p_quantity,
        status = CASE
            WHEN quantity - p_quantity = 0 THEN 'sold'
            ELSE status
        END,
        updated_at = NOW()
    WHERE id = v_listing.id;

    RETURN v_order_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_fast_store_order(
    UUID, INTEGER, TEXT, TEXT
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_fast_store_order(
    UUID, INTEGER, TEXT, TEXT
) TO authenticated;

-- ============================================================
-- UPDATE ORDER STATUS
-- Seller: accept, decline, complete.
-- Buyer: cancel a pending order.
-- Declined/cancelled orders return reserved stock.
-- ============================================================

CREATE OR REPLACE FUNCTION public.update_fast_store_order_status(
    p_order_id UUID,
    p_status TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
    v_user_id UUID;
    v_order public.orders%ROWTYPE;
    v_listing_id UUID;
    v_quantity INTEGER;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Please sign in.';
    END IF;

    SELECT *
    INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found.';
    END IF;

    IF v_user_id = v_order.seller_id THEN

        IF p_status = 'accepted' AND v_order.status = 'pending' THEN
            NULL;

        ELSIF p_status = 'declined' AND v_order.status = 'pending' THEN
            NULL;

        ELSIF p_status = 'completed' AND v_order.status = 'accepted' THEN
            NULL;

        ELSE
            RAISE EXCEPTION 'This order cannot be moved to that status.';
        END IF;

    ELSIF v_user_id = v_order.buyer_id THEN

        IF p_status <> 'cancelled' OR v_order.status <> 'pending' THEN
            RAISE EXCEPTION 'You can only cancel a pending order.';
        END IF;

    ELSE
        RAISE EXCEPTION 'You are not a participant in this order.';
    END IF;

    IF p_status IN ('declined', 'cancelled') THEN

        SELECT listing_id, quantity
        INTO v_listing_id, v_quantity
        FROM public.order_items
        WHERE order_id = p_order_id
        LIMIT 1;

        IF v_listing_id IS NOT NULL THEN
            UPDATE public.listings
            SET
                quantity = quantity + v_quantity,
                status = CASE
                    WHEN status = 'sold' THEN 'active'
                    ELSE status
                END,
                updated_at = NOW()
            WHERE id = v_listing_id;
        END IF;

    END IF;

    UPDATE public.orders
    SET
        status = p_status,
        updated_at = NOW()
    WHERE id = p_order_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_fast_store_order_status(
    UUID, TEXT
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.update_fast_store_order_status(
    UUID, TEXT
) TO authenticated;

COMMENT ON TABLE public.orders IS
'Fast Store buyer-seller orders. Product payments are arranged directly between participants.';

COMMENT ON COLUMN public.orders.buyer_phone IS
'Private buyer phone snapshot visible only to order participants.';

COMMENT ON COLUMN public.orders.seller_phone IS
'Private seller phone snapshot visible only to order participants.';