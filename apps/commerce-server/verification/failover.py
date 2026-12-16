"""Run only on the dedicated two-node fault stack. This stops its primary API service."""
import os
import subprocess
import time

if os.environ.get("COMPOSE_PROJECT_NAME") != "xury-java07-fault":
    raise RuntimeError("Refusing to stop a service outside the dedicated fault-test stack")
import smoke

# smoke created a real session, shop and paid order on the primary.
primary = smoke.base
secondary = "http://127.0.0.1:" + str(int(os.environ["XURY_SECONDARY_PORT"])) + "/api/v1"
smoke.base = secondary
assert smoke.u.call("/auth/session")["user"] == "admin"
assert smoke.u.call(smoke.s + "orders/" + smoke.order["id"])["status"] == "PAID"
print("PASS shared session and first payment on secondary", flush=True)
smoke.base = primary
pending = smoke.u.call(smoke.s + "orders", dict(customerId=smoke.user["id"],
                       items=[dict(skuId=smoke.sku["id"],quantity=1)]))
print("PENDING",smoke.shop["id"],flush=True)
subprocess.run(["docker","compose","-f","compose.yaml","-f","compose.events.yaml","stop","api"],check=True)
smoke.base = secondary
paid = smoke.u.call(smoke.s + "orders/" + pending["id"] + "/actions/pay",{"version":1})
assert paid["status"] == "PAID"
assert smoke.u.call(smoke.s+"inventory")["items"][0]["available"] == 15
for _ in range(60):
    if smoke.u.call(smoke.s+"notices")["total"] == 2:
        break
    time.sleep(2)
else:
    raise AssertionError("Missing payment notices")
print("PASS existing session paid after primary stopped", smoke.shop["id"])
