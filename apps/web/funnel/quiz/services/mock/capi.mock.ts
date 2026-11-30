/**
 * MOCK TO BE REPLACED — Meta Conversions API (server side).
 *
 * Real integration: navigator.sendBeacon("/api/meta/events", JSON.stringify(event)) so events survive the in-app
 * browser closing. The server adds client_ip_address (from the request), hashes em / external_id with SHA-256 if
 * the client didn't, and forwards to
 *   POST https://graph.facebook.com/v{API_VERSION}/{PIXEL_ID}/events?access_token={CAPI_TOKEN}
 *   { data: [event], test_event_code?: META_TEST_EVENT_CODE }
 * event_id is shared with the browser Pixel so Meta deduplicates the pair.
 * Purchase should be sent from the Stripe webhook (invoice.paid) rather than from the browser.
 */
import { devlog } from "../devlog";
import type { CapiTransport } from "../types";

export const mockCapi: CapiTransport = {
  send(event) {
    devlog("capi", `POST /api/meta/events · ${event.event_name}`, event);
  },
};
