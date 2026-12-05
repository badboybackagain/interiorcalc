# Hinged Wardrobe research report

Research date is 2 December 2026. The proof of concept models one dry-room wardrobe with a frameless carcass, full-height side panels, a full top and bottom between the sides, a surface-applied back, bay-specific shelves and equal-width hinged shutters. This is a design choice for the trial. Fabrication, pricing and client validation remain pending.

## Environment setup

- Git 2.52.0.windows.1 was available. Bare `python` opened the Windows Store alias. Codex’s bundled Python 3.12.14 and pip 26.2.2 created the workspace venv, which has pip 25.0.1.
- Installed Crawl4AI 0.9.6, Playwright 1.65.3, PyMuPDF 2.2, pdfplumber 0.11.11, Beautiful Soup 4.15.0 and requests 2.34.2. Pydantic 2.14.4 is a Crawl4AI dependency. The scripts use standard-library JSON and omit pandas.
- Chromium was installed inside the workspace. Crawl4AI setup and doctor each exited 0, and doctor completed its crawl test. Playwright rendered the quote builder and waited for the wardrobe rows and input controls. The two PDF readers extracted text and table regions. Poppler page renders were reviewed for charts, dimensions and grade pairs. Pip reported zero broken requirements.

## Competitor research

Enteriors’ public index, room-by-room quote builder and wardrobe calculator yielded three local HTML, Markdown and structured snapshots. The quote builder exposed 10 room categories, 8 work categories, 74 unique work-item labels, four Hinged Wardrobe rows and 290 controls. The master bedroom example shows 7 ft × 7 ft × one wardrobe, 49 ft² and ₹88,200 before tax at ₹1,800/ft². The published cabinet rate combines board, shutter core, finish, fittings, making and installation. Fixed-price lines use their own units. The public page describes server-side pricing, so the fixture validates the publicly displayed benchmark without exercising its quote or submission endpoints. [Quote builder](https://enteriors.in/calculators/home-interior-quote/) · [Calculator index](https://enteriors.in/calculators/)

The standalone calculator uses width, height, optional loft height, door type, finish, city and selected fittings. Its Bengaluru hinged laminate example gives 56 ft² × ₹1,400/ft² = ₹78,400, plus ₹14,112 in published example GST, for ₹92,512. The two rates describe their respective calculator configurations. The extracted material options, finish multipliers, accessory prices and quote controls retain source links. [Wardrobe calculator](https://enteriors.in/calculators/wardrobe-cost/)

## Government documentation

The CPWD publication domain responded to the robots request with an HTML rejection page, so the direct DSR, DAR and correction-slip files were left undownloaded. The Airports Authority of India’s tender links the 2023 DSR Volume I location. The indexed CPWD DAR Volume I pages identify the official edition and item numbers. Arched’s public item transcriptions provided the full priced inputs and corroborated the visible figures. QuickBOQ’s landing page confirmed its discovery role. Authenticated estimator data remained outside the research. [AAI tender link provenance, PDF p. 165](https://www.aai.aero/system/files_force/tender/Tender_Doc_5.pdf?download=1#page=165) · [CPWD correction notice](https://www.cpwd.gov.in/WriteReadData/dar/62530.pdf) · [QuickBOQ](https://quickboq.in/)

| DAR 2023 civil item | Document basis | Selected resource figures | Status |
| --- | --- | --- | --- |
| 9.166.1, printed p. 705, PDF p. 714 | 0.60 m² of 18 mm cement-bonded board shelves | 0.63 m² board, 0.11 carpenter-day, 0.06 beldar-day | Official page cross-checked with Arched |
| 9.167, printed p. 706, PDF p. 715 | 7 m² of 6 mm cement-bonded backing | 7.35 m² board, 0.90 carpenter-day, 1.00 beldar-day | Resource schedule from Arched. Rate visible in official indexed page |
| 9.168, printed p. 706, PDF p. 715 | 2.20 m² of 19 mm factory-prelaminated BWP shutters | 2.31 m² board, 6.20 m edge tape, 0.40 carpenter-day and 0.40 beldar-day. Hinges paid separately | Beldar and complete rate build-up confirmed in Arched’s local transcription |

CPWD’s analysis builds rates from item resources, carriage and sundries through item-specific water charges, its GST build-up factor, contractor overhead and profit, and cess. The 5% allowance belongs to the cited items. The candidate uses shop norms and approved nesting results for its own labour and wastage. Published rates and allowances remain historical, versioned benchmarks. [CPWD DAR PDF p. 714](https://cpwd.gov.in/Publication/CPWD_DAR_Vol_I_14092023-Civil.pdf#page=714) · [CPWD DAR PDF p. 715](https://cpwd.gov.in/Publication/CPWD_DAR_Vol_I_14092023-Civil.pdf#page=715) · [Arched 9.166.1](https://arched.ai/resources/dar/wood-and-pvc-work/9-166-1) · [Arched 9.167](https://arched.ai/resources/dar/wood-and-pvc-work/9-167) · [Arched 9.168](https://arched.ai/resources/dar/wood-and-pvc-work/9-168)

## Repository analysis

All four clones were inspected statically. The registry and furniture data preserve exact commits, paths, functions and line ranges.

| Repository | Revision | License | Relevant code |
| --- | --- | --- | --- |
| Cabinet Drafter | `e7b71f3` | MIT | `index.html` · `buildParts`, `frontRect`, `downloadBomCsv`, `downloadCutListCsv` |
| WoodworkingShop | `c1322f0` | MIT | `src/engine/geometry/parts.ts`, `dimensions.ts`, `cabinet-door.ts`, `src/engine/hardware/hardware.ts`, `src/utils/bom-export.ts` |
| Panelizer | `5c6b91d` | MIT | `src/lib/nesting.ts` · `generateCutlist`, `findBestFit`, accumulated part area and stock results |
| Universal DIY | `cd5d661` | AGPL-3.0-or-later with additional application-store permission | `src/lib/panels.ts` · `spanAlong`, `cavityOf`, `computeCutlist`; `src/lib/nest.ts` · stock grouping |

Cabinet Drafter’s full applied back supports the candidate back dimensions and its frameless reveals inform the front geometry. Its top stretchers and ladder base are specific to its build. WoodworkingShop directly implements a full top and bottom between full-height sides and vertical centre supports. Its fixed-shelf trigger, shelf clearances, rear-panel deductions and generic hinge-count heuristic remain model-specific. Universal DIY provides explicit wrap-order geometry. Panelizer demonstrates material grouping and placement with kerf and margin. The Python proof of concept independently implements the cited geometry and arithmetic.

## Manufacturer documentation

Four PDFs were downloaded and checked locally. The extracted datasets also include the verified Jansathi MR product page, the Blum 110° cabinet-hinge catalogue entry and Hettich’s rail-support page.

| Document | Local PDF page | Verified finding |
| --- | --- | --- |
| Blum CLIP top BLUMOTION hinge brochure | 35 | Hinge count planning uses front height and weight. Its 125° example uses a 600 mm reference width. Exact 110° hinge and mounting plate selection remain separate |
| Greenply corporate plywood and blockboard brochure | 13 | Greenply MR 303 is listed to IS 303. 710 kg/m³ is a reported lab density for that product line |
| Hettich Product Guide 2022 HAU | 55 | Wardrobe tube 9002176 is 30 × 15 mm and 3,000 mm long in this guide |
| Formica National Product Guide, October 2026 | 23 | 991 Natural backer is listed as grade 91 for grade 20, grade 99 for grade 10, and C2 for grade 12 |

Hettich’s Amari Type A hardware page lists a 30 × 15 mm rail profile with example rail 9079590. Arpa’s indexed thin HPL document supports balancing and preconditioning, though its local PDF URL redirected to a 404. The separate Formica backer web page also returned a direct 404. The downloaded Formica guide supplies the local compatibility evidence. Paint and ceiling product research is deferred until those work types. [Blum 110° catalogue](https://publications.blum.com/2024/catalogue/en/76/) · [Greenply Jansathi MR](https://www.greenply.com/product/plywood-blockboard/jansathi-mr-plywood) · [Hettich rail support](https://shop.hettich.com/pl_EN/Further-products/Fitting-systems-for-interior-design/Amari-200-shelf-system/Amari-200-wardrobe-rail-supports-type-A/p/9132970) · [Formica guide](https://business.formica.com/b2b/b2bCOSI/EVL_ENG.pdf#page=23)

## Candidate BOM and validation

The master data contains 19 source-linked formulas, with inputs, units, applicability, assumptions and validation status. The proof of concept calculates front area, panel dimensions, plywood net area, decorative and balancing faces, shutter-edge perimeter, and hardware counts from supplied per-leaf quantities. Labour and wastage calculate when the approved shop inputs are supplied. Accessory selections are counted as allowances, with installation details and product-level component quantities pending. Refer to the work catalogue for all candidate lines.

| Verified scenario | Observed result |
| --- | --- |
| 1,200 × 2,100 mm, two bays, 560 mm box depth | Front 2.52 m² (27.13 ft²), assembled box depth 566 mm before shutter. Two 2,100 × 560 mm sides, two 1,164 × 560 mm horizontals, one 1,200 × 2,100 mm back |
| Shelves, partition and doors for that fixture | Three 580 × 530 mm shelves, one 2,064 × 530 mm divider, two 2,096 × 597 mm shutter targets, 2.502624 m² per shutter finish face, and 10.772 m shutter edge |
| One bay, hardware unspecified | Hinge, plate and handle quantities stay empty |
| Approved-input arithmetic fixture | 4.5 person-hours, four sheets and 2.156384 m² of plywood waste after reusable offcut credit |
| Published examples | Enteriors ₹92,512 and CPWD 9.168’s board, tape and labour basis reproduced |
| Invalid inputs | Mismatched bay widths, zero shutter width, wrong hinge counts and incomplete stock plans rejected |

Nine deterministic cases passed. The two-bay fixture’s ten hinges are supplied test inputs. The stock fixture checks quantity and area bookkeeping from supplied summaries. It assumes the shop has checked placement.

## Designer review and missing evidence

1. Approve one carcass and joinery profile, including the applied back, plinth or levelling detail, site fixing, partition positions and shelf loads, clearances and supports.
2. Confirm the shutter reveals and substrate cut reductions, then specify a hinge and plate system against the finished leaf weight, height, width, swing, overlay and boring dimensions.
3. Select exact board and laminate SKUs, balancing faces, adhesive, laminated/exposed edges and their tolerances. Approve rail end and centre support, clear span, pull-outs, drawer clearance and any lighting allowance.
4. Supply shop and site labour norms, sheet formats, grain, trim, kerf and offcut policy. The isolated proof of concept keeps factory and installation cost inputs, vendor purchase prices and public quote rates traceable by scope.
5. Obtain authorized official DSR and DAR copies and check amendment applicability before using these figures in sanctioned estimates. The indexed DAR pages and Arched’s transcriptions cover the three cited reference items.

The remaining eighteen work types are recorded as a queue in the work catalogue. The expansion uses this completed research template after the Hinged Wardrobe review.
