# UI controls and feedback

Storetools pages use Vue, Nuxt UI controls and Tailwind. Match the installed components and existing app styles before adding a wrapper or custom control. Check the project configuration and nearest working examples for supported props. [Nuxt configuration](../../nuxt.config.ts) · [Quote editor](../../apps/erp/features/erp/shared/components/QuotesEditor.vue)

| Element | Default |
|---|---|
| Primary action | One prominent action per section, named for the operation, such as Save quote or New sale. Use an explicit submit button in a form. |
| Secondary action | Neutral existing button variant for Back, Cancel, Refresh and print/export. Reserve destructive styling for actions that delete or undo data. |
| Icon-only button | Accessible name and a tooltip if its meaning benefits from one. Use the app's existing icon set. |
| Input or select | Label, predictable default, consistent size and appropriate input type. Use a placeholder as an example. Put constraints and errors where the user can act on them. |
| Async operation | Show what is loading or saving, guard repeat actions and keep user input visible when practical. Give failed operations a retry path. |
| Dialog or drawer | Title, meaningful close/cancel action, predictable focus and keyboard behavior. Confirm destructive choices in plain language. |

Use existing theme tokens for primary color, spacing, borders and text. Keep light/dark contrast, keyboard focus and responsive layouts usable. Show status using text as well as color. Check the component's resolved behavior before relying on a styling prop, and update an existing shared control only when the requested change applies to its callers. A company-specific aesthetic belongs in the applicable company theme or local standard. [Standards and company preferences](README.md)
