# Experiments and content

## Where things live

| What                                           | File                     |
| ---------------------------------------------- | ------------------------ |
| Questions, options, points, profiles, ad hooks | `src/content/quiz.ts`    |
| Every other screen's copy                      | `src/content/screens.ts` |
| Paywall, checkout, success, cookie banner copy | `src/content/paywall.ts` |
| Pictures per screen / answer                   | `src/content/images.ts`  |
| Prices, footer details, experiments, flags     | `src/config/funnel.ts`   |

Copy markup: `*cobalt emphasis*`, `**bold**`, `{placeholder}`. Keep placeholders when editing.

## How assignment works

Each visitor gets one variant per experiment, stored with their quiz state:

1. **Forced from the URL**: `?v=price:b,default_plan:w4`. Use it for QA, or to give an ad set its own variant.
2. **Kept**: a returning visitor keeps their variant.
3. **Weighted**: otherwise the visitor id is hashed into the weights, so the split is stable.

A variant with weight `0` gets no traffic but can still be forced from the URL.

Every analytics event, Pixel and CAPI event carries `variants`, and so do the lead (`saveLead`) and the Stripe checkout metadata. Compare conversion by variant in Meta Events Manager (custom data) or your analytics tool.

## Running a price test

1. Add a price set in `PRICE_SETS` (same plan ids `w1`, `w4`, `w12`; create the matching Stripe Prices and put their ids in `stripePriceId`). This drives the quiz's `/plan` only. The v1 and v2 paywalls read their plans from the Stripe Products in `PRODUCT_IDS` (`src/lib/stripe-plans.ts`) and use `PRICE_SETS.control` only as the fallback when Stripe can't be read, so a v1 price test means changing those Products' prices and coupons in Stripe, not adding a set here.
2. Give it weight: `price: { variants: { control: 50, b: 50 } }`.
3. Check both with `?v=price:control` and `?v=price:b`.
4. Deploy. Don't change weights mid-test; end it by setting the winner to 100.

## Adding an experiment

1. Add it to `EXPERIMENTS` in `src/config/funnel.ts`.
2. Read it where it applies: `useFunnel().variants.<name>`.
3. It is attached to events automatically.

## Ad context vs. experiments

`?ctx=work|interview|presentation|english` picks the opener hook to match the ad's message. That's targeting, not an experiment: it's chosen by the ad, and it's reported as `ctx` on every event.
