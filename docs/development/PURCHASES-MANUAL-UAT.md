# Suppliers and Purchases owner trial

28 December 2026 IST · v0.7.0 · Prompt 050 · Stage accepted on 29 December 2026 IST. Individual results were not reported, so each check below stays pending

Use synthetic details only. This portal has its own new local database and does not touch Atlas.

## Sign in

1. Open [PointPal](http://127.0.0.1:4339/auth/login) and [Mailpit](http://127.0.0.1:8025).
2. Choose **Forgot password** and enter `gst@example.test`. For the shop without GST, use `nongst@example.test`.
3. Open the message in Mailpit, set a password, then sign in.

## Checks

| # | Try this | Expect | Result |
|---|---|---|---|
| 1 | Add a supplier with 30 payment days, and two products | Both save | Pending |
| 2 | Add a purchase bill with both products and 18% GST | The due date fills in, and the total updates as you type | Pending |
| 3 | Enter a paper total that differs by less than ₹1 | A round-off is offered | Pending |
| 4 | Save and review without answering the GST claim question | A problem with a Fix button that opens the right field | Pending |
| 5 | Post the bill and read each warning | Stock and the amount owed go up. Settings shows that registration is locked | Pending |
| 6 | Pay part of it, reverse that payment, then pay again | The amount owed is right after each step | Pending |
| 7 | Try to cancel the bill, reverse the payment, then cancel | Refused at first, then cancelled. Stock goes back down | Pending |
| 8 | Open the supplier's Transactions, and Stock history | Every entry is listed and opens the bill | Pending |
| 9 | Save a draft, sign out, sign in and continue | The draft is unchanged | Pending |
| 10 | In the shop without GST, add a bill with GST on it | "Not shown on the bill" is offered, and there is no claim question | Pending |
| 11 | Repeat a bill entry on a phone-sized window | Everything is readable and reachable | Pending |

Report the number, what you did and what you saw. Do not send screenshots with real business details.

## Restarting the portal

Each start creates a new, empty database. Restart the Mailpit container first. An old message for the same address stops the new shops from being created. This happened once on 28 December 2026.
