# Stage 5A.5A combination coverage

The development matrix checked **225 property × scope × package × location combinations** against isolated PostgreSQL seeded with the existing catalogue. Of these, 198 calculated and 27 returned an expected incomplete result. For the specific selection scope, the matrix used the first valid room or area. Additional checks covered individual commercial areas, multi-room selection and rejection of invalid, duplicate and wrong-sector selections.

| Property | Full scope | Kitchen + wardrobes | Specific rooms or areas |
| --- | --- | --- | --- |
| 1 BHK | Calculated | Calculated | Calculated for configured rooms |
| 2 BHK | Calculated | Calculated | Calculated for configured rooms |
| 3 BHK | Calculated | Calculated | Calculated for configured rooms |
| 4 BHK & Above | Calculated for the four-bedroom reference layout | Calculated for the reference layout | Calculated for configured rooms |
| Villa | Calculated for the synthetic four-bedroom and lounge layout | Calculated | Calculated for configured rooms |
| Bungalow | Calculated for the synthetic three-bedroom and lounge layout | Calculated | Calculated for configured rooms |
| Penthouse | Calculated for the synthetic three-bedroom and lounge layout | Calculated | Calculated for configured rooms |
| Office | Incomplete due to unpriced workstations and data cabling in Open work area | Unavailable for commercial properties | Reception and Meeting room finishes calculate. Selecting Open work area leaves the estimate incomplete. |
| Retail | Incomplete due to unpriced sales-floor displays and checkout cabinetry | Unavailable for commercial properties | Stockroom finishes calculate. Selecting Sales floor or Checkout leaves the estimate incomplete. |

Essential, Premium and Luxury are selectable for every supported scope. Premium and Luxury bind distinct prices for the primary and second wardrobe where applicable. Luxury also includes flooring in eligible family and penthouse lounges. Some scopes share the same eligible offers across tiers and can return the same price. Tier descriptions identify upgrades as conditional on the selected scope.

Pune, Mumbai and Elsewhere in India are selectable for every property. The location factor and range bounds are explicit synthetic configuration. Incomplete commercial combinations and missing mandatory rates have no combined total or range. All checked-in estimator settings remain synthetic. Production needs approved client settings and prices. [Configuration and price rules](estimator-backend.md)
