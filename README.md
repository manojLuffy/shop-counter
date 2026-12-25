# Shop Counter

A register and stock tool for small shops that still run on paper. Sell something and the stock count drops, the order list fills in, and the day's report writes itself.

It runs in a tablet's browser, works offline, and keeps everything on that one device. No account, no server, no monthly fee.

**[Try the sample shop](https://yiphilipov-hub.github.io/shop-counter/?demo)**: a made-up corner store with 30 days of sales. Sell two items, then look at Today, Order and Report.

![Selling at the counter: item tiles on the left, the current sale on the right](docs/sell.png)

## Why I built it

I managed stores, a cafe and a wine bar in Chicago before I wrote software. The hard part was rarely ringing up a sale. It was knowing what to reorder before it ran out, what was about to go out of date, and why the drawer came up short. This tool is built around those questions.

## What it does

| Tab | What it's for |
|---|---|
| **Sell** | Scan with a USB barcode scanner or tap. Works out tax and change. 21+ items need an ID check before the sale saves. |
| **Stock** | Prices, costs, suppliers, reorder levels and dates. Records stock that was damaged, stolen, out of date or used. |
| **Order** | Everything running low, grouped by supplier, in whole packs. After 14 days of sales it suggests reorder levels. |
| **Today** | What goes out of date soon, ten items to count, and closing the cash drawer. |
| **Report** | Sales, tax, profit, lost stock, thin margins, best and slowest sellers. Prints on paper. |
| **Setup** | Tax rate, spreadsheet import, backup and restore. |

| Order | Report |
|---|---|
| ![Order list grouped by supplier](docs/order.png) | ![Report with a sales chart](docs/report.png) |

## What it doesn't do

- **It doesn't charge cards.** The shop uses its own card terminal, and the sale is recorded here.
- **One device only.** There is no syncing and no staff logins. If the browser's data is cleared, the shop's data goes with it, so download a backup every day.
- **It hasn't run in a real shop yet.** It has been tested in desktop Chromium at tablet and phone sizes, but not with a real tablet or a real scanner.
- **It isn't tax advice.** The sample shop's rates are examples. Have an accountant confirm yours.

A shop that needs card payments, several registers or staff accounts should use a full point-of-sale system.

## Run it

There is nothing to install or build. Serve the folder with any static web server:

```sh
python -m http.server 8000
```

Then open <http://localhost:8000/?demo> for the sample shop, or <http://localhost:8000/> for an empty one. They use separate storage, so trying the sample never touches real data.

Run the tests with Node 22 or newer:

```sh
npm test
```

## How it's put together

Plain HTML, CSS and JavaScript, with no dependencies.

| File | What's in it |
|---|---|
| `core.js` | The rules: tax, reorder amounts, sales pace, margins, the cash drawer, file import. No screen code, so it can be tested on its own. |
| `app.js` | The screens, and saving to IndexedDB (the browser's built-in database). |
| `sw.js` | The offline copy. |
| `test/` | Tests for `core.js`. |

A few decisions worth knowing about:

- **Money is whole cents.** Dollars and cents as decimals drift, and a drawer that is a penny off is a bug report.
- **A sale and its stock change save together or not at all**, in one database transaction.
- **A scanner can't finish a sale.** Scanners press Enter after every code, so Enter does nothing in a dialog. Someone has to press the button.
- **Imports only fill in blanks.** A file never overwrites a price and never switches off an ID check. Counts change only if you say so.
- **Every sale belongs to one drawer close**, so a wrong clock or a sale after midnight can't drop out of the count.

## Contributing

Bug reports from people who have worked a counter are as useful as code. See [CONTRIBUTING.md](CONTRIBUTING.md).

## How AI was used

I built this with Claude Code. I decided what it should do and how a shop would use it, and Claude wrote most of the code. The commits are marked as co-authored.

## License

[MIT](LICENSE)
