# Design reference

Source: https://www.divyajaininteriors.com/get-a-quote
Page: Interior Design Cost Calculator: Pune & Mumbai

Measured from 159 rendered elements at 1707 x 791px. This is a sample of the current document and state, not the original design source.

## Color palette

Only observed CSS colors are listed. Usage labels describe where a color was found. Hex is an sRGB preview; retain the original CSS value for its color space and transparency.

Usage | Original CSS value | sRGB hex | Observed root properties | Occurrences
--- | --- | --- | --- | ---
Text | rgb(23, 20, 15) | #17140F |  | 41
Text | rgb(124, 114, 100) | #7C7264 | --ink-2, --olive | 39
Text | rgb(155, 145, 132) | #9B9184 | --ink-3 | 28
Text | rgb(239, 234, 225) | #EFEAE1 |  | 2
Text | rgb(194, 184, 168) | #C2B8A8 | --line-strong | 2
Text | rgb(255, 255, 255) | #FFFFFF | --card, --tw-ring-offset-color | 2
Text | rgb(154, 123, 79) | #9A7B4F | --sel | 1
Surface | rgb(239, 234, 225) | #EFEAE1 |  | 10
Surface | rgb(194, 184, 168) | #C2B8A8 | --line-strong | 5
Surface | rgb(216, 208, 196) | #D8D0C4 | --line | 4
Surface | rgb(154, 123, 79) | #9A7B4F | --sel | 4
Surface | rgb(23, 20, 15) | #17140F |  | 1
Surface | rgb(236, 227, 210) | #ECE3D2 |  | 1
Border | rgb(23, 20, 15) | #17140F |  | 13
Border | rgb(216, 208, 196) | #D8D0C4 | --line | 11
Border | rgb(154, 123, 79) | #9A7B4F | --sel | 2
Border | rgb(194, 184, 168) | #C2B8A8 | --line-strong | 1
Icon | rgb(154, 123, 79) | #9A7B4F | --sel | 3
Icon | rgb(255, 255, 255) | #FFFFFF | --card, --tw-ring-offset-color | 1

## Typography

Role | Family | Size | Weight | Line height | Tracking | Text transform
--- | --- | --- | --- | --- | --- | ---
Heading | Fraunces, "Fraunces Fallback", Georgia, "Times New Roman", serif | 36px | 600 | 38.88px | normal | none
Section heading | Fraunces, "Fraunces Fallback", Georgia, "Times New Roman", serif | 32px | 600 | 48px | -0.32px | none
Subheading | "Instrument Sans", "Instrument Sans Fallback", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif | 13px | 600 | 19.5px | 2.08px | uppercase
Body | "Instrument Sans", "Instrument Sans Fallback", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif | 14px | 400 | 22.4px | normal | none
Small text | "Instrument Sans", "Instrument Sans Fallback", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif | 12.5px | 400 | 20px | normal | none
Button | "Instrument Sans", "Instrument Sans Fallback", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif | 16px | 400 | 24px | normal | none

## Spacing

Value | Occurrences
--- | ---
2px | 3
3px | 2
4px | 12
6px | 1
8px | 1
10px | 9
12px | 22
13px | 20
14px | 18
16px | 10
18px | 6
20px | 3
22px | 15
24px | 10
26px | 2
36px | 4
40px | 7
44px | 1
80px | 2
658.555px | 1

## Layout gaps

Value | Occurrences
--- | ---
2px | 18
3px | 4
5px | 6
10px | 1
20px | 14
24px | 2

## Corner radii

Value | Occurrences
--- | ---
2px | 16
4px | 40
7px | 8
999px | 12

## Shadows

Value | Occurrences
--- | ---
rgba(40, 20, 8, 0.3) 0px 10px 28px 0px | 1

## Motion durations

Value | Occurrences
--- | ---
0.2s | 32
0.18s | 24
0.16s | 12
0.3s | 3
0.28s | 2

## Motion easing

Value | Occurrences
--- | ---
ease | 48
cubic-bezier(0.16, 1, 0.3, 1) | 25

### Accessible keyframe names

- enter
- exit
- cb-blink
- proc-draw
- proc-rise
- proc-rise-m
- tstFade
- IntentLink-module__hqGl4W__grow
- Select-module__DCNKTq__selectIn
- CostCalculator-module__DzF8Wa__ccFade

## Component recipes

Computed styles for the captured state. Selectors identify sampled elements; text and placeholders come from the page. Form values are excluded. These style specimens do not reconstruct child markup or uncaptured interaction states.

