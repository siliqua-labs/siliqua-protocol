import logging

import httpx
import pytest
from siliqua_watchdog.alert import AlertError, send_alert
from siliqua_watchdog.checks import Finding

URL = "https://api.telegram.org/bot123:SECRET/sendMessage?chat_id=-1"


@pytest.mark.parametrize("status", [200, 401])
def test_the_webhook_url_never_reaches_a_log_or_an_error(status, caplog):
    client = httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(status)))
    with caplog.at_level(logging.INFO):
        if status == 200:
            send_alert(client, URL, [Finding("k", "message")])
        else:
            with pytest.raises(AlertError) as caught:
                send_alert(client, URL, [Finding("k", "message")])
            assert str(caught.value) == "status 401"
            assert caught.value.__suppress_context__
    assert "SECRET" not in caplog.text
