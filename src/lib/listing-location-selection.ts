type PendingListingLocation = {
  latitude: number;
  longitude: number;
};

let pendingLocation: PendingListingLocation | null = null;

export function setPendingListingLocation(
  latitude: number,
  longitude: number
) {
  pendingLocation = { latitude, longitude };
}

export function consumePendingListingLocation():
  PendingListingLocation | null {
  const selected = pendingLocation;
  pendingLocation = null;
  return selected;
}