### Button 1

Observed text or placeholder: BOOK A CONSULTATION

```css
button.btn-cta {
  align-items: center;
  backdrop-filter: none;
  background-color: rgba(0, 0, 0, 0);
  background-image: none;
  border-bottom-color: rgb(23, 20, 15);
  border-bottom-style: solid;
  border-bottom-width: 1.25px;
  border-left-color: rgb(23, 20, 15);
  border-left-style: solid;
  border-left-width: 1.25px;
  border-radius: 999px;
  border-right-color: rgb(23, 20, 15);
  border-right-style: solid;
  border-right-width: 1.25px;
  border-top-color: rgb(23, 20, 15);
  border-top-style: solid;
  border-top-width: 1.25px;
  box-shadow: none;
  color: rgb(23, 20, 15);
  display: flex;
  font-family: "Instrument Sans", "Instrument Sans Fallback", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
  font-size: 11px;
  font-weight: 400;
  gap: normal;
  justify-content: normal;
  letter-spacing: 0.88px;
  line-height: 16.5px;
  opacity: 1;
  padding-bottom: 10px;
  padding-left: 18px;
  padding-right: 18px;
  padding-top: 10px;
  text-transform: uppercase;
}
```

Ancestor backgrounds (outermost first):

Layer | Background color | Background image | Opacity
--- | --- | --- | ---
1 | rgb(239, 234, 225) | none | 1
2 | rgba(0, 0, 0, 0) | linear-gradient(rgba(255, 253, 248, 0.62), rgba(248, 244, 235, 0.5)) | 1

### Button 2

Observed text or placeholder: GET AN ESTIMATE

```css
a.btn-cta.solid {
  align-items: center;
  backdrop-filter: none;
  background-color: rgb(154, 123, 79);
  background-image: none;
  border-bottom-color: rgb(154, 123, 79);
  border-bottom-style: solid;
  border-bottom-width: 1.25px;
  border-left-color: rgb(154, 123, 79);
  border-left-style: solid;
  border-left-width: 1.25px;
  border-radius: 999px;
  border-right-color: rgb(154, 123, 79);
  border-right-style: solid;
  border-right-width: 1.25px;
  border-top-color: rgb(154, 123, 79);
  border-top-style: solid;
  border-top-width: 1.25px;
  box-shadow: none;
  color: rgb(255, 255, 255);
  display: flex;
  font-family: "Instrument Sans", "Instrument Sans Fallback", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
  font-size: 11px;
  font-weight: 400;
  gap: normal;
  justify-content: normal;
  letter-spacing: 0.88px;
  line-height: 16.5px;
  opacity: 1;
  padding-bottom: 10px;
  padding-left: 18px;
  padding-right: 18px;
  padding-top: 10px;
  text-transform: uppercase;
}
```

Ancestor backgrounds (outermost first):

Layer | Background color | Background image | Opacity
--- | --- | --- | ---
1 | rgb(239, 234, 225) | none | 1
2 | rgba(0, 0, 0, 0) | linear-gradient(rgba(255, 253, 248, 0.62), rgba(248, 244, 235, 0.5)) | 1

### Button 3

Observed text or placeholder: Turnkey Pune & Mumbai · we execute

```css
button.CostCalculator-module__DzF8Wa__modeOn {
  align-items: center;
  backdrop-filter: none;
  background-color: rgb(23, 20, 15);
  background-image: none;
  border-bottom-color: rgb(239, 234, 225);
  border-bottom-style: none;
  border-bottom-width: 0px;
  border-left-color: rgb(239, 234, 225);
  border-left-style: none;
  border-left-width: 0px;
  border-radius: 7px;
  border-right-color: rgb(239, 234, 225);
  border-right-style: none;
  border-right-width: 0px;
  border-top-color: rgb(239, 234, 225);
  border-top-style: none;
  border-top-width: 0px;
  box-shadow: none;
  color: rgb(239, 234, 225);
  display: flex;
  font-family: "Instrument Sans", "Instrument Sans Fallback", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
  font-size: 14px;
  font-weight: 600;
  gap: 3px;
  justify-content: normal;
  letter-spacing: normal;
  line-height: 18.2px;
  opacity: 1;
  padding-bottom: 12px;
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 12px;
  text-transform: none;
}
```

Ancestor backgrounds (outermost first):

Layer | Background color | Background image | Opacity
--- | --- | --- | ---
1 | rgb(239, 234, 225) | none | 1
2 | rgb(228, 221, 206) | none | 1

