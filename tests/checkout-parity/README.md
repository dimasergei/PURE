# Checkout parity acceptance

The checkout parity workflow runs source contracts and Chromium interaction checks against the cart and checkout clients. These checks supplement the default Node suite. The local server binds to loopback and serves an allowlist of fixture files, storefront assets, and browser scripts. Synthetic customer data and local API responses exercise the order flow without a payment or order submission.

The original design review used AltaPure production commit `2099485c8ccb23289ba473f41685c71628f72acd` and user-supplied screenshots from November 13, 2026. Those screenshots contain identifying information and are excluded from this repository.

## Run the checks

Use Node 22 and the same Playwright release as the checkout parity workflow.

```sh
npm ci --no-audit --no-fund
node --test tests/checkout-parity/contracts.test.cjs
npm install --no-save --no-package-lock @playwright/test@1.56.1
npx playwright install --with-deps chromium
npx playwright test --config=tests/checkout-parity/playwright.config.cjs
```

On a machine with Chromium's Linux libraries already installed, `npx playwright install chromium` installs the matching browser without a system package installation. The default fixture origin is `http://127.0.0.1:43183`. Set `CHECKOUT_PARITY_PORT` to run another fixture instance.

## Coverage

The source contracts cover cart scrolling, anchored checkout controls, expandable delivery information, factual estimates, account balances, explicit membership selection, provider eligibility and the consent- and quote-gated payment button. The browser checks exercise the corresponding shipping, delivery, payment and cart views at desktop, tablet and phone widths. The fixture uses actual first-party CSS and payment-mark assets.

Screenshots attach to the Playwright report for visual inspection. Geometry, visibility, interaction and data checks determine the test result.
