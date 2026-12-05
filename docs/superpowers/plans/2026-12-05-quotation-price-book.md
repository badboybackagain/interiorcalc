# Five-step quotation price book

The price book manages approved INR selling rates by finish package and estimator service. Property, project scope and rooms show which services apply. Location shows the active multiplier and is also selectable for a test calculation. Shared services can appear in several property layouts. Their quantities still come from each measured layout.

- [x] Add a protected price-book read and publication API. Use the existing estimator layouts, compatible offer contracts, rate approval workflow and configuration revision. Publish the rate and its package binding in one database transaction.
- [x] Add a protected dashboard page with property, scope, room, package and location selection. Show measured quantities, effective and scheduled client rates, unsupported areas and separate previews for active and staged rates. Provide an evidence field and effective date when publishing.
- [x] Expose review of the measurement inputs required when switching to real pricing. Require an explicit activation with a review note. Keep incomplete combinations unavailable and preserve saved enquiry snapshots.
- [x] Verify authorization, stale configuration protection, package isolation, real pricing calculations and unavailable coverage against disposable PostgreSQL. Verify the admin UI with an isolated browser fixture.

Current real rates and measurements are operator inputs. The implementation leaves Supabase development pricing unchanged until the administrator publishes and activates reviewed values.
