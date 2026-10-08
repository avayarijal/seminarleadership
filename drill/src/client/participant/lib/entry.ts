/**
 * How a device arrives.
 *
 * The QR code shown in class points at the Worker with the join code attached, so the
 * common path is a scan and a group name. Typing the code is the fallback for a phone
 * whose camera will not read the projected screen — which, in a room with a bright
 * projector, is not a rare case.
 */
export const joinCodeFromUrl = (search: string): string => {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  return (params.get('c') ?? '').trim().toUpperCase();
};
