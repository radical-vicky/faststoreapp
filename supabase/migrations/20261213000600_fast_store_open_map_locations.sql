-- Fast Store: OpenStreetMap listing locations and fulfilment.
-- Existing listings are preserved. Coordinates remain optional.

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS location_latitude double precision,
  ADD COLUMN IF NOT EXISTS location_longitude double precision,
  ADD COLUMN IF NOT EXISTS fulfillment_method text NOT NULL DEFAULT 'both';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.listings'::regclass
      AND conname = 'listings_location_latitude_range_check'
  ) THEN
    ALTER TABLE public.listings
      ADD CONSTRAINT listings_location_latitude_range_check
      CHECK (
        location_latitude IS NULL
        OR location_latitude BETWEEN -90 AND 90
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.listings'::regclass
      AND conname = 'listings_location_longitude_range_check'
  ) THEN
    ALTER TABLE public.listings
      ADD CONSTRAINT listings_location_longitude_range_check
      CHECK (
        location_longitude IS NULL
        OR location_longitude BETWEEN -180 AND 180
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.listings'::regclass
      AND conname = 'listings_location_coordinates_pair_check'
  ) THEN
    ALTER TABLE public.listings
      ADD CONSTRAINT listings_location_coordinates_pair_check
      CHECK (
        (location_latitude IS NULL AND location_longitude IS NULL)
        OR
        (location_latitude IS NOT NULL AND location_longitude IS NOT NULL)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.listings'::regclass
      AND conname = 'listings_fulfillment_method_check'
  ) THEN
    ALTER TABLE public.listings
      ADD CONSTRAINT listings_fulfillment_method_check
      CHECK (fulfillment_method IN ('delivery', 'pickup', 'both'));
  END IF;
END
$$;

COMMENT ON COLUMN public.listings.location_latitude IS
  'Optional approximate product location latitude.';

COMMENT ON COLUMN public.listings.location_longitude IS
  'Optional approximate product location longitude.';

COMMENT ON COLUMN public.listings.fulfillment_method IS
  'How the seller fulfils the listing: delivery, pickup, or both.';
