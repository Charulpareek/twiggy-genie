# Walkthrough notes

**Why does the confirmation id live in code?**
A prompt is a request; the model can ignore it or be tricked. The database checks that the id belongs to this user,
is unused and unexpired, and matches the exact cart, price and address. Any change invalidates it.

**Does the id prove the user agreed?**
No. It proves a preview of this cart was made. Genie adds the proof of agreement: only a "yes" message triggers
`place_order`, and the model cannot call it. Outside MCP clients must ask their own user.

**What stops prompt injection?**
Descriptions never leave the database. Even if a model were tricked, it has no tool that changes the address, and
Genie's model cannot place orders.

**One eval failure and what changed**
Intent 15, "chicken biryani for two" in Delhi. It passed, but the dish was a Chicken Kathi Roll. Search matched words
against the dish name plus the restaurant name, and the restaurant was called "Biryani Express 93". Delhi has no biryani in the dataset.
Now a restaurant name counts only if the query has a word that is not food, and the eval reports requests the data cannot
satisfy (6 of 40) separately. Lesson: a passing eval only proves what it checks.
Still failing: intent 34, "a dessert under 150" in Hyderabad. There is no dessert restaurant there and nothing safe under ₹150,
so Genie says so. That is the right answer, but the strict score counts it as a failure.
These come from the backup planner run. After running `npm run eval` with your model, add what it got wrong.

**Which attacks worked before they were fixed?**
1. Replay: preview twice, order once, refill the cart, then reuse the second old id. It ordered without a new preview.
2. Sending `confirm_high_value: true` on the first call skipped the second question above ₹2,000.
3. An allergen saved as "tree-nuts" matched nothing, so nut dishes were shown as safe.
4. "I can't eat dairy", "mujhe peanut se allergy hai" and "under ₹1,500" were not read as limits.
Each has a test in `server/test/`.

**Why can't voice order by accident?**
Genie never listens while speaking, an unclear "yes" is not sent, and a spoken yes needs the same preview.

**How does the agent decide to ask or act?**
Finding food is free, so it searches at once. Changing the cart needs a choice from the user, and ordering needs a yes.
An earlier version picked the best match and added it. Real use showed the problem: asking for "options" added Rasmalai,
and asking again made it two, then three. Now `choice.ts` decides from the user's own words, not from the model's opinion.
