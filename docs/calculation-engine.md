# Calculation engine

Module | Responsibility
--- | ---
`measurement.js` | Allowlisted formula IDs, tagged measurements, unit conversions and opening bounds
`quote.js` | Customer selling rates, cross-room scope checks, incomplete estimates, and frozen snapshots
`publication.js` | Component draft arithmetic, approved source revisions, staleness and publication policy
`internal-quote.js` | Resolved Phase 2/3 pricing contracts, internal BOM pricing and archived benchmark arithmetic
`bom.js` | Hinged candidate geometry, supported procurement sources and hardware checks
`trades.js` | Area coverage, coats, roll drops, run deductions and pack quantities

The six customer families are front area, surface area, running length, per unit, fixed package and net wall area. Measurements use explicit units. A count of packages is dimensionally distinct from a count of pieces. For more than one wall opening, each rectangle needs local x and y offsets. Edge contact is valid and intersection with positive area is rejected.

Line extensions and calculated taxes and discounts use decimal half-up rounding at two currency places. The archived catalogue replay extends the reference rate and directly rounds to whole INR. Geometry quantities need exact SKU data and approved layouts to become purchase quantities. The research found an executable applied-back hinged wardrobe candidate. Stock and labour quantities remain dependent on supplied approved plans and operating norms.

Customers can combine published direct and component rates across assets and rooms. Internal cost-plus calculates one approved BOM asset under the original scope contract.
