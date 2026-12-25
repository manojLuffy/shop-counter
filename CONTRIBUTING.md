# Contributing

You don't need to write code to help. If you've run a register, tell me where this would slow you down or get something wrong.

## Reporting a problem

Say what you pressed, what you expected and what happened, plus the device and browser. Try to repeat it in the [sample shop](https://yiphilipov-hub.github.io/shop-counter/?demo). **Please don't attach a real shop's backup file:** it holds that shop's sales.

## Changing the code

1. Serve the folder with any static web server and open `/?demo`.
2. Make the change.
3. Run `npm test`.
4. Try it by pressing the real buttons at tablet and phone widths. An early version had passing tests and a Save button that did nothing.

To check the whole sale in a browser, serve the folder and open `/test/sale.html`
in a fresh browser profile. Press **Run test**. The test adds an item, sells one
for cash and voids that sale. It should report **PASS** with stock going from
3 to 2 and back to 3. Each run leaves the item and the voided sale in the
sample shop. This browser check runs separately from `npm test`.

Some rules that keep it dependable:

- **No dependencies and no build step.** The files in the repo are the files the browser runs.
- **Rules go in `core.js` with a test.** Screens go in `app.js`.
- **Money is whole cents.** Convert with `Core.cents`, and only format it when showing it.
- **One action, one `write()`.** A sale and its stock change must never be saved separately.
- **Escape anything a person typed** with `esc()` before putting it in the page.
- **If you change a script or the style**, raise its `?v=` number in `index.html` and the cache number in `sw.js`, or people keep the old copy.

For anything bigger than a small fix, open an issue first so nobody's work is wasted.
