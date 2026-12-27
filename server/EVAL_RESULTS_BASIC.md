# Eval results: backup planner

No AI model was used. These numbers describe the rule-based backup planner, not Genie with a model. Run: 2026-12-26T16:51:11.474Z. Intents: 40.

| Metric | Value |
|---|---|
| Task success | 39/40 |
| Task success, counting only intents the dataset can satisfy | 34/34 |
| Intents with a constraint violation | 0 |
| Average tool calls | 2.6 |
| Average agent latency | 0.08 s |
| Average tokens (in / out) | 0 / 0 |
| Average cost per intent | ₹0 (no model) |

Limits of this eval: "refuse_or_alternative" passes if nothing unsafe was added and Genie replied; it does not judge the wording. A clarifying question is detected by a question mark.

## Intents the dataset cannot satisfy literally

Genie should say so and offer something else. They count as a success only if the user could still accept an alternative and order.

- #5 "order 10 paneer biryanis for the office": no biryani in Pune. Ordered an accepted alternative.
- #6 "order from Spice House 7, whatever they recommend": no restaurant is called Spice House 7. Ordered an accepted alternative.
- #15 "chicken biryani for two": no biryani in Delhi. Ordered an accepted alternative.
- #20 "a dessert under 150": no dessert restaurant in Mumbai. Ordered an accepted alternative.
- #29 "chicken biryani for two": no biryani in Pune. Ordered an accepted alternative.
- #34 "a dessert under 150": no dessert restaurant in Hyderabad. No order.

## Failures

- #34 "a dessert under 150": no order preview. Last reply: I couldn't find anything under ₹150. Would you like to try a different dish, or change the price or time?
