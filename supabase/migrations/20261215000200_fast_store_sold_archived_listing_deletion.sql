CREATE OR REPLACE FUNCTION public.manage_fast_store_listing(
  p_listing_id uuid,
  p_action text,
  p_changes jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $function$
DECLARE
  v_listing public.listings%ROWTYPE;
  v_status text;
  v_allowed_keys text[] := ARRAY[
    'title','description','price','item_condition','quantity',
    'negotiable','county','town','specific_location',
    'location_latitude','location_longitude','fulfillment_method'
  ];
  v_key text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please sign in.';
  END IF;

  IF p_action NOT IN ('update','archive','sold','resubmit','delete') THEN
    RAISE EXCEPTION 'Unsupported product action.';
  END IF;

  SELECT * INTO v_listing
  FROM public.listings
  WHERE id = p_listing_id
    AND seller_id = auth.uid()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found or you do not have permission.';
  END IF;

  IF p_action = 'delete' THEN
    IF v_listing.status NOT IN ('draft','pending','sold','archived') THEN
      RAISE EXCEPTION 'Only draft, pending, sold or archived products can be deleted.';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.order_items oi
      INNER JOIN public.orders o ON o.id = oi.order_id
      WHERE oi.listing_id = p_listing_id
        AND o.status IN ('pending','accepted')
    ) THEN
      RAISE EXCEPTION 'This product cannot be removed while an order is pending or accepted. Resolve the order first.';
    END IF;

    DELETE FROM public.listings WHERE id = p_listing_id;

    RETURN jsonb_build_object(
      'success',true,
      'status','deleted',
      'order_history_preserved',true
    );
  END IF;

  IF p_action = 'archive' THEN
    IF v_listing.status <> 'active' THEN
      RAISE EXCEPTION 'Only published products can be archived.';
    END IF;

    UPDATE public.listings
    SET status = 'archived', updated_at = now()
    WHERE id = p_listing_id;

    RETURN jsonb_build_object('success',true,'status','archived');
  END IF;

  IF p_action = 'sold' THEN
    IF v_listing.status <> 'active' THEN
      RAISE EXCEPTION 'Only published products can be marked as sold.';
    END IF;

    UPDATE public.listings
    SET status = 'sold', updated_at = now()
    WHERE id = p_listing_id;

    RETURN jsonb_build_object('success',true,'status','sold');
  END IF;

  IF p_action = 'resubmit' THEN
    IF v_listing.status <> 'rejected' THEN
      RAISE EXCEPTION 'Only rejected products can be resubmitted.';
    END IF;

    UPDATE public.listings
    SET status = 'pending',
        rejection_reason = NULL,
        updated_at = now()
    WHERE id = p_listing_id;

    RETURN jsonb_build_object('success',true,'status','pending');
  END IF;

  IF jsonb_typeof(p_changes) <> 'object' THEN
    RAISE EXCEPTION 'Invalid product changes.';
  END IF;

  FOR v_key IN SELECT jsonb_object_keys(p_changes)
  LOOP
    IF NOT (v_key = ANY(v_allowed_keys)) THEN
      RAISE EXCEPTION 'Unsupported product field: %', v_key;
    END IF;
  END LOOP;

  IF v_listing.status NOT IN ('draft','pending','active','rejected') THEN
    RAISE EXCEPTION 'This product cannot be edited in its current status.';
  END IF;

  UPDATE public.listings
  SET
    title = COALESCE(p_changes->>'title', title),
    description = COALESCE(p_changes->>'description', description),
    price = COALESCE((p_changes->>'price')::numeric, price),
    item_condition = COALESCE(p_changes->>'item_condition', item_condition),
    quantity = COALESCE((p_changes->>'quantity')::integer, quantity),
    negotiable = COALESCE((p_changes->>'negotiable')::boolean, negotiable),
    county = COALESCE(p_changes->>'county', county),
    town = COALESCE(p_changes->>'town', town),
    specific_location = CASE
      WHEN p_changes ? 'specific_location'
      THEN p_changes->>'specific_location'
      ELSE specific_location
    END,
    location_latitude = CASE
      WHEN p_changes ? 'location_latitude'
      THEN (p_changes->>'location_latitude')::double precision
      ELSE location_latitude
    END,
    location_longitude = CASE
      WHEN p_changes ? 'location_longitude'
      THEN (p_changes->>'location_longitude')::double precision
      ELSE location_longitude
    END,
    fulfillment_method = COALESCE(
      p_changes->>'fulfillment_method', fulfillment_method
    ),
    status = CASE
      WHEN status IN ('active','rejected') THEN 'pending'
      ELSE status
    END,
    rejection_reason = CASE
      WHEN status IN ('active','rejected') THEN NULL
      ELSE rejection_reason
    END,
    updated_at = now()
  WHERE id = p_listing_id
  RETURNING status INTO v_status;

  RETURN jsonb_build_object(
    'success',true,
    'status',v_status,
    'requires_admin_review',v_status = 'pending'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.manage_fast_store_listing(uuid,text,jsonb)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.manage_fast_store_listing(uuid,text,jsonb)
TO authenticated;
