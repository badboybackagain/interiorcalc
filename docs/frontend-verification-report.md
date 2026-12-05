# Stage 5A.5C frontend verification

Verified on 2026-12-04 using the production Next.js build, the local Express API, and the shared Supabase development database. Chromium ran with a 1440 × 900 desktop viewport and a 390 × 844 mobile viewport. A separate iPhone emulation run exercised mobile navigation and failure handling.

## Screenshots

The screenshots are full-page captures at the listed viewport widths. The contact form is empty in the screenshots. The result uses a labeled synthetic development enquiry.

| Estimator state | Desktop | Mobile |
| --- | --- | --- |
| Property | [1440 px](phase5a5c-screenshots/01-property-desktop.jpg) | [390 px](phase5a5c-screenshots/01-property-mobile.jpg) |
| Scope and rooms | [1440 px](phase5a5c-screenshots/02-scope-desktop.jpg) | [390 px](phase5a5c-screenshots/02-scope-mobile.jpg) |
| Finish package | [1440 px](phase5a5c-screenshots/03-package-desktop.jpg) | [390 px](phase5a5c-screenshots/03-package-mobile.jpg) |
| Location | [1440 px](phase5a5c-screenshots/04-location-desktop.jpg) | [390 px](phase5a5c-screenshots/04-location-mobile.jpg) |
| Contact and consent | [1440 px](phase5a5c-screenshots/05-contact-desktop.jpg) | [390 px](phase5a5c-screenshots/05-contact-mobile.jpg) |
| Unlocked estimate | [1440 px](phase5a5c-screenshots/06-result-desktop.jpg) | [390 px](phase5a5c-screenshots/06-result-mobile.jpg) |

## Browser checks

| Check | Observed result |
| --- | --- |
| Options | Verified all nine backend property choices, the residential and commercial scope rules, specific-room selection, and all three packages and locations. |
| Contact | Missing name, invalid WhatsApp number and missing consent blocked submission. Validation focused the first invalid field. Contact details and consent stayed out of localStorage. |
| Estimate gate | No currency amounts rendered before an enquiry succeeded, including after a lost submission response or a 422 rejection. The browser made no calls to either protected preview endpoint. |
| Live submission and retry | A labeled 2 BHK enquiry for the kitchen and primary bedroom, Premium in Mumbai, returned HTTP 201. Its response was deliberately dropped in the browser. An offline edit used a different key without reaching Supabase. Restoring the original details reused the first key and returned HTTP 200 with the same enquiry and estimate. Supabase retained one synthetic enquiry. |
| Estimate reveal | Displayed the saved indicative range of ₹1,86,235.20–₹2,27,620.80, the selected requirements, package inclusions and room-wise amounts. Start over cleared the receipt and selections. |
| Commercial coverage | Office Full Space displayed the backend's pricing limitation and blocked progress. A supported specific area could continue. Changing the property removed the previous scope and rooms. |
| Recovery and responsiveness | Retrying after an options network failure recovered the flow even with browser storage writes blocked. A mocked submission HTTP 422 stayed locked and explained how to revise the scope. Keyboard selection and both viewport sizes worked without horizontal overflow. |
| Delivery | The live synthetic lead stayed at `not_configured` with zero attempts. No WhatsApp message was sent. |

## Test results

| Suite | Executed | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: | ---: |
| Backend on disposable PostgreSQL | 248 | 248 | 0 | 0 |
| Frontend workflow | 6 | 6 | 0 | 0 |

Frontend lint and production build passed. The backend total includes all 188 research regressions.

## Design and provenance

The local references informed the warm ivory palette, muted gold, Fraunces headings and Instrument Sans text. The estimator has its own layout and neutral branding. The [original interior photograph](../frontend/public/interiors-estimator.webp) was generated with the built-in ImageGen tool and optimized as WebP.

> Create a single photorealistic architectural editorial photograph for a premium Indian interior estimator website hero. Landscape 3:2 composition suitable for cropping into a shallow horizontal banner. An original contemporary Pune apartment living and dining room with warm ivory limewash walls, pale travertine floor, walnut cabinetry, a coherently styled oatmeal sofa, gently pleated linen sheers, a cream stone coffee table, and one muted olive branch arrangement. Quiet early afternoon window light from the right, believable materials and straight architectural lines. Furniture is elegant and grounded, with no people, no text, no logos, no watermark and no collage. Show the generous living room and part of the dining area, with important details near the centre so the left and right edges can crop naturally. Low-saturation warm beige and walnut, premium architecture magazine photography, natural contrast and realistic texture. Create a new room and composition.
