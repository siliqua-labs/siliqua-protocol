# Chrome Web Store listing

Title: Trutina: GPU price check by Siliqua

Short description (113 of 132 characters):
See how any GPU price compares with GRI, the hourly index signed on Robinhood Chain. Works on five pricing pages.

Category: Productivity

## Long description

Trutina puts GRI next to the GPU price you are looking at.

GRI is the GPU Rent Index by Siliqua: the median on-demand price per GPU-hour, built from many sources and signed on Robinhood Chain every hour. Open a pricing page and Trutina shows a small badge beside each price, such as "+12% vs GRI" or "-8% vs GRI". Hover the badge to see the price on the page, the GRI value, the hour it was signed and how many sources went into it.

Works on
- RunPod
- Vast.ai
- Lambda
- Hyperstack
- Nebius

GRI covers six classes: H100, H200, B200, B300, A100 and RTX 4090. Anything else gets no badge.

What you get
- A badge next to each on-demand price, in USD per GPU-hour. Within 2% of GRI it is grey.
- A toolbar popup with the six GRI values and a 7 day line for each.
- Price alerts: set a line for a class and get one notification when GRI reaches it. Up to 10 alerts, checked once an hour.
- Honest stale state: if GRI for a class is more than 3 hours old, the badge turns grey, says "GRI stale" and shows no percentage.

Private by design
- No account, no wallet, no key.
- No analytics and no tracking.
- The only network request goes to the public Siliqua API to fetch GRI. It carries no page address, no price you viewed and no identifier.
- Open source, MIT license.

Trutina compares on-demand prices only. Spot, interruptible and reserved prices are left alone. GRI is a reference index, not financial advice.

Privacy policy: https://siliqua.tech/trutina/privacy
More: https://siliqua.tech/trutina

## Single purpose (store form)

Show how a GPU price on a provider pricing page compares with the GRI index.

## Permission justifications (store form)

- Host access to runpod.io, lambda.com, hyperstack.cloud, nebius.com and cloud.vast.ai: read the price table on those pricing pages and draw the badge beside each price.
- Host access to api.siliqua.tech: fetch the public GRI values.
- storage: keep the last GRI values and the user's price alerts on the device.
- alarms: refresh GRI every 10 minutes and check alerts once an hour.
- notifications: show one notification when GRI reaches a line the user set.

No remote code is used.

## Install from the zip (unlisted testers)

1. Download trutina-v1.0.0.zip and unzip it into a folder.
2. Open chrome://extensions and turn on Developer mode (top right).
3. Click Load unpacked and choose the unzipped folder.
4. Open a supported pricing page, for example nebius.com/prices, and look for the badge.
5. Click the Trutina icon in the toolbar to see the six GRI values and set an alert.
