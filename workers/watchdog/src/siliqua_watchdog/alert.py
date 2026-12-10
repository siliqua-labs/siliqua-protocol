import logging
from collections.abc import Sequence

import httpx

from siliqua_watchdog.checks import Finding

# A webhook URL can carry its secret, as a Telegram bot URL does, and httpx logs every URL at INFO.
logging.getLogger("httpx").setLevel(logging.WARNING)


class AlertError(Exception):
    """Delivery failed. The message never contains the webhook URL."""


def send_alert(client: httpx.Client, webhook_url: str, findings: Sequence[Finding]) -> None:
    """POST the findings as `{"text": ...}`. The receiving service is the owner's choice."""
    text = "Siliqua watchdog\n" + "\n".join(f"- {finding.message}" for finding in findings)
    try:
        client.post(webhook_url, json={"text": text}, timeout=15).raise_for_status()
    except httpx.HTTPStatusError as error:
        raise AlertError(f"status {error.response.status_code}") from None
    except (httpx.HTTPError, httpx.InvalidURL) as error:
        raise AlertError(type(error).__name__) from None
