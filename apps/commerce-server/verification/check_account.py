"""Run exclusively in a disposable demo Compose project."""
import os
import secrets
import subprocess
import uuid
from http.cookiejar import CookieJar
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPCookieProcessor, Request, build_opener

from account import change

if not os.environ.get("COMPOSE_PROJECT_NAME", "").endswith("-check") or not __debug__:
    raise SystemExit("Use a disposable *-check project and enable assertions")
base = "http://127.0.0.1:" + os.environ["XURY_PORT"] + "/api/v1/auth/"
user = "verify-" + uuid.uuid4().hex
first, second = secrets.token_hex(20), secrets.token_hex(20)


def login(password, allowed=True):
    import json
    client = build_opener(HTTPCookieProcessor(CookieJar()))
    def session():
        with client.open(base+"session", timeout=10) as response:
            return json.load(response)
    req = Request(base+"login", urlencode(dict(username=user,password=password)).encode(),
                  {"X-CSRF-TOKEN":session()["csrf"]})
    try:
        with client.open(req, timeout=10) as response:
            assert allowed and response.status == 204
    except HTTPError as error:
        assert not allowed and error.code == 401
        assert json.load(error)["code"] == "INVALID_CREDENTIALS"
        return
    assert session()["user"] == user
    return session


change("create", "demo", user, first)
session = login(first)
try:
    change("suspend", "other", user)
except subprocess.CalledProcessError:
    assert session()["user"] == user
else:
    raise AssertionError("wrong tenant accepted")
change("rotate", "demo", user, second)
assert session()["user"] == ""
login(first, False)
session = login(second)
change("suspend", "demo", user)
assert session()["user"] == ""
login(second, False)
change("enable", "demo", user)
login(second)
change("suspend", "demo", user)
print("PASS account isolation, rotation, suspension, session invalidation and enable")