## Layout measurements

Element | Width | Display | Columns | Gap | Padding (T R B L)
--- | --- | --- | --- | --- | ---
header | 1689px | block | none | normal | 0px 18px 0px 18px
main | 1689px | block | none | normal | 0px 0px 0px 0px
section | 1689px | block | none | normal | 26px 0px 44px 0px
section | 1689px | block | none | normal | 0px 0px 0px 0px
footer | 1689px | block | none | normal | 0px 0px 0px 0px

## Responsive conditions

- `(forced-colors: active)`
- `(hover: hover)`
- `(min-width: 48rem)`
- `(max-width: 1040px)`
- `(max-width: 900px)`
- `(min-width: 901px)`
- `(max-width: 680px)`
- `(max-width: 560px)`
- `(max-width: 860px)`
- `(max-width: 480px)`
- `(max-width: 820px)`
- `(max-width: 760px)`
- `(max-width: 980px)`
- `(max-width: 640px)`
- `(max-width: 1080px)`
- `(max-width: 1100px)`
- `(max-width: 720px)`
- `(max-width: 880px)`
- `(max-width: 520px)`
- `(max-width: 620px)`

## CSS custom properties

Names and values read from the root element; no new token names or ramps were generated.

Property | Value
--- | ---
--border | lab(90.952% 0 -.0000119209)
--font-instrument | "Instrument Sans", "Instrument Sans Fallback"
--tw-ring-offset-shadow | 0 0 #0000
--tw-inset-shadow-alpha | 100%
--sel | #9a7b4f
--tw-ring-shadow | 0 0 #0000
--r | 4px
--line-strong | #c2b8a8
--sidebar-primary-foreground | lab(98.26% 0 0)
--card | #fff
--accent | #e0ddba
--tw-drop-shadow-alpha | 100%
--tw-animation-delay | 0s
--ink-2 | #7c7264
--default-transition-timing-function | cubic-bezier(.4, 0, .2, 1)
--maxw | 1180px
--primary-foreground | lab(98.26% 0 0)
--tw-animation-iteration-count | 1
--tw-exit-opacity | 1
--card-foreground | lab(2.75381% 0 0)
--line | #d8d0c4
--tw-outline-style | solid
--tw-animation-fill-mode | none
--font-fraunces | "Fraunces", "Fraunces Fallback"
--tw-exit-blur | 0
--secondary-foreground | lab(7.78201% -.0000149012 0)
--tw-inset-ring-shadow | 0 0 #0000
--text-base--line-height | calc(1.5 / 1)
--spacing | .25rem
--sidebar-accent-foreground | lab(7.78201% -.0000149012 0)
--background | lab(100% 0 0)
--muted | lab(96.52% -.0000298023 .0000119209)
--tw-translate-z | 0
--tw-animation-direction | normal
--tw-enter-scale | 1
--accent-foreground | lab(7.78201% -.0000149012 0)
--font-mono | ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace
--paper-2 | #e4ddce
--space | 16px
--tw-exit-translate-x | 0
--text-sm | .875rem
--tw-translate-y | 0
--popover | lab(100% 0 0)
--ring | lab(66.128% -.0000298023 .0000119209)
--tw-enter-translate-x | 0
--nav-h | 70px
--tw-inset-shadow | 0 0 #0000
--tw-ring-offset-color | #fff
--ph | #efdac9
--font | "Instrument Sans", "Instrument Sans Fallback", system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif
--tw-content | ""
--ink-3 | #9b9184
--r-img | 4px
--chart-5 | lab(15.204% 0 -.00000596046)
--sidebar-border | lab(90.952% 0 -.0000119209)
--olive | #7c7264
--tw-shadow-alpha | 100%
--sidebar-foreground | lab(2.75381% 0 0)
--muted-foreground | lab(48.496% 0 0)
--font-sans | "Instrument Sans", "Instrument Sans Fallback", system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif

## Capture coverage

- 0 stylesheet(s) could not be inspected. Computed styles are still measured.
- Sampling excludes hidden elements and Sitepeel tools. Offscreen rendered elements may be included. Counts refer to the sample, not the entire website.
- Colors are CSS values, not a screenshot pixel palette. Images, compositing and gradients can affect their visible appearance.
- Hover, focus, active states, other viewport sizes, iframe documents and shadow trees need separate captures.
- No inferred brand personality, invented colors, placeholder copy or unobserved code is presented as a page measurement.
